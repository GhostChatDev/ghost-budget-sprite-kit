#!/usr/bin/env python3
"""Carve four orthographic views into a sprite-stacking slice strip.

The rule: a voxel survives only where all four views cover it. That is the
visual hull of the projections, which always contains the solid we started
from. For a solid whose projections really are its hull, carving is exact.

A stack is confusing the first time, so here is the whole idea in four lines:

  * the strip is one row of slices, ground slice on the left, roof on the right
  * each slice is a flat top-down picture of the object at one height
  * draw them bottom to top, each rotated by the same angle, squashed
    vertically for camera pitch, and lifted one pixel per slice
  * one small strip therefore gives every angle, in crisp pixels

Axes, matching voxel_rover.py: x = width, y = length (nose at max y), z = height
with z = 0 the ground. View arrays are indexed with row 0 at the roof, so view
row 0 is the topmost slice and row H-1 is the ground slice.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from faces import paint_faces
from voxel_rover import EMPTY, KEY, Model


@dataclass(frozen=True)
class Strip:
    """A packed slice strip. rgba[roof_row, ground_row] is the slice stack.

    rgba has shape (slice_h, count * slice_w, 4): one horizontal band of
    `count` slices, left to right, ground slice first. slice_w is the object's
    width, slice_h its length, so slice index z is the columns
    [z * slice_w, (z + 1) * slice_w).
    """

    rgba: np.ndarray
    count: int
    slice_w: int
    slice_h: int

    def slice_at(self, z: int) -> np.ndarray:
        """The top-down picture of the object at height z, shape (slice_h, slice_w, 4)."""
        if not 0 <= z < self.count:
            raise IndexError(f"slice {z} outside 0..{self.count - 1}")
        return self.rgba[:, z * self.slice_w : (z + 1) * self.slice_w, :]


def pad_same_size(
    items: list[tuple[np.ndarray, np.ndarray]],
) -> list[tuple[np.ndarray, np.ndarray]]:
    """Pad a list of (occ, rgb) volumes to a shared (H, L, W) shape.

    The ground stays at the bottom (z = 0); width (x) and length (y) are centred.
    """
    if not items:
        raise ValueError("need at least one frame to pad")
    max_h = max(occ.shape[0] for occ, _ in items)
    max_l = max(occ.shape[1] for occ, _ in items)
    max_w = max(occ.shape[2] for occ, _ in items)
    out: list[tuple[np.ndarray, np.ndarray]] = []
    for i, (occ, rgb) in enumerate(items):
        if occ.ndim != 3 or rgb.shape != occ.shape:
            raise ValueError(f"frame {i}: occ and rgb must have the same 3D shape")
        h, l, w = occ.shape
        if (h, l, w) == (max_h, max_l, max_w):
            out.append((occ, rgb))
            continue
        new_occ = np.zeros((max_h, max_l, max_w), dtype=bool)
        new_rgb = np.zeros((max_h, max_l, max_w), dtype=rgb.dtype)
        y0 = (max_l - l) // 2
        x0 = (max_w - w) // 2
        new_occ[:h, y0 : y0 + l, x0 : x0 + w] = occ
        new_rgb[:h, y0 : y0 + l, x0 : x0 + w] = rgb
        out.append((new_occ, new_rgb))
    return out


def pack_frames(strips: list[Strip]) -> Strip:
    """Stack frame strips vertically into one strip (one row per frame).

    All strips must share the same slice_w, slice_h and count; otherwise a
    ValueError names the offending frame.
    """
    if not strips:
        raise ValueError("need at least one frame strip to pack")
    ref = strips[0]
    for i, st in enumerate(strips[1:], start=1):
        if (st.count, st.slice_w, st.slice_h) != (ref.count, ref.slice_w, ref.slice_h):
            raise ValueError(
                f"frame {i} does not match frame 0: got count={st.count}, slice={st.slice_w}x{st.slice_h}, "
                f"expected count={ref.count}, slice={ref.slice_w}x{ref.slice_h}"
            )
    rgba = np.concatenate([st.rgba for st in strips], axis=0)
    return Strip(rgba=rgba, count=ref.count, slice_w=ref.slice_w, slice_h=ref.slice_h)


def _solid(view: np.ndarray) -> np.ndarray:
    return view != EMPTY


def carve(views: dict[str, np.ndarray]) -> np.ndarray:
    """The occupancy a set of four views describes. Shape (H, L, W), z = 0 at ground.

    A voxel is solid only if the top view covers its footprint AND the side view
    covers its length at that height AND either end view covers its width at
    that height. Front and mirrored back are one outline: a cape or sword shown
    by only one of them must not be erased by the other. Each view is a shadow
    of the solid, so their intersection is the tightest guess available.
    """
    top, side, front, back = (_solid(views[k]) for k in ("top", "side", "front", "back"))
    back = back[:, ::-1]  # the back view looks the other way; align it with the front
    h, l = side.shape
    w = front.shape[1]
    if top.shape != (l, w) or back.shape != (h, w):
        raise ValueError(
            f"views disagree: top {top.shape} should be {(l, w)}, back {back.shape} should be {(h, w)}"
        )
    occ = np.zeros((h, l, w), dtype=bool)
    for z in range(h):
        row = h - 1 - z  # ground slice is the bottom row of a side view
        along = side[row][:, None]  # how far back the object reaches at this height
        across = (front[row] | back[row])[None, :]  # either end keeps its own outline
        occ[z] = top & along & across
    return occ


def carve_three_views(views: dict[str, np.ndarray]) -> np.ndarray:
    """The occupancy three views describe (side, front, back), shape (H, L, W).

    Without a top view nothing says where the solid stops along its length or
    width, so a voxel survives wherever the side view and both end views agree
    at that height. The result holds the four-view carve of the same views,
    and can be larger: a floor the side view shows is filled across the whole
    width the end views allow. Nothing here is made up; it is the most the
    three views can tell.
    """
    missing = {"side", "front", "back"} - set(views)
    if missing:
        raise ValueError(f"carve_three_views needs side, front and back views, missing: {sorted(missing)}")
    side, front, back = (_solid(views[k]) for k in ("side", "front", "back"))
    # This API takes the back as drawn, looking the other way. Align it with
    # the front before carving; every caller passes the view as loaded.
    back = back[:, ::-1]
    h, l = side.shape
    w = front.shape[1]
    if back.shape != (h, w):
        raise ValueError(f"views disagree: back {back.shape} should be {(h, w)}")
    occ = np.zeros((h, l, w), dtype=bool)
    for z in range(h):
        row = h - 1 - z
        # The front and mirrored back are one drawn outline: retain anything
        # either shows, including a sword or cape drawn on one end only.
        occ[z] = side[row][:, None] & (front[row] | back[row])[None, :]
    return occ


def paint(model: Model, views: dict[str, np.ndarray], occ: np.ndarray) -> np.ndarray:
    """Give every carved voxel a colour, shape (H, L, W) of 0xRRGGBB.

    Each outside voxel takes the colour of the view that looks straight at its
    closest face (see faces.paint_faces).
    """
    return paint_faces(views, occ)


def pack(rgb: np.ndarray, occ: np.ndarray, palette: np.ndarray | None = None) -> Strip:
    """Pack the carved volume into one strip: ground slice left, roof right.

    Height shading is one multiply per slice, brighter as the slice goes up, so
    the stack reads as a lit solid without a light per pixel. Empty voxels stay
    fully transparent -- the strip is a cut-out, not a rectangle. When a palette
    is supplied, shaded pixels are mapped back to its nearest visible colour.
    """
    h, l, w = occ.shape
    rgba = np.zeros((l, h * w, 4), dtype=np.uint8)
    for z in range(h):
        rise = 0.74 + 0.26 * (z / max(1, h - 1))
        solid = occ[z]
        if not solid.any():
            continue
        col = rgb[z]
        r = (col >> 16) & 255
        g = (col >> 8) & 255
        b = col & 255
        # a voxel with nothing above it is a top face and catches the light
        above = np.zeros_like(solid)
        above[:-1] = solid[1:]
        capped = np.where(solid & ~above, 1.06, 1.0)
        k = rise * capped
        band = rgba[:, z * w : (z + 1) * w, :]
        band[..., 0] = np.clip(np.round(r * k), 0, 255).astype(np.uint8)
        band[..., 1] = np.clip(np.round(g * k), 0, 255).astype(np.uint8)
        band[..., 2] = np.clip(np.round(b * k), 0, 255).astype(np.uint8)
        band[..., 3] = np.where(solid, 255, 0).astype(np.uint8)
    if palette is not None:
        colours = np.unique(np.asarray(palette, dtype=np.int32))
        colours = colours[colours != EMPTY]
        if not len(colours) and occ.any():
            raise ValueError("palette must contain a visible colour")
        if len(colours):
            palette_rgb = np.stack(((colours >> 16) & 255, (colours >> 8) & 255, colours & 255), axis=1)
            shown = rgba[..., 3] > 0
            # Match each distinct shaded colour once, not every voxel against
            # every palette entry; a large strip can contain millions of pixels.
            unique, inverse = np.unique(rgba[shown, :3], axis=0, return_inverse=True)
            mapped = np.empty_like(unique)
            for start in range(0, len(unique), 4096):
                chunk = unique[start:start + 4096].astype(np.int32)
                distance = ((chunk[:, None, :] - palette_rgb[None, :, :]) ** 2).sum(axis=2)
                mapped[start:start + len(chunk)] = palette_rgb[distance.argmin(axis=1)]
            rgba[shown, :3] = mapped[inverse]
    return Strip(rgba=rgba, count=h, slice_w=w, slice_h=l)


def hull_extras(model: Model, occ: np.ndarray) -> int:
    """Voxels the carve invented that were not in the model.

    Zero means the four views describe the model exactly. A positive count is
    not a bug in the carve: it is the honest limit of looking from four
    directions, and it means the views cannot tell two different solids apart.
    """
    return int(np.count_nonzero(occ & ~model.solid))


def missing_voxels(model: Model, occ: np.ndarray) -> int:
    """Model voxels the carve dropped. Anything but zero is a real bug."""
    return int(np.count_nonzero(model.solid & ~occ))


def thin_parts(occ: np.ndarray) -> int:
    """Voxels that are only one wide in x, y or z, which blink as the stack turns."""
    if occ.size == 0:
        return 0
    pad = np.pad(occ, 1, constant_values=False)
    mid = pad[1:-1, 1:-1, 1:-1]
    thin_x = mid & ~pad[1:-1, 1:-1, :-2] & ~pad[1:-1, 1:-1, 2:]
    thin_y = mid & ~pad[1:-1, :-2, 1:-1] & ~pad[1:-1, 2:, 1:-1]
    thin_z = mid & ~pad[:-2, 1:-1, 1:-1] & ~pad[2:, 1:-1, 1:-1]
    return int(np.count_nonzero(thin_x | thin_y | thin_z))


def repair_thin_parts(occ: np.ndarray, views: dict[str, np.ndarray]) -> tuple[np.ndarray, int]:
    """Thicken isolated axes only at positions supported by all four views.

    Returns a new occupancy mask and the number of thin voxels still present
    because at least one needed neighbour is outside the grid or unsupported.
    The input is not changed; existing voxels are never removed.
    """
    missing = {"top", "side", "front", "back"} - views.keys()
    if missing:
        raise ValueError(f"repair needs all four views, missing: {sorted(missing)}")
    if occ.ndim != 3:
        raise ValueError("occupancy must have shape (height, length, width)")
    h, length, width = occ.shape
    if (views["top"].shape != (length, width) or views["side"].shape != (h, length)
            or views["front"].shape != (h, width) or views["back"].shape != (h, width)):
        raise ValueError("view dimensions do not match occupancy")
    allowed = (_solid(views["top"])[None, :, :]
               & _solid(views["side"])[::-1, :, None]
               & _solid(views["front"])[::-1, None, :]
               & _solid(views["back"])[::-1, None, ::-1])
    repaired = np.asarray(occ, dtype=bool).copy()
    shape = repaired.shape
    while True:
        changed = False
        for position in np.argwhere(repaired):
            voxel = tuple(int(value) for value in position)
            for axis in range(3):
                neighbours = []
                for offset in (-1, 1):
                    candidate = list(voxel)
                    candidate[axis] += offset
                    if 0 <= candidate[axis] < shape[axis]:
                        neighbours.append(tuple(candidate))
                if any(repaired[point] for point in neighbours):
                    continue
                for point in neighbours:
                    if allowed[point]:
                        repaired[point] = True
                        changed = True
                        break
        if not changed:
            break
    return repaired, thin_parts(repaired)


def count_key_pixels(strip: Strip) -> int:
    """Pixels still showing the flat cut-out colour. Must be zero."""
    rgb = strip.rgba[..., :3].astype(np.int32)
    key = np.array([(KEY >> 16) & 255, (KEY >> 8) & 255, KEY & 255])
    return int(np.count_nonzero((strip.rgba[..., 3] > 0) & (np.abs(rgb - key).max(axis=-1) == 0)))


def build(model: Model) -> tuple[Strip, np.ndarray]:
    """Model in, packed strip and carved occupancy out."""
    from voxel_rover import project

    views = project(model)
    occ, _ = repair_thin_parts(carve(views), views)
    return pack(paint(model, views, occ), occ), occ
