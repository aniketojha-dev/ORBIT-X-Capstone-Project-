"""Change detection and spectral indices on surface-reflectance stacks.

Method (change vector analysis):

1. Per-pixel change magnitude = Euclidean norm of the reflectance difference
   across blue, green, red, NIR and SWIR-1, computed only where both scenes
   are clear.
2. Threshold = max(absolute floor, Otsu split of the magnitude histogram).
   The absolute floor (in reflectance units) means sensor noise and small
   atmospheric differences never count as change. The old implementation
   normalised by the image maximum, so *any* pair of images showed change.
3. Morphological opening + a minimum region area remove speckle.
4. Each connected region is classified from its mean NDVI / NDWI / NDBI
   deltas into vegetation loss/gain, water gain/loss or built-up change.

All functions are pure numpy and unit-testable offline.
"""
from dataclasses import dataclass, field
from typing import Any

import numpy as np
from scipy import ndimage

from app.satellite.sensors import SPECTRAL_BANDS

# Index-delta thresholds used to label changed pixels / regions.
NDVI_DELTA = 0.10
NDWI_DELTA = 0.10
NDBI_DELTA = 0.05

CLASSES = (
    "potential_vegetation_loss",
    "potential_vegetation_gain",
    "potential_built_up_change",
    "potential_water_gain",
    "potential_water_loss",
    "unclassified_change",
)


def safe_divide(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    with np.errstate(divide="ignore", invalid="ignore"):
        out = np.where(np.abs(b) < 1e-6, 0.0, a / np.where(np.abs(b) < 1e-6, 1.0, b))
    return out.astype(np.float32)


def ndvi(nir: np.ndarray, red: np.ndarray) -> np.ndarray:
    return safe_divide(nir - red, nir + red)


def ndwi(green: np.ndarray, nir: np.ndarray) -> np.ndarray:
    """McFeeters NDWI: open water > 0."""
    return safe_divide(green - nir, green + nir)


def ndbi(swir1: np.ndarray, nir: np.ndarray) -> np.ndarray:
    return safe_divide(swir1 - nir, swir1 + nir)


def indices(bands: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    return {
        "ndvi": ndvi(bands["nir"], bands["red"]),
        "ndwi": ndwi(bands["green"], bands["nir"]),
        "ndbi": ndbi(bands["swir1"], bands["nir"]),
    }


def change_magnitude(before: np.ndarray, after: np.ndarray) -> np.ndarray:
    """Change-vector magnitude in reflectance units, stacks shaped [C, H, W]."""
    return np.sqrt(np.sum((after - before) ** 2, axis=0)).astype(np.float32)


def otsu_threshold(values: np.ndarray, bins: int = 256) -> float:
    """Otsu's threshold for a 1-D sample (0.0 if degenerate)."""
    values = values[np.isfinite(values)]
    if values.size < 2 or float(values.max() - values.min()) < 1e-9:
        return 0.0
    hist, edges = np.histogram(values, bins=bins)
    centers = (edges[:-1] + edges[1:]) / 2
    w0 = np.cumsum(hist)
    w1 = w0[-1] - w0
    m0 = np.cumsum(hist * centers)
    mean0 = np.divide(m0, w0, out=np.zeros_like(m0, dtype=float), where=w0 > 0)
    mean1 = np.divide(m0[-1] - m0, w1, out=np.zeros_like(m0, dtype=float), where=w1 > 0)
    between = w0 * w1 * (mean0 - mean1) ** 2
    return float(centers[int(np.argmax(between))])


# Percentile above which change values are capped when picking the threshold.
OUTLIER_PERCENTILE = 99.0


def change_threshold(magnitude: np.ndarray, valid: np.ndarray, floor: float) -> float:
    """Otsu threshold on the change magnitudes, never below ``floor``.

    A few extreme pixels (sun glint, saturated or edge pixels) can stretch the
    histogram so far that Otsu separates them from everything else, and real
    change, even a whole new airport, falls below the threshold. Capping the
    top 1% of values first keeps the split between changed and unchanged land.
    """
    sample = magnitude[valid]
    if sample.size == 0:
        return floor
    cap = float(np.percentile(sample, OUTLIER_PERCENTILE))
    return max(floor, otsu_threshold(np.minimum(sample, cap)))


def clean_mask(mask: np.ndarray, valid: np.ndarray, min_pixels: int) -> np.ndarray:
    """Remove speckle: opening with a 3x3 element, then drop small regions."""
    mask = ndimage.binary_opening(mask & valid, structure=np.ones((3, 3), bool))
    labels, n = ndimage.label(mask, structure=np.ones((3, 3), bool))
    if n == 0:
        return mask
    sizes = ndimage.sum(mask, labels, index=np.arange(1, n + 1))
    keep = np.zeros(n + 1, bool)
    keep[1:] = sizes >= min_pixels
    return keep[labels]


def classify_pixels(d_ndvi, d_ndwi, d_ndbi, before_ndwi, after_ndwi) -> np.ndarray:
    """Per-pixel class index into CLASSES (priority: water > built-up > vegetation)."""
    cls = np.full(d_ndvi.shape, CLASSES.index("unclassified_change"), dtype=np.uint8)
    veg_gain = d_ndvi > NDVI_DELTA
    veg_loss = d_ndvi < -NDVI_DELTA
    cls[veg_gain] = CLASSES.index("potential_vegetation_gain")
    cls[veg_loss] = CLASSES.index("potential_vegetation_loss")
    builtup = (d_ndbi > NDBI_DELTA) & (d_ndvi < 0) & (after_ndwi <= 0)
    cls[builtup] = CLASSES.index("potential_built_up_change")
    cls[(d_ndwi > NDWI_DELTA) & (after_ndwi > 0)] = CLASSES.index("potential_water_gain")
    cls[(d_ndwi < -NDWI_DELTA) & (before_ndwi > 0)] = CLASSES.index("potential_water_loss")
    return cls


@dataclass
class ChangeResult:
    magnitude: np.ndarray
    threshold: float
    mask: np.ndarray  # cleaned change mask (bool)
    valid: np.ndarray  # jointly clear pixels (bool)
    classes: np.ndarray  # per-pixel class index (only meaningful where mask)
    severity: np.ndarray  # 0..1 per pixel
    deltas: dict[str, np.ndarray]
    before_idx: dict[str, np.ndarray]
    after_idx: dict[str, np.ndarray]
    stats: dict[str, Any] = field(default_factory=dict)


def detect_change(
    before: dict[str, np.ndarray],
    after: dict[str, np.ndarray],
    valid: np.ndarray,
    *,
    min_magnitude: float,
    min_region_pixels: int,
) -> ChangeResult:
    """Run change detection on reflectance band dicts over the ``valid`` mask."""
    b_stack = np.stack([before[n] for n in SPECTRAL_BANDS])
    a_stack = np.stack([after[n] for n in SPECTRAL_BANDS])
    magnitude = change_magnitude(b_stack, a_stack)
    magnitude[~valid] = 0.0

    threshold = change_threshold(magnitude, valid, min_magnitude)
    raw_mask = (magnitude > threshold) & valid
    mask = clean_mask(raw_mask, valid, min_region_pixels)

    b_idx, a_idx = indices(before), indices(after)
    deltas = {k: (a_idx[k] - b_idx[k]).astype(np.float32) for k in b_idx}
    classes = classify_pixels(
        deltas["ndvi"], deltas["ndwi"], deltas["ndbi"], b_idx["ndwi"], a_idx["ndwi"]
    )
    severity = np.clip(magnitude / (3.0 * threshold), 0.0, 1.0).astype(np.float32)

    return ChangeResult(
        magnitude=magnitude,
        threshold=threshold,
        mask=mask,
        valid=valid,
        classes=classes,
        severity=severity,
        deltas=deltas,
        before_idx=b_idx,
        after_idx=a_idx,
    )


def summarize(result: ChangeResult, pixel_area_m2: float) -> dict[str, Any]:
    """Area-based summary numbers (percentages are of the clear AOI area)."""
    valid_n = int(result.valid.sum())
    changed_n = int(result.mask.sum())
    total_n = int(result.valid.size)
    pct = lambda n: round(100.0 * n / valid_n, 2) if valid_n else 0.0  # noqa: E731

    class_px = {c: int(((result.classes == i) & result.mask).sum()) for i, c in enumerate(CLASSES)}
    veg_gain = int((result.valid & (result.deltas["ndvi"] > NDVI_DELTA) & result.mask).sum())
    veg_loss = int((result.valid & (result.deltas["ndvi"] < -NDVI_DELTA) & result.mask).sum())

    def mean_over(arr, m):
        return round(float(arr[m].mean()), 4) if m.any() else 0.0

    dominant = max(class_px, key=class_px.get) if changed_n else "no_significant_change"
    return {
        "change_pct": pct(changed_n),
        "changed_area_km2": round(changed_n * pixel_area_m2 / 1e6, 4),
        "valid_pct": round(100.0 * valid_n / total_n, 2) if total_n else 0.0,
        "overall_score": round(float(result.severity[result.mask].sum() / valid_n), 3) if valid_n else 0.0,
        "vegetation_gain_pct": pct(veg_gain),
        "vegetation_loss_pct": pct(veg_loss),
        "vegetation_change_pct": round(pct(veg_gain) - pct(veg_loss), 2),
        "builtup_pct": pct(class_px["potential_built_up_change"]),
        "water_change_pct": pct(class_px["potential_water_gain"] + class_px["potential_water_loss"]),
        "class_pct": {c: pct(n) for c, n in class_px.items()},
        "dominant_class": dominant,
        "threshold": round(result.threshold, 4),
        "spectral": {
            "ndvi_delta_avg": mean_over(result.deltas["ndvi"], result.valid),
            "ndwi_delta_avg": mean_over(result.deltas["ndwi"], result.valid),
            "ndbi_delta_avg": mean_over(result.deltas["ndbi"], result.valid),
            "ndvi_delta_changed": mean_over(result.deltas["ndvi"], result.mask),
            "ndwi_delta_changed": mean_over(result.deltas["ndwi"], result.mask),
            "ndbi_delta_changed": mean_over(result.deltas["ndbi"], result.mask),
            "ndvi_before_avg": mean_over(result.before_idx["ndvi"], result.valid),
            "ndvi_after_avg": mean_over(result.after_idx["ndvi"], result.valid),
        },
    }


def count_regions(mask: np.ndarray) -> int:
    """Number of separate changed patches (8-connected), as extract_regions sees them."""
    return int(ndimage.label(mask, structure=np.ones((3, 3), bool))[1])


def extract_regions(result: ChangeResult, transform, pixel_area_fn, max_regions: int) -> list[dict]:
    """Connected change regions as GeoJSON polygons (real outlines, not boxes)."""
    from rasterio.features import shapes
    from shapely.geometry import mapping, shape
    from shapely.ops import unary_union

    labels, n = ndimage.label(result.mask, structure=np.ones((3, 3), bool))
    if n == 0:
        return []
    idx = np.arange(1, n + 1)
    sizes = ndimage.sum(result.mask, labels, idx).astype(int)
    order = idx[np.argsort(-sizes)][:max_regions]
    keep = set(int(i) for i in order)

    polys: dict[int, list] = {}
    for geom, value in shapes(labels.astype(np.int32), mask=result.mask, transform=transform):
        v = int(value)
        if v in keep:
            polys.setdefault(v, []).append(shape(geom))

    px_deg = abs(transform.a)
    regions = []
    for rank, label_id in enumerate(order, start=1):
        label_id = int(label_id)
        m = labels == label_id
        geom = unary_union(polys.get(label_id, [])).simplify(px_deg * 0.5, preserve_topology=True)
        if geom.is_empty:
            continue
        minx, miny, maxx, maxy = geom.bounds
        area_m2 = int(m.sum()) * pixel_area_fn((miny + maxy) / 2.0)
        cls_counts = np.bincount(result.classes[m], minlength=len(CLASSES))
        regions.append(
            {
                "region_id": f"CR-{rank:03d}",
                "area_m2": round(area_m2, 1),
                "change_score": round(float(np.clip(result.severity[m].mean(), 0.0, 1.0)), 3),
                "classification": CLASSES[int(np.argmax(cls_counts))],
                "geometry": mapping(geom),
                "bbox": [minx, miny, maxx, maxy],
                "ndvi_delta": round(float(result.deltas["ndvi"][m].mean()), 4),
            }
        )
    return regions
