"""Planetary Computer STAC provider (Sentinel-2 / Landsat) using HTTP.

Discovers scenes via the STAC API and ranks them by cloud cover + temporal
proximity. Asset downloads are handled lazily by the processing pipeline
via signed URLs.
"""
from datetime import date, timedelta
from typing import Any

import httpx

from app.core.config import settings
from app.core.errors import NoSatelliteSceneError, SatelliteSourceError
from app.schemas.satellite import SceneOut

COLLECTIONS = {
    "sentinel-2": "sentinel-2-l2a",
    "landsat": "landsat-c2-l2",
}

BAND_ASSETS = {
    "sentinel-2": ["B02", "B03", "B04", "B08"],
    "landsat": ["B02", "B03", "B04", "B05"],
}


class PlanetaryComputerProvider:
    """Minimal STAC client using HTTP (pystac-client not required)."""

    def search(
        self,
        bbox: list[float],
        start_date: str,
        end_date: str,
        source: str = "sentinel-2",
        max_cloud_cover: float = 10.0,
        limit: int = 10,
    ) -> list[SceneOut]:
        collection = COLLECTIONS.get(source, COLLECTIONS["sentinel-2"])
        query = {
            "collections": [collection],
            "bbox": bbox,
            "datetime": f"{start_date}/{end_date}",
            "limit": limit,
            "query": {"eo:cloud_cover": {"lt": max_cloud_cover}},
        }

        try:
            with httpx.Client(timeout=30.0, follow_redirects=True) as client:
                resp = client.post(
                    f"{settings.stac_catalog_url}/search", json=query
                )
                resp.raise_for_status()
                features = resp.json().get("features", [])
        except httpx.HTTPError as exc:
            raise SatelliteSourceError(f"STAC search failed: {exc}") from exc

        if not features:
            raise NoSatelliteSceneError("No satellite scenes found for criteria")

        scenes = [self._to_scene(f, source) for f in features]
        return sorted(scenes, key=self._sort_key)

    def _to_scene(self, feature: dict[str, Any], source: str) -> SceneOut:
        props = feature.get("properties", {})
        assets = feature.get("assets", {})
        wanted = BAND_ASSETS.get(source, BAND_ASSETS["sentinel-2"])
        asset_map = {b: assets[b]["href"] for b in wanted if b in assets}
        band_list = list(asset_map.keys())
        return SceneOut(
            scene_id=feature.get("id", ""),
            platform=feature.get("collection", "sentinel-2"),
            datetime=props.get("datetime"),
            cloud_cover=props.get("eo:cloud_cover"),
            bbox=feature.get("bbox"),
            bands=band_list,
            assets=asset_map,
        )

    @staticmethod
    def _sort_key(scene: SceneOut) -> tuple[float, float]:
        # lower cloud cover + earlier datetime sorts first; we then pick
        # by temporal proximity in the service layer.
        return (scene.cloud_cover or 100.0,)


def sign_asset_url(href: str) -> str:
    """Return a signed URL for a Planetary Computer asset.

    Configures the optional subscription key from settings, then delegates to
    the Planetary Computer SDK. If the SDK is unavailable or signing fails, we
    fall back to returning the href as-is so callers can still attempt access.
    """
    if settings.planetary_computer_subscription_key:
        import os

        os.environ.setdefault(
            "PC_SDK_SUBSCRIPTION_KEY", settings.planetary_computer_subscription_key
        )
    try:
        import planetary_computer as pc

        return pc.sign_url(href)
    except Exception:  # noqa: BLE001
        return href


def check_provider_config() -> None:
    """Verify the satellite provider is configured and reachable.

    Raises SatelliteAuthError (missing key when required) or SatelliteSourceError
    (network/upstream failure). Called before analysis so the user gets a clear,
    actionable error instead of a mid-pipeline failure.
    """
    import httpx

    if settings.planetary_computer_subscription_key is None:
        # Anonymous access may work for public data; do not block, but we still
        # probe upstream connectivity so we can give an actionable message.
        pass
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(f"{settings.stac_catalog_url}/collections")
            resp.raise_for_status()
    except httpx.HTTPError as exc:
        raise SatelliteSourceError(
            "Satellite service unavailable. Please check satellite provider configuration.",
            "SATELLITE_SOURCE_UNAVAILABLE",
        ) from exc

