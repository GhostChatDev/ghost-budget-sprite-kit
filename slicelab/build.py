#!/usr/bin/env python3
"""Write the rover's slice strip to art/ and print what it measured.

  python3 build.py                  -> art/rover_strip.png + art/rover_strip.json
  python3 build.py --sheet out.png  -> also save the four views side by side
  python3 build.py --scale 3        -> also save a 3x nearest-neighbour strip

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

from carve import build, count_key_pixels, hull_extras, missing_voxels, thin_parts
from voxel_rover import KEY, dune_rover, project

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


def main() -> int:
    ap = argparse.ArgumentParser(description="Build the rover slice strip.")
    ap.add_argument("--out", default=str(ART / "rover_strip.png"))
    ap.add_argument("--json", default=str(ART / "rover_strip.json"))
    ap.add_argument("--scale", type=int, default=1, help="also save an enlarged copy")
    ap.add_argument("--sheet", default=str(ART / "rover_views.png"))
    args = ap.parse_args()

    model = dune_rover()
    views = project(model)
    strip, occ = build(model)

    w, l, h = model.size
    out = Path(args.out)
    save_png(strip.rgba, out)
    if args.scale > 1:
        save_png(strip.rgba, out.with_name(f"{out.stem}_{args.scale}x{out.suffix}"), args.scale)
    save_png(views_sheet(views), Path(args.sheet))

    meta = {
        "name": "rover",
        "count": strip.count,
        "slice_w": strip.slice_w,
        "slice_h": strip.slice_h,
        "strip_w": int(strip.rgba.shape[1]),
        "strip_h": int(strip.rgba.shape[0]),
        "squash": 0.75,
        "spacing": 1.0,
        "source": {"w": w, "l": l, "h": h},
        "checks": {
            "missing_voxels": missing_voxels(model, occ),
            "hull_extras": hull_extras(model, occ),
            "thin_parts": thin_parts(occ),
            "key_pixels": count_key_pixels(strip),
        },
    }
    Path(args.json).write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

    c = meta["checks"]
    print(f"model     {w}x{l}x{h}, {int(model.solid.sum())} solid voxels")
    print(f"carved    {int(occ.sum())} voxels, missing {c['missing_voxels']}, invented {c['hull_extras']}")
    print(f"strip     {strip.count} slices of {strip.slice_w}x{strip.slice_h} = {meta['strip_w']}x{meta['strip_h']}")
    print(f"art       {out}")
    print(f"views     {args.sheet}")
    print(f"meta      {args.json}")
    print(f"checks    thin {c['thin_parts']}, key pixels {c['key_pixels']} (both want to be small / zero)")
    ok = c["missing_voxels"] == 0 and c["key_pixels"] == 0 and meta["strip_w"] == strip.count * strip.slice_w
    print("result    " + ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
