import os
from functools import lru_cache

from dotenv import load_dotenv, find_dotenv
from pydantic import BaseModel

load_dotenv(find_dotenv())


def _split_csv(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def _get_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _get_positive_int(name: str, default: int) -> int:
    value = os.getenv(name)
    if value is None:
        return default
    parsed = int(value)
    if parsed < 1:
        raise ValueError(f"{name} must be a positive integer")
    return parsed


class Settings(BaseModel):
    project_name: str = "zTrading API"

    database_url_override: str | None = os.getenv("DATABASE_URL")
    db_user: str = os.getenv("DB_USER", "ztrading")
    db_password: str = os.getenv("DB_PASSWORD", "ztrading")
    db_host: str = os.getenv("DB_HOST", "localhost")
    db_port: str = os.getenv("DB_PORT", "5432")
    db_name: str = os.getenv("DB_NAME", "ztrading")
    cors_origins: list[str] = _split_csv(
        os.getenv(
            "CORS_ORIGINS",
            "http://localhost:3000,http://127.0.0.1:3000",
        )
    )
    cookie_secure: bool = _get_bool("COOKIE_SECURE", False)
    cookie_samesite: str = os.getenv("COOKIE_SAMESITE", "lax")
    enable_test_db_endpoint: bool = _get_bool("ENABLE_TEST_DB_ENDPOINT", False)
    # Server-managed authorization for the shared OHLC write paths. Keep the
    # raw values so malformed configuration can fail closed at authorization
    # time instead of being partially accepted.
    ohlc_writer_user_ids: str = os.getenv("OHLC_WRITER_USER_IDS", "")
    ohlc_writer_emails: str = os.getenv("OHLC_WRITER_EMAILS", "")

    trade_import_max_body_bytes: int = _get_positive_int(
        "TRADE_IMPORT_MAX_BODY_BYTES", 8 * 1024 * 1024
    )
    ohlc_import_max_body_bytes: int = _get_positive_int(
        "OHLC_IMPORT_MAX_BODY_BYTES", 64 * 1024 * 1024
    )
    auth_login_rate_requests: int = _get_positive_int("AUTH_LOGIN_RATE_REQUESTS", 10)
    auth_login_rate_window_seconds: int = _get_positive_int(
        "AUTH_LOGIN_RATE_WINDOW_SECONDS", 60
    )
    auth_register_rate_requests: int = _get_positive_int("AUTH_REGISTER_RATE_REQUESTS", 5)
    auth_register_rate_window_seconds: int = _get_positive_int(
        "AUTH_REGISTER_RATE_WINDOW_SECONDS", 300
    )
    auth_password_rate_requests: int = _get_positive_int("AUTH_PASSWORD_RATE_REQUESTS", 5)
    auth_password_rate_window_seconds: int = _get_positive_int(
        "AUTH_PASSWORD_RATE_WINDOW_SECONDS", 300
    )
    auth_rate_limit_max_keys: int = _get_positive_int("AUTH_RATE_LIMIT_MAX_KEYS", 10_000)
    trusted_proxy_cidrs: list[str] = _split_csv(os.getenv("TRUSTED_PROXY_CIDRS", ""))

    @property
    def database_url(self) -> str:
        if self.database_url_override:
            return self.database_url_override

        return (
            f"postgresql+psycopg2://{self.db_user}:"
            f"{self.db_password}@{self.db_host}:"
            f"{self.db_port}/{self.db_name}"
        )

@lru_cache
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
