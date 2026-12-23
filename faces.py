"""Paint carved voxels from the closest available view."""
from __future__ import annotations

import numpy as np


def _depth(occ: np.ndarray, axis: int, reverse: bool) -> np.ndarray:
    layers = np.moveaxis(occ, axis, 0)
    if reverse:
        layers = layers[::-1]
    depth = np.zeros(layers.shape, dtype=np.int32)
    run = np.zeros(layers.shape[1:], dtype=np.int32)
    for index, layer in enumerate(layers):
        run = np.where(layer, run + 1, 0)
        depth[index] = run
    return np.moveaxis(depth[::-1] if reverse else depth, 0, axis)


def paint_faces(views: dict[str, np.ndarray], occ: np.ndarray) -> np.ndarray:
    """Prefer exposed tops, then the nearest painted front, back or side."""
    front = np.broadcast_to(views["front"][::-1, None, :], occ.shape)
    back = np.broadcast_to(views["back"][::-1, None, ::-1], occ.shape)
    side = np.broadcast_to(views["side"][::-1, :, None], occ.shape)
    depths = (_depth(occ, 1, True), _depth(occ, 1, False),
              np.minimum(_depth(occ, 2, False), _depth(occ, 2, True)))
    colours = (front, back, side)
    not_visible = np.iinfo(np.int32).max
    costs = np.stack([np.where(colour != 0, depth, not_visible)
                      for colour, depth in zip(colours, depths)])
    rgb = np.choose(costs.argmin(axis=0), colours).astype(np.int32)
    if "top" in views:
        above = np.zeros_like(occ)
        above[:-1] = occ[1:]
        top = np.broadcast_to(views["top"], occ.shape)
        rgb = np.where(~above & (top != 0), top, rgb)
    return np.where(occ, rgb, 0)


def outside_mask(occ: np.ndarray) -> np.ndarray:
    """Mark solid voxels with at least one exposed face."""
    p = np.pad(occ, 1, constant_values=False)
    enclosed = (p[:-2, 1:-1, 1:-1] & p[2:, 1:-1, 1:-1]
                & p[1:-1, :-2, 1:-1] & p[1:-1, 2:, 1:-1]
                & p[1:-1, 1:-1, :-2] & p[1:-1, 1:-1, 2:])
    return occ & ~enclosed
