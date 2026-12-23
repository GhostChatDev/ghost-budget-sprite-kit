"""Measure whether thin voxel groups vanish as a sprite stack rotates."""

from __future__ import annotations

import math

import numpy as np


def _thin_mask(occ: np.ndarray) -> np.ndarray:
    """Boolean mask of voxels that are 1 wide along x, y, or z."""
    if occ.size == 0:
        return np.zeros(occ.shape, dtype=bool)
    pad = np.pad(occ, 1, constant_values=False)
    mid = pad[1:-1, 1:-1, 1:-1]
    thin_x = mid & ~pad[1:-1, 1:-1, :-2] & ~pad[1:-1, 1:-1, 2:]
    thin_y = mid & ~pad[1:-1, :-2, 1:-1] & ~pad[1:-1, 2:, 1:-1]
    thin_z = mid & ~pad[:-2, 1:-1, 1:-1] & ~pad[2:, 1:-1, 1:-1]
    return thin_x | thin_y | thin_z


def _groups(mask: np.ndarray) -> list[list[tuple[int, int, int]]]:
    """Group True voxels connected in the 6 cardinal directions."""
    coords = set(map(tuple, np.argwhere(mask).tolist()))
    groups: list[list[tuple[int, int, int]]] = []
    neighbours = ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))
    while coords:
        start = coords.pop()
        stack = [start]
        group = [start]
        while stack:
            z, y, x = stack.pop()
            for dz, dy, dx in neighbours:
                pt = (z + dz, y + dy, x + dx)
                if pt in coords:
                    coords.remove(pt)
                    stack.append(pt)
                    group.append(pt)
        groups.append(group)
    return groups


def _group_visible(
    group: list[tuple[int, int, int]],
    slice_w: int,
    slice_h: int,
    scale: int,
    cos_a: float,
    sin_a: float,
    squash: float = 0.75,
    spacing: float = 1.0,
) -> bool:
    """Return True if at least one screen pixel centre falls inside the group."""
    cx = slice_w * 0.5
    cy = slice_h * 0.5
    # Inverse rotation maps screen (u, v) back to local slice coords.
    for z, y, x in group:
        lift = -round(z * spacing) * scale
        # Bounds of the projected voxel quad in screen space.
        x0, x1 = x - cx, x + 1 - cx
        y0, y1 = y - cy, y + 1 - cy
        corners_u = [
            (px * cos_a - py * sin_a) * scale
            for px, py in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))
        ]
        corners_v = [
            (px * sin_a + py * cos_a) * squash * scale + lift
            for px, py in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))
        ]
        u_min = math.floor(min(corners_u))
        u_max = math.ceil(max(corners_u))
        v_min = math.floor(min(corners_v))
        v_max = math.ceil(max(corners_v))
        for iu in range(u_min, u_max + 1):
            su = (iu + 0.5) / scale
            for iv in range(v_min, v_max + 1):
                sv = (iv + 0.5 - lift) / (squash * scale)
                lx = su * cos_a + sv * sin_a + cx
                ly = -su * sin_a + sv * cos_a + cy
                if x <= lx < x + 1 and y <= ly < y + 1:
                    return True
    return False


def blink_report(
    occ: np.ndarray,
    scale: int,
    turns: int = 64,
    squash: float = 0.75,
    spacing: float = 1.0,
) -> dict:
    """Count thin groups that disappear at one or more turns for a given scale."""
    occ_bool = np.asarray(occ, dtype=bool)
    mask = _thin_mask(occ_bool)
    groups = _groups(mask)
    if not groups:
        return {"groups": 0, "vanishing": 0, "worst_turns": 0, "turns": turns, "scale": scale}

    _, slice_h, slice_w = occ_bool.shape
    angles = [2.0 * math.pi * i / turns for i in range(turns)]
    trig = [(math.cos(a), math.sin(a)) for a in angles]
    vanishing = 0
    worst_turns = 0
    for group in groups:
        missed = 0
        for cos_a, sin_a in trig:
            if not _group_visible(group, slice_w, slice_h, scale, cos_a, sin_a, squash, spacing):
                missed += 1
        if missed > 0:
            vanishing += 1
            if missed > worst_turns:
                worst_turns = missed
    return {
        "groups": len(groups),
        "vanishing": vanishing,
        "worst_turns": worst_turns,
        "turns": turns,
        "scale": scale,
    }
