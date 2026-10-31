"""AOI validation and geospatial helpers.

Everything here is pure and testable. AOIs are polygons in EPSG:4326.
"""
import json
from typing import Any

from shapely.geometry import Polygon, shape
from shapely.ops import transform

from app.core.config import settings
from app.core.errors import AOITooLargeError, InvalidAOIError

# Approx metres per degree at equator; used only for rough area estimation.
_M_PER_DEG = 111320.0


def _to_polygon(geojson: dict[str, Any]) -> Polygon:
    t = geojson.get("type")
    if t == "Feature":
        geometry = geojson.get("geometry")
        if not geometry:
            raise InvalidAOIError("Feature missing geometry", "INVALID_AOI")
        return _to_polygon(geometry)

    if t == "Polygon":
        try:
            return shape(geojson)
        except Exception as exc:  # noqa: BLE001
            raise InvalidAOIError(f"Invalid polygon: {exc}", "INVALID_AOI") from exc

    raise InvalidAOIError(
        f"Only Polygon geometries are supported (got '{t}')", "INVALID_AOI"
    )


def validate_aoi(geojson: dict[str, Any]) -> tuple[str, float]:
    """Validate an AOI. Returns (normalized geojson string, area_sqkm).

    Raises InvalidAOIError / AOITooLargeError on invalid input.
    """
    poly = _to_polygon(geojson)

    if poly.is_empty:
        raise InvalidAOIError("AOI geometry is empty", "INVALID_AOI")

    if not poly.is_valid:
        raise InvalidAOIError("AOI polygon is not valid", "INVALID_AOI")

    coords = list(poly.exterior.coords)
    if len(coords) < 4:
        raise InvalidAOIError("Polygon must have at least 4 vertices", "INVALID_AOI")

    # Rough validation of lat/lon range
    minx, miny, maxx, maxy = poly.bounds
    if not (-180 <= minx <= 180 and -180 <= maxx <= 180):
        raise InvalidAOIError("Longitude out of range", "INVALID_AOI")
    if not (-85 <= miny <= 85 and -85 <= maxy <= 85):
        raise InvalidAOIError("Latitude out of range", "INVALID_AOI")

    area_sqkm = _polygon_area_sqkm(poly)
    if area_sqkm > settings.max_aoi_area_sqkm:
        raise AOITooLargeError(
            f"AOI too large: {area_sqkm:.2f} km² (max {settings.max_aoi_area_sqkm})",
            "AOI_TOO_LARGE",
        )

    normalized = json.dumps(poly.__geo_interface__)
    return normalized, round(area_sqkm, 4)


def bbox_from_geojson(geojson: str) -> list[float]:
    """Return [minx, miny, maxx, maxy] from a stored AOI geojson string."""
    poly = _to_polygon(json.loads(geojson))
    return list(poly.bounds)


def _polygon_area_sqkm(poly: Polygon) -> float:
    """Approximate polygon area in km² accounting for latitude."""

    def approx(lon: float, lat: float):
        # scale x by cos(lat) to approximate metric area
        import math

        avg_lat = math.radians((poly.bounds[1] + poly.bounds[3]) / 2)
        return (lon * math.cos(avg_lat) * _M_PER_DEG, lat * _M_PER_DEG)

    projected = transform(approx, poly)
    return abs(projected.area) / 1e6
