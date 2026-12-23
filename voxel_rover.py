#!/usr/bin/env python3
"""Our demo subject: a small dune rover, built as a voxel model.

The model is the single source of truth. We project it to four orthographic
views, then carve those views back into a stack of flat slices. Carving is the
true inverse of projection for a solid, so carving the views of our own model
must give the model back -- that round-trip is the strongest test we have.

Grid axes: x = width (0..W-1), y = length (0..L-1, nose at max y),
z = height (0 = ground). Colours are 0xRRGGBB ints, 0 means empty.

Our art rule for the demo: every feature is at least 2 px wide, because a 1 px
post blinks in and out as a stack turns.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

EMPTY = 0
HULL = 0xC9A06A
HULL_DARK = 0x8A6B3F
DECK = 0xE0C08A
TIRE = 0x2C2F36
HUB = 0xB9C2CC
GLASS = 0x6FD3E0
LAMP = 0xFFD166
RACK = 0x4A3B28
MAST = 0xD8DEE6

# Flat cut-out colour for generated art. Never a model colour, so a stray
# magenta pixel in a strip is always a bug we can catch.
KEY = 0xFF00FF


@dataclass(frozen=True)
class Model:
    """A voxel grid. rgb[z, y, x] is 0xRRGGBB, 0 for empty."""

    rgb: np.ndarray

    @property
    def size(self) -> tuple[int, int, int]:
        h, l, w = self.rgb.shape
        return w, l, h

    @property
    def solid(self) -> np.ndarray:
        """Occupancy mask, same shape as rgb."""
        return self.rgb != EMPTY


def _box(
    rgb: np.ndarray,
    x0: int,
    x1: int,
    y0: int,
    y1: int,
    z0: int,
    z1: int,
    colour: int,
) -> None:
    """Fill an inclusive box, clipped to the grid."""
    h, l, w = rgb.shape
    xa, xb = max(0, x0), min(w - 1, x1)
    ya, yb = max(0, y0), min(l - 1, y1)
    za, zb = max(0, z0), min(h - 1, z1)
    if xa > xb or ya > yb or za > zb:
        return
    rgb[za : zb + 1, ya : yb + 1, xa : xb + 1] = colour


def dune_rover() -> Model:
    """Build the rover. Sizes are in voxels, z = 0 is the ground."""
    w, l, h = 11, 14, 16  # tight to the model: no empty slice at either end
    rgb = np.zeros((h, l, w), dtype=np.int32)

    for y0 in (2, 10):  # two axles of two wheels
        for x0 in (0, 9):
            _box(rgb, x0, x0 + 1, y0, y0 + 3, 0, 3, TIRE)
            _box(rgb, x0, x0 + 1, y0 + 1, y0 + 2, 1, 2, HUB)

    _box(rgb, 1, 9, 1, 13, 3, 4, HULL_DARK)  # skid
    _box(rgb, 2, 8, 2, 12, 5, 8, HULL)  # hull
    _box(rgb, 3, 7, 3, 11, 8, 8, DECK)  # deck rail

    _box(rgb, 3, 7, 6, 10, 9, 12, HULL)  # cabin frame
    _box(rgb, 4, 6, 6, 10, 10, 11, GLASS)  # glass band
    _box(rgb, 3, 7, 6, 10, 12, 12, DECK)  # roof

    _box(rgb, 3, 7, 6, 6, 13, 13, RACK)  # roof rack, 2 px bars
    _box(rgb, 3, 7, 10, 10, 13, 13, RACK)
    _box(rgb, 3, 3, 6, 10, 13, 13, RACK)
    _box(rgb, 7, 7, 6, 10, 13, 13, RACK)

    _box(rgb, 4, 5, 3, 4, 9, 15, MAST)  # antenna, 2 px wide
    _box(rgb, 4, 5, 3, 4, 15, 15, LAMP)

    _box(rgb, 3, 4, 12, 12, 6, 7, LAMP)  # headlights, nose at max y
    _box(rgb, 6, 7, 12, 12, 6, 7, LAMP)
    _box(rgb, 2, 8, 1, 1, 6, 7, HULL_DARK)  # bumper joins the tail plate to the hull
    _box(rgb, 4, 6, 0, 0, 6, 7, HULL_DARK)  # tail plate

    return Model(rgb=rgb)


def project(model: Model) -> dict[str, np.ndarray]:
    """The four orthographic views of the model, as colour images.

    top   : looking straight down.  shape (L, W), row index = y, col = x
    side  : looking along +x.       shape (H, L), row 0 = roof (z high), col = y
    front : looking along -y.       shape (H, W), row 0 = roof, col = x
    back  : the far side, same silhouette as front, different faces showing
    """
    h, l, w = model.rgb.shape
    top = np.zeros((l, w), dtype=np.int32)
    side = np.zeros((h, l), dtype=np.int32)
    front = np.zeros((h, w), dtype=np.int32)
    back = np.zeros((h, w), dtype=np.int32)

    for z in range(h):
        row = h - 1 - z  # row 0 is the roof, so the bottom row is the ground
        for y in range(l):
            for x in range(w):
                colour = int(model.rgb[z, y, x])
                if colour == EMPTY:
                    continue
                top[y, x] = colour
                if side[row, y] == EMPTY:
                    side[row, y] = colour
                front[row, x] = colour
                if back[row, w - 1 - x] == EMPTY:
                    back[row, w - 1 - x] = colour
    return {"top": top, "side": side, "front": front, "back": back}
