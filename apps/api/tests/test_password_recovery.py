from __future__ import annotations

import unittest
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.db import Base
from app.core.security import create_session, hash_password, hash_token, verify_password
from app.deps import get_db
from app.main import app
from app.models.session import UserSession
from app.models.user import User
from app.services.password_recovery import (
    InMemoryPasswordResetDelivery,
    get_password_reset_delivery,
)


ACCEPTED = {
    "message": "If the account exists, password reset instructions will be sent"
}


class PasswordRecoveryApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = create_engine(
            "sqlite+pysqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.Session = sessionmaker(bind=cls.engine, expire_on_commit=False)
        Base.metadata.create_all(cls.engine)
        cls.previous_db_override = app.dependency_overrides.get(get_db)
        cls.previous_delivery_override = app.dependency_overrides.get(
            get_password_reset_delivery
        )

        def isolated_db():
            db = cls.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = isolated_db
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls) -> None:
        if cls.previous_db_override is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = cls.previous_db_override
        if cls.previous_delivery_override is None:
            app.dependency_overrides.pop(get_password_reset_delivery, None)
        else:
            app.dependency_overrides[
                get_password_reset_delivery
            ] = cls.previous_delivery_override
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()

    def setUp(self) -> None:
        # Rebuild stateful middleware so each behavior test has an independent
        # rate-limit window while still exercising the production stack.
        app.middleware_stack = None
        with self.Session() as db:
            for table in reversed(Base.metadata.sorted_tables):
                db.execute(table.delete())
            user = User(
                username="recovering",
                email="recovering@example.com",
                hashed_password=hash_password("old-password-1"),
            )
            db.add(user)
            db.commit()
            self.user_id = user.id
        self.delivery = InMemoryPasswordResetDelivery()
        app.dependency_overrides[get_password_reset_delivery] = lambda: self.delivery
        self.client.cookies.clear()

    def request_token(self) -> str:
        response = self.client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "recovering@example.com"},
        )
        self.assertEqual(response.status_code, 202, response.text)
        self.assertEqual(response.json(), ACCEPTED)
        self.assertNotIn("token", response.text.lower())
        self.assertNotIn(str(self.user_id), response.text)
        self.assertEqual(len(self.delivery.deliveries), 1)
        return self.delivery.deliveries[0][1]

    def test_forgot_password_is_enumeration_safe_and_stores_only_hash(self) -> None:
        missing = self.client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "missing@example.com"},
        )
        known = self.client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "recovering@example.com"},
        )
        self.assertEqual((missing.status_code, missing.json()), (202, ACCEPTED))
        self.assertEqual((known.status_code, known.json()), (202, ACCEPTED))
        self.assertEqual(len(self.delivery.deliveries), 1)
        forbidden = self.client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "recovering@example.com", "user_id": self.user_id},
        )
        self.assertEqual(forbidden.status_code, 422)
        raw_token = self.delivery.deliveries[0][1]
        with self.Session() as db:
            user = db.get(User, self.user_id)
            self.assertEqual(user.reset_token_hash, hash_token(raw_token))
            self.assertNotEqual(user.reset_token_hash, raw_token)
            self.assertEqual(len(user.reset_token_hash), 64)
            self.assertIsNotNone(user.reset_token_expires_at)

    def test_valid_reset_is_one_use_and_invalidates_all_sessions(self) -> None:
        token = self.request_token()
        with self.Session() as db:
            user = db.get(User, self.user_id)
            create_session(db, user, "first", "127.0.0.1")
            create_session(db, user, "second", "127.0.0.1")
            self.assertEqual(
                db.query(UserSession).filter_by(user_id=self.user_id).count(), 2
            )

        reset = self.client.post(
            "/api/v1/auth/reset-password",
            json={"token": token, "new_password": "new-password-2"},
        )
        self.assertEqual(reset.status_code, 200, reset.text)
        replay = self.client.post(
            "/api/v1/auth/reset-password",
            json={"token": token, "new_password": "another-password-3"},
        )
        self.assertEqual(replay.status_code, 400)
        with self.Session() as db:
            user = db.get(User, self.user_id)
            self.assertTrue(verify_password("new-password-2", user.hashed_password))
            self.assertIsNone(user.reset_token_hash)
            self.assertIsNone(user.reset_token_expires_at)
            self.assertEqual(
                db.query(UserSession).filter_by(user_id=self.user_id).count(), 0
            )

    def test_expired_token_is_rejected_without_invalidating_sessions(self) -> None:
        token = self.request_token()
        with self.Session() as db:
            user = db.get(User, self.user_id)
            user.reset_token_expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            create_session(db, user, "still-valid", "127.0.0.1")
            db.add(user)
            db.commit()

        response = self.client.post(
            "/api/v1/auth/reset-password",
            json={"token": token, "new_password": "new-password-2"},
        )
        self.assertEqual(response.status_code, 400)
        with self.Session() as db:
            user = db.get(User, self.user_id)
            self.assertTrue(verify_password("old-password-1", user.hashed_password))
            self.assertEqual(
                db.query(UserSession).filter_by(user_id=self.user_id).count(), 1
            )

    def test_password_policy_reuse_and_extra_fields_are_rejected(self) -> None:
        token = self.request_token()
        too_short = self.client.post(
            "/api/v1/auth/reset-password",
            json={"token": token, "new_password": "short"},
        )
        self.assertEqual(too_short.status_code, 422)
        too_long = self.client.post(
            "/api/v1/auth/reset-password",
            json={"token": token, "new_password": "x" * 1025},
        )
        self.assertEqual(too_long.status_code, 422)
        extra = self.client.post(
            "/api/v1/auth/reset-password",
            json={
                "token": token,
                "new_password": "new-password-2",
                "user_id": self.user_id,
            },
        )
        self.assertEqual(extra.status_code, 422)
        reuse = self.client.post(
            "/api/v1/auth/reset-password",
            json={"token": token, "new_password": "old-password-1"},
        )
        self.assertEqual(reuse.status_code, 400)
        with self.Session() as db:
            user = db.get(User, self.user_id)
            self.assertEqual(user.reset_token_hash, hash_token(token))
            self.assertTrue(verify_password("old-password-1", user.hashed_password))

    def test_delivery_unavailable_fails_closed_for_known_and_unknown_email(self) -> None:
        app.dependency_overrides.pop(get_password_reset_delivery, None)
        try:
            missing = self.client.post(
                "/api/v1/auth/forgot-password",
                json={"email": "missing@example.com"},
            )
            known = self.client.post(
                "/api/v1/auth/forgot-password",
                json={"email": "recovering@example.com"},
            )
        finally:
            app.dependency_overrides[get_password_reset_delivery] = lambda: self.delivery
        self.assertEqual(missing.status_code, 503)
        self.assertEqual(missing.json(), known.json())
        self.assertEqual(known.status_code, 503)
        with self.Session() as db:
            user = db.get(User, self.user_id)
            self.assertIsNone(user.reset_token_hash)
            self.assertIsNone(user.reset_token_expires_at)


if __name__ == "__main__":
    unittest.main()
