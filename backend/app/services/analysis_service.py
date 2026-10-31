"""Analysis orchestration — the golden-path worker.

Runs the full pipeline for one analysis and persists results to the DB.
Runs in a background worker thread, NOT inside an HTTP request. Progress
is reported through a callback.
"""
import datetime as dt
import logging
import math
import time
from datetime import date
from pathlib import Path
from typing import Callable

import numpy as np

from app.core.config import settings
from app.core.errors import AppError, NoSatelliteSceneError
from app.geospatial import (
    bbox_from_geojson,
    build_stacks,
    get_changed_regions,
    spectral_difference,
    threshold_change,
)
from app.geospatial.render import render_outputs
from app.repositories.analysis_repo import AnalysisRepository
from app.satellite import get_provider
from app.schemas.satellite import SceneOut
from app.services.explanation_service import (
    build_explanation,
    build_report,
    classify_change,
)

log = logging.getLogger("orbitx.analysis")
ProgressCb = Callable[[int], None]

MODEL_INFO = [{"name": "classical-change-detection", "version": "0.1.0", "threshold": 0.12}]


def _pick_scenes(provider, bbox, before_date, after_date, source, cloud):
    before_target = date.fromisoformat(before_date)
    after_target = date.fromisoformat(after_date)

    def window(target: date, days: int = 90):
        return (
            (target - dt.timedelta(days=days)).isoformat(),
            (target + dt.timedelta(days=days)).isoformat(),
        )

    def nearest(scene: SceneOut, target: date):
        d = date.fromisoformat(scene.datetime[:10]) if scene.datetime else target
        return abs((d - target).days) + (scene.cloud_cover or 100.0) / 5.0

    lo, hi = window(before_target)
    before_cands = provider.search(bbox, lo, hi, source, cloud, limit=30)
    lo, hi = window(after_target)
    after_cands = provider.search(bbox, lo, hi, source, cloud, limit=30)

    before = min(before_cands, key=lambda s: nearest(s, before_target)) if before_cands else None
    after = min(after_cands, key=lambda s: nearest(s, after_target)) if after_cands else None

    if not before or not after:
        raise NoSatelliteSceneError("Could not find suitable before/after scenes within criteria")
    return before, after


def _pixel_area_m2(transform, lat_deg: float) -> float:
    """Ground area (m^2) of one pixel for a degree-based (EPSG:4326) transform.

    ``transform.a``/``.e`` are pixel sizes in *degrees* here (the raster grid is
    built in EPSG:4326), so convert to metres using the local latitude. Treating
    them as metres previously produced ~1e-8 m^2 pixels and every region area
    rounded down to 0.
    """
    m_per_deg_lat = 111_320.0
    m_per_deg_lon = 111_320.0 * math.cos(math.radians(lat_deg))
    return abs(transform.a) * m_per_deg_lon * abs(transform.e) * m_per_deg_lat


def _regions_geojson(mask, transform, diff=None):
    """Convert the binary change mask into geographic rectangle regions.

    MVP: each connected component becomes its bounding-box rectangle in
    EPSG:4326. Returns list of region dicts with geometry/bbox/area/score.
    """
    regions = get_changed_regions(mask, min_pixels=20)
    out = []
    for idx, r in enumerate(regions):
        minr, minc, maxr, maxc = r["bbox_px"]
        xmin = transform.c + transform.a * minc
        ymax = transform.f + transform.e * minr
        xmax = transform.c + transform.a * maxc
        ymin = transform.f + transform.e * maxr
        lat_center = (ymin + ymax) / 2.0
        pixel_area = _pixel_area_m2(transform, lat_center)
        area_m2 = r["area_pixels"] * pixel_area

        # Severity = mean normalised change magnitude inside this component, so
        # regions get distinct scores instead of all saturating at 0.95.
        if diff is not None:
            window = diff[minr:maxr, minc:maxc]
            comp = mask[minr:maxr, minc:maxc] > 0
            score = float(window[comp].mean()) if comp.any() else 0.0
        else:
            score = 0.5 + r["area_pixels"] / max(1, mask.size) * 20.0
        score = round(min(0.99, max(0.05, score)), 3)

        geometry = {
            "type": "Polygon",
            "coordinates": [
                [[xmin, ymin], [xmax, ymin], [xmax, ymax], [xmin, ymax], [xmin, ymin]]
            ],
        }
        out.append(
            {
                "region_id": f"CR-{idx + 1:03d}",
                "area_m2": round(area_m2, 2),
                "change_score": score,
                "geometry": geometry,
                "bbox": [xmin, ymin, xmax, ymax],
            }
        )
    return out


def _analysis_output_dir(analysis_uid: str) -> Path:
    """Absolute directory where an analysis's output images are stored."""
    return (Path(settings.analysis_output_dir) / analysis_uid).resolve()


def run_analysis(db, analysis, progress: ProgressCb) -> None:
    start = time.time()
    try:
        progress(10)
        AnalysisRepository.update_status(db, analysis, status="DOWNLOADING", progress=10)

        area = analysis.area
        bbox = bbox_from_geojson(area.geojson)
        provider = get_provider()

        before, after = _pick_scenes(
            provider, bbox, analysis.before_date, analysis.after_date,
            analysis.source, analysis.max_cloud_cover,
        )
        AnalysisRepository.set_scenes(db, analysis, before.scene_id, after.scene_id)

        progress(35)
        AnalysisRepository.update_status(db, analysis, status="PREPROCESSING", progress=35)
        stacks = build_stacks(
            before_scene=before.model_dump(),
            after_scene=after.model_dump(),
            bbox=bbox,
            bands=("B04", "B03", "B02"),
            max_pixels=512,
        )
        before_img = stacks["before"]
        after_img = stacks["after"]
        transform = stacks["transform"]

        progress(55)
        AnalysisRepository.update_status(db, analysis, status="CHANGE_DETECTION", progress=55)
        diff = spectral_difference(before_img, after_img)
        mask = threshold_change(diff, threshold=0.12)
        change_pct = float((mask > 0).sum() / mask.size * 100.0)

        # Spectral/vegetation proxy using available channels
        veg_before = float(np.mean(before_img[0]))
        veg_after = float(np.mean(after_img[0]))
        vegetation_change_pct = float(
            (veg_after - veg_before) / (max(abs(veg_before), 1e-8)) * 100.0
        )
        # mean absolute change in the difference map
        ndvi_delta_avg = float(np.mean(diff))

        progress(70)
        AnalysisRepository.update_status(db, analysis, status="SPECTRAL_ANALYSIS", progress=70)
        regions = _regions_geojson(mask, transform, diff)

        builtup_pct = min(100.0, round(len(regions) * 2.0, 2))
        water_change_pct = 0.0
        classification = classify_change(
            vegetation_change_pct / 100.0, water_change_pct / 100.0, builtup_pct / 100.0
        )

        change_summary = {
            "overall_score": round(min(0.95, 0.5 + change_pct / 100.0), 3),
            "change_pct": round(change_pct, 2),
            "vegetation_change_pct": round(vegetation_change_pct, 2),
            "builtup_pct": builtup_pct,
            "water_change_pct": water_change_pct,
            "region_count": len(regions),
        }
        spectral = {"ndvi_delta_avg": round(ndvi_delta_avg, 4), "ndwi_delta_avg": 0.0, "ndbi_delta_avg": 0.0}
        cloud = {"before": before.cloud_cover, "after": after.cloud_cover}
        dates = {"before": before.datetime or analysis.before_date, "after": after.datetime or analysis.after_date}

        explanation = build_explanation(
            change_pct=change_pct,
            vegetation_change_pct=vegetation_change_pct,
            builtup_pct=builtup_pct,
            water_change_pct=water_change_pct,
            classification=classification,
            region_count=len(regions),
            cloud=cloud,
            dates=dates,
        )

        progress(85)
        AnalysisRepository.update_status(db, analysis, status="RENDERING", progress=85)
        try:
            render_outputs(
                before_stack=before_img,
                after_stack=after_img,
                mask=mask,
                output_dir=_analysis_output_dir(analysis.analysis_uid),
            )
        except Exception:  # noqa: BLE001
            # Image rendering is non-essential; a failure should not fail the
            # whole analysis (text/numeric results still stand on their own).
            log.exception("output image rendering failed for %s", analysis.analysis_uid)

        progress(90)
        AnalysisRepository.update_status(db, analysis, status="REPORT_GENERATION", progress=90)
        report_md = build_report(
            analysis_uid=analysis.analysis_uid,
            aoi_name=area.name,
            area_sqkm=area.area_sqkm,
            dates=dates,
            cloud=cloud,
            change_summary=change_summary,
            spectral=spectral,
            detections=[],
            regions=regions,
            explanation=explanation,
            models=MODEL_INFO,
        )

        AnalysisRepository.set_results(
            db, analysis,
            change_summary=change_summary,
            spectral=spectral,
            explanation=explanation,
            report_markdown=report_md,
            models=MODEL_INFO,
        )
        AnalysisRepository.add_regions(db, analysis, regions)

        analysis.duration_ms = int((time.time() - start) * 1000)
        AnalysisRepository.update_status(db, analysis, status="COMPLETED", progress=100)
        progress(100)

    except AppError as exc:
        AnalysisRepository.update_status(
            db, analysis, status="FAILED", error_code=exc.code, error_message=exc.message
        )
        raise
    except Exception as exc:  # noqa: BLE001
        log.exception("analysis failed")
        AnalysisRepository.update_status(
            db, analysis, status="FAILED", error_code="PROCESSING_FAILED", error_message=str(exc)
        )
        raise
