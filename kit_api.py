#!/usr/bin/env python3
"""Shared views-to-strip API used by build.py, server.py, and the browser worker."""

from __future__ import annotations

import io
import json
import re
import zipfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from blink import blink_report
from carve import (
    Strip,
    carve,
    carve_three_views,
    count_key_pixels,
    hull_extras,
    missing_voxels,
    pack,
    paint,
    repair_thin_parts,
    thin_parts,
)
from check_views import check_views
from palette import one_palette
from view_sheet import load_views_from_rgb, shrink_views
from voxel_rover import Model

MAX_STRIP_W = 16384
MAX_OUTLINE_LOST_PIXELS = 4
MAX_OUTLINE_LOST_SHARE = 0.02
MAX_SIDE_LOST_SHARE = 0.02
DEFAULT_HEIGHT = 64
DEFAULT_SQUASH = 0.75
DEFAULT_SPACING = 1.0


def hollow_voxels(strip: Strip, occ: np.ndarray) -> int:
    """Carved voxels whose strip pixel is black, which shows as a hole in the stack."""
    h = occ.shape[0]
    black = np.zeros(occ.shape, dtype=bool)
    for z in range(h):
        band = strip.rgba[:, z * strip.slice_w : (z + 1) * strip.slice_w, :3]
        black[z] = occ[z] & (band.max(axis=-1) == 0)
    return int(black.sum())


def side_pixels_lost(views: dict[str, np.ndarray]) -> int:
    """Side pixels at heights where neither end view shows any outline."""
    side, front, back = (views[k] != 0 for k in ("side", "front", "back"))
    if back.shape != front.shape:
        raise ValueError("front and back views must be the same size")
    agree = (front | back).any(axis=1)
    return int((side & ~agree[:, None]).sum())


def outline_pixels_lost(views: dict[str, np.ndarray]) -> dict[str, int]:
    """Front and mirrored-back pixels that the side view cannot retain."""
    side = views["side"] != 0
    heights = side.any(axis=1)
    return {
        f"{name}_pixels_lost": int(((views[name] != 0) & ~heights[:, None]).sum())
        for name in ("front", "back")
    }


def strip_problems(strip: Strip, checks: dict, max_width: int = MAX_STRIP_W) -> list[str]:
    """Sentences naming what makes a strip unusable. Empty means it is usable."""
    problems: list[str] = []
    width = int(strip.rgba.shape[1])
    height = int(strip.rgba.shape[0])
    if width > max_width:
        problems.append(
            f"strip is {width} px wide, over the {max_width} px a texture can hold: "
            "shrink the sheet (fewer pixels tall) and build again"
        )
    if height > max_width:
        problems.append(
            f"strip is {height} px tall, over the {max_width} px a texture can hold: "
            "use fewer frames or lower --height and build again"
        )
    if checks["key_pixels"] != 0:
        problems.append(f"{checks['key_pixels']} strip pixels still show the key colour")
    if checks["hollow_voxels"] != 0:
        problems.append(f"{checks['hollow_voxels']} carved voxels have no colour and would show as holes")
    lost = checks.get("side_pixels_lost", 0)
    side_total = checks.get("side_pixels", 0)
    if "side_pixels_lost" in checks and side_total and lost > side_total * MAX_SIDE_LOST_SHARE:
        problems.append(
            f"{lost} of {side_total} side-view pixels are cut away because the front and back views "
            "disagree at those heights: the views are not of the same figure"
        )
    for name in ("front", "back"):
        lost = checks.get(f"{name}_pixels_lost", 0)
        total = int(checks.get(f"{name}_pixels", 0))
        if f"{name}_pixels" in checks and total == 0:
            problems.append(f"the {name} view is empty: the sheet has no {name} outline to carve")
        if f"{name}_pixels_lost" in checks and total and lost > max(MAX_OUTLINE_LOST_PIXELS, total * MAX_OUTLINE_LOST_SHARE):
            problems.append(
                f"{lost} of {total} {name}-view outline pixels are cut away: the side view has no matching height"
            )
    if int((strip.rgba[..., 3] > 0).sum()) == 0:
        problems.append("the carve is empty: the views do not overlap anywhere")
    return problems


def outside_colour_counts(model: Model, rgb: np.ndarray, occ: np.ndarray) -> tuple[int, int]:
    """Count model voxels on the outside (at least one empty 6-neighbour) and how many match colour."""
    solid = model.solid
    if not solid.any():
        return 0, 0
    pad = np.pad(solid, 1, constant_values=False)
    exposed = solid & (
        ~pad[:-2, 1:-1, 1:-1] | ~pad[2:, 1:-1, 1:-1]
        | ~pad[1:-1, :-2, 1:-1] | ~pad[1:-1, 2:, 1:-1]
        | ~pad[1:-1, 1:-1, :-2] | ~pad[1:-1, 1:-1, 2:]
    )
    outside = int(np.count_nonzero(exposed))
    right = int(np.count_nonzero(exposed & occ & (rgb == model.rgb)))
    return outside, right


def measure_blink(occ: np.ndarray, squash: float = DEFAULT_SQUASH, spacing: float = DEFAULT_SPACING) -> tuple[dict, int | None]:
    """Measure thin-part vanishing at 1x, then 2x and 3x only if needed."""
    first = blink_report(occ, scale=1, turns=64, squash=squash, spacing=spacing)
    if first["vanishing"] == 0:
        return first, 1
    for scale in (2, 3):
        report = blink_report(occ, scale=scale, turns=64, squash=squash, spacing=spacing)
        if report["vanishing"] == 0:
            return first, scale
    return first, None


def strip_from_views(views: dict[str, np.ndarray], colours: int | None = None) -> tuple[Strip, np.ndarray]:
    """Views in, packed strip and carved occupancy out."""
    if colours is not None:
        views = one_palette(views, colours)
    occ = carve(views) if "top" in views else carve_three_views(views)
    if "top" in views:
        occ, _ = repair_thin_parts(occ, views)
    rgb = paint(Model(rgb=np.zeros(occ.shape, dtype=np.int32)), views, occ)
    palette = np.unique(np.concatenate([view.ravel() for view in views.values()])) if colours is not None else None
    return pack(rgb, occ, palette=palette), occ


def views_to_strip(
    views: dict[str, np.ndarray],
    name: str,
    *,
    height: int = DEFAULT_HEIGHT,
    colours: int | None = None,
    max_width: int = MAX_STRIP_W,
    source: dict[str, Any] | None = None,
    side_faces: str = "right",
    notes: list[str] | None = None,
    compute_blink: bool = True,
) -> tuple[bytes | None, dict[str, Any] | None, list[str]]:
    """Checks, shrink, carve, paint, measure, and build PNG bytes + metadata JSON.

    Returns (png_bytes, meta, problems). When problems is non-empty, png_bytes
    and meta may be None (if refused before carving) or hold the measured output
    (if a post-carve strip check failed).
    """
    safe_name = re.sub(r"[^A-Za-z0-9_-]", "_", name or "sheet") or "sheet"
    if height < 1:
        return None, None, ["height must be at least 1 pixel"]
    if colours is not None and not 1 <= colours <= 256:
        return None, None, ["colours must be between 1 and 256"]

    disagree = check_views(views)
    if disagree:
        return None, None, list(disagree)

    work_views = shrink_views(views, height)
    too_wide = int(work_views["side"].shape[0]) * int(work_views["front"].shape[1])
    if too_wide > max_width:
        return None, None, [
            f"strip would be {too_wide} px wide, over the {max_width} px a texture can hold: "
            "lower --height and build again"
        ]

    try:
        strip, occ = strip_from_views(work_views, colours=colours)
    except ValueError as err:
        return None, None, [str(err)]

    checks: dict[str, Any] = {
        "missing_voxels": None,
        "hull_extras": None,
        "thin_parts": thin_parts(occ),
        "repair_refused": thin_parts(occ) if "top" in work_views else None,
        "key_pixels": count_key_pixels(strip),
        "hollow_voxels": hollow_voxels(strip, occ),
        "side_pixels": int((work_views["side"] != 0).sum()),
        "side_pixels_lost": side_pixels_lost(work_views),
        "front_pixels": int((work_views["front"] != 0).sum()),
        "back_pixels": int((work_views["back"] != 0).sum()),
        **outline_pixels_lost(work_views),
    }
    min_scale: int | None = None
    if compute_blink:
        blink_1x, min_scale = measure_blink(occ, squash=DEFAULT_SQUASH, spacing=DEFAULT_SPACING)
        checks["blink"] = blink_1x

    h, l, w = occ.shape
    src_meta: dict[str, Any] = {
        "w": int(w),
        "l": int(l),
        "h": int(h),
        "sheet": None,
        "top_view": "top" in work_views,
        "height": int(height),
        "side_faces": side_faces,
    }
    if notes:
        src_meta["notes"] = list(notes)
    if source:
        src_meta.update(source)

    meta: dict[str, Any] = {
        "name": safe_name,
        "count": strip.count,
        "slice_w": strip.slice_w,
        "slice_h": strip.slice_h,
        "strip_w": int(strip.rgba.shape[1]),
        "strip_h": int(strip.rgba.shape[0]),
        "squash": DEFAULT_SQUASH,
        "spacing": DEFAULT_SPACING,
        "source": src_meta,
        "checks": checks,
    }
    if compute_blink:
        meta["min_scale"] = min_scale

    problems = strip_problems(strip, checks, max_width=max_width)
    buf = io.BytesIO()
    Image.fromarray(strip.rgba, mode="RGBA").save(buf, format="PNG")
    return buf.getvalue(), meta, problems


def sheet_to_strip(
    rgb_array: np.ndarray,
    name: str,
    *,
    side_faces: str = "right",
    height: int = DEFAULT_HEIGHT,
    colours: int | None = None,
    max_width: int = MAX_STRIP_W,
    source: dict[str, Any] | None = None,
    compute_blink: bool = True,
) -> tuple[bytes | None, dict[str, Any] | None, list[str]]:
    """Cut an RGB numpy array sheet into views and build the strip + metadata."""
    notes: list[str] = []
    try:
        views = load_views_from_rgb(rgb_array, side_faces=side_faces, notes=notes)
    except (ValueError, OSError) as err:
        return None, None, [str(err)]
    return views_to_strip(
        views,
        name,
        height=height,
        colours=colours,
        max_width=max_width,
        source=source,
        side_faces=side_faces,
        notes=notes,
        compute_blink=compute_blink,
    )


def strip_to_zip_bytes(png_bytes: bytes, meta: dict[str, Any], name: str) -> bytes:
    """Pack <name>_strip.png and <name>_strip.json into a zip archive."""
    safe_name = re.sub(r"[^A-Za-z0-9_-]", "_", name or "sheet") or "sheet"
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(f"{safe_name}_strip.png", png_bytes)
        z.writestr(f"{safe_name}_strip.json", json.dumps(meta, indent=2) + "\n")
    return out.getvalue()
