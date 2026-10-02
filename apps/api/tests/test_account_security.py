from __future__ import annotations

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
from app.core.security import create_session, hash_password
from app.deps import get_db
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
            create_session(db, owner, "other", "127.0.0.1")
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

    def test_upload_rejects_active_content_and_accepts_sanitized_png(self) -> None:
        bad = self.client.post(
            "/api/v1/auth/me/avatar",
            headers=ORIGIN,
            files={"file": ("avatar.svg", b"<svg><script>alert(1)</script></svg>", "image/svg+xml")},
        )
        self.assertEqual(bad.status_code, 400)
        oversized = self.client.post(
            "/api/v1/auth/me/avatar",
            headers=ORIGIN,
            files={"file": ("oversized.png", tiny_png(width=5000), "image/png")},
        )
        self.assertEqual(oversized.status_code, 400)
        good = self.client.post(
            "/api/v1/auth/me/avatar",
            headers=ORIGIN,
            files={"file": ("avatar.png", tiny_png(), "image/png")},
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
        removed = self.client.delete(
            f"/api/v1/organizations/me/users/{self.member_id}", headers=ORIGIN
        )
        self.assertEqual(removed.status_code, 204, removed.text)


if __name__ == "__main__":
    unittest.main()
