#!/usr/bin/env python3
"""Cut a four-view picture sheet into the four views the carver takes.

  python3 view_sheet.py art/courier_bot_f1_views.png   -> prints the size of each view

The sheet is one picture with the object seen from above, from the side, from
the front and from the back, in that order in one row, drawn on one flat key
colour (magenta #ff00ff by default). This file only cuts pictures: it never
carves. `carve.carve` does that, on what comes out of here.

The views that come out carry the picture's own colours, so one pixel is one
voxel face with no palette step in between. 0 means empty, the same as
`voxel_rover.project` gives. Pure black (#000000) is refused, because the kit
reads 0 as empty: a black shape would silently turn into a hole. Use a black
that is slightly off, such as #050505.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

from voxel_rover import EMPTY, KEY

# How far a pixel may be from the key colour and still count as background.
# A JPEG smears a hard edge by a few steps per channel, so an exact match
# would leave a fringe of half-magenta pixels around every shape.
TOLERANCE = 32
# An outline pixel that is more than this share key colour is fringe, not art.
# Edge pixels in a picture are a blend of the art just inside and the
# background, and a JPEG smears that blend outward by a pixel or two; a pixel
# that is mostly key colour is cut, and the cut repeats until none is left.
EDGE_SHARE = 0.5
# How far the art a fringe pixel is compared with may be, in pixels. A JPEG
# smears two pixels out, and those pixels are already outside the shape.
EDGE_RADIUS = 3
MAX_PASSES = 16
# Empty columns between two parts of one view are narrower than this.
MIN_GAP = 2
# A group of pixels with less than this share of the biggest view's pixels is
# a speck of noise in the background, not a view.
MIN_VIEW_SHARE = 0.02
# Groups of fewer pixels than this are specks of noise, not parts of a view.
# A lone pixel is always noise. A group of 2 or 3 that reaches far from the key
# colour (SPECK_REACH) is a real small part of the art and stays.
MIN_BLOB = 4
# A small group is still kept when it holds a pixel farther from the key
# colour than tolerance * SPECK_REACH. JPEG noise around a shape is key colour
# plus ringing (about 60 steps away in the tests, with the cut at 32), while
# a real small part of the art is far from the key: the kit's own rover sheet
# has a two-pixel plate 192 steps away, and dropping it shortened the view.
SPECK_REACH = 3
# More row stretches than this means a noisy / dotted background, not sprite art.
MAX_RUNS = 100_000


def fit_top(top: np.ndarray, length: int, width: int) -> tuple[np.ndarray, str | None]:
    """Resize a top view by nearest pixels if each side is off by <= max(2 px, 3%)."""
    cur_l, cur_w = top.shape
    if (cur_l, cur_w) == (length, width):
        return top, None
    max_dl = max(2, int(length * 0.03))
    max_dw = max(2, int(width * 0.03))
    if abs(cur_l - length) > max_dl or abs(cur_w - width) > max_dw:
        raise ValueError(
            f"the top view is {cur_w} wide and {cur_l} long, "
            f"but the side view says {length} long and the front view says {width} wide"
        )
    ys = np.minimum((np.arange(length) * cur_l) // length, cur_l - 1)
    xs = np.minimum((np.arange(width) * cur_w) // width, cur_w - 1)
    fitted = top[np.ix_(ys, xs)]
    return fitted, f"top view fitted from {cur_w}x{cur_l} to {width}x{length}"


def _runs(line: np.ndarray) -> list[tuple[int, int]]:
    """Start and end (end not included) of each True stretch in a 1-D boolean line."""
    edges = np.diff(np.concatenate(([0], line.astype(np.int8), [0])))
    return list(zip(np.flatnonzero(edges == 1).tolist(), np.flatnonzero(edges == -1).tolist()))


def _key_distance(rgb: np.ndarray, key: int) -> np.ndarray:
    key_rgb = np.array([(key >> 16) & 255, (key >> 8) & 255, key & 255], dtype=np.int32)
    return np.abs(rgb.astype(np.int32) - key_rgb).max(axis=-1)


def _touching_background(solid: np.ndarray) -> np.ndarray:
    """Solid pixels with at least one empty pixel among their eight neighbours."""
    h, w = solid.shape
    pad = np.pad(solid, 1, constant_values=False)
    walled_in = np.ones_like(solid)
    for dy in (0, 1, 2):
        for dx in (0, 1, 2):
            if dy == 1 and dx == 1:
                continue  # the pixel itself
            walled_in &= pad[dy : dy + h, dx : dx + w]
    return solid & ~walled_in


def _window_max(values: np.ndarray, radius: int) -> np.ndarray:
    """The largest value within `radius` steps in each direction, 0 outside the picture."""
    big = np.pad(values, radius, constant_values=0)
    h, w = values.shape
    span = 2 * radius + 1
    rows = np.maximum.reduce([big[i : i + h, :] for i in range(span)])
    return np.maximum.reduce([rows[:, j : j + w] for j in range(span)])


def _fringe(solid: np.ndarray, dist: np.ndarray) -> np.ndarray:
    """Outline pixels that are less than EDGE_SHARE art, judged against the art just inside.

    An outline pixel in a picture is often a blend of the art beside it and
    the background, and a JPEG smears that blend outward by a pixel or two. A
    blend is judged by its key distance: an outline pixel is kept only when it
    is at least EDGE_SHARE as far from the key colour as the art within
    EDGE_RADIUS pixels is. A shape with no inside (a line one pixel wide) has
    no art to compare with and is never fringe.
    """
    edge = _touching_background(solid)
    if not edge.any():
        return edge
    art = _window_max(np.where(solid & ~edge, dist, 0), EDGE_RADIUS)
    return edge & (dist < art * EDGE_SHARE)


def _drop_specks(solid: np.ndarray, min_size: int, faint: np.ndarray | None = None) -> np.ndarray:
    """Remove groups of touching solid pixels smaller than min_size.

    Groups are joined through overlapping row stretches, diagonals included,
    so one speck counts as one group however it is shaped.

    `faint` marks pixels that are still close to the key colour. Without it
    this is a plain size rule. With it, a lone pixel always goes (JPEG ringing
    can put one strong pixel beside a shape), and a group of 2 or 3 pixels
    goes unless it holds a pixel far from the key colour.
    """
    if min_size <= 1 or not solid.any():
        return solid
    edges = np.diff(
        np.concatenate(
            (np.zeros((solid.shape[0], 1), dtype=np.int8), solid.astype(np.int8), np.zeros((solid.shape[0], 1), dtype=np.int8)),
            axis=1,
        ),
        axis=1,
    )
    if int((edges == 1).sum()) > MAX_RUNS:
        raise ValueError("the sheet is full of tiny dots: use one flat background colour")
    runs: list[tuple[int, int, int]] = []  # row, start, end
    per_row: list[list[int]] = []
    for y in range(solid.shape[0]):
        ids = []
        for start, end in _runs(solid[y]):
            ids.append(len(runs))
            runs.append((y, start, end))
        per_row.append(ids)
    parent = list(range(len(runs)))

    def find(a: int) -> int:
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for y in range(1, len(per_row)):
        for i in per_row[y]:
            _, start, end = runs[i]
            for j in per_row[y - 1]:
                _, above_start, above_end = runs[j]
                if start <= above_end and above_start <= end:
                    a, b = find(i), find(j)
                    if a != b:
                        parent[a] = b
    size: dict[int, int] = {}
    bold: dict[int, bool] = {}
    for i, (y, start, end) in enumerate(runs):
        root = find(i)
        size[root] = size.get(root, 0) + end - start
        bold[root] = bold.get(root, False) or faint is None or not bool(faint[y, start:end].all())
    keep = np.zeros_like(solid)
    for i, (y, start, end) in enumerate(runs):
        if size[find(i)] >= min_size or (faint is not None and 2 <= size[find(i)] and bold[find(i)]):
            keep[y, start:end] = True
    return keep


def _blocks(solid: np.ndarray, min_gap: int) -> list[tuple[int, int]]:
    """Column ranges of the views: stretches of used columns, split at wide gaps."""
    found: list[tuple[int, int]] = []
    for start, end in _runs(solid.any(axis=0)):
        if found and start - found[-1][1] < min_gap:
            found[-1] = (found[-1][0], end)
        else:
            found.append((start, end))
    return found


def views_from_sheet(
    rgb: np.ndarray,
    *,
    key: int = KEY,
    tolerance: int = TOLERANCE,
    min_gap: int = MIN_GAP,
    min_view_share: float = MIN_VIEW_SHARE,
    min_blob: int = MIN_BLOB,
    fit: bool = False,
    notes: list[str] | None = None,
) -> dict[str, np.ndarray]:
    """Three or four views from a sheet picture (h, w, 3). Same shape as `voxel_rover.project`.

    The three standing views (side, front, back) are cut to one shared row
    range, so they always come back the same height with a shared ground row.
    A view that is shorter on the sheet gets empty rows at its top; it is never
    stretched. A sheet without a top view comes back with side, front and back
    only: nothing is made up for the missing top. A sheet that holds neither
    three nor four views, or whose top view does not match the length and width
    the other views describe, is refused with a message naming the problem.
    """
    arr = np.asarray(rgb)
    if arr.ndim != 3 or arr.shape[2] < 3:
        raise ValueError(f"a sheet must be a picture with three colour channels, got shape {arr.shape}")
    dist = _key_distance(arr[..., :3], key)
    faint = dist <= tolerance * SPECK_REACH
    solid = _drop_specks(dist > tolerance, min_blob, faint)
    for _ in range(MAX_PASSES):
        fringe = _fringe(solid, dist)
        if not fringe.any():
            break
        solid = _drop_specks(solid & ~fringe, min_blob, faint)
    solid = _drop_specks(solid, min_blob, faint)

    # Pure black is refused only where it is part of a view. Black labels or
    # notes on the background are cut away as specks and do not matter.
    black = arr[..., :3].max(axis=-1) == 0
    if bool((black & solid).any()):
        raise ValueError(
            "a view has pure black (#000000) pixels, and the kit reads black as empty: "
            "a black shape would turn into a hole. Use a black that is slightly off, such as #050505"
        )

    blocks = _blocks(solid, min_gap)
    counts = [int(solid[:, x0:x1].sum()) for x0, x1 in blocks]
    if counts:
        floor = max(counts) * min_view_share
        blocks = [b for b, c in zip(blocks, counts) if c >= floor]
    if len(blocks) not in (3, 4):
        raise ValueError(
            f"found {len(blocks)} views in the sheet, expected 4 "
            "(top, side, front, back in one row, with a clear gap between them) "
            "or 3 (side, front, back)"
        )
    crops = []
    for x0, x1 in blocks:
        rows = np.flatnonzero(solid[:, x0:x1].any(axis=1))
        crops.append((int(rows[0]), int(rows[-1]) + 1, x0, x1))

    def picture(top: int, bottom: int, x0: int, x1: int) -> np.ndarray:
        view = np.zeros((bottom - top, x1 - x0), dtype=np.int32)
        part = arr[top:bottom, x0:x1, :3].astype(np.int32)
        filled = solid[top:bottom, x0:x1]
        packed = (part[..., 0] << 16) | (part[..., 1] << 8) | part[..., 2]
        view[filled] = packed[filled]  # picked one pixel at a time, or numpy reads the whole picture as one item
        return view

    has_top = len(crops) == 4
    standing = crops[1:] if has_top else crops  # side, front, back
    top_row = min(c[0] for c in standing)
    bottom_row = max(c[1] for c in standing)
    # The two end views look at the same object from each end, so they must
    # come back the same width. A sheet whose back view is a pixel narrower
    # gets empty columns added on both sides here, centred on the view; it is
    # never stretched. The columns are added with key colour so an edge
    # pixel in the sheet is not used.
    width_ends = max(standing[1][3] - standing[1][2], standing[2][3] - standing[2][2])
    pad = width_ends  # enough for any centring, and for an edge view
    key_rgb = np.array([(key >> 16) & 255, (key >> 8) & 255, key & 255], dtype=arr.dtype)
    padded = np.empty((arr.shape[0], arr.shape[1] + 2 * pad, arr.shape[2]), dtype=arr.dtype)
    padded[:, pad : pad + arr.shape[1]] = arr
    padded[:, :pad] = key_rgb
    padded[:, pad + arr.shape[1] :] = key_rgb
    arr = padded
    solid = np.pad(solid, ((0, 0), (pad, pad)), constant_values=False)

    def end_view(crop: tuple[int, int, int, int]) -> np.ndarray:
        x0, x1 = crop[2] + pad, crop[3] + pad
        left = (width_ends - (x1 - x0)) // 2
        view = picture(top_row, bottom_row, x0 - left, x0 - left + width_ends)
        # The window can reach past the gap into the neighbouring figure when
        # the two end views differ in width by more than the gap. Only the
        # view's own columns are kept; the columns added beside it stay empty.
        view[:, :left] = EMPTY
        view[:, left + (x1 - x0) :] = EMPTY
        return view

    views = {
        "side": picture(top_row, bottom_row, standing[0][2] + pad, standing[0][3] + pad),
        "front": end_view(standing[1]),
        "back": end_view(standing[2]),  # kept as drawn, looking from the rear
    }
    if has_top:
        views = {"top": picture(crops[0][0], crops[0][1], crops[0][2] + pad, crops[0][3] + pad), **views}
    length, width = views["side"].shape[1], views["front"].shape[1]
    if has_top and views["top"].shape != (length, width):
        if fit:
            fitted, note = fit_top(views["top"], length, width)
            views["top"] = fitted
            if note is not None and notes is not None:
                notes.append(note)
        else:
            raise ValueError(
                f"the top view is {views['top'].shape[1]} wide and {views['top'].shape[0]} long, "
                f"but the side view says {length} long and the front view says {width} wide"
            )
    return views


def load_views_from_rgb(
    sheet: np.ndarray,
    *,
    side_faces: str = "right",
    notes: list[str] | None = None,
    **options,
) -> dict[str, np.ndarray]:
    """Cut an RGB numpy array into four views with direction handling."""
    if side_faces not in ("left", "right"):
        raise ValueError("side_faces must be 'left' or 'right'")
    views = views_from_sheet(sheet, fit=True, notes=notes, **options)
    if side_faces == "left":
        views["side"] = views["side"][:, ::-1]
    return views


def load_views(
    path: str | Path,
    *,
    side_faces: str = "right",
    notes: list[str] | None = None,
    **options,
) -> dict[str, np.ndarray]:
    """Read a sheet file and cut it into four views.

    A picture that is already see-through is laid on the key colour first, so
    a cut-out sheet works as well as one painted on magenta.
    """
    key = options.get("key", KEY)
    with Image.open(path) as img:
        img = ImageOps.exif_transpose(img).convert("RGBA")
        back = Image.new("RGBA", img.size, ((key >> 16) & 255, (key >> 8) & 255, key & 255, 255))
        sheet = np.asarray(Image.alpha_composite(back, img).convert("RGB"))
    return load_views_from_rgb(sheet, side_faces=side_faces, notes=notes, **options)


def shrink_views(views: dict[str, np.ndarray], height: int) -> dict[str, np.ndarray]:
    """The same views cut down to `height` rows tall, for a sprite-sized strip.

    A sheet at photo size would carve into a strip thousands of pixels wide.
    Every view is reduced by the same factor, each pixel becoming the average
    of the solid pixels under it, so the views keep agreeing on length and
    width. A pixel that is less than half covered becomes empty, and a colour
    that averages to pure black is lifted, because the kit reads black as
    empty. Views already at or under `height` come back untouched.
    """
    tallest = max(v.shape[0] for v in views.values())
    if tallest <= height:
        return dict(views)
    scale = height / tallest
    out = {}
    for name, view in views.items():
        h, w = view.shape
        size = (max(1, round(w * scale)), max(1, round(h * scale)))
        rgba = np.dstack(
            [
                np.stack([(view >> 16) & 255, (view >> 8) & 255, view & 255], axis=-1).astype(np.uint8),
                np.where(view != EMPTY, 255, 0).astype(np.uint8),
            ]
        )
        small = np.asarray(Image.fromarray(rgba, mode="RGBA").resize(size, Image.BOX)).astype(np.int32)
        packed = (small[..., 0] << 16) | (small[..., 1] << 8) | small[..., 2]
        filled = small[..., 3] >= 128
        shrunk = np.zeros((size[1], size[0]), dtype=np.int32)
        shrunk[filled] = np.maximum(packed[filled], 5)
        out[name] = shrunk
    return out


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 view_sheet.py sheet.png")
    for name, view in load_views(sys.argv[1]).items():
        print(f"{name:6} {view.shape[1]}x{view.shape[0]}, {int((view != EMPTY).sum())} solid pixels")
