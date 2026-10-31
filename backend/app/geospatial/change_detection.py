"""Classical change detection and spectral indices.

Operates on aligned before/after band stacks [3, H, W] using bands
(B04=Red, B03=Green, B02=Blue). Extension to NIR/SWIR for NDVI/NDBI is
additive.

All functions are pure numpy and unit-testable offline.
"""
from typing import Any

import numpy as np


def safe_divide(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    denom = np.where(np.abs(b) < 1e-8, 1e-8, b)
    return a / denom


def ndvi(nir: np.ndarray, red: np.ndarray) -> np.ndarray:
    return safe_divide((nir - red), (nir + red))


def ndwi(green: np.ndarray, nir: np.ndarray) -> np.ndarray:
    return safe_divide((green - nir), (green + nir))


def spectral_difference(before: np.ndarray, after: np.ndarray) -> np.ndarray:
    """Euclidean difference across channels, normalized 0..1."""
    diff = np.sqrt(np.sum((after - before) ** 2, axis=0))
    diff = diff / (np.max(diff) + 1e-8)
    return diff


def threshold_change(diff: np.ndarray, threshold: float = 0.12) -> np.ndarray:
    return (diff > threshold).astype(np.uint8)


def get_changed_regions(
    mask: np.ndarray,
    min_pixels: int = 25,
    connectivity: int = 2,
) -> list[dict[str, Any]]:
    """Connected components of the change mask -> region list.

    Returns list of {index, mask_slice, pixel_count, bbox(px)}.
    """
    from skimage.measure import label

    labelled = label(mask, connectivity=connectivity)
    regions = []
    props = None
    try:
        from skimage.measure import regionprops

        props = regionprops(labelled)
    except Exception:  # noqa: BLE001
        props = None

    for prop in (props or []):
        if prop.area < min_pixels:
            continue
        regions.append(
            {
                "label": int(prop.label),
                "area_pixels": int(prop.area),
                "bbox_px": [int(v) for v in prop.bbox],  # (minr, minc, maxr, maxc)
            }
        )
    # sort by area descending
    regions.sort(key=lambda r: r["area_pixels"], reverse=True)
    return regions
