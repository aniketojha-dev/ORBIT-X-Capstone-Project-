from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    api_prefix: str = "/api/v1"
    secret_key: str = "change-me-in-production"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days

    # Database (SQLite default so the app runs with zero infrastructure)
    database_url: str = "sqlite:///./orbitx.db"

    # Satellite provider
    satellite_provider: str = "planetary_computer"
    stac_catalog_url: str = "https://planetarycomputer.microsoft.com/api/stac/v1"
    # Optional Planetary Computer subscription key. If empty, anonymous access
    # is attempted (works for public data); set it in .env for reliability.
    planetary_computer_subscription_key: str | None = None

    # Validation limits
    max_aoi_area_sqkm: float = 100.0
    max_scene_count: int = 50
    max_image_size_mb: int = 500
    max_analysis_time_seconds: int = 1800

    # Demo / offline mode
    dev_mode: bool = True
    demo_data_dir: str = "data/samples"

    # Generated analysis output images (PNGs) are written under this directory,
    # one subfolder per analysis_uid.
    analysis_output_dir: str = "data/outputs"

    cors_origins: str = "http://localhost:5173,http://localhost:5174"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
