from __future__ import annotations

import struct
import tempfile
import unittest
import zlib
from binascii import crc32
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.v1 import routes_trades
from app.core.db import Base
from app.core.security import hash_password
from app.deps import get_db
from app.main import app
from app.models.account import Account
from app.models.trade import Trade, TradeType
from app.models.user import User


ORIGIN = {"Origin": "http://localhost:3000"}
JPEG_FIXTURE = Path(__file__).with_name("fixtures") / "real-screenshot.jpg"


def png_chunk(kind: bytes, data: bytes) -> bytes:
    checksum = crc32(data, crc32(kind)) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", checksum)


def tiny_png() -> bytes:
    signature = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0)
    raw = b"\x00\x00\x00\x00\xff"
    return signature + png_chunk(b"IHDR", ihdr) + png_chunk(b"IDAT", zlib.compress(raw)) + png_chunk(b"IEND", b"")


class TradeJournalApiTests(unittest.TestCase):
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
        cls.original_media_dir = routes_trades.TRADE_JOURNAL_IMAGE_DIR
        routes_trades.TRADE_JOURNAL_IMAGE_DIR = Path(cls.media_tmp.name)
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
        routes_trades.TRADE_JOURNAL_IMAGE_DIR = cls.original_media_dir
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()
        cls.media_tmp.cleanup()

    def setUp(self) -> None:
        with self.Session() as db:
            for table in reversed(Base.metadata.sorted_tables):
                db.execute(table.delete())
            db.commit()
            owner = User(username="owner", email="owner@example.com", hashed_password=hash_password("owner-password-1"))
            outsider = User(username="outsider", email="outsider@example.com", hashed_password=hash_password("outsider-password-1"))
            db.add_all([owner, outsider])
            db.flush()
            owner_account = Account(name="Main", owner_user_id=owner.id)
            outsider_account = Account(name="Other", owner_user_id=outsider.id)
            db.add_all([owner_account, outsider_account])
            db.flush()
            now = datetime.now(timezone.utc)
            common = {
                "stored_market": "CME",
                "ticker": "NQ",
                "entry_time": now,
                "entry_price": Decimal("100"),
                "exit_time": now,
                "exit_price": Decimal("101"),
                "type": TradeType.Long,
                "quantity": Decimal("1"),
                "net_pnl": Decimal("20"),
            }
            owner_trade = Trade(id="owner-trade", user_id=owner.id, account_id=owner_account.id, account=owner_account.name, **common)
            outsider_trade = Trade(id="outsider-trade", user_id=outsider.id, account_id=outsider_account.id, account=outsider_account.name, **common)
            db.add_all([owner_trade, outsider_trade])
            db.commit()
            self.owner_trade_pk = owner_trade.pk
            self.outsider_trade_pk = outsider_trade.pk

        self.client.cookies.clear()
        response = self.client.post(
            "/api/v1/auth/login",
            headers=ORIGIN,
            json={"email": "owner@example.com", "password": "owner-password-1"},
        )
        self.assertEqual(response.status_code, 200, response.text)

    def test_journal_and_review_are_bounded_and_scope_checked(self) -> None:
        payload = {
            "journal_note": "Waited for confirmation.",
            "setup_tags": [" breakout ", "Breakout", "pullback"],
            "mistake_tags": ["late entry"],
            "plan_adherence": "followed",
        }
        saved = self.client.patch(
            f"/api/v1/trades/{self.owner_trade_pk}/journal",
            headers=ORIGIN,
            json=payload,
        )
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertEqual(saved.json()["setup_tags"], ["breakout", "pullback"])
        self.assertEqual(saved.json()["journal_note"], payload["journal_note"])

        reviewed = self.client.patch(
            f"/api/v1/trades/{self.owner_trade_pk}/review",
            headers=ORIGIN,
            json={"reviewed": True},
        )
        self.assertEqual(reviewed.status_code, 200, reviewed.text)
        self.assertTrue(reviewed.json()["reviewed"])

        unknown_field = self.client.patch(
            f"/api/v1/trades/{self.owner_trade_pk}/review",
            headers=ORIGIN,
            json={"reviewed": False, "net_pnl": 999999},
        )
        self.assertEqual(unknown_field.status_code, 422)
        cross_scope = self.client.patch(
            f"/api/v1/trades/{self.outsider_trade_pk}/journal",
            headers=ORIGIN,
            json=payload,
        )
        self.assertEqual(cross_scope.status_code, 404)

    def test_comments_are_private_dated_and_owned(self) -> None:
        blank = self.client.post(
            f"/api/v1/trades/{self.owner_trade_pk}/comments",
            headers=ORIGIN,
            json={"body": "   "},
        )
        self.assertEqual(blank.status_code, 422)
        created = self.client.post(
            f"/api/v1/trades/{self.owner_trade_pk}/comments",
            headers=ORIGIN,
            json={"body": "  Reduced size after the failed breakout.  "},
        )
        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(created.json()["body"], "Reduced size after the failed breakout.")
        self.assertIn("created_at", created.json())

        entries = self.client.get(f"/api/v1/trades/{self.owner_trade_pk}/journal-entries")
        self.assertEqual(entries.status_code, 200, entries.text)
        self.assertEqual(len(entries.json()["comments"]), 1)
        deleted = self.client.delete(
            f"/api/v1/trades/{self.owner_trade_pk}/comments/{created.json()['id']}",
            headers=ORIGIN,
        )
        self.assertEqual(deleted.status_code, 204, deleted.text)

    def test_screenshots_are_validated_stored_privately_and_scope_checked(self) -> None:
        spoofed = self.client.post(
            f"/api/v1/trades/{self.owner_trade_pk}/attachments",
            headers=ORIGIN,
            files={"file": ("fake.png", b"<svg></svg>", "image/png")},
        )
        self.assertEqual(spoofed.status_code, 400)
        spoofed_jpeg = self.client.post(
            f"/api/v1/trades/{self.owner_trade_pk}/attachments",
            headers=ORIGIN,
            files={"file": ("fake.jpg", b"<svg></svg>", "image/jpeg")},
        )
        self.assertEqual(spoofed_jpeg.status_code, 400)
        mismatched_jpeg = self.client.post(
            f"/api/v1/trades/{self.owner_trade_pk}/attachments",
            headers=ORIGIN,
            files={"file": ("shot.jpg", tiny_png(), "image/jpeg")},
        )
        self.assertEqual(mismatched_jpeg.status_code, 400)

        uploaded = self.client.post(
            f"/api/v1/trades/{self.owner_trade_pk}/attachments",
            headers=ORIGIN,
            files={"file": ("../trade-shot.png", tiny_png(), "image/png")},
        )
        self.assertEqual(uploaded.status_code, 201, uploaded.text)
        body = uploaded.json()
        self.assertEqual(body["original_filename"], "trade-shot.png")
        content = self.client.get(body["content_url"])
        self.assertEqual(content.status_code, 200, content.text)
        self.assertEqual(content.headers["content-type"], "image/png")
        self.assertIn("no-store", content.headers["cache-control"])
        self.assertEqual(content.headers["x-content-type-options"], "nosniff")
        self.assertEqual(self.client.get("/uploads/trade_journal/not-public.png").status_code, 404)

        jpeg_contents = JPEG_FIXTURE.read_bytes()
        uploaded_jpeg = self.client.post(
            f"/api/v1/trades/{self.owner_trade_pk}/attachments",
            headers=ORIGIN,
            files={"file": ("trade-shot.jpg", jpeg_contents, "image/jpeg")},
        )
        self.assertEqual(uploaded_jpeg.status_code, 201, uploaded_jpeg.text)
        self.assertEqual(uploaded_jpeg.json()["original_filename"], "trade-shot.jpg")
        self.assertEqual(uploaded_jpeg.json()["content_type"], "image/png")
        normalized_jpeg = self.client.get(uploaded_jpeg.json()["content_url"])
        self.assertEqual(normalized_jpeg.status_code, 200, normalized_jpeg.text)
        self.assertTrue(normalized_jpeg.content.startswith(b"\x89PNG\r\n\x1a\n"))
        self.assertNotIn(b"Ducky", normalized_jpeg.content)
        self.assertNotIn(b"Adobe", normalized_jpeg.content)

        uploaded_long_extension = self.client.post(
            f"/api/v1/trades/{self.owner_trade_pk}/attachments",
            headers=ORIGIN,
            files={"file": ("trade-shot.jpeg", jpeg_contents, "image/jpeg")},
        )
        self.assertEqual(uploaded_long_extension.status_code, 201, uploaded_long_extension.text)
        self.assertEqual(uploaded_long_extension.json()["original_filename"], "trade-shot.jpeg")

        self.client.cookies.clear()
        login = self.client.post(
            "/api/v1/auth/login",
            headers=ORIGIN,
            json={"email": "outsider@example.com", "password": "outsider-password-1"},
        )
        self.assertEqual(login.status_code, 200, login.text)
        self.assertEqual(self.client.get(body["content_url"]).status_code, 404)

    def test_upload_requires_bounded_request_and_csrf_origin(self) -> None:
        missing_origin = self.client.post(
            f"/api/v1/trades/{self.owner_trade_pk}/attachments",
            files={"file": ("shot.png", tiny_png(), "image/png")},
        )
        self.assertEqual(missing_origin.status_code, 403)
        oversized = self.client.post(
            f"/api/v1/trades/{self.owner_trade_pk}/attachments",
            headers={**ORIGIN, "Content-Length": str(6 * 1024 * 1024 + 1)},
            content=b"ignored",
        )
        self.assertEqual(oversized.status_code, 413)


if __name__ == "__main__":
    unittest.main()
