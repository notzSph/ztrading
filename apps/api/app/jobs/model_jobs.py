"""Durable, owner-scoped model jobs backed by the application database.

The database is the source of truth. Local threads only launch killable child
processes after an atomic lease claim; terminal publication is conditional on the
same live lease and cancellation state.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
import hashlib
from importlib.metadata import PackageNotFoundError, version
import json
import multiprocessing as mp
from queue import Empty
import threading
import time
from typing import Any, Callable
from uuid import uuid4

import pandas as pd
from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.db import SessionLocal
from app.models.model_job import ModelJobAdmissionLock, ModelJobRecord

MAX_ACTIVE_JOBS = 8
MAX_ACTIVE_JOBS_PER_OWNER = 3
MAX_WORKERS = 2
JOB_TIMEOUT_SECONDS = 90
JOB_TTL_SECONDS = 3600
LEASE_SECONDS = JOB_TIMEOUT_SECONDS + 30
MAX_JOBS = 64
MAX_RESULT_BYTES = 4_000_000
MAX_RECOVERY_ATTEMPTS = 2
CACHE_VERSION = 8
# Version 2 persists compatibility with the versioned chart_payload result contract.
JOB_SCHEMA_VERSION = 2
TERMINAL = {"completed", "error", "no_data", "dependency_unavailable", "cancelled", "timed_out"}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)


def _iso(value: datetime | None) -> str | None:
    aware = _aware(value)
    return aware.isoformat() if aware is not None else None


def _library_versions() -> dict[str, str]:
    result = {}
    for package in ("numpy", "pandas", "scipy", "scikit-learn", "hmmlearn", "statsmodels", "exchange-calendars"):
        try:
            result[package] = version(package)
        except PackageNotFoundError:
            result[package] = "missing"
    return result


def data_fingerprint(frame: pd.DataFrame) -> str:
    columns = [column for column in ("Open", "High", "Low", "Close", "Volume", "VolDeltaOpen", "VolDeltaHigh", "VolDeltaLow", "VolDeltaClose", "OpenInterest") if column in frame]
    header = json.dumps([(name, str(frame[name].dtype)) for name in columns], separators=(",", ":")).encode()
    hashed = pd.util.hash_pandas_object(frame.loc[:, columns], index=True).to_numpy().tobytes()
    return hashlib.sha256(header + hashed).hexdigest()


def _canonical_config(model: str, config: dict[str, Any]) -> dict[str, Any]:
    from app.schemas.statistical_model import AR_MODELS, HmmConfig, OutcomeProbabilityConfig
    if model == "hmm":
        return HmmConfig.model_validate(config).model_dump(mode="json")
    if model == "outcome_probability":
        return OutcomeProbabilityConfig.model_validate(config).model_dump(mode="json")
    if model in AR_MODELS:
        from app.libs.statistical_models import _normalized_ar_config
        return _normalized_ar_config(model, config)
    raise ValueError("unsupported model")


def cache_key(*, owner_id: int, model: str, frame: pd.DataFrame, timeframe: str, as_of: datetime, config: dict[str, Any], market_calendar: str = "unknown") -> tuple[str, dict[str, Any]]:
    from app.libs.statistical_models import FEATURE_VERSION, MODEL_ALGORITHM_VERSION
    normalized_config = _canonical_config(model, config)
    manifest = {
        "cache_version": CACHE_VERSION,
        "schema_version": JOB_SCHEMA_VERSION,
        "owner_id": owner_id,
        "model": model,
        "data_fingerprint": data_fingerprint(frame),
        "as_of": as_of.astimezone(timezone.utc).isoformat(),
        "timeframe": timeframe,
        "market_calendar": market_calendar,
        "config": normalized_config,
        "algorithm_version": MODEL_ALGORITHM_VERSION,
        "feature_version": FEATURE_VERSION,
        "library_versions": _library_versions(),
        "seed": normalized_config.get("seeds") if model == "hmm" else normalized_config.get("seed"),
    }
    encoded = json.dumps(manifest, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
    return hashlib.sha256(encoded).hexdigest(), manifest


def _child_run(output: Any, model: str, payload: dict[str, Any], timeframe: str, as_of: datetime, market_calendar: str, config: dict[str, Any]) -> None:
    try:
        from app.libs.statistical_models import run_model
        frame = pd.DataFrame(payload["data"], columns=payload["columns"], index=pd.DatetimeIndex(payload["index"]))
        output.put(("ok", run_model(model, frame, timeframe=timeframe, as_of=as_of, market_calendar=market_calendar, config=config)))
    except RuntimeError as exc:
        text = str(exc)
        output.put(("dependency_unavailable" if text.startswith("dependency_unavailable:") else "error", text.split(":", 1)[-1]))
    except ValueError as exc:
        text = str(exc)
        markers = ("sample", "observations", "bars are available", "held-out sample", "unavailable", "single class", "too few rows", "uninterrupted")
        output.put(("no_data" if any(marker in text.lower() for marker in markers) else "error", text))
    except Exception as exc:
        output.put(("error", f"{type(exc).__name__}: model fitting failed"))


@dataclass
class Job:
    """Compatibility value object for callers/tests; persistence uses ModelJobRecord."""
    id: str
    owner_id: int
    model: str
    cache_key: str
    cache_manifest: dict[str, Any]
    status: str = "queued"
    created_at: str = field(default_factory=lambda: _utc_now().isoformat())
    started_at: str | None = None
    finished_at: str | None = None
    result: dict[str, Any] | None = None
    error: str | None = None
    cache_hit: bool = False
    cancel_requested: bool = False
    process: Any = None
    slot_released: bool = False


class ModelJobManager:
    def __init__(self, session_factory: Callable[[], Session] = SessionLocal, *, start_executor: bool = True) -> None:
        self._session_factory = session_factory
        self._executor = ThreadPoolExecutor(max_workers=MAX_WORKERS, thread_name_prefix="model-job") if start_executor else None
        self._processes: dict[str, Any] = {}
        self._process_lock = threading.RLock()
        self._worker_id = uuid4().hex

    @staticmethod
    def _public(record: ModelJobRecord, *, cache_hit: bool = False) -> dict[str, Any]:
        return {
            "id": record.id,
            "model": record.model,
            "status": record.status,
            "created_at": _iso(record.created_at),
            "started_at": _iso(record.started_at),
            "finished_at": _iso(record.finished_at),
            "cache_hit": cache_hit,
            "cache": {
                "key": record.cache_key,
                "manifest": record.cache_manifest,
                "storage": "application_database_json",
                "ttl_seconds": JOB_TTL_SECONDS,
                "schema_version": record.schema_version,
            },
            "result": record.result,
            "error": record.error,
            "error_code": record.status if record.error is not None and record.status in {"error", "no_data", "dependency_unavailable", "timed_out"} else None,
        }

    def _schedule(self, job_id: str) -> bool:
        if self._executor is None:
            return False
        try:
            self._executor.submit(self._execute, job_id)
            return True
        except Exception as exc:
            now = _utc_now()
            with self._session_factory() as db:
                db.execute(update(ModelJobRecord).where(
                    ModelJobRecord.id == job_id,
                    ModelJobRecord.status == "queued",
                ).values(status="error", error=f"{type(exc).__name__}: model job could not be queued", finished_at=now))
                db.commit()
            return False

    def _prune(self, db: Session, now: datetime) -> None:
        db.execute(delete(ModelJobRecord).where(ModelJobRecord.status.in_(TERMINAL), ModelJobRecord.expires_at <= now))
        retained = db.execute(select(ModelJobRecord.id).where(ModelJobRecord.status.in_(TERMINAL)).order_by(ModelJobRecord.created_at.desc()).offset(MAX_JOBS)).scalars().all()
        if retained:
            db.execute(delete(ModelJobRecord).where(ModelJobRecord.id.in_(retained)))

    def submit(self, *, owner_id: int, model: str, frame: pd.DataFrame, timeframe: str, as_of: datetime, config: dict[str, Any], market_calendar: str = "unknown") -> dict[str, Any]:
        key, manifest = cache_key(owner_id=owner_id, model=model, frame=frame, timeframe=timeframe, as_of=as_of, config=config, market_calendar=market_calendar)
        normalized_config = manifest["config"]
        payload = {"columns": list(frame.columns), "index": [item.isoformat() for item in frame.index], "data": frame.where(pd.notna(frame), None).values.tolist()}
        now = _utc_now()
        with self._session_factory() as db:
            locked = db.execute(update(ModelJobAdmissionLock).where(ModelJobAdmissionLock.id == 1).values(touched_at=now))
            if locked.rowcount != 1:
                raise RuntimeError("model job admission lock is missing; apply the durable model-jobs migration")
            self._prune(db, now)
            existing = db.execute(select(ModelJobRecord).where(ModelJobRecord.owner_id == owner_id, ModelJobRecord.cache_key == key, ModelJobRecord.status.in_(("queued", "running"))).order_by(ModelJobRecord.created_at.desc())).scalars().first()
            if existing is not None:
                db.commit()
                return self._public(existing)
            cached = db.execute(select(ModelJobRecord).where(ModelJobRecord.owner_id == owner_id, ModelJobRecord.cache_key == key, ModelJobRecord.status == "completed", ModelJobRecord.expires_at > now).order_by(ModelJobRecord.finished_at.desc())).scalars().first()
            if cached is not None:
                db.commit()
                return self._public(cached, cache_hit=True)
            active = db.scalar(select(func.count()).select_from(ModelJobRecord).where(ModelJobRecord.status.in_(("queued", "running")))) or 0
            owner_active = db.scalar(select(func.count()).select_from(ModelJobRecord).where(ModelJobRecord.owner_id == owner_id, ModelJobRecord.status.in_(("queued", "running")))) or 0
            if active >= MAX_ACTIVE_JOBS:
                raise OverflowError("model job queue is full")
            if owner_active >= MAX_ACTIVE_JOBS_PER_OWNER:
                raise OverflowError("per-user model job queue is full")
            record = ModelJobRecord(
                id=str(uuid4()), owner_id=owner_id, model=model, status="queued", schema_version=JOB_SCHEMA_VERSION,
                cache_key=key, cache_manifest=manifest, config=normalized_config, input_payload=payload,
                timeframe=timeframe, market_calendar=market_calendar, as_of=as_of.astimezone(timezone.utc),
                created_at=now, expires_at=now + timedelta(seconds=JOB_TTL_SECONDS), attempt_count=0,
                cancel_requested=False,
            )
            db.add(record)
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
                existing = db.execute(select(ModelJobRecord).where(ModelJobRecord.owner_id == owner_id, ModelJobRecord.cache_key == key, ModelJobRecord.status.in_(("queued", "running")))).scalars().first()
                if existing is None:
                    raise
                return self._public(existing)
            response = self._public(record)
        if not self._schedule(record.id) and self._executor is not None:
            return self.get(record.id, owner_id) or response
        return response

    def _claim(self, db: Session, job_id: str, token: str, now: datetime) -> ModelJobRecord | None:
        claimable = and_(
            ModelJobRecord.id == job_id,
            ModelJobRecord.cancel_requested.is_(False),
            or_(ModelJobRecord.status == "queued", and_(ModelJobRecord.status == "running", ModelJobRecord.lease_expires_at < now)),
            ModelJobRecord.attempt_count < MAX_RECOVERY_ATTEMPTS,
        )
        claimed = db.execute(update(ModelJobRecord).where(claimable).values(
            status="running", started_at=func.coalesce(ModelJobRecord.started_at, now),
            lease_owner=token, lease_expires_at=now + timedelta(seconds=LEASE_SECONDS),
            attempt_count=ModelJobRecord.attempt_count + 1,
        ))
        if claimed.rowcount != 1:
            db.rollback()
            return None
        db.commit()
        return db.get(ModelJobRecord, job_id)

    def _execute(self, job_id: str) -> None:
        token = f"{self._worker_id}:{uuid4().hex}"
        with self._session_factory() as db:
            record = self._claim(db, job_id, token, _utc_now())
            if record is None:
                return
            model, payload, timeframe, as_of, calendar, config = record.model, record.input_payload, record.timeframe, _aware(record.as_of), record.market_calendar, record.config
        context = mp.get_context("spawn")
        output = context.Queue(maxsize=1)
        process = context.Process(target=_child_run, args=(output, model, payload, timeframe, as_of, calendar, config), daemon=True)
        try:
            with self._process_lock:
                self._processes[job_id] = process
            process.start()
        except Exception as exc:
            self._publish(job_id, token, "error", f"{type(exc).__name__}: model worker could not start")
            return
        deadline = time.monotonic() + JOB_TIMEOUT_SECONDS
        message = None
        while process.is_alive() and time.monotonic() < deadline:
            with self._session_factory() as db:
                current = db.get(ModelJobRecord, job_id)
                cancelled = current is None or current.cancel_requested or current.status == "cancelled" or current.lease_owner != token
            if cancelled:
                process.terminate(); process.join(2)
                return
            try:
                message = output.get(timeout=.2)
                break
            except Empty:
                continue
        if process.is_alive():
            process.terminate()
        process.join(2)
        with self._process_lock:
            self._processes.pop(job_id, None)
        if message is None:
            try:
                message = output.get_nowait()
            except Empty:
                message = ("timed_out", f"model fitting exceeded {JOB_TIMEOUT_SECONDS} seconds") if time.monotonic() >= deadline else ("error", "model worker exited without a result")
        status, content = message
        self._publish(job_id, token, "completed" if status == "ok" else status, content)

    def _publish(self, job_id: str, token: str, status: str, content: Any) -> bool:
        now = _utc_now()
        result = content if status == "completed" else None
        error = None if status == "completed" else str(content)
        if result is not None and len(json.dumps(result, allow_nan=False, separators=(",", ":")).encode()) > MAX_RESULT_BYTES:
            status, result, error = "error", None, f"model result exceeds {MAX_RESULT_BYTES} bytes"
        with self._session_factory() as db:
            published = db.execute(update(ModelJobRecord).where(
                ModelJobRecord.id == job_id,
                ModelJobRecord.status == "running",
                ModelJobRecord.lease_owner == token,
                ModelJobRecord.cancel_requested.is_(False),
            ).values(status=status, result=result, error=error, finished_at=now, lease_owner=None, lease_expires_at=None, expires_at=now + timedelta(seconds=JOB_TTL_SECONDS)))
            db.commit()
            return published.rowcount == 1

    def recover(self) -> int:
        now = _utc_now()
        with self._session_factory() as db:
            expired = db.execute(select(ModelJobRecord).where(ModelJobRecord.status == "running", ModelJobRecord.lease_expires_at < now)).scalars().all()
            for record in expired:
                if record.cancel_requested:
                    record.status, record.finished_at = "cancelled", now
                elif record.attempt_count >= MAX_RECOVERY_ATTEMPTS:
                    record.status, record.finished_at, record.error = "timed_out", now, "model job exhausted lease recovery attempts"
                else:
                    record.status, record.lease_owner, record.lease_expires_at = "queued", None, None
            queued = db.execute(select(ModelJobRecord.id).where(ModelJobRecord.status == "queued", ModelJobRecord.cancel_requested.is_(False)).order_by(ModelJobRecord.created_at).limit(MAX_ACTIVE_JOBS)).scalars().all()
            db.commit()
        for job_id in queued:
            self._schedule(job_id)
        return len(queued)

    def get(self, job_id: str, owner_id: int) -> dict[str, Any] | None:
        if self._executor is not None:
            self.recover()
        now = _utc_now()
        with self._session_factory() as db:
            record = db.execute(select(ModelJobRecord).where(ModelJobRecord.id == job_id, ModelJobRecord.owner_id == owner_id, ModelJobRecord.expires_at > now)).scalar_one_or_none()
            return self._public(record) if record is not None else None

    def shutdown(self) -> None:
        with self._process_lock:
            for process in self._processes.values():
                if process.is_alive():
                    process.terminate()
            self._processes.clear()
        if self._executor is not None:
            self._executor.shutdown(wait=False, cancel_futures=True)

    def cancel(self, job_id: str, owner_id: int) -> dict[str, Any] | None:
        now = _utc_now()
        with self._session_factory() as db:
            record = db.execute(select(ModelJobRecord).where(ModelJobRecord.id == job_id, ModelJobRecord.owner_id == owner_id, ModelJobRecord.expires_at > now)).scalar_one_or_none()
            if record is None:
                return None
            if record.status in {"queued", "running"}:
                record.cancel_requested = True
                record.status = "cancelled"
                record.finished_at = now
                record.result = None
                record.error = None
                record.lease_owner = None
                record.lease_expires_at = None
                db.commit()
            response = self._public(record)
        with self._process_lock:
            process = self._processes.get(job_id)
            if process is not None and process.is_alive():
                process.terminate()
        return response


model_job_manager = ModelJobManager()
