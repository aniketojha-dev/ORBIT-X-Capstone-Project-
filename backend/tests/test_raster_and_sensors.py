import numpy as np
import pytest

from app.geospatial.raster import make_grid, to_scene_data
from app.satellite.sensors import SENSORS, clear_mask, reflectance_params
from app.schemas.satellite import SceneOut


def test_sentinel2_offset_depends_on_processing_baseline():
    assert reflectance_params("sentinel-2", {"s2:processing_baseline": "05.09"}) == (1e-4, -0.1)
    assert reflectance_params("sentinel-2", {"s2:processing_baseline": "03.00"}) == (1e-4, 0.0)
    assert reflectance_params("landsat", {}) == (2.75e-5, -0.2)


def test_scl_mask_removes_clouds_shadow_and_nodata():
    scl = np.array([0, 3, 4, 5, 6, 8, 9, 10, 11])
    assert clear_mask(scl, "scl").tolist() == [False, False, True, True, True, False, False, False, False]


def test_landsat_qa_bits():
    clear, cloud, shadow, fill = 0b1000000, 1 << 3, 1 << 4, 1
    assert clear_mask(np.array([clear, cloud, shadow, fill]), "landsat_qa").tolist() == [True, False, False, False]


def test_grid_follows_native_resolution_and_cap():
    g = make_grid([78.45, 17.40, 78.47, 17.42], 10.0, 1024)
    assert 200 < g.width < 230 and 210 < g.height < 230  # ~2.1 km x 2.2 km at 10 m
    assert g.pixel_area_m2() == pytest.approx(100, rel=0.1)
    big = make_grid([78.0, 17.0, 78.5, 17.5], 10.0, 512)
    assert max(big.width, big.height) == 512


def test_to_scene_data_scales_and_masks():
    sensor = SENSORS["sentinel-2"]
    scene = SceneOut(scene_id="s", platform="sentinel-2a", reflectance_scale=1e-4, reflectance_offset=-0.1)
    shape = (20, 20)
    raw = {b: np.full(shape, 2000, np.uint16) for b in ("blue", "green", "red", "nir", "swir1")}
    raw["qa"] = np.full(shape, 4, np.uint8)  # vegetation
    raw["qa"][0:5, :] = 9  # cloud
    raw["red"][15:, :] = 0  # outside footprint
    data = to_scene_data(scene, sensor, raw)
    assert data.bands["red"][10, 10] == pytest.approx(0.1)  # (2000 - 1000) / 10000
    assert not data.valid[0:6, :].any()  # cloud + 1 px dilation
    assert not data.valid[14:, :].any()
    assert data.valid[8:13, 2:18].all()
