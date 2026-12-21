from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

def _default_scripts_dir() -> Path:
    # In the repo this file is apps/runner/app/config.py, so the root is three levels up.
    # In the container it is /app/app/config.py and INCIDENT_SCRIPTS_DIR is set explicitly,
    # so fall back to /app rather than indexing past the filesystem root.
    parents = Path(__file__).resolve().parents
    repo_root = parents[3] if len(parents) > 3 else parents[1]
    return repo_root / "scripts" / "incidents"


class Settings(BaseSettings):
    app_name: str = "OpsPulse Runner"
    app_version: str = "0.1.0"
    environment: str = "local"
    service_name: str = "opspulse-runner"

    # Runs are refused unless this is explicitly turned on.
    runner_enabled: bool = False
    # Optional shared secret. When set, every non-health request must send it in X-Runner-Token.
    runner_token: str = ""

    incident_scripts_dir: Path = Field(default_factory=_default_scripts_dir)
    run_timeout_seconds: int = 300
    max_output_bytes: int = 1_000_000
    max_run_history: int = 20

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()
