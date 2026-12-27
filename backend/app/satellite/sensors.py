"""Sensor profiles: which STAC assets hold which band, and how to turn the
stored digital numbers into surface reflectance and a clear-sky mask.

Keeping this in one table means the pipeline works in terms of named bands
(``red``, ``nir`` ...) and never hard-codes collection-specific asset keys.
"""
from dataclasses import dataclass, field

import numpy as np

# Band names used everywhere in the pipeline.
SPECTRAL_BANDS = ("blue", "green", "red", "nir", "swir1")


@dataclass(frozen=True)
class SensorProfile:
    key: str
    collection: str
    label: str
    resolution_m: float
    band_assets: dict[str, str]
    qa_asset: str
    qa_kind: str  # "scl" (Sentinel-2 scene classification) | "landsat_qa" (QA_PIXEL bits)
    qa_nodata: int  # value written outside the scene footprint when warping the QA band
    platforms: tuple[str, ...] = field(default_factory=tuple)

    @property
    def assets(self) -> list[str]:
        return [*self.band_assets.values(), self.qa_asset]


SENSORS: dict[str, SensorProfile] = {
    "sentinel-2": SensorProfile(
        key="sentinel-2",
        collection="sentinel-2-l2a",
        label="Sentinel-2 L2A",
        resolution_m=10.0,
        band_assets={"blue": "B02", "green": "B03", "red": "B04", "nir": "B08", "swir1": "B11"},
        qa_asset="SCL",
        qa_kind="scl",
        qa_nodata=0,
    ),
    "landsat": SensorProfile(
        key="landsat",
        collection="landsat-c2-l2",
        label="Landsat 8/9 C2 L2",
        resolution_m=30.0,
        band_assets={"blue": "blue", "green": "green", "red": "red", "nir": "nir08", "swir1": "swir16"},
        qa_asset="qa_pixel",
        qa_kind="landsat_qa",
        qa_nodata=1,  # bit 0 = fill
        platforms=("landsat-8", "landsat-9"),
    ),
}


def get_sensor(source: str) -> SensorProfile:
    try:
        return SENSORS[source]
    except KeyError as exc:
        raise ValueError(f"Unsupported source '{source}'. Use one of: {', '.join(SENSORS)}") from exc


def reflectance_params(source: str, properties: dict) -> tuple[float, float]:
    """Return (scale, offset) so that reflectance = DN * scale + offset."""
    if source == "landsat":
        # Collection 2 Level-2 surface reflectance scaling.
        return 2.75e-5, -0.2
    # Sentinel-2 L2A: processing baseline 04.00+ (Jan 2022 onward) adds a
    # BOA offset of -1000 DN. Ignoring it biases every pixel by 0.1.
    baseline = properties.get("s2:processing_baseline")
    try:
        offset = -0.1 if baseline is not None and float(baseline) >= 4.0 else 0.0
    except (TypeError, ValueError):
        offset = 0.0
    return 1e-4, offset


# Sentinel-2 SCL classes treated as unusable: no data, saturated/defective,
# cloud shadow, cloud (medium / high probability), thin cirrus, snow/ice.
_SCL_INVALID = np.array([0, 1, 3, 8, 9, 10, 11])

# Landsat QA_PIXEL bits: 0 fill, 1 dilated cloud, 2 cirrus, 3 cloud,
# 4 cloud shadow, 5 snow.
_LANDSAT_INVALID_BITS = 0b111111


def clear_mask(qa: np.ndarray, qa_kind: str) -> np.ndarray:
    """Boolean mask: True where the QA band says the pixel is clear land/water."""
    if qa_kind == "scl":
        return ~np.isin(qa, _SCL_INVALID)
    if qa_kind == "landsat_qa":
        return (qa.astype(np.uint32) & _LANDSAT_INVALID_BITS) == 0
    raise ValueError(f"unknown QA kind {qa_kind}")
