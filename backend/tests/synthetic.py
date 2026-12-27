"""Synthetic but physically plausible surface-reflectance scenes."""
import numpy as np

# Typical surface reflectance (blue, green, red, nir, swir1)
VEGETATION = dict(blue=0.03, green=0.06, red=0.04, nir=0.35, swir1=0.18)
BARE_BUILT = dict(blue=0.12, green=0.15, red=0.18, nir=0.24, swir1=0.30)
WATER = dict(blue=0.06, green=0.07, red=0.04, nir=0.02, swir1=0.01)


def scene(shape=(200, 200), base=VEGETATION, noise=0.008, seed=0):
    rng = np.random.default_rng(seed)
    return {k: (np.full(shape, v, np.float32) + rng.normal(0, noise, shape).astype(np.float32)) for k, v in base.items()}


def paint(bands, rows, cols, cover):
    for k, v in cover.items():
        bands[k][rows, cols] = v
    return bands
