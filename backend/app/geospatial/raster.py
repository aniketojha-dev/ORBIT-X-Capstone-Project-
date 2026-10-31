"""Raster I/O: download only the AOI region from cloud-optimized assets.

Uses rasterio windowed reads so we never pull full-resolution 10k x 10k
tiles. The before/after stacks are produced at matching resolution over the
same window so they can be compared directly.
"""
import math
import tempfile
import time
import uuid
from pathlib import Path
from typing import Sequence

import numpy as np
import rasterio
from rasterio.warp import Resampling, reproject, transform_bounds

from app.core.errors import ProcessingError, SatelliteAuthError, SatelliteSourceError
from app.satellite.planetary_computer import sign_asset_url


def _band_href(scene: dict, band: str) -> str:
    assets = scene.get("assets") or {}
    href = assets.get(band) or assets.get(band.lower())
    if not href:
        raise ProcessingError(f"Band {band} not available for scene", "PROCESSING_FAILED")
    return href


def _open_band(href: str, attempts: int = 3, delay: float = 2.0):
    """Open a signed asset with retry on transient network errors.

    Auth failures are fatal immediately; network/dns errors are retried a few
    times before surfacing as SatelliteSourceError.
    """
    last = None
    for i in range(attempts):
        try:
            return rasterio.open(href)
        except Exception as exc:  # noqa: BLE001
            msg = str(exc).lower()
            if any(k in msg for k in ("invalid or expired", "403", "forbidden", "signature", "authentication", "authorization")):
                raise SatelliteAuthError(
                    "Satellite authentication failed. Check satellite provider credentials.",
                    "SATELLITE_AUTH_FAILED",
                ) from exc
            if any(k in msg for k in ("curl error", "could not resolve", "connection", "timed out", "network", "dns", "resolve host")):
                last = exc
                if i < attempts - 1:
                    time.sleep(delay)
                    continue
                raise SatelliteSourceError(
                    "Satellite service unavailable. Please check satellite provider configuration and internet connectivity.",
                    "SATELLITE_SOURCE_UNAVAILABLE",
                ) from exc
            raise ProcessingError(f"Could not open satellite band: {exc}", "PROCESSING_FAILED") from exc
    raise ProcessingError(f"Could not open satellite band: {last}", "PROCESSING_FAILED")


def _read_band_window(
    href: str,
    window_bounds: tuple[float, float, float, float],
    out_crs: str,
    out_transform,
    out_shape: tuple[int, int],
    out_dtype: str = "float32",
) -> np.ndarray:
    """Read one band, clipped to the target window, resampled to out grid."""
    signed = sign_asset_url(href)
    src = _open_band(signed)
    with src:
        # window src bounds -> source pixel window
        try:
            dst_bounds = rasterio.transform.array_bounds(*out_shape, out_transform)
        except Exception:  # noqa: BLE001
            dst_bounds = window_bounds
        src_bounds = transform_bounds(out_crs, src.crs, *dst_bounds)
        src_window = rasterio.windows.from_bounds(*src_bounds, transform=src.transform)
        src_window = src_window.intersection(rasterio.windows.Window(0, 0, src.width, src.height))
        if src_window.width <= 0 or src_window.height <= 0:
            return np.zeros(out_shape, dtype=out_dtype)

        arr = src.read(
            1,
            window=src_window,
            boundless=True,
            resampling=Resampling.bilinear,
            out_shape=out_shape,
        )
        return arr.astype(out_dtype)


def build_stacks(
    before_scene: dict,
    after_scene: dict,
    bbox: list[float],
    bands: Sequence[str] = ("B04", "B03", "B02"),
    max_pixels: int = 1500,
    out_crs: str = "EPSG:4326",
) -> dict:
    """Return before/after stacks aligned to the same grid over the AOI.

    Returns:
        {
          "before": np.ndarray [bands, H, W],
          "after": np.ndarray [bands, H, W],
          "transform": affine, "crs", "width","height", "bounds"
        }
    """
    minx, miny, maxx, maxy = bbox
    lon_span = max(maxx - minx, 1e-9)
    lat_span = max(maxy - miny, 1e-9)

    aspect = lat_span / lon_span
    # Largest dimension capped at max_pixels, other dimension scaled to keep aspect
    if lon_span >= lat_span:
        width = max(16, int(round(max_pixels)))
        height = max(16, int(round(max_pixels * aspect)))
    else:
        height = max(16, int(round(max_pixels)))
        width = max(16, int(round(max_pixels / aspect)))
    width = min(max_pixels, width)
    height = min(max_pixels, height)

    transform = rasterio.transform.from_bounds(minx, miny, maxx, maxy, width, height)

    before = np.stack(
        [_read_band_window(_band_href(before_scene, b), bbox, out_crs, transform, (height, width)) for b in bands]
    )
    after = np.stack(
        [_read_band_window(_band_href(after_scene, b), bbox, out_crs, transform, (height, width)) for b in bands]
    )

    return {
        "before": before,
        "after": after,
        "transform": transform,
        "crs": out_crs,
        "width": width,
        "height": height,
        "bounds": (minx, miny, maxx, maxy),
    }


def save_stack(stack: dict, directory: str, prefix: str) -> str:
    """Persist a stack as a multi-band GeoTIFF; returns path."""
    path = Path(directory) / f"{prefix}.tif"
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        height=stack["height"],
        width=stack["width"],
        count=stack["before"].shape[0],
        dtype="float32",
        crs=stack["crs"],
        transform=stack["transform"],
    ) as dst:
        dst.write(stack["before"])
    return str(path)
