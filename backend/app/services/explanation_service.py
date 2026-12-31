"""Explanation + structured report generation from measured evidence.

The explanation engine never invents facts. It separates:
  - Observation: what the data measured
  - Detected: outputs of the change detector
  - Inference: cautious interpretation of the spectral signature
  - Uncertainty: data-quality caveats that limit the conclusions
Confidence reflects DATA QUALITY (clear-pixel coverage, cloud cover, season
match, time gap), not how much change was found.
"""
from datetime import date

CLASS_LABELS = {
    "potential_vegetation_loss": "vegetation loss",
    "potential_vegetation_gain": "vegetation gain",
    "potential_built_up_change": "new built-up / bare surface",
    "potential_water_gain": "water gain",
    "potential_water_loss": "water loss",
    "unclassified_change": "unclassified spectral change",
    "no_significant_change": "no significant change",
}

CLASS_INFERENCES = {
    "potential_vegetation_loss": "NDVI dropped in the changed areas, consistent with clearing, harvest, drought stress or burning.",
    "potential_vegetation_gain": "NDVI rose in the changed areas, consistent with crop growth, regrowth or seasonal greening.",
    "potential_built_up_change": "NDBI rose while NDVI fell, consistent with construction, paving or exposed soil.",
    "potential_water_gain": "NDWI rose to open-water values, consistent with flooding, new reservoirs or irrigation.",
    "potential_water_loss": "NDWI fell from open-water values, consistent with drying, drainage or reservoir drawdown.",
    "unclassified_change": "Reflectance changed without a clear vegetation, water or built-up signature (e.g. surface material, illumination or moisture changes).",
}


def _parse_day(value: str | None) -> date | None:
    try:
        return date.fromisoformat(value[:10]) if value else None
    except ValueError:
        return None


def assess_quality(*, valid_pct: float, cloud: dict, dates: dict) -> tuple[float, list[str]]:
    """Return a 0..1 data-quality score and the caveats that lowered it."""
    score = 1.0
    notes: list[str] = []

    if valid_pct < 90:
        score *= max(0.3, valid_pct / 100.0)
        notes.append(
            f"Only {valid_pct:.0f}% of the area was cloud-free and covered by both scenes; "
            "masked pixels were excluded."
        )

    clouds = [c for c in (cloud.get("before"), cloud.get("after")) if c is not None]
    if clouds and max(clouds) > 20:
        score *= 0.85
        notes.append(f"Scene-level cloud cover reached {max(clouds):.0f}%; thin cloud or haze can survive masking.")

    b, a = _parse_day(dates.get("before")), _parse_day(dates.get("after"))
    if b and a:
        month_gap = abs(a.month - b.month)
        month_gap = min(month_gap, 12 - month_gap)
        if month_gap >= 3:
            score *= 0.75
            notes.append(
                f"The scenes are {month_gap} months apart in the seasonal cycle; part of the vegetation "
                "signal may be seasonal (phenology) rather than land-cover change."
            )
        if (a - b).days < 30:
            score *= 0.9
            notes.append("The scenes are less than a month apart, so only rapid changes can be detected.")

    return round(score, 3), notes


def confidence_label(score: float) -> str:
    if score >= 0.75:
        return "High"
    if score >= 0.5:
        return "Medium"
    return "Low"


def build_explanation(
    *,
    summary: dict,
    region_count: int,
    regions_outlined: int | None = None,
    cloud: dict,
    dates: dict,
    resolution_m: float,
) -> dict:
    quality, caveats = assess_quality(valid_pct=summary["valid_pct"], cloud=cloud, dates=dates)
    dominant = summary["dominant_class"]
    spectral = summary["spectral"]

    observations = [
        f"Between {dates['before'][:10]} and {dates['after'][:10]}, {summary['change_pct']:.1f}% of the "
        f"analysed area ({summary['changed_area_km2']:.3f} km²) changed beyond the detection threshold "
        f"(change-vector magnitude > {summary['threshold']:.3f} reflectance).",
        f"Mean NDVI went from {spectral['ndvi_before_avg']:.3f} to {spectral['ndvi_after_avg']:.3f} "
        f"(Δ {spectral['ndvi_delta_avg']:+.3f}) across the clear area.",
    ]
    if summary["change_pct"] > 0:
        observations.append(
            f"Inside changed areas the mean deltas were NDVI {spectral['ndvi_delta_changed']:+.3f}, "
            f"NDWI {spectral['ndwi_delta_changed']:+.3f}, NDBI {spectral['ndbi_delta_changed']:+.3f}."
        )

    detections = []
    if region_count:
        detections.append(f"{region_count} changed region(s) were delineated (minimum mapping unit applies).")
        if regions_outlined is not None and regions_outlined < region_count:
            detections.append(f"The {regions_outlined} largest are outlined on the map and listed below.")
        breakdown = ", ".join(
            f"{CLASS_LABELS[c]} {p:.1f}%"
            for c, p in sorted(summary["class_pct"].items(), key=lambda kv: -kv[1])
            if p > 0
        )
        if breakdown:
            detections.append(f"Share of analysed area by change type: {breakdown}.")
    else:
        detections.append("No changed regions exceeded the detection threshold and minimum size.")

    inferences = []
    if dominant in CLASS_INFERENCES:
        inferences.append(CLASS_INFERENCES[dominant])

    uncertainties = caveats + [
        f"Analysis resolution is about {resolution_m:.0f} m per pixel; smaller features are not resolved.",
        "Spectral indices indicate the type of surface change but cannot confirm its cause; verify with "
        "higher-resolution imagery or field data.",
    ]

    return {
        "overall_change_score": summary["overall_score"],
        "data_quality_score": quality,
        "confidence": confidence_label(quality),
        "classification": dominant,
        "classification_label": CLASS_LABELS.get(dominant, dominant),
        "observations": observations,
        "detections": detections,
        "inferences": inferences,
        "uncertainties": uncertainties,
        "disclaimer": "Automated analysis generated from measured spectral evidence. Verify before acting on it.",
    }


def build_report(
    *,
    analysis_uid: str,
    aoi_name: str,
    area_sqkm: float,
    dates: dict,
    scenes: dict,
    cloud: dict,
    summary: dict,
    regions: list,
    explanation: dict,
    models: list,
) -> str:
    sp = summary["spectral"]
    lines = [
        "# ORBIT-X Change Detection Report",
        "",
        f"**Analysis ID:** {analysis_uid}",
        f"**AOI:** {aoi_name} ({area_sqkm} km²)",
        f"**Before scene:** {scenes['before']} ({dates['before'][:10]}, cloud {cloud.get('before')}%)",
        f"**After scene:** {scenes['after']} ({dates['after'][:10]}, cloud {cloud.get('after')}%)",
        f"**Clear (usable) area:** {summary['valid_pct']:.1f}%",
        "",
        "## 1. Change Summary",
        "",
        f"- Area changed: **{summary['change_pct']:.2f}%** ({summary['changed_area_km2']:.3f} km²)",
        f"- Change intensity score (0–1): **{summary['overall_score']:.3f}**",
        f"- Dominant change type: **{CLASS_LABELS.get(summary['dominant_class'], summary['dominant_class'])}**",
        f"- Vegetation gain / loss: **{summary['vegetation_gain_pct']:.2f}% / {summary['vegetation_loss_pct']:.2f}%**",
        f"- Built-up / bare-surface change: **{summary['builtup_pct']:.2f}%**",
        f"- Water change: **{summary['water_change_pct']:.2f}%**",
        f"- Changed regions: **{len(regions)}**",
        "",
        "## 2. Spectral Indices (mean after − before)",
        "",
        "| Index | Whole clear area | Changed areas |",
        "|-------|------------------|---------------|",
        f"| NDVI (vegetation) | {sp['ndvi_delta_avg']:+.4f} | {sp['ndvi_delta_changed']:+.4f} |",
        f"| NDWI (water) | {sp['ndwi_delta_avg']:+.4f} | {sp['ndwi_delta_changed']:+.4f} |",
        f"| NDBI (built-up) | {sp['ndbi_delta_avg']:+.4f} | {sp['ndbi_delta_changed']:+.4f} |",
        "",
    ]
    if regions:
        lines += ["## 3. Largest Changed Regions", "", "| Region | Area (m²) | Score | Type |", "|---|---|---|---|"]
        for r in regions[:10]:
            lines.append(
                f"| {r['region_id']} | {r['area_m2']:,.0f} | {r['change_score']:.2f} | "
                f"{CLASS_LABELS.get(r['classification'], r['classification'])} |"
            )
        lines.append("")

    lines += [
        "## 4. Interpretation",
        "",
        f"**Classification:** {explanation['classification_label']}",
        f"**Confidence (data quality):** {explanation['confidence']} ({explanation['data_quality_score']})",
        "",
    ]
    for title, key in (("Observed", "observations"), ("Detected", "detections"),
                       ("Inferred", "inferences"), ("Uncertainty", "uncertainties")):
        if explanation[key]:
            lines.append(f"**{title}:**")
            lines += [f"- {item}" for item in explanation[key]]
            lines.append("")

    lines += ["## 5. Method", ""]
    for m in models:
        lines.append(f"- {m['name']} v{m['version']}: {m['description']}")
    lines += ["", f"*{explanation['disclaimer']}*"]
    return "\n".join(lines)
