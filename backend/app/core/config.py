import logging
from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_SECRET = "change-me-in-production"

log = logging.getLogger("orbitx.config")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"  # development | test | production
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    api_prefix: str = "/api/v1"
    secret_key: str = _DEFAULT_SECRET
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24  # 1 day

    # Database (SQLite default so the app runs with zero infrastructure)
    database_url: str = "sqlite:///./orbitx.db"

    # Satellite provider
    satellite_provider: str = "planetary_computer"
    stac_catalog_url: str = "https://planetarycomputer.microsoft.com/api/stac/v1"
    # Optional Planetary Computer subscription key. If empty, anonymous access
    # is used (works for the public Sentinel-2 / Landsat collections).
    planetary_computer_subscription_key: str | None = None
    provider_status_ttl_seconds: int = 60

    # Scene selection: a +/- window (days) searched around each target date.
    # The frontend uses the same value when listing scenes for the user.
    scene_search_window_days: int = 60
    scene_candidates_per_side: int = 3

    # Validation limits
    max_aoi_area_sqkm: float = 100.0
    max_scene_count: int = 50
    max_analysis_time_seconds: int = 900

    # Change detection
    max_raster_pixels: int = 1024  # longest side of the analysis grid
    change_min_magnitude: float = 0.08  # surface-reflectance change-vector floor
    min_region_area_m2: float = 2000.0
    min_scene_valid_fraction: float = 0.6  # try another scene below this
    min_joint_valid_fraction: float = 0.25  # fail the analysis below this
    max_regions: int = 200

    # Background worker
    run_worker: bool = True
    worker_concurrency: int = 1
    worker_poll_seconds: float = 2.0
    worker_heartbeat_seconds: float = 15.0
    worker_stale_seconds: float = 90.0
    worker_max_attempts: int = 2
    max_active_analyses_per_user: int = 3

    # Rate limits (requests per window, per client)
    rate_limit_login: str = "10/60"  # 10 per 60 s per IP
    rate_limit_register: str = "10/3600"
    rate_limit_search: str = "30/60"  # per user
    rate_limit_analysis: str = "20/3600"  # per user

    # Generated analysis output images (PNGs) are written under this directory,
    # one subfolder per analysis_uid.
    analysis_output_dir: str = "data/outputs"

    # Image storage: "local" (disk), "supabase" (private Supabase Storage
    # bucket) or "auto" (Supabase when SUPABASE_URL + key are set, else local).
    # Free hosts wipe local disk on restart, so production should use Supabase.
    storage_backend: str = "auto"
    supabase_url: str | None = None
    supabase_service_key: str | None = None
    supabase_bucket: str = "analysis-outputs"

    # Public demo: "Try the demo" signs visitors into a shared account that is
    # seeded with a finished example analysis.
    demo_enabled: bool = False
    demo_email: str = "demo@orbitx.dev"
    demo_name: str = "Demo Explorer"
    demo_seed: bool = True
    rate_limit_demo: str = "30/3600"  # demo sign-ins per IP

    cors_origins: str = "http://localhost:5173,http://localhost:5174"

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def resolved_storage_backend(self) -> str:
        backend = self.storage_backend.lower()
        if backend == "auto":
            return "supabase" if (self.supabase_url and self.supabase_service_key) else "local"
        return backend

    @model_validator(mode="after")
    def _check_secret(self) -> "Settings":
        if self.storage_backend.lower() not in ("auto", "local", "supabase"):
            raise ValueError("STORAGE_BACKEND must be auto, local or supabase")
        if self.is_production:
            if self.secret_key == _DEFAULT_SECRET or len(self.secret_key) < 32:
                raise ValueError(
                    "SECRET_KEY must be set to a random value of at least 32 characters "
                    "when APP_ENV=production"
                )
            if self.resolved_storage_backend == "local":
                log.warning("Production is using local image storage; images vanish when the host restarts")
            if self.database_url.strip().startswith("sqlite") or not self.database_url.strip():
                log.warning("Production is using SQLite on local disk; accounts and analyses vanish when "
                            "the host restarts. Set DATABASE_URL to the Supabase Session pooler string.")
        elif self.secret_key == _DEFAULT_SECRET:
            log.warning("Using the default SECRET_KEY; never do this outside local development")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
