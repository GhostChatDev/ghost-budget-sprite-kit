#!/usr/bin/env python3
"""Check the views before carving: do they describe one object?

  problems = check_views(views)      # [] when the views agree

`views` is what `view_sheet.load_views` or `voxel_rover.project` gives: a dict
of name -> 2-D colour picture, 0 is empty. Each problem is one sentence that
names the view that is wrong and says what to change, so a person can act on
it. Nothing is changed or carved here.

Three things must agree:
  scale   the side, front and back figures are the same height, and the top
          view is as long and as wide as the side and front views say
  facing  the top view's nose is at the same end as the side view's, and the
          back view is not drawn the wrong way round
  lines   the ground line and each small colour feature (a wheel, a lamp)
          sit at the same height in every standing view that shows them
"""

from __future__ import annotations

import numpy as np

from voxel_rover import EMPTY

# How many pixels two views may differ by and still count as the same size.
# Drawn art is never exact; a person can not see 2 px at sprite size.
MAX_SPREAD = 2
# A colour with fewer pixels than this in a view is shading noise, not a feature.
MIN_FEATURE_PIXELS = 4
# A colour that fills more than this share of a view is the body, not a feature.
MAX_FEATURE_SHARE = 0.25
# More colours than this in a standing view means a painted picture: skip the feature check.
MAX_PALETTE = 32
# Front and back may differ in width by this share (arms, a cape) before it is a scale error.
MAX_WIDTH_SHARE = 0.2
# A facing call needs the flipped reading to be clearly better, not just a hair.
FACING_MARGIN = 0.2
STANDING = ("side", "front", "back")


def _span(mask: np.ndarray, axis: int) -> tuple[int, int] | None:
    """First and last used index along an axis (axis 0: rows, axis 1: columns)."""
    used = np.flatnonzero(mask.any(axis=1 - axis))
    return (int(used[0]), int(used[-1])) if used.size else None


def _outliers(values: dict[str, float], tolerance: float) -> list[str]:
    """The views that are not like the rest. Empty when all agree within tolerance."""
    if max(values.values()) - min(values.values()) <= tolerance:
        return []
    mid = float(np.median(list(values.values())))
    far = {k: abs(v - mid) for k, v in values.items()}
    named = [k for k, d in far.items() if d > tolerance]
    if not named:  # two views each a little off: name the one that is furthest
        named = [max(far, key=lambda k: (far[k], values[k]))]
    return named


def _crop(mask: np.ndarray) -> np.ndarray:
    """The mask cut to the box that holds every drawn pixel."""
    r, c = _span(mask, 0), _span(mask, 1)
    return mask[r[0] : r[1] + 1, c[0] : c[1] + 1]


def _signed(n: float) -> str:
    return f"{abs(n):.0f} px"


def _profile(mask: np.ndarray, axis: int) -> np.ndarray:
    return mask.sum(axis=axis).astype(float)


def _agree(a: np.ndarray, b: np.ndarray) -> float:
    """How alike two profiles are, -1 to 1. 0 when either is flat (it says nothing)."""
    if len(a) != len(b) or a.std() == 0 or b.std() == 0:
        return 0.0
    return float(np.corrcoef(a, b)[0, 1])


def check_views(views: dict[str, np.ndarray], *, max_spread: int = MAX_SPREAD) -> list[str]:
    """Every way the views disagree, one sentence each. An empty list means they agree."""
    problems: list[str] = []
    for name, view in views.items():
        if view.ndim != 2 or not (view != EMPTY).any():
            return [f"the {name} view is empty: draw the object in it"]
    masks = {k: v != EMPTY for k, v in views.items()}
    standing = [k for k in STANDING if k in masks]
    if len(standing) < 3:
        return ["the sheet needs a side, a front and a back view to be checked"]

    rows = {k: _span(masks[k], 0) for k in standing}
    # Height is judged in plain pixels at any size, so a 3 px mistake is refused on a photo-size
    # sheet too. Where the feet stand and where a part sits are judged against the figure's
    # height (MAX_SPREAD px per 64 px): a photo is never drawn to the pixel, a sprite is.
    tall = max(rows[k][1] - rows[k][0] + 1 for k in standing)
    loose = max(max_spread, round(max_spread * tall / 64))
    # ground line: the lowest drawn row must be the same in every standing view
    for k in _outliers({k: float(rows[k][1]) for k in standing}, loose):
        mid = float(np.median([rows[o][1] for o in standing]))
        gap = rows[k][1] - mid
        problems.append(
            f"the {k} view stands {_signed(gap)} {'lower' if gap > 0 else 'higher'} than the others: "
            f"line its ground up with the ground of the other views"
        )
    # scale: the figures are the same height
    heights = {k: float(rows[k][1] - rows[k][0] + 1) for k in standing}
    for k in _outliers(heights, max_spread):
        others = sorted(heights[o] for o in standing if o != k)
        mid = float(np.median(others))
        gap = heights[k] - mid
        problems.append(
            f"the {k} view is {_signed(gap)} {'too tall' if gap > 0 else 'too short'} "
            f"({heights[k]:.0f} px against {mid:.0f} px in the other views): "
            f"redraw it at the same scale as the others"
        )

    # width: the back is the front seen from behind, so it is about as wide
    widths = {k: _span(masks[k], 1) for k in ("front", "back")}
    front_w = widths["front"][1] - widths["front"][0] + 1
    back_w = widths["back"][1] - widths["back"][0] + 1
    if abs(front_w - back_w) > max(max_spread, MAX_WIDTH_SHARE * front_w):
        wider = "back" if back_w > front_w else "front"
        problems.append(
            f"the {wider} view is {abs(front_w - back_w)} px wider than the {'front' if wider == 'back' else 'back'} view "
            f"({max(front_w, back_w)} px against {min(front_w, back_w)} px): redraw it at the same scale"
        )

    problems += _top_problems(masks, rows, max_spread)
    problems += _facing_problems(masks, standing)
    problems += _feature_problems(views, masks, rows, standing, loose)
    return problems


def _top_problems(masks, rows, max_spread) -> list[str]:
    if "top" not in masks:
        return []
    out = []
    long_rows, wide_cols = _span(masks["top"], 0), _span(masks["top"], 1)
    top_length = long_rows[1] - long_rows[0] + 1
    top_width = wide_cols[1] - wide_cols[0] + 1
    side_cols = _span(masks["side"], 1)
    front_cols = _span(masks["front"], 1)
    side_length = side_cols[1] - side_cols[0] + 1
    front_width = front_cols[1] - front_cols[0] + 1
    if abs(top_length - side_length) > max_spread:
        out.append(
            f"the top view is {top_length} px long but the side view is {side_length} px long: "
            "redraw the top view at the same scale as the side view"
        )
    if abs(top_width - front_width) > max_spread:
        out.append(
            f"the top view is {top_width} px wide but the front view is {front_width} px wide: "
            "redraw the top view at the same scale as the front view"
        )
    return out


def _facing_problems(masks, standing) -> list[str]:
    out = []
    if "top" in masks:
        # Top rows run along the length, the side view's columns run along the same length.
        # Both are cut to the drawn part first: blank padding must not hide a wrong facing.
        along_top = _profile(_crop(masks["top"]), 1)
        along_side = _profile(_crop(masks["side"]), 0)
        same, flipped = _agree(along_top, along_side), _agree(along_top[::-1], along_side)
        if flipped > same + FACING_MARGIN:
            out.append(
                "the top view faces the other way from the side view: its nose is at the opposite end. "
                "Flip the top view top to bottom so the nose points the same way as in the side view"
            )
    front, back = _crop(masks["front"]), _crop(masks["back"])
    if front.shape == back.shape:  # a different size is already named by the scale checks
        def overlap(a, b):
            return float((a & b).sum() / max((a | b).sum(), 1))
        same, flipped = overlap(front, back), overlap(front, back[:, ::-1])
        if flipped > same + FACING_MARGIN:
            out.append(
                "the back view faces the wrong way: its outline only matches the front view when it is "
                "mirrored left to right. Mirror the back view so it looks the same way as the front view"
            )
    return out


def _feature_problems(views, masks, rows, standing, max_spread) -> list[str]:
    """A colour drawn in two or three standing views must sit at the same height above the ground."""
    out = []
    seen: dict[int, dict[str, float]] = {}
    # A painted picture has thousands of shades and no colour stands for a part:
    # features are only matched by colour when the views use a small palette.
    if any(len(np.unique(views[k][masks[k]])) > MAX_PALETTE for k in standing):
        return out
    for k in standing:
        colours, counts = np.unique(views[k][masks[k]], return_counts=True)
        for colour, n in zip(colours, counts):
            if n < MIN_FEATURE_PIXELS or n > MAX_FEATURE_SHARE * masks[k].sum():
                continue
            rows_hit = np.nonzero(views[k] == colour)[0]
            seen.setdefault(int(colour), {})[k] = float(rows[k][1] - rows_hit.mean())
    for colour, found in sorted(seen.items()):
        if len(found) < 2:
            continue
        spoken = _outliers(found, max_spread)
        if len(found) == 2 and spoken:
            a, b = sorted(found)
            out.append(
                f"the #{colour:06x} feature sits {abs(found[a] - found[b]):.0f} px higher in the "
                f"{a if found[a] > found[b] else b} view than in the {b if found[a] > found[b] else a} view: "
                "line up the same feature in both"
            )
            continue
        for k in spoken:
            mid = float(np.median(list(found.values())))
            gap = found[k] - mid
            out.append(
                f"in the {k} view the #{colour:06x} feature is {_signed(gap)} {'higher' if gap > 0 else 'lower'} "
                "than in the other views: line it up with the same feature in the other views"
            )
    return out


if __name__ == "__main__":
    import sys

    from view_sheet import load_views

    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 check_views.py sheet.png")
    found = check_views(load_views(sys.argv[1]))
    print("\n".join(found) if found else "views agree")
    raise SystemExit(1 if found else 0)
