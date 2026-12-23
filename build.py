#!/usr/bin/env python3
"""Write a slice strip to art/ and print what it measured.

  python3 build.py                              -> art/rover_strip.png + art/rover_strip.json
  python3 build.py --sheet art/hero_views.png   -> art/hero_strip.png + art/hero_strip.json
  python3 build.py --scale 3                    -> also save a 3x nearest-neighbour strip

Without --sheet it builds the voxel rover and also saves its four views as
art/rover_views.png. With --sheet it takes the four views from a picture sheet
instead (see view_sheet.py) and carves those.

The JSON beside the PNG is the contract with the viewer: slice count, slice
size, and the camera numbers the loop needs. A viewer that reads the count from
here can never slice mid-frame, whatever the artist exports later.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

from blink import blink_report
from carve import (
    Strip,
    build,
    carve,
    carve_three_views,
    count_key_pixels,
    hull_extras,
    missing_voxels,
    pack,
    pack_frames,
    pad_same_size,
    paint,
    repair_thin_parts,
    thin_parts,
)
from check_views import check_views
from hero_model import estimated_hero
from palette import one_palette
from view_sheet import load_views, shrink_views
from voxel_rover import KEY, Model, dune_rover, project

ROOT = Path(__file__).resolve().parent
ART = ROOT / "art"


def save_png(rgba: np.ndarray, path: Path, scale: int = 1) -> None:
    """Save an RGBA array, optionally enlarged by a whole number with no blur."""
    img = Image.fromarray(rgba, mode="RGBA")
    if scale > 1:
        img = img.resize((img.width * scale, img.height * scale), Image.NEAREST)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)


def views_sheet(views: dict[str, np.ndarray], gap: int = 6) -> np.ndarray:
    """The four views in one row on the flat key colour, top, side, front, back."""
    order = ["top", "side", "front", "back"]
    height = max(views[k].shape[0] for k in order)
    width = sum(views[k].shape[1] for k in order) + gap * (len(order) - 1)
    key = np.array([(KEY >> 16) & 255, (KEY >> 8) & 255, KEY & 255], dtype=np.uint8)
    sheet = np.zeros((height, width, 4), dtype=np.uint8)
    sheet[..., :3] = key
    sheet[..., 3] = 255
    x = 0
    for name in order:
        v = views[name]
        vh, vw = v.shape
        block = np.zeros((vh, vw, 4), dtype=np.uint8)
        block[..., :3] = np.stack(
            [(v >> 16) & 255, (v >> 8) & 255, v & 255], axis=-1
        ).astype(np.uint8)
        block[..., 3] = np.where(v != 0, 255, 0).astype(np.uint8)
        sheet[:vh, x : x + vw] = block
        x += vw + gap
    return sheet


def hollow_voxels(strip: Strip, occ: np.ndarray) -> int:
    """Carved voxels whose strip pixel is black, which shows as a hole in the stack.

    paint() gives a buried voxel the side view's colour; where the side view has
    nothing at that spot the voxel would stay black, so the count is reported.
    """
    h = occ.shape[0]
    black = np.zeros(occ.shape, dtype=bool)
    for z in range(h):
        band = strip.rgba[:, z * strip.slice_w : (z + 1) * strip.slice_w, :3]
        black[z] = occ[z] & (band.max(axis=-1) == 0)
    return int(black.sum())


# The widest strip a game texture can be expected to hold. A sheet at photo
# size carves into a strip far wider than this; it is built, then reported as
# not usable, because a viewer cannot load it.
MAX_STRIP_W = 16384

# A drawn end-view pixel is lost when no side-view depth at its height keeps
# it. Allow only a very small number of isolated mismatched pixels.
MAX_OUTLINE_LOST_PIXELS = 4
MAX_OUTLINE_LOST_SHARE = 0.02
MAX_SIDE_LOST_SHARE = 0.02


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


def strip_problems(strip: Strip, checks: dict) -> list[str]:
    """Sentences naming what makes a strip unusable. Empty means it is usable."""
    problems = []
    width = int(strip.rgba.shape[1])
    height = int(strip.rgba.shape[0])
    if width > MAX_STRIP_W:
        problems.append(
            f"strip is {width} px wide, over the {MAX_STRIP_W} px a texture can hold: "
            "shrink the sheet (fewer pixels tall) and build again"
        )
    if height > MAX_STRIP_W:
        problems.append(
            f"strip is {height} px tall, over the {MAX_STRIP_W} px a texture can hold: "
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


def measure_blink(occ: np.ndarray, squash: float = 0.75, spacing: float = 1.0) -> tuple[dict, int | None]:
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
    """Views in, packed strip and carved occupancy out.

    A picture sheet has no voxel model behind it, so the carved occupancy is
    the model: every voxel in it is a voxel the views asked for. A sheet with
    no top view is carved from side, front and back only (see
    carve.carve_three_views). If colours is set, reduce views before carving
    and keep shaded pixels in the same palette.
    """
    if colours is not None:
        views = one_palette(views, colours)
    occ = carve(views) if "top" in views else carve_three_views(views)
    if "top" in views:
        occ, _ = repair_thin_parts(occ, views)
    rgb = paint(Model(rgb=np.zeros(occ.shape, dtype=np.int32)), views, occ)
    palette = np.unique(np.concatenate([view.ravel() for view in views.values()])) if colours is not None else None
    return pack(rgb, occ, palette=palette), occ


def main() -> int:
    ap = argparse.ArgumentParser(description="Build a slice strip.")
    ap.add_argument("--out", default=None, help="strip PNG (default: art/<name>_strip.png)")
    ap.add_argument("--json", default=None, help="JSON beside it (default: same name as the strip)")
    ap.add_argument("--scale", type=int, default=1, help="also save an enlarged copy")
    ap.add_argument("--sheet", default=None, help="cut the views from this sheet picture instead of the rover")
    ap.add_argument("--side-faces", choices=("left", "right"), default="right",
                    help="direction the nose points in the sheet's side view")
    ap.add_argument("--compare-hero-estimate", action="store_true",
                    help="compare a sheet to the hand-shaped hero estimate (32x21x64 only)")
    ap.add_argument("--height", type=int, default=64,
                    help="cut a sheet's views down to this many pixels tall before carving (default 64)")
    ap.add_argument("--colours", type=int, default=None,
                    help="limit visible strip colours to this shared palette size (1 to 256)")
    ap.add_argument("--views", default=None, help="where to save the rover's four views (default: art/rover_views.png)")
    args = ap.parse_args()
    if args.colours is not None and not 1 <= args.colours <= 256:
        ap.error("--colours must be between 1 and 256")
    if args.compare_hero_estimate and not args.sheet:
        ap.error("--compare-hero-estimate requires --sheet")

    # --sheet is always a picture to read. A missing or mistyped path is an
    # error, never a place to write: it must never leave a stand-in picture
    # where the person's own sheet should be. --views is where the rover's
    # views are saved.
    if args.sheet and not Path(args.sheet).is_file():
        print(f"no sheet at {args.sheet}: give the path of a four-view picture that exists")
        print("result    FAIL")
        return 2

    if args.sheet:
        sheet_path = Path(args.sheet)
        name = sheet_path.stem.removesuffix("_views") or "sheet"
        try:
            views = load_views(sheet_path, **({"side_faces": "left"} if args.side_faces == "left" else {}))
        except ValueError as err:
            print(f"sheet refused: {err}")
            print("result    FAIL")
            return 1
        # A sheet at photo size would carve into a strip thousands of pixels
        # wide. The views are cut down to sprite size first, by the same factor
        # for every view, so they still agree on length and width.
        # A sheet whose views disagree is refused here, before any carving. It is
        # checked at full size: shrinking first rounds a small mistake away.
        disagree = check_views(views)
        if disagree:
            for sentence in disagree:
                print(f"sheet refused: {sentence}")
            print("result    FAIL")
            return 1
        views = shrink_views(views, args.height)
        # The strip's width is known from the views alone (slices x slice
        # width). A sheet too big for a texture is refused here, before any
        # carving, so no unusable strip picture is left behind as if it were
        # a result.
        too_wide = views["side"].shape[0] * views["front"].shape[1]
        if too_wide > MAX_STRIP_W:
            print(f"problem   strip would be {too_wide} px wide, over the {MAX_STRIP_W} px a texture can hold: "
                  "lower --height and build again")
            print("result    FAIL")
            return 1
        strip, occ = strip_from_views(views, colours=args.colours)
        h, l, w = occ.shape  # carve returns (height, length, width)
        model = None
        has_top = "top" in views
    else:
        name = "rover"
        model = dune_rover()
        views = project(model)
        strip, occ = build(model) if args.colours is None else strip_from_views(views, colours=args.colours)
        w, l, h = model.size

    estimate_checks = None
    if args.compare_hero_estimate:
        estimate = estimated_hero()
        if estimate.solid.shape != occ.shape:
            print(f"problem   hero estimate is {estimate.size}; sheet is {(w, l, h)}")
            print("result    FAIL")
            return 1
        estimate_checks = {
            "kind": "hand-shaped estimate, not ground truth",
            "model_voxels": int(estimate.solid.sum()),
            "model_voxels_outside_carve": missing_voxels(estimate, occ),
            "carved_voxels_outside_model": hull_extras(estimate, occ),
        }

    out = Path(args.out) if args.out else ART / f"{name}_strip.png"
    json_path = Path(args.json) if args.json else out.with_suffix(".json")
    if out.exists() or json_path.exists():
        # A sheet named hero_views.png writes art/hero_strip.png, the strip the
        # Godot viewer reads. Say so, so replacing it is never a surprise.
        print(f"replaces  existing {out if out.exists() else json_path}")
    save_png(strip.rgba, out)
    if args.scale > 1:
        save_png(strip.rgba, out.with_name(f"{out.stem}_{args.scale}x{out.suffix}"), args.scale)
    if model is not None:
        save_png(views_sheet(views), Path(args.views) if args.views else ART / "rover_views.png")

    # missing_voxels and hull_extras compare the carve with a model that was
    # built first. A sheet has no such model, so those two numbers are unknown
    # (null), not zero. The three that need only the views are still measured.
    blink_1x, min_scale = measure_blink(occ, squash=0.75, spacing=1.0)
    outside_voxels = None
    outside_colour_right = None
    if model is not None:
        painted_rgb = paint(model, views, occ)
        outside_voxels, outside_colour_right = outside_colour_counts(model, painted_rgb, occ)

    checks = {
        "missing_voxels": missing_voxels(model, occ) if model is not None else None,
        "hull_extras": hull_extras(model, occ) if model is not None else None,
        "thin_parts": thin_parts(occ),
        # Four-view builds have exhausted every supported repair at this point.
        # Three-view sheets cannot authorize four-view thickening.
        "repair_refused": thin_parts(occ) if "top" in views else None,
        "key_pixels": count_key_pixels(strip),
        "hollow_voxels": hollow_voxels(strip, occ),
        "side_pixels": int((views["side"] != 0).sum()),
        "side_pixels_lost": side_pixels_lost(views),
        "front_pixels": int((views["front"] != 0).sum()),
        "back_pixels": int((views["back"] != 0).sum()),
        "blink": blink_1x,
        **outline_pixels_lost(views),
    }
    if model is not None:
        checks["outside_voxels"] = outside_voxels
        checks["outside_colour_right"] = outside_colour_right
    meta = {
        "name": name,
        "count": strip.count,
        "slice_w": strip.slice_w,
        "slice_h": strip.slice_h,
        "strip_w": int(strip.rgba.shape[1]),
        "strip_h": int(strip.rgba.shape[0]),
        "squash": 0.75,
        "spacing": 1.0,
        "min_scale": min_scale,
        "source": {"w": w, "l": l, "h": h, "sheet": args.sheet, "top_view": has_top if model is None else True,
                   "height": args.height if model is None else None, "side_faces": args.side_faces if model is None else "right"},
        "checks": checks,
    }
    if estimate_checks is not None:
        meta["hero_estimate_comparison"] = estimate_checks
    json_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

    c = meta["checks"]
    if model is not None:
        print(f"model     {w}x{l}x{h}, {int(model.solid.sum())} solid voxels")
        print(f"carved    {int(occ.sum())} voxels, missing {c['missing_voxels']}, invented {c['hull_extras']}")
    else:
        print(f"sheet     {args.sheet} ({'four views' if has_top else 'side, front and back only, no top view'})")
        print(f"carved    {int(occ.sum())} voxels from the views (w {w} x l {l} x h {h})")
        print("checks    missing unknown (no source model)")
    if estimate_checks is not None:
        print(f"estimate  {estimate_checks['model_voxels']} model voxels; "
              f"{estimate_checks['model_voxels_outside_carve']} outside the carve; "
              f"{estimate_checks['carved_voxels_outside_model']} carved voxels outside the estimate "
              "(estimate, not ground truth)")
    print(f"strip     {strip.count} slices of {strip.slice_w}x{strip.slice_h} = {meta['strip_w']}x{meta['strip_h']}")
    print(f"art       {out}")
    print(f"meta      {json_path}")
    print(f"checks    thin {c['thin_parts']}, key pixels {c['key_pixels']}, hollow {c['hollow_voxels']}, "
          f"side pixels lost {c['side_pixels_lost']} of {c['side_pixels']} (all want to be small / zero)")
    if c["repair_refused"] is None:
        print("repair    skipped: no top view; thickening needs all four views")
    else:
        print(f"repair    refused {c['repair_refused']} thin voxels: no neighbour supported by all four views "
              "for at least one thin axis")
    if model is not None:
        print(f"outside   {c['outside_colour_right']} of {c['outside_voxels']} outside voxels match model colour")
    b = c["blink"]
    if b["vanishing"] > 0:
        scale_note = f"draw this at {min_scale}x or more" if min_scale is not None else "still vanishes at 3x"
        print(f"blink     {b['vanishing']} of {b['groups']} thin parts disappear at some angle at 1x: {scale_note}")
    else:
        print(f"blink     0 of {b['groups']} thin parts disappear at 1x")
    if c["thin_parts"] > 0:
        print(f"look at   {c['thin_parts']} voxels are only one pixel thick and may blink as the stack turns")
    ok = c["missing_voxels"] in (0, None) and meta["strip_w"] == strip.count * strip.slice_w
    for sentence in strip_problems(strip, c):
        print(f"problem   {sentence}")
        ok = False
    print("result    " + ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
