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
import inspect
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
from kit_api import (
    MAX_OUTLINE_LOST_PIXELS,
    MAX_OUTLINE_LOST_SHARE,
    MAX_SIDE_LOST_SHARE,
    MAX_STRIP_W,
    hollow_voxels,
    measure_blink,
    outline_pixels_lost,
    outside_colour_counts,
    side_pixels_lost,
    strip_from_views,
    strip_problems,
    views_to_strip,
)
from palette import one_palette
from view_sheet import load_views, shrink_views
from vox import VoxError, read_vox, write_vox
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


# Re-exported from kit_api so existing tests and callers keep working:
# hollow_voxels, side_pixels_lost, outline_pixels_lost, outside_colour_counts,
# measure_blink, strip_from_views, strip_problems, MAX_STRIP_W, etc.
_kit_strip_problems = strip_problems


def strip_problems(strip: Strip, checks: dict) -> list[str]:
    """Check strip usability using build.MAX_STRIP_W (so tests can override it)."""
    return _kit_strip_problems(strip, checks, max_width=MAX_STRIP_W)


def parse_clip(spec: str, frame_count: int) -> tuple[str, list[int]]:
    """Parse --clip name=start-end or name=0,1,2 into (name, frame_indices)."""
    if "=" not in spec:
        raise ValueError(f"clip '{spec}' must look like name=0-3")
    name, raw = spec.split("=", 1)
    name = name.strip()
    if not name:
        raise ValueError(f"clip '{spec}' has an empty name")
    indices: list[int] = []
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a_str, b_str = part.split("-", 1)
            a, b = int(a_str), int(b_str)
            if a > b:
                raise ValueError(f"clip '{name}' range {part} goes backwards")
            indices.extend(range(a, b + 1))
        else:
            indices.append(int(part))
    if not indices:
        raise ValueError(f"clip '{name}' has no frame indices")
    bad = [i for i in indices if i < 0 or i >= frame_count]
    if bad:
        raise ValueError(f"clip '{name}' references frame(s) {bad} outside 0..{frame_count - 1}")
    return name, indices


def _checks_for_frame(
    strip: Strip,
    occ: np.ndarray,
    views: dict[str, np.ndarray],
    model: Model | None,
    blink_1x: dict,
) -> dict:
    """Measure all checks for a single frame."""
    outside_voxels = None
    outside_colour_right = None
    if model is not None:
        painted_rgb = paint(model, views, occ)
        outside_voxels, outside_colour_right = outside_colour_counts(model, painted_rgb, occ)
    c = {
        "missing_voxels": missing_voxels(model, occ) if model is not None else None,
        "hull_extras": hull_extras(model, occ) if model is not None else None,
        "thin_parts": thin_parts(occ),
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
        c["outside_voxels"] = outside_voxels
        c["outside_colour_right"] = outside_colour_right
    return c


def _merge_frame_checks(frame_checks: list[dict], frame_min_scales: list[int | None]) -> tuple[dict, int | None]:
    """Keep check names and take the largest numeric value across frames."""
    if len(frame_checks) == 1:
        return frame_checks[0], frame_min_scales[0]
    merged: dict = {}
    for key in frame_checks[0]:
        vals = [fc[key] for fc in frame_checks]
        if key == "blink":
            merged[key] = {
                "groups": max(v["groups"] for v in vals),
                "vanishing": max(v["vanishing"] for v in vals),
                "worst_turns": max(v["worst_turns"] for v in vals),
                "turns": vals[0]["turns"],
                "scale": vals[0]["scale"],
            }
        elif all(v is None for v in vals):
            merged[key] = None
        elif any(v is None for v in vals):
            merged[key] = max(v for v in vals if v is not None)
        else:
            merged[key] = max(vals)
    merged_scale = None if any(s is None for s in frame_min_scales) else max(frame_min_scales)
    return merged, merged_scale


def save_gamemaker_strips(strip: Strip, out: Path) -> list[Path]:
    """Save one <name>_strip<count>.png per frame for GameMaker strip import."""
    slice_h = strip.slice_h
    total_h = int(strip.rgba.shape[0])
    num_frames = max(1, total_h // slice_h)
    base_stem = out.stem.removesuffix("_strip")
    saved: list[Path] = []
    for i in range(num_frames):
        row = strip.rgba[i * slice_h : (i + 1) * slice_h]
        suffix = f"_f{i + 1}" if num_frames > 1 else ""
        gm_path = out.with_name(f"{base_stem}{suffix}_strip{strip.count}.png")
        save_png(row, gm_path)
        saved.append(gm_path)
    return saved


def _build_vox(args: argparse.Namespace) -> int:
    """Build a strip directly from a MagicaVoxel .vox file (no carving)."""
    vox_path = Path(args.vox)
    if not vox_path.is_file():
        print(f"no .vox file at {vox_path}: give the path of a MagicaVoxel .vox file that exists")
        print("result    FAIL")
        return 2
    try:
        vox_frames = read_vox(vox_path.read_bytes())
    except VoxError as err:
        print(f"vox refused: {err}")
        print("result    FAIL")
        return 1

    name = vox_path.stem or "vox"
    models = [Model(rgb=arr) for arr in vox_frames]
    h, l, w = models[0].size[2], models[0].size[1], models[0].size[0]
    if h * w > MAX_STRIP_W:
        print(f"problem   strip would be {h * w} px wide, over the {MAX_STRIP_W} px a texture can hold")
        print("result    FAIL")
        return 1

    frame_strips: list[Strip] = []
    frame_occs: list[np.ndarray] = []
    frame_views: list[dict[str, np.ndarray]] = []
    frame_checks_list: list[dict] = []
    frame_min_scales: list[int | None] = []
    for mdl in models:
        rgb = mdl.rgb
        occ = mdl.solid
        if args.colours is not None:
            v_src = project(mdl)
            v_q = one_palette(v_src, args.colours)
            pal = np.unique(np.concatenate([view.ravel() for view in v_q.values()]))
            fstrip = pack(rgb, occ, palette=pal)
        else:
            fstrip = pack(rgb, occ)
        fviews = project(mdl)
        frame_strips.append(fstrip)
        frame_occs.append(occ)
        frame_views.append(fviews)
        fb, fscale = measure_blink(occ, squash=0.75, spacing=1.0)
        frame_min_scales.append(fscale)
        outside_vox = int(occ.sum())
        c = {
            "missing_voxels": 0,
            "hull_extras": 0,
            "thin_parts": thin_parts(occ),
            "repair_refused": 0,
            "key_pixels": count_key_pixels(fstrip),
            "hollow_voxels": hollow_voxels(fstrip, occ),
            "side_pixels": int((fviews["side"] != 0).sum()),
            "side_pixels_lost": 0,
            "front_pixels": int((fviews["front"] != 0).sum()),
            "back_pixels": int((fviews["back"] != 0).sum()),
            "blink": fb,
            "front_pixels_lost": 0,
            "back_pixels_lost": 0,
            "outside_voxels": outside_vox,
            "outside_colour_right": outside_vox,
        }
        frame_checks_list.append(c)

    strip = frame_strips[0] if len(frame_strips) == 1 else pack_frames(frame_strips)
    if len(frame_strips) > 1 and int(strip.rgba.shape[0]) > MAX_STRIP_W:
        print(f"problem   strip would be {int(strip.rgba.shape[0])} px tall, over the {MAX_STRIP_W} px a texture can hold")
        print("result    FAIL")
        return 1

    clips: dict[str, list[int]] = {}
    for spec in args.clip:
        try:
            cname, cidx = parse_clip(spec, len(frame_strips))
        except ValueError as err:
            print(f"problem   {err}")
            print("result    FAIL")
            return 1
        clips[cname] = cidx

    out = Path(args.out) if args.out else ART / f"{name}_strip.png"
    json_path = Path(args.json) if args.json else out.with_suffix(".json")
    save_png(strip.rgba, out)
    if args.scale > 1:
        save_png(strip.rgba, out.with_name(f"{out.stem}_{args.scale}x{out.suffix}"), args.scale)
    if args.gamemaker:
        for gm_path in save_gamemaker_strips(strip, out):
            print(f"gamemaker {gm_path}")
    if args.vox_out:
        vox_out_path = Path(args.vox_out)
        vox_out_path.parent.mkdir(parents=True, exist_ok=True)
        vox_out_path.write_bytes(write_vox([m.rgb for m in models]))
        print(f"vox       {vox_out_path}")

    checks, min_scale = _merge_frame_checks(frame_checks_list, frame_min_scales)
    meta: dict = {
        "name": name,
        "count": strip.count,
        "slice_w": strip.slice_w,
        "slice_h": strip.slice_h,
        "strip_w": int(strip.rgba.shape[1]),
        "strip_h": int(strip.rgba.shape[0]),
        "squash": 0.75,
        "spacing": 1.0,
        "min_scale": min_scale,
        "source": {
            "w": w, "l": l, "h": h,
            "sheet": None, "vox": str(vox_path),
            "top_view": True, "height": None, "side_faces": "right",
        },
        "checks": checks,
    }
    if len(frame_strips) > 1 or clips:
        meta["frames"] = len(frame_strips)
        meta["fps"] = args.fps
    if clips:
        meta["clips"] = clips
    json_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

    ok = meta["strip_w"] == strip.count * strip.slice_w
    for idx, (fstrip, fc) in enumerate(zip(frame_strips, frame_checks_list)):
        prefix = f"frame {idx}: " if len(frame_strips) > 1 else ""
        for sentence in strip_problems(fstrip, fc):
            print(f"problem   {prefix}{sentence}")
            ok = False
    print(f"vox       {vox_path} ({len(models)} frame{'s' if len(models) != 1 else ''}, {w}x{l}x{h}, "
          f"{int(models[0].solid.sum())} solid voxels)")
    print(f"carved    none (direct .vox), missing 0, invented 0")
    print(f"strip     {strip.count} slices of {strip.slice_w}x{strip.slice_h} = {meta['strip_w']}x{meta['strip_h']}")
    print(f"art       {out}")
    print(f"meta      {json_path}")
    print("result    " + ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


def build_models(
    name: str,
    models: list[Model],
    out: Path,
    json_path: Path,
    *,
    clips: dict[str, list[int]] | None = None,
    fps: int = 8,
    scale: int = 1,
    colours: int | None = None,
    views_path: Path | None = None,
) -> int:
    """Build a strip and JSON from one or more voxel Models (for samples.py)."""
    from carve import pack_frames

    frame_strips: list[Strip] = []
    frame_occs: list[np.ndarray] = []
    frame_views: list[dict[str, np.ndarray]] = []
    frame_checks_list: list[dict] = []
    frame_min_scales: list[int | None] = []
    for idx, mdl in enumerate(models):
        v = project(mdl)
        st, focc = build(mdl) if colours is None else strip_from_views(v, colours=colours)
        frame_strips.append(st)
        frame_occs.append(focc)
        frame_views.append(v)
        fb, fscale = measure_blink(focc, squash=0.75, spacing=1.0)
        frame_min_scales.append(fscale)
        frame_checks_list.append(_checks_for_frame(st, focc, v, mdl, fb))
        if views_path is not None:
            vp = views_path
        elif len(models) == 1:
            vp = ART / f"{name}_views.png"
        else:
            vp = ART / f"{name}_f{idx + 1}_views.png"
        save_png(views_sheet(v), vp)

    strip = frame_strips[0] if len(frame_strips) == 1 else pack_frames(frame_strips)
    checks, min_scale = _merge_frame_checks(frame_checks_list, frame_min_scales)
    w, l, h = models[0].size
    save_png(strip.rgba, out)
    if scale > 1:
        save_png(strip.rgba, out.with_name(f"{out.stem}_{scale}x{out.suffix}"), scale)
    meta: dict = {
        "name": name,
        "count": strip.count,
        "slice_w": strip.slice_w,
        "slice_h": strip.slice_h,
        "strip_w": int(strip.rgba.shape[1]),
        "strip_h": int(strip.rgba.shape[0]),
        "squash": 0.75,
        "spacing": 1.0,
        "min_scale": min_scale,
        "source": {"w": w, "l": l, "h": h, "sheet": None, "top_view": True, "height": None, "side_faces": "right"},
        "checks": checks,
    }
    if len(frame_strips) > 1 or clips:
        meta["frames"] = len(frame_strips)
        meta["fps"] = fps
    if clips:
        meta["clips"] = clips
    json_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    ok = checks["missing_voxels"] == 0 and meta["strip_w"] == strip.count * strip.slice_w
    for idx, (fstrip, fc) in enumerate(zip(frame_strips, frame_checks_list)):
        prefix = f"frame {idx}: " if len(frame_strips) > 1 else ""
        for sentence in strip_problems(fstrip, fc):
            print(f"problem   {prefix}{sentence}")
            ok = False
    print(f"sample    {name} ({len(models)} frame{'s' if len(models) != 1 else ''}) "
          f"missing {checks['missing_voxels']}, thin {checks['thin_parts']}, "
          f"key pixels {checks['key_pixels']}, result {'PASS' if ok else 'FAIL'}")
    return 0 if ok else 1


def main() -> int:
    ap = argparse.ArgumentParser(description="Build a slice strip.")
    ap.add_argument("--out", default=None, help="strip PNG (default: art/<name>_strip.png)")
    ap.add_argument("--json", default=None, help="JSON beside it (default: same name as the strip)")
    ap.add_argument("--scale", type=int, default=1, help="also save an enlarged copy")
    ap.add_argument("--sheet", action="append", default=None,
                    help="cut the views from this sheet picture instead of the rover (repeat for animation frames)")
    ap.add_argument("--clip", action="append", default=[],
                    help="named animation clip, e.g. --clip walk=0-3 (repeatable)")
    ap.add_argument("--fps", type=int, default=8,
                    help="playback frames per second for multi-frame strips (default 8)")
    ap.add_argument("--side-faces", choices=("left", "right"), default="right",
                    help="direction the nose points in the sheet's side view")
    ap.add_argument("--compare-hero-estimate", action="store_true",
                    help="compare a sheet to the hand-shaped hero estimate (32x21x64 only)")
    ap.add_argument("--height", type=int, default=64,
                    help="cut a sheet's views down to this many pixels tall before carving (default 64)")
    ap.add_argument("--colours", type=int, default=None,
                    help="limit visible strip colours to this shared palette size (1 to 256)")
    ap.add_argument("--views", default=None, help="where to save the rover's four views (default: art/rover_views.png)")
    ap.add_argument("--sample", default=None,
                    help="build a code-made sample from samples.py (or 'all')")
    ap.add_argument("--vox", default=None,
                    help="build a strip directly from a MagicaVoxel .vox file (no carving)")
    ap.add_argument("--vox-out", default=None,
                    help="also export the built voxel frames to this .vox path")
    ap.add_argument("--gamemaker", action="store_true",
                    help="also save <name>_strip<count>.png per frame for GameMaker strip import")
    args = ap.parse_args()
    if args.sample is not None:
        from samples import SAMPLES
        targets = list(SAMPLES.keys()) if args.sample == "all" else [args.sample]
        rc = 0
        for sname in targets:
            if sname not in SAMPLES:
                ap.error(f"unknown sample '{sname}' (choose from: {', '.join(SAMPLES)}, all)")
            spec = SAMPLES[sname]
            raw = spec["fn"]()
            models = raw if isinstance(raw, list) else [raw]
            s_out = Path(args.out) if (args.out and len(targets) == 1) else ART / f"{sname}_strip.png"
            s_json = Path(args.json) if (args.json and len(targets) == 1) else s_out.with_suffix(".json")
            s_rc = build_models(
                name=sname,
                models=models,
                out=s_out,
                json_path=s_json,
                clips=dict(spec.get("clips") or {}),
                fps=int(spec.get("fps", args.fps)),
                scale=args.scale,
                colours=args.colours,
            )
            rc = max(rc, s_rc)
        return rc
    if args.colours is not None and not 1 <= args.colours <= 256:
        ap.error("--colours must be between 1 and 256")
    if args.fps <= 0:
        ap.error("--fps must be positive")
    if args.vox is not None:
        if args.sheet:
            ap.error("--vox cannot be combined with --sheet")
        return _build_vox(args)
    sheets = args.sheet or []
    if args.compare_hero_estimate and len(sheets) != 1:
        ap.error("--compare-hero-estimate requires --sheet (one sheet only)")

    # --sheet is always a picture to read. A missing or mistyped path is an
    # error, never a place to write: it must never leave a stand-in picture
    # where the person's own sheet should be. --views is where the rover's
    # views are saved.
    for sp in sheets:
        if not Path(sp).is_file():
            print(f"no sheet at {sp}: give the path of a four-view picture that exists")
            print("result    FAIL")
            return 2

    if sheets:
        sheet_path = Path(sheets[0])
        name = sheet_path.stem.removesuffix("_views") or "sheet"
        loaded_frames: list[tuple[dict[str, np.ndarray], np.ndarray, np.ndarray]] = []
        palettes: list[np.ndarray | None] = []
        sheet_notes: list[str] = []
        for idx, sp in enumerate(sheets):
            tag = f"frame {idx}: " if len(sheets) > 1 else ""
            try:
                fnotes: list[str] = []
                lv_params = inspect.signature(load_views).parameters
                lv_kwargs: dict = {}
                if args.side_faces == "left":
                    lv_kwargs["side_faces"] = "left"
                if "notes" in lv_params or any(
                    p.kind == inspect.Parameter.VAR_KEYWORD for p in lv_params.values()
                ):
                    lv_kwargs["notes"] = fnotes
                fviews = load_views(Path(sp), **lv_kwargs)
                for n in fnotes:
                    note_line = f"{tag}{n}"
                    sheet_notes.append(note_line)
                    print(f"note      {note_line}")
            except ValueError as err:
                print(f"sheet refused: {tag}{err}")
                print("result    FAIL")
                return 1
            disagree = check_views(fviews)
            if disagree:
                for sentence in disagree:
                    print(f"sheet refused: {tag}{sentence}")
                print("result    FAIL")
                return 1
            fviews = shrink_views(fviews, args.height)
            too_wide = fviews["side"].shape[0] * fviews["front"].shape[1]
            if too_wide > MAX_STRIP_W:
                print(f"problem   {tag}strip would be {too_wide} px wide, over the {MAX_STRIP_W} px a texture can hold: "
                      "lower --height and build again")
                print("result    FAIL")
                return 1
            if args.colours is not None:
                fviews = one_palette(fviews, args.colours)
                fpal = np.unique(np.concatenate([view.ravel() for view in fviews.values()]))
            else:
                fpal = None
            focc = carve(fviews) if "top" in fviews else carve_three_views(fviews)
            if "top" in fviews:
                focc, _ = repair_thin_parts(focc, fviews)
            frgb = paint(Model(rgb=np.zeros(focc.shape, dtype=np.int32)), fviews, focc)
            loaded_frames.append((fviews, focc, frgb))
            palettes.append(fpal)

        if len(loaded_frames) > 1:
            padded = pad_same_size([(occ_i, rgb_i) for _, occ_i, rgb_i in loaded_frames])
            frame_strips = [pack(rgb_i, occ_i, palette=pal_i) for (occ_i, rgb_i), pal_i in zip(padded, palettes)]
            frame_occs = [occ_i for occ_i, _ in padded]
            strip = pack_frames(frame_strips)
            views = loaded_frames[0][0]
            occ = frame_occs[0]
        else:
            views, occ, frgb = loaded_frames[0]
            frame_strips = [pack(frgb, occ, palette=palettes[0])]
            frame_occs = [occ]
            strip = frame_strips[0]
        frame_views = [v for v, _, _ in loaded_frames]
        h, l, w = occ.shape  # carve returns (height, length, width)
        model = None
        has_top = all("top" in v for v in frame_views)
    else:
        name = "rover"
        sheet_notes = []
        model = dune_rover()
        views = project(model)
        strip, occ = build(model) if args.colours is None else strip_from_views(views, colours=args.colours)
        frame_strips = [strip]
        frame_occs = [occ]
        frame_views = [views]
        w, l, h = model.size

    if len(frame_strips) > 1 and int(strip.rgba.shape[0]) > MAX_STRIP_W:
        print(f"problem   strip would be {int(strip.rgba.shape[0])} px tall, over the {MAX_STRIP_W} px a texture can hold: "
              "use fewer frames or lower --height and build again")
        print("result    FAIL")
        return 1

    clips: dict[str, list[int]] = {}
    for spec in args.clip:
        try:
            cname, cidx = parse_clip(spec, len(frame_strips))
        except ValueError as err:
            print(f"problem   {err}")
            print("result    FAIL")
            return 1
        clips[cname] = cidx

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
    if args.gamemaker:
        for gm_path in save_gamemaker_strips(strip, out):
            print(f"gamemaker {gm_path}")
    if args.vox_out:
        vox_out_path = Path(args.vox_out)
        vox_out_path.parent.mkdir(parents=True, exist_ok=True)
        if model is not None:
            vox_frames = [model.rgb]
        else:
            # Export painted voxels (fall back to carved occ if unpainted).
            vox_frames = []
            for focc, (_, _, frgb) in zip(frame_occs, loaded_frames):
                vox_frames.append(np.where(focc, frgb, 0).astype(np.int32))
        vox_out_path.write_bytes(write_vox(vox_frames))
        print(f"vox       {vox_out_path}")
    if model is not None:
        save_png(views_sheet(views), Path(args.views) if args.views else ART / "rover_views.png")

    frame_checks_list: list[dict] = []
    frame_min_scales: list[int | None] = []
    for fstrip, focc, fviews in zip(frame_strips, frame_occs, frame_views):
        fb, fscale = measure_blink(focc, squash=0.75, spacing=1.0)
        frame_min_scales.append(fscale)
        frame_checks_list.append(_checks_for_frame(fstrip, focc, fviews, model, fb))
    checks, min_scale = _merge_frame_checks(frame_checks_list, frame_min_scales)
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
        "source": {"w": w, "l": l, "h": h, "sheet": sheets[0] if len(sheets) == 1 else (sheets or None),
                   "top_view": has_top if model is None else True,
                   "height": args.height if model is None else None,
                   "side_faces": args.side_faces if model is None else "right",
                   **({"notes": sheet_notes} if sheet_notes else {})},
        "checks": checks,
    }
    if len(frame_strips) > 1 or clips:
        meta["frames"] = len(frame_strips)
        meta["fps"] = args.fps
    if clips:
        meta["clips"] = clips
    if estimate_checks is not None:
        meta["hero_estimate_comparison"] = estimate_checks
    json_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

    c = meta["checks"]
    if model is not None:
        print(f"model     {w}x{l}x{h}, {int(model.solid.sum())} solid voxels")
        print(f"carved    {int(occ.sum())} voxels, missing {c['missing_voxels']}, invented {c['hull_extras']}")
    else:
        sheet_label = sheets[0] if len(sheets) == 1 else f"{len(sheets)} sheets"
        print(f"sheet     {sheet_label} ({'four views' if has_top else 'side, front and back only, no top view'})")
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
    for idx, (fstrip, fc) in enumerate(zip(frame_strips, frame_checks_list)):
        prefix = f"frame {idx}: " if len(frame_strips) > 1 else ""
        for sentence in strip_problems(fstrip, fc):
            print(f"problem   {prefix}{sentence}")
            ok = False
    if len(frame_strips) > 1:
        for sentence in strip_problems(strip, c):
            if "tall" in sentence:
                print(f"problem   {sentence}")
                ok = False
    print("result    " + ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
