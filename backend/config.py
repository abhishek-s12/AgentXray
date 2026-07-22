from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List, Optional

class Settings(BaseSettings):
    db_path: str = ".agentxray/session.db"
    storage_backend: str = "sqlite"
    database_url: Optional[str] = None
    wasted_relevance_threshold: float = 0.2
    cost_input_per_million: float = 3.00
    cost_output_per_million: float = 15.00
    default_unknown_provider_cost_per_million: float = 0.0
    cors_origins: List[str] = ["http://localhost:5173"]
    agentxray_ingest_token: str = "local-dev-token"

    # Phase 4: Waste Detector thresholds and patterns
    # These are referenced by both rules in waste_detector.py and can be overridden via env vars.
    unused_large_file_tokens_threshold: int = 2000
    large_output_tokens_threshold: int = 5000
    lockfile_patterns: List[str] = [
        "package-lock.json", "yarn.lock", "Cargo.lock", "poetry.lock",
        "pnpm-lock.yaml", "Pipfile.lock", "composer.lock", "mix.lock", "go.sum"
    ]
    doc_patterns: List[str] = ["README*", "CHANGELOG*", "docs/**", "*.md", "*.rst"]

    # Phase 6: Optimization settings
    dependency_boost_factor: float = 0.3
    compression_reduction_factor: float = 0.4

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        # Allow extra env fields but don't require them
        extra="ignore"
    )

settings = Settings()

if settings.storage_backend == "postgres" and not settings.database_url:
    import sys
    print("CRITICAL ERROR: DATABASE_URL must be specified when STORAGE_BACKEND='postgres'", file=sys.stderr)
    sys.exit(1)
