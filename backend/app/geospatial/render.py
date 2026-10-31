"""Render raster stacks and change masks to PNG output images.

Turns the numerical before/after band stacks and the change mask that
``analysis_service`` already computes into static images that the frontend
can display as the analysis's visual output:

- ``before.png`` / ``after.png``: true-colour RGB composites (percentile
  stretched) of the before and after acquisitions.
- ``mask.png``: binary change mask (changed pixels white).
- ``overlay.png``: the change mask blended as a translucent red highlight
  over the "after" composite, so change is visible in context.
"""
from pathlib import Path

import numpy as np
from PIL import Image

# Bands requested in analysis_service are (B04=Red, B03=Green, B02=Blue).
_BAND_RGB_ORDER = (0, 1, 2)  # red, green, blue channel indices in the stack

# Clamp band values into this percentile range before scaling to 8-bit.
_LOW_PCT = 2.0
_HIGH_PCT = 98.0


def _to_rgb_uint8(stack: np.ndarray) -> np.ndarray:
    """Percentile-stretch a [C, H, W] reflectance stack into HxWx3 uint8."""
    if stack.ndim != 3:
        raise ValueError(f"expected [C,H,W] stack, got shape {stack.shape}")

    rgb = stack[list(_BAND_RGB_ORDER)]  # [3, H, W] in (R, G, B) order
    h, w = rgb.shape[1], rgb.shape[2]
    out = np.empty((h, w, 3), dtype=np.uint8)

    for ch in range(3):
        band = rgb[ch]
        lo, hi = np.percentile(band, [_LOW_PCT, _HIGH_PCT])
        if hi - lo < 1e-6:
            hi = lo + 1e-6
        scaled = np.clip((band - lo) / (hi - lo), 0.0, 1.0)
        out[:, :, ch] = (scaled * 255.0).astype(np.uint8)
    return out


def render_composite(stack: np.ndarray, path: Path) -> Path:
    """Write a true-colour RGB composite PNG from a [C, H, W] stack."""
    rgb = _to_rgb_uint8(stack)
    Image.fromarray(rgb, mode="RGB").save(path, format="PNG")
    return path


def render_mask(mask: np.ndarray, path: Path) -> Path:
    """Write a binary change mask PNG (changed = white)."""
    uint8 = (np.asarray(mask) > 0).astype(np.uint8) * 255
    Image.fromarray(uint8, mode="L").save(path, format="PNG")
    return path


def render_overlay(after_stack: np.ndarray, mask: np.ndarray, path: Path) -> Path:
    """Blend the change mask (translucent red) over the 'after' RGB composite."""
    base = _to_rgb_uint8(after_stack).astype(np.float32)
    changed = (np.asarray(mask) > 0)

    blended = base.copy()
    # red tint over changed pixels, gently preserving the imagery underneath
    blended[changed, 0] = blended[changed, 0] * 0.35 + 255.0 * 0.65
    blended[changed, 1] = blended[changed, 1] * 0.35
    blended[changed, 2] = blended[changed, 2] * 0.35

    Image.fromarray(np.clip(blended, 0, 255).astype(np.uint8), mode="RGB").save(
        path, format="PNG"
    )
    return path


def render_outputs(
    before_stack: np.ndarray,
    after_stack: np.ndarray,
    mask: np.ndarray,
    output_dir: Path,
) -> dict[str, Path]:
    """Render and save all output images for an analysis.

    Returns a mapping {name: Path} for the generated files.
    """
    output_dir.mkdir(parents=True, exist_ok=True)
    return {
        "before.png": render_composite(before_stack, output_dir / "before.png"),
        "after.png": render_composite(after_stack, output_dir / "after.png"),
        "mask.png": render_mask(mask, output_dir / "mask.png"),
        "overlay.png": render_overlay(after_stack, mask, output_dir / "overlay.png"),
    }
