"""Paint carved outside voxels from the view that sees each face."""

from __future__ import annotations

import numpy as np


def depth(occ: np.ndarray, axis: int, from_end: bool) -> np.ndarray:
    """Distance from the surface along `axis`: 1 on that face, 2 behind it."""
    o = np.moveaxis(occ, axis, 0)
    if from_end:
        o = o[::-1]
    out = np.zeros(o.shape, dtype=np.int32)
    run = np.zeros(o.shape[1:], dtype=np.int32)
    for i in range(o.shape[0]):
        run = np.where(o[i], run + 1, 0)
        out[i] = run
    if from_end:
        out = out[::-1]
    return np.moveaxis(out, 0, axis)


def paint_faces(views: dict[str, np.ndarray], occ: np.ndarray) -> np.ndarray:
    """Give each solid voxel the colour of the closest non-empty face view."""
    if occ.size == 0:
        return np.zeros(occ.shape, dtype=np.int32)
    side = np.broadcast_to(views["side"][::-1][:, :, None], occ.shape)
    front = np.broadcast_to(views["front"][::-1][:, None, :], occ.shape)
    back = np.broadcast_to(views["back"][::-1, ::-1][:, None, :], occ.shape)
    d_side = np.minimum(depth(occ, 2, True), depth(occ, 2, False))
    far = 1 << 20
    cost = np.stack([
        np.where(front != 0, depth(occ, 1, True), far),
        np.where(back != 0, depth(occ, 1, False), far),
        np.where(side != 0, d_side, far),
    ])
    rgb = np.choose(cost.argmin(axis=0), [front, back, side]).astype(np.int32)
    if "top" in views:
        roof = occ & ~np.concatenate([occ[1:], np.zeros((1, *occ.shape[1:]), dtype=bool)])
        rgb = np.where(roof, np.broadcast_to(views["top"], occ.shape), rgb)
    return np.where(occ, rgb, 0)
