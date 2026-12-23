#!/usr/bin/env python3
"""A hand-shaped estimate of the hero, not the original unseen voxel model.

The estimate uses simple body parts based on the supplied side, front and back
pictures. Hidden depth, the sword and the folds are approximations. Coordinates
are x = width, y = depth, z = height, with z=0 at the ground. It does not use
the sheet loader or carver, so disagreements with a carved sheet remain visible.
"""
from __future__ import annotations

import numpy as np

from voxel_rover import Model


def _ellipsoid(rgb: np.ndarray, center: tuple[float, float, float],
               radius: tuple[float, float, float], colour: int) -> None:
    """Paint an axis-aligned ellipsoid; center and radius are x, y, z."""
    z, y, x = np.ogrid[:rgb.shape[0], :rgb.shape[1], :rgb.shape[2]]
    cx, cy, cz = center
    rx, ry, rz = radius
    mask = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1
    rgb[mask] = colour


def estimated_hero() -> Model:
    """Return a 32x21x64 rough reference, drawn independently of the carve."""
    rgb = np.zeros((64, 21, 32), dtype=np.int32)
    dark = 0x292C2E
    cloth = 0x684344
    armour = 0x504B48
    scarf = 0x494743
    boot = 0x453E39
    steel = 0x85827A

    # Boots and trouser legs. Two separate volumes preserve the gap between legs.
    for x in (11, 21):
        _ellipsoid(rgb, (x, 9, 3), (3.4, 5.0, 3.5), boot)
        _ellipsoid(rgb, (x, 10, 12), (3.1, 3.5, 10), dark)
        _ellipsoid(rgb, (x, 10, 22), (4.5, 4.6, 8), dark)

    # Coat, waist, torso and shoulders; depth is inferred, not observed from above.
    _ellipsoid(rgb, (16, 10, 28), (10, 5, 10), cloth)
    _ellipsoid(rgb, (16, 10, 36), (7.5, 4.5, 6), scarf)
    _ellipsoid(rgb, (16, 10, 43), (9, 5, 10), cloth)
    for x in (6, 26):
        _ellipsoid(rgb, (x, 10, 45), (4.0, 4, 4.5), armour)
        _ellipsoid(rgb, (x, 10, 38), (3.2, 3.5, 8), cloth)
        _ellipsoid(rgb, (x, 10, 31), (2.6, 3, 5), armour)

    # Cowl, head and high ponytail. The hair shape is only an approximation.
    _ellipsoid(rgb, (16, 10, 50), (7, 5, 4), scarf)
    _ellipsoid(rgb, (16, 10, 56), (4.5, 4.5, 6), dark)
    _ellipsoid(rgb, (16, 12, 62), (2.5, 3, 2), dark)
    _ellipsoid(rgb, (16, 15, 58), (2, 4, 5), dark)

    # A narrow diagonal blade, suggested by the front view, without guessing
    # exact occluded pixels. These are independent reference voxels.
    for step in range(18):
        x = 7 + step
        z = 26 - step
        y = 5
        rgb[z:z + 2, y:y + 2, x:x + 2] = steel
    return Model(rgb=rgb[:, ::-1])  # the face points toward the last slice row
