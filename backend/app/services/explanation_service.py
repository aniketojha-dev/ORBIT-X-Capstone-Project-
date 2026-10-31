"""Explanation + structured report generation from evidence.

The explanation engine NEVER invents facts. It distinguishes:
  - Observation: what the data shows (measured)
  - Detected: outputs of models
  - Inference: cautious interpretation
  - Uncertainty: what is not known
"""


def classify_change(delta_ndvi_avg: float, delta_ndwi_avg: float, builtup_pct: float) -> str:
    # delta_ndvi_avg < 0 => vegetation decreased
    if builtup_pct > 0.25:
        return "potential_built_up_change"
    if delta_ndvi_avg < -0.02:
        return "potential_vegetation_loss"
    if delta_ndvi_avg > 0.02:
        return "potential_vegetation_gain"
    if delta_ndwi_avg < -0.02:
        return "potential_water_change"
    return "unknown_change"


def confidence_label(score: float) -> str:
    if score >= 0.7:
        return "High"
    if score >= 0.4:
        return "Medium"
    return "Low"


def build_explanation(
    *,
    change_pct: float,
    vegetation_change_pct: float,
    builtup_pct: float,
    water_change_pct: float,
    classification: str,
    region_count: int,
    cloud: dict,
    dates: dict,
) -> dict:
    overall = min(0.95, max(0.05, min(0.9, 0.5 + change_pct / 100.0)))
    observations = []
    detections = []
    inferences = []
    uncertainties = []

    observations.append(
        f"Comparing imagery from {dates['before']} to {dates['after']}, approximately "
        f"{change_pct:.1f}% of the selected area shows spectral change."
    )
    if vegetation_change_pct < 0:
        observations.append(f"The NDVI (vegetation) index decreased by {abs(vegetation_change_pct):.1f}%.")
    elif vegetation_change_pct > 0:
        observations.append(f"The NDVI (vegetation) index increased by {vegetation_change_pct:.1f}%.")
    if builtup_pct > 0.05:
        observations.append(f"Approximately {builtup_pct:.1f}% of the changed area is consistent with built-up surface response.")
    if region_count:
        detections.append(f"{region_count} significant changed region(s) were delineated.")

    if classification == "potential_built_up_change":
        inferences.append("The pattern is consistent with possible construction or hardening of surfaces.")
    elif classification == "potential_vegetation_loss":
        inferences.append("The pattern is consistent with a possible reduction in vegetation cover.")
    elif classification == "potential_vegetation_gain":
        inferences.append("The pattern is consistent with a possible increase in vegetation cover.")

    uncertainties.append(
        "The available imagery is insufficient to determine the exact cause. "
        "Cloud cover and atmospheric effects can contribute to apparent change."
    )

    return {
        "overall_change_score": round(overall, 3),
        "confidence": confidence_label(overall),
        "classification": classification,
        "observations": observations,
        "detections": detections,
        "inferences": inferences,
        "uncertainties": uncertainties,
        "disclaimer": "AI-generated analysis. Results should be independently verified.",
    }


def build_report(
    *,
    analysis_uid: str,
    aoi_name: str,
    area_sqkm: float,
    dates: dict,
    cloud: dict,
    change_summary: dict,
    spectral: dict,
    detections: list,
    regions: list,
    explanation: dict,
    models: list,
) -> str:
    lines = []
    lines.append("# ORBIT-X Intelligence Report")
    lines.append("")
    lines.append(f"**Analysis ID:** {analysis_uid}")
    lines.append(f"**AOI:** {aoi_name} ({area_sqkm} km²)")
    lines.append(f"**Period:** {dates['before']} → {dates['after']}")
    lines.append("")

    lines.append("## 1. Change Summary")
    lines.append("")
    lines.append(f"- Overall change score: **{change_summary['overall_score']:.3f}**")
    lines.append(f"- Area changed: **{change_summary['change_pct']:.1f}%**")
    lines.append(f"- Vegetation change: **{change_summary['vegetation_change_pct']:.1f}%**")
    lines.append(f"- Built-up change: **{change_summary['builtup_pct']:.1f}%**")
    lines.append(f"- Water change: **{change_summary['water_change_pct']:.1f}%**")
    lines.append(f"- Significant changed regions: **{len(regions)}**")
    lines.append("")

    lines.append("## 2. Spectral Analysis")
    lines.append("")
    lines.append(f"- NDVI change (mean): **{spectral.get('ndvi_delta_avg', 0):.4f}**")
    lines.append(f"- NDWI change (mean): **{spectral.get('ndwi_delta_avg', 0):.4f}**")
    lines.append("")

    if detections:
        lines.append("## 3. Detected Objects")
        lines.append("")
        lines.append("| Class | Count |")
        lines.append("|-------|-------|")
        for d in detections:
            lines.append(f"| {d['class']} | {d['count']} |")
        lines.append("")

    lines.append("## 4. AI Explanation")
    lines.append("")
    lines.append(f"**Classification:** {explanation['classification']}")
    lines.append(f"**Confidence:** {explanation['confidence']} ({explanation['overall_change_score']})")
    lines.append("")
    if explanation["observations"]:
        lines.append("**Observed:**")
        for o in explanation["observations"]:
            lines.append(f"- {o}")
        lines.append("")
    if explanation["detections"]:
        lines.append("**Detected:**")
        for d in explanation["detections"]:
            lines.append(f"- {d}")
        lines.append("")
    if explanation["inferences"]:
        lines.append("**Inferred:**")
        for i in explanation["inferences"]:
            lines.append(f"- {i}")
        lines.append("")
    if explanation["uncertainties"]:
        lines.append("**Uncertainty:**")
        for u in explanation["uncertainties"]:
            lines.append(f"- {u}")
        lines.append("")

    lines.append("## 5. Models")
    lines.append("")
    for m in models:
        lines.append(f"- {m.get('name')} v{m.get('version')} (threshold {m.get('threshold')})")

    lines.append("")
    lines.append(f"*{explanation['disclaimer']}*")
    return "\n".join(lines)
