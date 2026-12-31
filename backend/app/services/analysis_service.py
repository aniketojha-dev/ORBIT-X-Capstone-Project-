"""Analysis orchestration: runs the full pipeline for one analysis.

Runs in a background worker thread, never inside an HTTP request. Each stage
persists status/progress (which also acts as a heartbeat) and checks the
analysis deadline, so a stuck job fails with ANALYSIS_TIMEOUT instead of
hanging forever.
"""
import datetime as dt
import logging
import time
from collections.abc import Callable
from datetime import date

import numpy as np

from app.core.config import settings
from app.core.errors import (
    AnalysisTimeoutError,
    AppError,
    InsufficientDataError,
    NoSatelliteSceneError,
)
from app.core.storage import get_storage
from app.geospatial import bbox_from_geojson, detect_change, extract_regions, summarize
from app.geospatial.change_detection import count_regions
from app.geospatial.raster import Grid, SceneData, make_grid, read_scene
from app.geospatial.render import render_outputs
from app.repositories.analysis_repo import AnalysisRepository, OwnershipLostError
from app.satellite import get_provider
from app.satellite.sensors import get_sensor
from app.schemas.satellite import SceneOut
from app.services.explanation_service import build_explanation, build_report

log = logging.getLogger("orbitx.analysis")

MODEL_VERSION = "1.0.0"

# Indirection so tests can replace the network-bound raster reader.
scene_reader: Callable[..., SceneData] = read_scene


def _models_info(threshold: float, floor: float) -> list[dict]:
    return [
        {
            "name": "change-vector-analysis",
            "version": MODEL_VERSION,
            "threshold": round(threshold, 4),
            "description": (
                "Surface-reflectance change vector (blue, green, red, NIR, SWIR-1) on cloud-masked "
                f"pixels; threshold = max({floor}, Otsu); 3x3 opening and minimum mapping unit "
                f"{settings.min_region_area_m2:.0f} m²."
            ),
        },
        {
            "name": "index-delta-classifier",
            "version": MODEL_VERSION,
            "description": "Labels changed regions from NDVI / NDWI / NDBI deltas.",
        },
    ]


def _scene_day(scene: SceneOut, fallback: date) -> date:
    try:
        return date.fromisoformat(scene.datetime[:10]) if scene.datetime else fallback
    except ValueError:
        return fallback


def _covers(scene: SceneOut, bbox: list[float]) -> bool:
    if not scene.bbox or len(scene.bbox) < 4:
        return False
    minx, miny, maxx, maxy = scene.bbox[:4]
    return minx <= bbox[0] and miny <= bbox[1] and maxx >= bbox[2] and maxy >= bbox[3]


def rank_candidates(
    scenes: list[SceneOut], target: date, bbox: list[float], prefer_tile: str | None = None
) -> list[SceneOut]:
    """Order scenes: full AOI coverage first, then a blend of date distance
    (days) and cloud cover (1 % cloud ~ 1 day), with a bonus for the same tile."""

    def score(s: SceneOut) -> float:
        penalty = abs((_scene_day(s, target) - target).days) + (s.cloud_cover if s.cloud_cover is not None else 50.0)
        if not _covers(s, bbox):
            penalty += 1000
        if prefer_tile and s.tile and s.tile != prefer_tile:
            penalty += 15
        return penalty

    return sorted(scenes, key=score)


def _candidates(provider, analysis, bbox, side: str, prefer_tile=None, not_after=None, not_before=None):
    picked = analysis.before_scene_id if side == "before" else analysis.after_scene_id
    if picked:
        return [provider.get_scene(picked, analysis.source)]
    target = date.fromisoformat((analysis.before_date if side == "before" else analysis.after_date)[:10])
    w = dt.timedelta(days=settings.scene_search_window_days)
    lo, hi = target - w, target + w
    if not_before:
        lo = max(lo, not_before + dt.timedelta(days=1))
    if not_after:
        hi = min(hi, not_after - dt.timedelta(days=1))
    hi = min(hi, date.today())
    if hi < lo:
        return []
    found = provider.search(
        bbox, lo.isoformat(), hi.isoformat(), analysis.source, analysis.max_cloud_cover, limit=50
    )
    return rank_candidates(found, target, bbox, prefer_tile)[: settings.scene_candidates_per_side]


def _read_best(candidates: list[SceneOut], sensor, grid: Grid, side: str, deadline: float) -> SceneData:
    """Read candidates in rank order until one has enough clear pixels."""
    if not candidates:
        raise NoSatelliteSceneError(
            f"No {side} scene found within ±{settings.scene_search_window_days} days of the {side} date "
            "under the cloud-cover limit. Widen the dates or raise the cloud limit."
        )
    best: SceneData | None = None
    for scene in candidates:
        _check_deadline(deadline)
        data = scene_reader(scene, sensor, grid)
        log.info("%s scene %s clear fraction %.2f", side, scene.scene_id, data.valid_fraction)
        if best is None or data.valid_fraction > best.valid_fraction:
            best = data
        if data.valid_fraction >= settings.min_scene_valid_fraction:
            break
    return best


def _check_deadline(deadline: float) -> None:
    if time.monotonic() > deadline:
        raise AnalysisTimeoutError(
            f"Analysis exceeded the {settings.max_analysis_time_seconds} s time limit. "
            "Try a smaller area.",
            "ANALYSIS_TIMEOUT",
        )


def run_analysis(db, analysis) -> None:
    start = time.monotonic()
    deadline = start + settings.max_analysis_time_seconds

    def stage(status: str, progress: int, label: str) -> None:
        _check_deadline(deadline)
        AnalysisRepository.update_status(db, analysis, status=status, progress=progress, stage=label)

    try:
        sensor = get_sensor(analysis.source)
        area = analysis.area
        bbox = bbox_from_geojson(area.geojson)
        provider = get_provider()
        grid = make_grid(bbox, sensor.resolution_m, settings.max_raster_pixels)

        stage("DOWNLOADING", 10, "Selecting scenes")
        before_cands = _candidates(provider, analysis, bbox, "before")
        before_data = _read_best(before_cands, sensor, grid, "before", deadline)
        before = before_data.scene
        stage("DOWNLOADING", 25, "Downloading after scene")
        after_cands = _candidates(
            provider, analysis, bbox, "after",
            prefer_tile=before.tile, not_before=_scene_day(before, date.min),
        )
        after_data = _read_best(after_cands, sensor, grid, "after", deadline)
        after = after_data.scene
        if _scene_day(after, date.max) <= _scene_day(before, date.min):
            raise InsufficientDataError(
                "The after scene must be acquired later than the before scene.", "INVALID_DATE_RANGE"
            )
        AnalysisRepository.set_scenes(db, analysis, before, after)

        stage("PREPROCESSING", 40, "Masking clouds and aligning scenes")
        valid = before_data.valid & after_data.valid
        joint = float(valid.mean())
        if joint < settings.min_joint_valid_fraction:
            raise InsufficientDataError(
                f"Only {joint * 100:.0f}% of the area is cloud-free in both scenes "
                f"(minimum {settings.min_joint_valid_fraction * 100:.0f}%). "
                "Pick clearer scenes, other dates, or a lower cloud limit.",
            )

        stage("CHANGE_DETECTION", 55, "Running change-vector analysis")
        min_pixels = max(4, int(round(settings.min_region_area_m2 / grid.pixel_area_m2())))
        result = detect_change(
            before_data.bands, after_data.bands, valid,
            min_magnitude=settings.change_min_magnitude, min_region_pixels=min_pixels,
        )

        stage("SPECTRAL_ANALYSIS", 70, "Computing spectral indices and regions")
        summary = summarize(result, grid.pixel_area_m2())
        regions = extract_regions(
            result, grid.transform, lambda lat: grid.pixel_area_m2(lat), settings.max_regions
        )
        # Every separate changed patch counts; only the largest ones get outlines.
        summary["region_count"] = count_regions(result.mask)
        summary["regions_outlined"] = len(regions)
        spectral = summary.pop("spectral")
        cloud = {"before": before.cloud_cover, "after": after.cloud_cover}
        dates = {"before": before.datetime or analysis.before_date, "after": after.datetime or analysis.after_date}
        resolution_m = max(
            sensor.resolution_m,
            (grid.bounds[3] - grid.bounds[1]) / grid.height * 111_320.0,
        )
        explanation = build_explanation(
            summary={**summary, "spectral": spectral},
            region_count=summary["region_count"], regions_outlined=len(regions), cloud=cloud, dates=dates, resolution_m=resolution_m,
        )

        stage("RENDERING", 85, "Rendering output imagery")
        images_ready = False
        try:
            pngs = render_outputs(
                before_rgb=np.stack([before_data.bands[b] for b in ("red", "green", "blue")]),
                after_rgb=np.stack([after_data.bands[b] for b in ("red", "green", "blue")]),
                mask=result.mask,
                valid=valid,
            )
            storage = get_storage()
            for name, data in pngs.items():
                storage.put(f"{analysis.analysis_uid}/{name}", data, "image/png")
            images_ready = True
        except Exception:  # noqa: BLE001
            # Imagery is supplementary; numeric results stand on their own.
            log.exception("output image rendering/upload failed for %s", analysis.analysis_uid)

        stage("REPORT_GENERATION", 92, "Writing report")
        models = _models_info(result.threshold, settings.change_min_magnitude)
        report_md = build_report(
            analysis_uid=analysis.analysis_uid,
            aoi_name=area.name,
            area_sqkm=area.area_sqkm,
            dates=dates,
            scenes={"before": before.scene_id, "after": after.scene_id},
            cloud=cloud,
            summary={**summary, "spectral": spectral},
            regions=regions,
            explanation=explanation,
            models=models,
        )

        analysis.duration_ms = int((time.monotonic() - start) * 1000)
        AnalysisRepository.complete(
            db, analysis,
            change_summary=summary,
            spectral=spectral,
            explanation=explanation,
            report_markdown=report_md,
            models=models,
            regions=regions,
            images_ready=images_ready,
        )

    except OwnershipLostError:
        # Another worker took this job over (we were paused or too slow); it
        # owns the result now, so write nothing.
        db.rollback()
        log.warning("analysis %s was taken over by another worker; dropping this run", analysis.analysis_uid)
        raise
    except AppError as exc:
        db.rollback()
        AnalysisRepository.fail(db, analysis, exc.code, exc.message)
        raise
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        log.exception("analysis %s failed unexpectedly", analysis.analysis_uid)
        AnalysisRepository.fail(
            db, analysis, "PROCESSING_FAILED",
            "An unexpected processing error occurred. Please retry; if it persists, report the analysis ID.",
        )
        raise exc
