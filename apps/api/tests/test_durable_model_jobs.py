from __future__ import annotations

from datetime import datetime, timedelta, timezone
from threading import Barrier, Thread

import pandas as pd
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import NullPool

from app.jobs.model_jobs import MAX_RECOVERY_ATTEMPTS, ModelJobManager
from app.models.model_job import ModelJobAdmissionLock, ModelJobRecord
from app.models.user import User

UTC = timezone.utc


def _factory(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'jobs.db'}", connect_args={"check_same_thread": False}, poolclass=NullPool, future=True)
    User.__table__.create(engine)
    ModelJobAdmissionLock.__table__.create(engine)
    ModelJobRecord.__table__.create(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False, future=True)
    with factory() as db:
        db.add(ModelJobAdmissionLock(id=1, touched_at=datetime.now(UTC)))
        db.add_all([User(id=1, username="owner", email="owner@example.test", hashed_password="x"), User(id=2, username="other", email="other@example.test", hashed_password="x")])
        db.commit()
    return factory


def _frame(rows=24):
    index = pd.date_range("2026-01-01T00:00:00Z", periods=rows, freq="1h")
    return pd.DataFrame({"Open": range(100, 100 + rows), "High": range(101, 101 + rows), "Low": range(99, 99 + rows), "Close": [100.5 + value for value in range(rows)]}, index=index)


def _submit(manager, *, owner=1, rows=24):
    return manager.submit(owner_id=owner, model="hmm", frame=_frame(rows), timeframe="1h", as_of=datetime(2026, 1, 2, tzinfo=UTC), config={"states": 3})


def test_job_and_payload_persist_across_manager_restart(tmp_path):
    factory = _factory(tmp_path)
    created = _submit(ModelJobManager(factory, start_executor=False))
    loaded = ModelJobManager(factory, start_executor=False).get(created["id"], 1)
    assert loaded is not None and loaded["status"] == "queued"
    assert loaded["cache"]["storage"] == "application_database_json"
    with factory() as db:
        record = db.get(ModelJobRecord, created["id"])
        assert record.input_payload["columns"] == ["Open", "High", "Low", "Close"]
        assert record.schema_version == 1
        assert record.cache_manifest["data_fingerprint"]


def test_atomic_claim_is_cross_manager_safe(tmp_path):
    factory = _factory(tmp_path)
    manager_a = ModelJobManager(factory, start_executor=False)
    manager_b = ModelJobManager(factory, start_executor=False)
    job_id = _submit(manager_a)["id"]
    barrier = Barrier(2)
    results = []

    def claim(manager, token):
        with factory() as db:
            barrier.wait()
            results.append(manager._claim(db, job_id, token, datetime.now(UTC)) is not None)

    threads = [Thread(target=claim, args=(manager_a, "a")), Thread(target=claim, args=(manager_b, "b"))]
    for thread in threads: thread.start()
    for thread in threads: thread.join()
    assert sorted(results) == [False, True]


def test_owner_scope_cancel_race_and_terminal_integrity(tmp_path):
    factory = _factory(tmp_path)
    manager = ModelJobManager(factory, start_executor=False)
    job_id = _submit(manager)["id"]
    assert manager.get(job_id, 2) is None
    with factory() as db:
        assert manager._claim(db, job_id, "worker", datetime.now(UTC)) is not None
    assert manager.cancel(job_id, 2) is None
    assert manager.cancel(job_id, 1)["status"] == "cancelled"
    assert manager._publish(job_id, "worker", "completed", {"safe": True}) is False
    assert manager.get(job_id, 1)["result"] is None


def test_expired_leases_retry_then_time_out_and_ttl_hides_result(tmp_path):
    factory = _factory(tmp_path)
    manager = ModelJobManager(factory, start_executor=False)
    first_id = _submit(manager)["id"]
    with factory() as db:
        record = db.get(ModelJobRecord, first_id)
        record.status = "running"; record.lease_owner = "dead"; record.lease_expires_at = datetime.now(UTC) - timedelta(seconds=1); record.attempt_count = 1
        db.commit()
    assert manager.recover() == 1
    assert manager.get(first_id, 1)["status"] == "queued"

    second = manager.submit(owner_id=1, model="hmm", frame=_frame(25), timeframe="1h", as_of=datetime(2026, 1, 3, tzinfo=UTC), config={"states": 3})
    with factory() as db:
        record = db.get(ModelJobRecord, second["id"])
        record.status = "running"; record.lease_owner = "dead"; record.lease_expires_at = datetime.now(UTC) - timedelta(seconds=1); record.attempt_count = MAX_RECOVERY_ATTEMPTS
        db.commit()
    manager.recover()
    assert manager.get(second["id"], 1)["status"] == "timed_out"
    with factory() as db:
        record = db.get(ModelJobRecord, second["id"])
        record.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()
    assert manager.get(second["id"], 1) is None


def test_completed_result_and_cache_are_owner_isolated(tmp_path):
    factory = _factory(tmp_path)
    manager = ModelJobManager(factory, start_executor=False)
    job_id = _submit(manager)["id"]
    with factory() as db:
        assert manager._claim(db, job_id, "worker", datetime.now(UTC)) is not None
    result = {"nested": {"rows": [1, 2, 3]}, "version": 1}
    assert manager._publish(job_id, "worker", "completed", result)
    assert manager.get(job_id, 1)["result"] == result
    assert manager.get(job_id, 2) is None
    cached = _submit(manager)
    assert cached["id"] == job_id and cached["cache_hit"] is True
    assert _submit(manager, owner=2)["id"] != job_id
