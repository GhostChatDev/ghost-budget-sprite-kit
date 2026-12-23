"""Measure thin voxel groups that miss all screen pixel centres as they turn."""
from __future__ import annotations

import numpy as np


def _thin_groups(occ: np.ndarray):
    p = np.pad(occ, 1, constant_values=False)
    thin = occ & ((~p[1:-1, 1:-1, :-2] & ~p[1:-1, 1:-1, 2:])
                  | (~p[1:-1, :-2, 1:-1] & ~p[1:-1, 2:, 1:-1])
                  | (~p[:-2, 1:-1, 1:-1] & ~p[2:, 1:-1, 1:-1]))
    remaining = {tuple(point) for point in np.argwhere(thin)}
    while remaining:
        group = [remaining.pop()]
        for z, y, x in group:
            for point in ((z-1,y,x), (z+1,y,x), (z,y-1,x), (z,y+1,x), (z,y,x-1), (z,y,x+1)):
                if point in remaining:
                    remaining.remove(point)
                    group.append(point)
        yield np.asarray(group)


def _shows(group: np.ndarray, scale: int, angle: float, shape: tuple[int, ...]) -> bool:
    z, y, x = group.T
    x = x + 0.5 - shape[2] / 2
    y = y + 0.5 - shape[1] / 2
    c, s = np.cos(angle), np.sin(angle)
    cx = (c*x - s*y)*scale
    cy = ((s*x + c*y)*0.75 - z)*scale
    # Test candidate pixel centres within the rotated square's bounding box.
    radius = (abs(c) + abs(s))*scale/2
    offsets = np.arange(int(np.ceil(radius)) + 1)
    offsets = np.concatenate((-offsets[:0:-1], offsets))
    dx = (np.floor(cx[:, None]) + 0.5 + offsets - cx[:, None]) / scale
    dy = (np.floor(cy[:, None]) + 0.5 + offsets - cy[:, None]) / (scale*0.75)
    local_x = c*dx[:, :, None] + s*dy[:, None, :]
    local_y = -s*dx[:, :, None] + c*dy[:, None, :]
    # Snap exact edges before applying the same half-open texel rule on each axis.
    return bool(np.any((np.round(local_x, 12) >= -0.5) & (np.round(local_x, 12) < 0.5)
                       & (np.round(local_y, 12) >= -0.5) & (np.round(local_y, 12) < 0.5)))


def blink_report(occ: np.ndarray, scale: int, turns: int = 64) -> dict[str, int]:
    """Count groups that vanish, and the most missed angles for a single group."""
    if occ.ndim != 3 or scale < 1 or turns < 1:
        raise ValueError("expected a 3D occupancy grid, positive scale and positive turns")
    angles = np.arange(turns) * (2*np.pi/turns)
    missed = [sum(not _shows(group, scale, angle, occ.shape) for angle in angles)
              for group in _thin_groups(occ)]
    return {"groups": len(missed), "vanishing": sum(n > 0 for n in missed),
            "worst_turns": max(missed, default=0), "turns": turns, "scale": scale}
