"""Raster I/O: read only the AOI from cloud-optimised GeoTIFFs.

Every band of a scene is warped onto one shared EPSG:4326 grid with a
``WarpedVRT``, so before/after stacks line up pixel-for-pixel even when the
scenes come from different UTM zones or tiles. Only the overview level and
blocks covering the AOI are fetched.
"""
import math
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT
from scipy import ndimage

from app.core.errors import ProcessingError, SatelliteAuthError, SatelliteSourceError
from app.satellite.planetary_computer import sign_asset_url
from app.satellite.sensors import SPECTRAL_BANDS, SensorProfile, clear_mask
from app.schemas.satellite import SceneOut

_M_PER_DEG = 111_320.0

# GDAL settings for fast, robust HTTP range reads of COGs.
_GDAL_ENV = {
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif,.TIF,.tiff",
    "GDAL_HTTP_MAX_RETRY": "3",
    "GDAL_HTTP_RETRY_DELAY": "1",
    "GDAL_HTTP_TIMEOUT": "30",
    "GDAL_HTTP_MULTIPLEX": "YES",
    "GDAL_HTTP_VERSION": "2",
    "VSI_CACHE": "TRUE",
}


@dataclass(frozen=True)
class Grid:
    """Target analysis grid in EPSG:4326."""

    bounds: tuple[float, float, float, float]
    width: int
    height: int

    @property
    def transform(self):
        return from_bounds(*self.bounds, self.width, self.height)

    @property
    def shape(self) -> tuple[int, int]:
        return self.height, self.width

    def pixel_area_m2(self, lat: float | None = None) -> float:
        minx, miny, maxx, maxy = self.bounds
        lat = (miny + maxy) / 2.0 if lat is None else lat
        px_w = (maxx - minx) / self.width * _M_PER_DEG * math.cos(math.radians(lat))
        px_h = (maxy - miny) / self.height * _M_PER_DEG
        return abs(px_w * px_h)


@dataclass
class SceneData:
    scene: SceneOut
    bands: dict[str, np.ndarray]  # surface reflectance, float32
    valid: np.ndarray  # bool: inside footprint, clear sky, not saturated

    @property
    def valid_fraction(self) -> float:
        return float(self.valid.mean()) if self.valid.size else 0.0

    def stack(self, names=SPECTRAL_BANDS) -> np.ndarray:
        return np.stack([self.bands[n] for n in names])


def make_grid(bbox: list[float], resolution_m: float, max_pixels: int) -> Grid:
    """Grid close to the sensor's native resolution, capped at ``max_pixels``."""
    minx, miny, maxx, maxy = bbox
    lat = math.radians((miny + maxy) / 2.0)
    width_m = (maxx - minx) * _M_PER_DEG * math.cos(lat)
    height_m = (maxy - miny) * _M_PER_DEG
    width = max(16, math.ceil(width_m / resolution_m))
    height = max(16, math.ceil(height_m / resolution_m))
    scale = max(width, height) / max_pixels
    if scale > 1:
        width = max(16, round(width / scale))
        height = max(16, round(height / scale))
    return Grid(bounds=(minx, miny, maxx, maxy), width=width, height=height)


def _classify_open_error(exc: Exception) -> Exception:
    msg = str(exc).lower()
    if any(k in msg for k in ("403", "forbidden", "signature", "authenticat", "authoriz")):
        return SatelliteAuthError(
            "Satellite data access was denied. Check the Planetary Computer configuration.",
            "SATELLITE_AUTH_FAILED",
        )
    if any(k in msg for k in ("curl", "resolve", "connection", "timed out", "timeout", "network")):
        return SatelliteSourceError(
            "Could not download satellite imagery (network error). Please retry.",
            "SATELLITE_SOURCE_UNAVAILABLE",
        )
    return ProcessingError(f"Could not read satellite band: {exc}", "PROCESSING_FAILED")


def _read_asset(href: str, grid: Grid, resampling: Resampling, nodata: int) -> np.ndarray:
    """Warp one asset onto ``grid`` and return the raw values."""
    try:
        with rasterio.Env(**_GDAL_ENV):
            with rasterio.open(sign_asset_url(href)) as src:
                with WarpedVRT(
                    src,
                    crs="EPSG:4326",
                    transform=grid.transform,
                    width=grid.width,
                    height=grid.height,
                    resampling=resampling,
                    src_nodata=nodata,
                    nodata=nodata,
                ) as vrt:
                    return vrt.read(1)
    except (SatelliteAuthError, SatelliteSourceError, ProcessingError):
        raise
    except Exception as exc:  # noqa: BLE001
        raise _classify_open_error(exc) from exc


def read_scene(scene: SceneOut, sensor: SensorProfile, grid: Grid) -> SceneData:
    """Read all spectral bands + QA of one scene onto ``grid`` (in parallel)."""
    missing = [b for b in (*SPECTRAL_BANDS, "qa") if b not in scene.assets]
    if missing:
        raise ProcessingError(
            f"Scene {scene.scene_id} is missing assets: {', '.join(missing)}", "PROCESSING_FAILED"
        )

    jobs = {b: (scene.assets[b], Resampling.bilinear, 0) for b in SPECTRAL_BANDS}
    jobs["qa"] = (scene.assets["qa"], Resampling.nearest, sensor.qa_nodata)
    with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
        futures = {k: pool.submit(_read_asset, href, grid, rs, nd) for k, (href, rs, nd) in jobs.items()}
        raw = {k: f.result() for k, f in futures.items()}

    return to_scene_data(scene, sensor, raw)


def to_scene_data(scene: SceneOut, sensor: SensorProfile, raw: dict[str, np.ndarray]) -> SceneData:
    """Convert raw DN arrays (+ ``qa``) into reflectance and a validity mask."""
    valid = clear_mask(raw["qa"], sensor.qa_kind)
    bands = {}
    for name in SPECTRAL_BANDS:
        dn = raw[name]
        valid &= dn > 0  # 0 = outside footprint / nodata
        refl = dn.astype(np.float32) * np.float32(scene.reflectance_scale) + np.float32(
            scene.reflectance_offset
        )
        bands[name] = refl
    # Saturated / physically implausible reflectance.
    for refl in bands.values():
        valid &= (refl > -0.05) & (refl < 1.2)
    # Grow the invalid area by one pixel: cloud and shadow edges are rarely
    # caught exactly by the QA band and otherwise show up as false change.
    valid = ~ndimage.binary_dilation(~valid, iterations=1)
    return SceneData(scene=scene, bands=bands, valid=valid)
