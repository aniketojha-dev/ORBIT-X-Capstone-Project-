"""Render reflectance stacks and change masks to PNG output images.

- ``before.png`` / ``after.png``: true-colour composites. Both use the SAME
  contrast stretch (computed from both scenes together), so a colour
  difference between them is a real reflectance difference.
- ``mask.png``: changed pixels white, unusable (cloud / no data) pixels grey.
- ``overlay.png``: change as a translucent red highlight over "after".
"""
from pathlib import Path

import numpy as np
from PIL import Image

_LOW_PCT = 2.0
_HIGH_PCT = 98.0
_INVALID_GREY = 70


def _stretch_params(stacks: list[np.ndarray], valid: np.ndarray | None) -> list[tuple[float, float]]:
    params = []
    for ch in range(3):
        samples = [s[ch][valid] if valid is not None and valid.any() else s[ch].ravel() for s in stacks]
        values = np.concatenate(samples)
        lo, hi = np.percentile(values, [_LOW_PCT, _HIGH_PCT]) if values.size else (0.0, 1.0)
        params.append((float(lo), float(max(hi, lo + 1e-6))))
    return params


def _to_rgb_uint8(rgb: np.ndarray, params, valid: np.ndarray | None) -> np.ndarray:
    """[3, H, W] reflectance -> HxWx3 uint8 using fixed stretch params."""
    if rgb.ndim != 3 or rgb.shape[0] != 3:
        raise ValueError(f"expected [3,H,W] stack, got shape {rgb.shape}")
    out = np.empty((rgb.shape[1], rgb.shape[2], 3), dtype=np.uint8)
    for ch, (lo, hi) in enumerate(params):
        out[:, :, ch] = (np.clip((rgb[ch] - lo) / (hi - lo), 0.0, 1.0) * 255.0).astype(np.uint8)
    if valid is not None:
        out[~valid] = _INVALID_GREY
    return out


def render_outputs(
    before_rgb: np.ndarray,
    after_rgb: np.ndarray,
    mask: np.ndarray,
    output_dir: Path,
    valid: np.ndarray | None = None,
) -> dict[str, Path]:
    """Render and save all output images. Stacks are [3, H, W] in R, G, B order."""
    output_dir.mkdir(parents=True, exist_ok=True)
    params = _stretch_params([before_rgb, after_rgb], valid)
    before = _to_rgb_uint8(before_rgb, params, valid)
    after = _to_rgb_uint8(after_rgb, params, valid)
    changed = np.asarray(mask) > 0

    mask_img = np.zeros(changed.shape, dtype=np.uint8)
    if valid is not None:
        mask_img[~valid] = _INVALID_GREY
    mask_img[changed] = 255

    overlay = after.astype(np.float32)
    overlay[changed] = overlay[changed] * 0.35 + np.array([255.0, 0.0, 0.0]) * 0.65
    overlay = np.clip(overlay, 0, 255).astype(np.uint8)

    paths = {
        "before.png": output_dir / "before.png",
        "after.png": output_dir / "after.png",
        "mask.png": output_dir / "mask.png",
        "overlay.png": output_dir / "overlay.png",
    }
    Image.fromarray(before, mode="RGB").save(paths["before.png"], format="PNG", optimize=True)
    Image.fromarray(after, mode="RGB").save(paths["after.png"], format="PNG", optimize=True)
    Image.fromarray(mask_img, mode="L").save(paths["mask.png"], format="PNG", optimize=True)
    Image.fromarray(overlay, mode="RGB").save(paths["overlay.png"], format="PNG", optimize=True)
    return paths
