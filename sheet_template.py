#!/usr/bin/env python3
"""Create a blank four-view magenta sheet and a labelled guide overlay.

  python3 sheet_template.py --width 16 --length 20 --height 24 --scale 8 --out my_sheet.png

Draw the object inside the four boxes in the order: top, side, front, back.
The guide image (<stem>_guide.png) shows box outlines, view labels, and nose
arrows so you can keep it on a separate layer while drawing and export only
the flat magenta sheet.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw

from voxel_rover import KEY

KEY_RGB = ((KEY >> 16) & 255, (KEY >> 8) & 255, KEY & 255)
GAP_CELLS = 4
MARGIN_CELLS = 2


def layout_boxes(
    width: int, length: int, height: int, scale: int = 1
) -> tuple[tuple[int, int], list[tuple[str, tuple[int, int, int, int], str]]]:
    """Return (canvas_size_px, [(name, (x0, y0, x1, y1), arrow_dir), ...]).

    Top view is width x length.
    Side view is length x height (nose pointing right).
    Front and back views are width x height.
    Standing views share one bottom ground line.
    """
    if width <= 0 or length <= 0 or height <= 0 or scale <= 0:
        raise ValueError("width, length, height, and scale must all be positive integers")

    gap = GAP_CELLS * scale
    margin = MARGIN_CELLS * scale
    top_w, top_h = width * scale, length * scale
    side_w, side_h = length * scale, height * scale
    end_w, end_h = width * scale, height * scale

    tallest = max(top_h, side_h, end_h)
    canvas_w = margin * 2 + top_w + gap + side_w + gap + end_w + gap + end_w
    canvas_h = margin * 2 + tallest
    bottom_y = canvas_h - margin

    x = margin
    top_box = (x, bottom_y - top_h, x + top_w, bottom_y)
    x += top_w + gap
    side_box = (x, bottom_y - side_h, x + side_w, bottom_y)
    x += side_w + gap
    front_box = (x, bottom_y - end_h, x + end_w, bottom_y)
    x += end_w + gap
    back_box = (x, bottom_y - end_h, x + end_w, bottom_y)

    boxes = [
        ("top", top_box, "down"),
        ("side", side_box, "right"),
        ("front", front_box, "none"),
        ("back", back_box, "none"),
    ]
    return (canvas_w, canvas_h), boxes


def make_template(
    width: int, length: int, height: int, scale: int, out_path: Path
) -> tuple[Path, Path]:
    """Write the blank magenta sheet and a matching transparent guide PNG."""
    (canvas_w, canvas_h), boxes = layout_boxes(width, length, height, scale)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    guide_path = out_path.with_name(f"{out_path.stem}_guide{out_path.suffix}")

    blank = Image.new("RGB", (canvas_w, canvas_h), KEY_RGB)
    blank.save(out_path)

    guide = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(guide)
    outline = (255, 255, 255, 220)
    fill = (20, 24, 34, 48)
    arrow_col = (255, 230, 80, 240)

    for label, (x0, y0, x1, y1), arrow in boxes:
        draw.rectangle([x0, y0, x1 - 1, y1 - 1], fill=fill, outline=outline, width=1)
        tx = x0 + 2
        ty = max(0, y0 - 12) if y0 >= 12 else y0 + 2
        draw.text((tx, ty), label.upper(), fill=outline)
        cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
        if arrow == "right":
            ax0, ax1 = cx - max(2, (x1 - x0) // 4), cx + max(2, (x1 - x0) // 4)
            draw.line([(ax0, cy), (ax1, cy)], fill=arrow_col, width=1)
            draw.polygon([(ax1, cy), (ax1 - 4, cy - 3), (ax1 - 4, cy + 3)], fill=arrow_col)
        elif arrow == "down":
            ay0, ay1 = cy - max(2, (y1 - y0) // 4), cy + max(2, (y1 - y0) // 4)
            draw.line([(cx, ay0), (cx, ay1)], fill=arrow_col, width=1)
            draw.polygon([(cx, ay1), (cx - 3, ay1 - 4), (cx + 3, ay1 - 4)], fill=arrow_col)

    guide.save(guide_path)
    return out_path, guide_path


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Write a blank four-view magenta sheet and guide overlay.")
    ap.add_argument("--width", type=int, required=True, help="object width in voxels (X)")
    ap.add_argument("--length", type=int, required=True, help="object length in voxels (Y)")
    ap.add_argument("--height", type=int, required=True, help="object height in voxels (Z)")
    ap.add_argument("--scale", type=int, default=8, help="pixels per voxel (default 8)")
    ap.add_argument("--out", type=Path, required=True, help="output PNG path for the blank sheet")
    args = ap.parse_args(argv)

    sheet_path, guide_path = make_template(args.width, args.length, args.height, args.scale, args.out)
    print(f"sheet     {sheet_path}")
    print(f"guide     {guide_path}")
    print(f"build     python3 build.py --sheet {sheet_path} --height {args.height}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
