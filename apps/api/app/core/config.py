import os
from functools import lru_cache

from dotenv import load_dotenv, find_dotenv
from pydantic import BaseModel

load_dotenv(find_dotenv())

class Settings(BaseModel):
    project_name: str = "zTrading API"

    db_user: str = os.getenv("DB_USER", "ztrading")
    db_password: str = os.getenv("DB_PASSWORD", "ztrading")
    db_host: str = os.getenv("DB_HOST", "localhost")
    db_port: str = os.getenv("DB_PORT", "5432")
    db_name: str = os.getenv("DB_NAME", "ztrading")

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+psycopg2://{self.db_user}:"
            f"{self.db_password}@{self.db_host}:"
            f"{self.db_port}/{self.db_name}"
        )

@lru_cache
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
