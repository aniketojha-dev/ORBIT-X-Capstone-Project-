import numpy as np
import pytest

from app.geospatial import detect_change, ndvi, otsu_threshold, summarize
from tests.synthetic import BARE_BUILT, VEGETATION, WATER, paint, scene

KW = dict(min_magnitude=0.08, min_region_pixels=20)


def run(before, after, valid=None):
    valid = np.ones(before["red"].shape, bool) if valid is None else valid
    return detect_change(before, after, valid, **KW)


def test_noise_only_pair_reports_no_change():
    # Regression: the old max-normalised detector reported ~95% change here.
    r = run(scene(seed=1), scene(seed=2))
    assert summarize(r, 100.0)["change_pct"] == 0.0


def test_identical_scenes_report_no_change():
    s = scene()
    r = run(s, {k: v.copy() for k, v in s.items()})
    assert r.mask.sum() == 0


def test_cleared_block_is_measured_and_labelled():
    before = scene(seed=1)
    after = paint(scene(seed=2), slice(50, 100), slice(50, 100), BARE_BUILT)
    r = run(before, after)
    s = summarize(r, 100.0)
    assert s["change_pct"] == pytest.approx(2500 / 40000 * 100, abs=0.5)
    assert s["changed_area_km2"] == pytest.approx(2500 * 100 / 1e6, rel=0.05)
    assert s["dominant_class"] == "potential_built_up_change"
    assert s["vegetation_loss_pct"] > 5
    assert s["spectral"]["ndvi_delta_changed"] < -0.3


def test_vegetation_gain_has_positive_ndvi_sign():
    before = paint(scene(seed=1), slice(0, 60), slice(0, 60), BARE_BUILT)
    after = scene(seed=2)
    s = summarize(run(before, after), 100.0)
    assert s["dominant_class"] == "potential_vegetation_gain"
    assert s["vegetation_change_pct"] > 0
    assert s["spectral"]["ndvi_delta_avg"] > 0


def test_flooding_labelled_as_water_gain():
    after = paint(scene(seed=2), slice(100, 160), slice(20, 120), WATER)
    s = summarize(run(scene(seed=1), after), 100.0)
    assert s["dominant_class"] == "potential_water_gain"
    assert s["water_change_pct"] > 10


def test_masked_pixels_never_count_as_change():
    before = scene(seed=1)
    after = paint(scene(seed=2), slice(0, 100), slice(0, 200), BARE_BUILT)
    valid = np.ones(before["red"].shape, bool)
    valid[0:100, :] = False  # e.g. clouds over the changed half
    s = summarize(run(before, after, valid), 100.0)
    assert s["change_pct"] == 0.0
    assert s["valid_pct"] == pytest.approx(50.0)


def test_speckle_is_removed():
    before = scene(seed=1)
    after = {k: v.copy() for k, v in before.items()}
    rng = np.random.default_rng(3)
    ys, xs = rng.integers(0, 200, 300), rng.integers(0, 200, 300)
    for k, v in BARE_BUILT.items():
        after[k][ys, xs] = v  # isolated single pixels
    assert run(before, after).mask.sum() == 0


def test_ndvi_values():
    assert float(ndvi(np.float32(0.35), np.float32(0.04))) == pytest.approx(0.795, abs=0.01)
    assert float(ndvi(np.float32(0.0), np.float32(0.0))) == 0.0  # no division error


def test_otsu_splits_bimodal_data():
    data = np.concatenate([np.full(1000, 0.01), np.full(1000, 0.5)])
    t = otsu_threshold(data)
    assert 0.01 < t < 0.5


def test_threshold_ignores_a_few_extreme_pixels():
    # Regression (Navi Mumbai airport, 2017 -> 2024): under 1% of pixels with
    # huge values pushed the Otsu threshold to 0.70, hiding real construction.
    from app.geospatial.change_detection import change_threshold

    rng = np.random.default_rng(0)
    unchanged = rng.normal(0.07, 0.03, 9000).clip(0)
    changed = rng.normal(0.22, 0.04, 900).clip(0)
    outliers = rng.uniform(1.2, 2.1, 60)  # 0.6% of pixels
    magnitude = np.concatenate([unchanged, changed, outliers]).astype(np.float32)
    assert otsu_threshold(magnitude) > 0.3  # the old behaviour
    t = change_threshold(magnitude, np.ones(magnitude.size, bool), floor=0.08)
    assert 0.08 <= t < 0.2
    assert (changed > t).mean() > 0.9


def test_region_count_is_not_capped_by_the_outline_limit():
    # Regression: the airport result showed exactly 200 regions because only the
    # 200 largest are outlined; the true count must be reported.
    from app.geospatial.change_detection import count_regions

    mask = np.zeros((60, 60), bool)
    for i in range(5):
        mask[i * 12 : i * 12 + 4, 5:9] = True  # five separate patches
    assert count_regions(mask) == 5
