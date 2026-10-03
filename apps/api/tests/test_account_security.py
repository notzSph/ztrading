from __future__ import annotations

import asyncio
import struct
import tempfile
import unittest
import zlib
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from binascii import crc32

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.v1 import routes_account_security, routes_organizations
from app.core.db import Base
from app.core.security import create_session, hash_password, hash_token
from app.deps import get_db
from app.libs.helpers.media import (
    MAX_IMAGE_BYTES,
    MAX_UPLOAD_REQUEST_BYTES,
    UploadBodyLimitMiddleware,
)
from app.main import app
from app.models.account import Account
from app.models.instrument import Instrument
from app.models.organization import Organization
from app.models.organization_membership import OrganizationMembership
from app.models.session import UserSession
from app.models.trade import Trade, TradeType
from app.models.user import User


ORIGIN = {"Origin": "http://localhost:3000"}


def png_chunk(kind: bytes, data: bytes) -> bytes:
    checksum = crc32(data, crc32(kind)) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", checksum)


def tiny_png(width: int = 1, height: int = 1) -> bytes:
    signature = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    raw = b"\x00\x00\x00\x00\xff"
    return signature + png_chunk(b"IHDR", ihdr) + png_chunk(b"IDAT", zlib.compress(raw)) + png_chunk(b"IEND", b"")


def malformed_indexed_png() -> bytes:
    signature = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 3, 0, 0, 0)
    raw = b"\x00\x00"
    return (
        signature
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"PLTE", b"\x00")
        + png_chunk(b"IDAT", zlib.compress(raw))
        + png_chunk(b"IEND", b"")
    )


class AccountSecurityApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = create_engine(
            "sqlite+pysqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.Session = sessionmaker(bind=cls.engine, expire_on_commit=False)
        Base.metadata.create_all(cls.engine)
        cls.media_tmp = tempfile.TemporaryDirectory()
        cls.original_profile_dir = routes_account_security.PROFILE_IMAGE_DIR
        cls.original_logo_dir = routes_organizations.ORGANIZATION_LOGO_DIR
        cls.original_org_profile_dir = routes_organizations.PROFILE_IMAGE_DIR
        cls.profile_dir = Path(cls.media_tmp.name) / "profile_pics"
        routes_account_security.PROFILE_IMAGE_DIR = cls.profile_dir
        routes_organizations.PROFILE_IMAGE_DIR = cls.profile_dir
        routes_organizations.ORGANIZATION_LOGO_DIR = Path(cls.media_tmp.name) / "organization_logos"
        cls.previous_db_override = app.dependency_overrides.get(get_db)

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
        routes_account_security.PROFILE_IMAGE_DIR = cls.original_profile_dir
        routes_organizations.PROFILE_IMAGE_DIR = cls.original_org_profile_dir
        routes_organizations.ORGANIZATION_LOGO_DIR = cls.original_logo_dir
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()
        cls.media_tmp.cleanup()

    def setUp(self) -> None:
        # Keep sensitive-auth rate-limit state isolated between API tests.
        app.middleware_stack = None
        with self.Session() as db:
            for table in reversed(Base.metadata.sorted_tables):
                db.execute(table.delete())
            db.commit()
            owner = User(username="owner", email="owner@example.com", hashed_password=hash_password("old-password-1"))
            member = User(username="member", email="member@example.com", hashed_password=hash_password("member-password-1"))
            outsider = User(username="outsider", email="outsider@example.com", hashed_password=hash_password("outsider-password-1"))
            first = Organization(name="First")
            second = Organization(name="Second")
            db.add_all([owner, member, outsider, first, second])
            db.flush()
            db.add_all([
                OrganizationMembership(user_id=owner.id, organization_id=first.id, is_admin=True),
                OrganizationMembership(user_id=member.id, organization_id=first.id, is_admin=False),
                OrganizationMembership(user_id=outsider.id, organization_id=second.id, is_admin=True),
            ])
            db.commit()
            self.owner_id = owner.id
            self.member_id = member.id
            self.outsider_id = outsider.id
            self.first_id = first.id

        self.client.cookies.clear()
        login = self.client.post(
            "/api/v1/auth/login",
            headers=ORIGIN,
            json={"email": "owner@example.com", "password": "old-password-1"},
        )
        self.assertEqual(login.status_code, 200, login.text)
        select_org = self.client.put(
            "/api/v1/auth/active-organization",
            headers=ORIGIN,
            json={"organization_id": self.first_id, "scope": "organization"},
        )
        self.assertEqual(select_org.status_code, 200, select_org.text)

    def test_profile_updates_are_whitelisted(self) -> None:
        updated = self.client.patch(
            "/api/v1/auth/me",
            headers=ORIGIN,
            json={"username": "owner_updated", "email": "owner.updated@example.com"},
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["username"], "owner_updated")
        escalation = self.client.patch(
            "/api/v1/auth/me",
            headers=ORIGIN,
            json={"is_organization_admin": True},
        )
        self.assertEqual(escalation.status_code, 422)

    def test_preferences_persist_and_cross_site_mutation_is_rejected(self) -> None:
        rejected = self.client.patch("/api/v1/auth/me/preferences", json={"theme": "light"})
        self.assertEqual(rejected.status_code, 403)
        saved = self.client.patch("/api/v1/auth/me/preferences", headers=ORIGIN, json={"theme": "light"})
        self.assertEqual(saved.status_code, 200, saved.text)
        me = self.client.get("/api/v1/auth/me")
        self.assertEqual(me.json()["preference_theme"], "light")

    def test_password_requires_current_password_and_revokes_other_sessions(self) -> None:
        with self.Session() as db:
            owner = db.get(User, self.owner_id)
            other_token = create_session(db, owner, "other", "127.0.0.1")
            self.assertEqual(db.query(UserSession).filter_by(user_id=self.owner_id).count(), 2)

        failed = self.client.post(
            "/api/v1/auth/change-password",
            headers=ORIGIN,
            json={"current_password": "wrong", "new_password": "new-password-2"},
        )
        self.assertEqual(failed.status_code, 400)
        changed = self.client.post(
            "/api/v1/auth/change-password",
            headers=ORIGIN,
            json={"current_password": "old-password-1", "new_password": "new-password-2"},
        )
        self.assertEqual(changed.status_code, 200, changed.text)
        self.assertEqual(changed.json()["revoked_sessions"], 1)
        self.assertEqual(self.client.get("/api/v1/auth/me").status_code, 200)
        with self.Session() as db:
            self.assertEqual(db.query(UserSession).filter_by(user_id=self.owner_id).count(), 1)
        with TestClient(app) as revoked_client:
            revoked_client.cookies.set("session_token", other_token)
            self.assertEqual(revoked_client.get("/api/v1/auth/me").status_code, 401)

    def test_sharing_is_private_by_default_opt_in_minimal_and_revocable(self) -> None:
        avatar = self.client.post(
            "/api/v1/auth/me/avatar",
            headers=ORIGIN,
            files={"file": ("avatar.png", tiny_png(), "image/png")},
        )
        self.assertEqual(avatar.status_code, 200, avatar.text)
        with self.Session() as db:
            owner = db.get(User, self.owner_id)
            self.assertFalse(owner.public_profile_enabled)
            self.assertIsNone(owner.public_profile_token)

        enabled = self.client.put(
            "/api/v1/auth/me/public-profile",
            headers=ORIGIN,
            json={"enabled": True, "show_best_asset": False},
        )
        self.assertEqual(enabled.status_code, 200, enabled.text)
        slug = enabled.json()["slug"]
        public = self.client.get(f"/api/v1/public/profiles/{slug}")
        self.assertEqual(public.status_code, 200, public.text)
        self.assertEqual(set(public.json()), {"username", "profile_pic_url", "best_asset"})
        self.assertNotIn("email", public.text)
        self.assertIn("no-store", public.headers["cache-control"])
        avatar_url = public.json()["profile_pic_url"]
        self.assertEqual(self.client.get(avatar_url).status_code, 200)

        revoked = self.client.put(
            "/api/v1/auth/me/public-profile",
            headers=ORIGIN,
            json={"enabled": False, "show_best_asset": True},
        )
        self.assertEqual(revoked.status_code, 200)
        self.assertIsNone(revoked.json()["slug"])
        self.assertEqual(self.client.get(f"/api/v1/public/profiles/{slug}").status_code, 404)
        self.assertEqual(self.client.get(avatar_url).status_code, 404)

    def test_public_best_asset_uses_legacy_and_organization_operator_history(self) -> None:
        with self.Session() as db:
            legacy = Instrument(symbol="LEGACY", ticker=None)
            operated = Instrument(symbol="OPERATED", ticker=None)
            organization_account = Account(
                name="Organization Account",
                organization_id=self.first_id,
                owner_user_id=None,
                assigned_user_id=self.owner_id,
            )
            db.add_all([legacy, operated, organization_account])
            db.flush()
            now = datetime.now(timezone.utc)
            common = {
                "account": "Imported",
                "stored_market": "test",
                "ticker": "TEST",
                "entry_time": now,
                "entry_price": Decimal("1"),
                "exit_time": now,
                "exit_price": Decimal("2"),
                "type": TradeType.Long,
                "quantity": Decimal("1"),
            }
            db.add_all([
                Trade(id="legacy-1", user_id=self.owner_id, instrument_id=legacy.id, net_pnl=Decimal("100"), **common),
                Trade(
                    id="operated-1",
                    operator_user_id=self.owner_id,
                    account_id=organization_account.id,
                    instrument_id=operated.id,
                    net_pnl=Decimal("200"),
                    **common,
                ),
            ])
            db.commit()

        enabled = self.client.put(
            "/api/v1/auth/me/public-profile",
            headers=ORIGIN,
            json={"enabled": True, "show_best_asset": True},
        )
        slug = enabled.json()["slug"]
        public = self.client.get(f"/api/v1/public/profiles/{slug}")
        self.assertEqual(public.status_code, 200, public.text)
        self.assertEqual(public.json()["best_asset"], "OPERATED")

    def test_upload_requires_authentication(self) -> None:
        with TestClient(app) as anonymous_client:
            response = anonymous_client.post(
                "/api/v1/auth/me/avatar",
                headers=ORIGIN,
                files={"file": ("avatar.png", tiny_png(), "image/png")},
            )
        self.assertEqual(response.status_code, 401)

    def test_upload_caps_request_and_file_size(self) -> None:
        request_too_large = self.client.post(
            "/api/v1/auth/me/avatar",
            headers={**ORIGIN, "Content-Length": str(MAX_UPLOAD_REQUEST_BYTES + 1)},
            files={"file": ("avatar.png", tiny_png(), "image/png")},
        )
        self.assertEqual(request_too_large.status_code, 413)
        self.assertEqual(request_too_large.headers["access-control-allow-origin"], ORIGIN["Origin"])

        file_too_large = self.client.post(
            "/api/v1/auth/me/avatar",
            headers=ORIGIN,
            files={"file": ("avatar.png", b"x" * (MAX_IMAGE_BYTES + 1), "image/png")},
        )
        self.assertEqual(file_too_large.status_code, 413)

    def test_upload_caps_streamed_request_without_content_length(self) -> None:
        messages = iter(
            [
                {"type": "http.request", "body": b"1234", "more_body": True},
                {"type": "http.request", "body": b"5678", "more_body": False},
            ]
        )
        sent: list[dict] = []

        async def receive():
            return next(messages)

        async def send(message):
            sent.append(message)

        async def consume_body(scope, receive, send):
            while (await receive()).get("more_body", False):
                pass

        middleware = UploadBodyLimitMiddleware(
            consume_body,
            upload_paths={"/api/v1/auth/me/avatar"},
            max_body_bytes=6,
        )
        scope = {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/auth/me/avatar",
            "headers": [],
        }
        asyncio.run(middleware(scope, receive, send))

        self.assertEqual(sent[0]["status"], 413)

    def test_upload_validates_decoded_content_and_accepts_sanitized_png(self) -> None:
        bad = self.client.post(
            "/api/v1/auth/me/avatar",
            headers=ORIGIN,
            files={"file": ("avatar.svg", b"<svg><script>alert(1)</script></svg>", "image/svg+xml")},
        )
        self.assertEqual(bad.status_code, 400)
        spoofed = self.client.post(
            "/api/v1/auth/me/avatar",
            headers=ORIGIN,
            files={"file": ("avatar.png", b"not a png", "image/png")},
        )
        self.assertEqual(spoofed.status_code, 400)
        malformed = self.client.post(
            "/api/v1/auth/me/avatar",
            headers=ORIGIN,
            files={"file": ("avatar.png", malformed_indexed_png(), "image/png")},
        )
        self.assertEqual(malformed.status_code, 400)
        oversized = self.client.post(
            "/api/v1/auth/me/avatar",
            headers=ORIGIN,
            files={"file": ("oversized.png", tiny_png(width=5000), "image/png")},
        )
        self.assertEqual(oversized.status_code, 400)
        good = self.client.post(
            "/api/v1/auth/me/avatar",
            headers=ORIGIN,
            files={"file": ("untrusted.txt", tiny_png(), "application/octet-stream")},
        )
        self.assertEqual(good.status_code, 200, good.text)
        filename = good.json()["profile_pic"]
        self.assertRegex(filename, r"^[a-f0-9]{32}\.png$")
        private_image = self.client.get("/api/v1/auth/me/avatar")
        self.assertEqual(private_image.status_code, 200)
        self.assertEqual(private_image.headers["content-type"], "image/png")
        self.assertIn("no-store", private_image.headers["cache-control"])
        self.assertEqual(private_image.headers["x-content-type-options"], "nosniff")
        member_image = self.client.get(
            f"/api/v1/organizations/me/users/{self.owner_id}/avatar"
        )
        self.assertEqual(member_image.status_code, 200)
        self.assertEqual(
            self.client.get(f"/api/v1/organizations/me/users/{self.outsider_id}/avatar").status_code,
            404,
        )
        self.assertEqual(
            self.client.get(f"/uploads/profile_pics/{filename}").status_code,
            404,
        )

    def test_organization_logo_upload_requires_admin_in_active_tenant(self) -> None:
        with TestClient(app) as anonymous_client:
            anonymous = anonymous_client.post(
                "/api/v1/organizations/me/logo",
                headers=ORIGIN,
                files={"file": ("logo.png", tiny_png(), "image/png")},
            )
        self.assertEqual(anonymous.status_code, 401)

        with TestClient(app) as member_client:
            login = member_client.post(
                "/api/v1/auth/login",
                headers=ORIGIN,
                json={"email": "member@example.com", "password": "member-password-1"},
            )
            self.assertEqual(login.status_code, 200, login.text)
            selected = member_client.put(
                "/api/v1/auth/active-organization",
                headers=ORIGIN,
                json={"organization_id": self.first_id, "scope": "organization"},
            )
            self.assertEqual(selected.status_code, 200, selected.text)
            denied = member_client.post(
                "/api/v1/organizations/me/logo",
                headers=ORIGIN,
                files={"file": ("logo.png", tiny_png(), "image/png")},
            )
        self.assertEqual(denied.status_code, 403)

    def test_organization_response_includes_logo_contract(self) -> None:
        with self.Session() as db:
            organization = db.get(Organization, self.first_id)
            organization.logo_filename = "0" * 32 + ".png"
            db.commit()
        response = self.client.get("/api/v1/organizations/me")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["logo_filename"], "0" * 32 + ".png")
        self.assertEqual(self.client.get("/api/v1/organizations/me/logo").status_code, 404)

    def test_member_authorization_and_lockout_guards(self) -> None:
        cross_tenant = self.client.patch(
            f"/api/v1/organizations/me/users/{self.outsider_id}",
            headers=ORIGIN,
            json={"is_admin": True},
        )
        self.assertEqual(cross_tenant.status_code, 404)
        self_remove = self.client.delete(
            f"/api/v1/organizations/me/users/{self.owner_id}", headers=ORIGIN
        )
        self.assertEqual(self_remove.status_code, 400)
        self_demote = self.client.patch(
            f"/api/v1/organizations/me/users/{self.owner_id}",
            headers=ORIGIN,
            json={"is_admin": False},
        )
        self.assertEqual(self_demote.status_code, 400)

        promoted = self.client.patch(
            f"/api/v1/organizations/me/users/{self.member_id}",
            headers=ORIGIN,
            json={"is_admin": True},
        )
        self.assertEqual(promoted.status_code, 200, promoted.text)

        with self.Session() as db:
            member = db.get(User, self.member_id)
            member_token = create_session(db, member, "member", "127.0.0.1")
            member_session = db.query(UserSession).filter_by(session_token=hash_token(member_token)).one()
            member_session.active_organization_id = self.first_id
            member_session.active_scope = "organization"
            assigned_account = Account(
                name="Member account",
                organization_id=self.first_id,
                assigned_user_id=self.member_id,
            )
            db.add_all([member_session, assigned_account])
            db.commit()
            assigned_account_id = assigned_account.id

        removed = self.client.delete(
            f"/api/v1/organizations/me/users/{self.member_id}", headers=ORIGIN
        )
        self.assertEqual(removed.status_code, 204, removed.text)
        with self.Session() as db:
            self.assertIsNone(db.get(Account, assigned_account_id).assigned_user_id)
            cleared_session = db.query(UserSession).filter_by(session_token=hash_token(member_token)).one()
            self.assertIsNone(cleared_session.active_organization_id)
            self.assertEqual(cleared_session.active_scope, "personal")
            self.assertIsNone(
                db.query(OrganizationMembership)
                .filter_by(user_id=self.member_id, organization_id=self.first_id)
                .first()
            )
        with TestClient(app) as removed_member_client:
            removed_member_client.cookies.set("session_token", member_token)
            self.assertEqual(removed_member_client.get("/api/v1/organizations/me").status_code, 404)


if __name__ == "__main__":
    unittest.main()
