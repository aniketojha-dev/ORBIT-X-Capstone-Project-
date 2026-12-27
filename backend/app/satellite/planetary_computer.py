"""Microsoft Planetary Computer STAC provider (Sentinel-2 L2A / Landsat C2 L2).

Discovers scenes over HTTP and describes them (assets, reflectance scaling,
tile). Pixel reads happen in ``app.geospatial.raster`` through signed URLs.
"""
import os
import threading
import time
from typing import Any

import httpx

from app.core.config import settings
from app.core.errors import NoSatelliteSceneError, SatelliteSourceError
from app.satellite.sensors import get_sensor, reflectance_params
from app.schemas.satellite import SceneOut

_TIMEOUT = httpx.Timeout(30.0, connect=10.0)
_ATTEMPTS = 3
_RETRY_STATUSES = {429, 500, 502, 503, 504}


def _retry_delay(resp: httpx.Response | None, attempt: int) -> float:
    """Honour Retry-After (capped at 10 s), else back off 1 s, 2 s, ..."""
    if resp is not None:
        try:
            return min(float(resp.headers.get("Retry-After", "")), 10.0)
        except ValueError:
            pass
    return float(2 ** attempt)


class PlanetaryComputerProvider:
    def search(
        self,
        bbox: list[float],
        start_date: str,
        end_date: str,
        source: str = "sentinel-2",
        max_cloud_cover: float = 10.0,
        limit: int = 10,
    ) -> list[SceneOut]:
        """Return scenes intersecting ``bbox`` ordered by cloud cover (may be empty)."""
        sensor = get_sensor(source)
        query: dict[str, Any] = {"eo:cloud_cover": {"lt": max_cloud_cover}}
        if sensor.platforms:
            query["platform"] = {"in": list(sensor.platforms)}
        body = {
            "collections": [sensor.collection],
            "bbox": bbox,
            "datetime": f"{start_date}T00:00:00Z/{end_date}T23:59:59Z",
            "limit": limit,
            "query": query,
        }
        data = self._request("POST", f"{settings.stac_catalog_url}/search", json=body)
        scenes = [self._to_scene(f, source) for f in data.get("features", [])]
        return sorted(scenes, key=lambda s: s.cloud_cover if s.cloud_cover is not None else 100.0)

    def get_scene(self, scene_id: str, source: str = "sentinel-2") -> SceneOut:
        """Fetch one scene by id (used when the user picked a specific scene)."""
        sensor = get_sensor(source)
        url = f"{settings.stac_catalog_url}/collections/{sensor.collection}/items/{scene_id}"
        try:
            feature = self._request("GET", url)
        except SatelliteSourceError as exc:
            if "404" in str(exc.data):
                raise NoSatelliteSceneError(
                    f"Selected scene '{scene_id}' was not found in {sensor.label}"
                ) from exc
            raise
        return self._to_scene(feature, source)

    @staticmethod
    def _request(method: str, url: str, **kwargs) -> dict:
        """HTTP call to the catalogue, retrying brief outages: network errors,
        429 (rate limited) and 5xx, with backoff. Other errors fail at once."""
        last: Exception | None = None
        for attempt in range(_ATTEMPTS):
            try:
                with httpx.Client(timeout=_TIMEOUT, follow_redirects=True) as client:
                    resp = client.request(method, url, **kwargs)
                if resp.status_code in _RETRY_STATUSES and attempt < _ATTEMPTS - 1:
                    time.sleep(_retry_delay(resp, attempt))
                    continue
                resp.raise_for_status()
                return resp.json()
            except httpx.HTTPStatusError as exc:
                raise SatelliteSourceError(
                    f"Satellite catalogue returned HTTP {exc.response.status_code}",
                    data=str(exc.response.status_code),
                ) from exc
            except (httpx.HTTPError, ValueError) as exc:  # network error or a non-JSON body
                last = exc
                if attempt < _ATTEMPTS - 1:
                    time.sleep(_retry_delay(None, attempt))
        raise SatelliteSourceError(
            "Satellite catalogue is unreachable. Please try again shortly."
        ) from last

    @staticmethod
    def _to_scene(feature: dict[str, Any], source: str) -> SceneOut:
        sensor = get_sensor(source)
        props = feature.get("properties", {})
        assets = feature.get("assets", {})
        asset_map = {
            band: assets[key]["href"]
            for band, key in sensor.band_assets.items()
            if key in assets
        }
        if sensor.qa_asset in assets:
            asset_map["qa"] = assets[sensor.qa_asset]["href"]
        scale, offset = reflectance_params(source, props)
        if source == "landsat":
            path, row = props.get("landsat:wrs_path"), props.get("landsat:wrs_row")
            tile = f"{path}/{row}" if path and row else None
        else:
            tile = props.get("s2:mgrs_tile")
        return SceneOut(
            scene_id=feature.get("id", ""),
            platform=props.get("platform") or feature.get("collection", source),
            datetime=props.get("datetime"),
            cloud_cover=props.get("eo:cloud_cover"),
            bbox=feature.get("bbox"),
            bands=[b for b in sensor.band_assets if b in asset_map],
            tile=tile,
            assets=asset_map,
            reflectance_scale=scale,
            reflectance_offset=offset,
        )


def sign_asset_url(href: str) -> str:
    """Return a signed (SAS) URL for a Planetary Computer asset."""
    if settings.planetary_computer_subscription_key:
        os.environ.setdefault("PC_SDK_SUBSCRIPTION_KEY", settings.planetary_computer_subscription_key)
    import planetary_computer as pc

    return pc.sign_url(href)


_status_lock = threading.Lock()
_status_cache: dict[str, Any] = {"at": 0.0, "value": None}


def provider_status(force: bool = False) -> dict:
    """Connectivity status of the catalogue, cached for a short TTL so status
    banners and analysis submissions do not each hit the network."""
    now = time.monotonic()
    with _status_lock:
        cached = _status_cache["value"]
        if not force and cached and now - _status_cache["at"] < settings.provider_status_ttl_seconds:
            return cached
    reachable = True
    message = "Satellite service is available."
    try:
        with httpx.Client(timeout=httpx.Timeout(10.0)) as client:
            client.get(f"{settings.stac_catalog_url}/collections/sentinel-2-l2a").raise_for_status()
    except httpx.HTTPError:
        reachable = False
        message = "Satellite catalogue (Microsoft Planetary Computer) is unreachable right now."
    value = {
        "provider": settings.satellite_provider,
        "configured": True,
        "key_configured": bool(settings.planetary_computer_subscription_key),
        "reachable": reachable,
        "auth_failed": False,
        "ready": reachable,
        "message": message,
        "scene_search_window_days": settings.scene_search_window_days,
    }
    with _status_lock:
        _status_cache.update(at=now, value=value)
    return value


def check_provider_config() -> None:
    """Raise SatelliteSourceError if the catalogue is known to be unreachable."""
    if not provider_status()["reachable"]:
        raise SatelliteSourceError(
            "Satellite service unavailable. Please try again in a minute.",
            "SATELLITE_SOURCE_UNAVAILABLE",
        )
