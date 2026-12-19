"""Reduce packed RGB view arrays to one shared, visible-colour palette.

Zero is reserved for empty pixels and does not count towards the palette size.
Identical input colours always map to the same output, whichever view holds them.
"""

from __future__ import annotations

from numbers import Integral

import numpy as np
from PIL import Image


def one_palette(views: dict[str, np.ndarray], n: int) -> dict[str, np.ndarray]:
    """Return new views with at most n shared non-empty RGB colours.

    A single, non-dithered palette is computed from all the visible pixels.
    Shapes and empty pixels are preserved; input arrays are never changed.
    """
    if isinstance(n, bool) or not isinstance(n, Integral) or not 1 <= n <= 256:
        raise ValueError("n must be an integer between 1 and 256")
    if not views:
        return {}

    for name, view in views.items():
        if not isinstance(view, np.ndarray) or view.ndim != 2 or not np.issubdtype(view.dtype, np.integer):
            raise ValueError(f"{name} must be a two-dimensional integer RGB array")
        if np.any(view < 0) or np.any(view > 0xFFFFFF):
            raise ValueError(f"{name} has a colour outside 0x000000..0xffffff")

    sizes = [view.size for view in views.values()]
    pixels = np.concatenate([view.ravel() for view in views.values()]).astype(np.int32)
    visible = pixels != 0
    colours = pixels[visible]
    if colours.size and np.unique(colours).size > n:
        rgb = np.stack(((colours >> 16) & 255, (colours >> 8) & 255, colours & 255), axis=-1).astype(np.uint8)
        # Keep both image dimensions within Pillow's limits for large sheets.
        width = min(4096, len(rgb))
        padding = (-len(rgb)) % width
        padded = np.concatenate((rgb, np.repeat(rgb[:1], padding, axis=0))) if padding else rgb
        image = Image.fromarray(padded.reshape(-1, width, 3), mode="RGB")
        reduced = np.asarray(image.quantize(colors=int(n), method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB"))
        reduced = reduced.reshape(-1, 3)[:len(rgb)].astype(np.int32)
        packed = (reduced[:, 0] << 16) | (reduced[:, 1] << 8) | reduced[:, 2]
        # Zero is the empty marker, never a valid visible colour in this kit.
        packed[packed == 0] = 1
        pixels[visible] = packed

    result = {}
    offset = 0
    for (name, view), size in zip(views.items(), sizes):
        # The shared palette can contain colours wider than an input dtype
        # (for example uint8), so return the kit's usual packed int32 arrays.
        result[name] = pixels[offset:offset + size].reshape(view.shape).copy()
        offset += size
    return result
