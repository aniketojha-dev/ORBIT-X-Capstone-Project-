from app.satellite.base import SatelliteProvider
from app.satellite.planetary_computer import (
    PlanetaryComputerProvider,
    check_provider_config,
    provider_status,
    sign_asset_url,
)

# Factory: swap providers here without touching business logic.
_provider = PlanetaryComputerProvider()


def get_provider() -> SatelliteProvider:
    return _provider


__all__ = [
    "get_provider",
    "sign_asset_url",
    "check_provider_config",
    "provider_status",
    "SatelliteProvider",
]
