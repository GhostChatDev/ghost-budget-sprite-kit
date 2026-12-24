#!/usr/bin/env python3
"""Five original voxel samples made in code (no outside art).

Each sample function returns one Model, or a list of Models for animated
frames. Limits: at most 24 wide, 28 long and 32 high, at most 12 colours,
every part at least 2 voxels thick, and a tight grid (no empty edge slice).
Two samples are asymmetric so mirror bugs are easy to spot: courier_bot
carries a parcel on one side, and rowboat carries one oar on the starboard side.
"""

from __future__ import annotations

import numpy as np

from voxel_rover import Model, _box

# Shared small palette (<= 12 colours per sample, never pure black #000000).
SLATE = 0x3A4352
STEEL = 0x8F9BB0
WHITE = 0xE8EEF5
AMBER = 0xF2B138
TEAL = 0x3FA7B5
BROWN = 0x7A4F2C
WOOD = 0xB87D4B
WOOD_DARK = 0x5C3A21
LEAF_DARK = 0x2F6B3B
LEAF_MID = 0x458F4B
LEAF_LIGHT = 0x6BB55E
STONE = 0x7E858E
STONE_LIGHT = 0xAEB5BE
STONE_DARK = 0x545A63
WATER = 0x3C8ED1
WATER_LIGHT = 0x76BFE8
ROPE = 0xC9A66B
LAMP_GLOW = 0xFFE27A
LAMP_CORE = 0xFFF4B8
IRON = 0x2D3138
IRON_LIGHT = 0x555C68
RED = 0xC94A4A
BLUE = 0x3F6EB5


def _tight_trim(model: Model) -> Model:
    """Trim any empty outer rows/columns/slices while keeping z = 0 grounded."""
    solid = model.solid
    if not solid.any():
        return model
    zs, ys, xs = np.nonzero(solid)
    z0, z1 = 0, int(zs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    return Model(rgb=model.rgb[z0:z1, y0:y1, x0:x1].copy())


def courier_bot() -> list[Model]:
    """Small bipedal delivery robot (4 walk frames) with a parcel on its left (+x) side."""
    w, l, h = 14, 12, 22
    frames: list[Model] = []
    # (left_leg_y0, right_leg_y0, arm_swing, body_bob)
    poses = [
        (2, 6, 1, 0),
        (4, 4, 0, 1),
        (6, 2, -1, 0),
        (4, 4, 0, 1),
    ]
    for left_y, right_y, swing, bob in poses:
        rgb = np.zeros((h, l, w), dtype=np.int32)
        # Feet & legs (2+ wide, touching torso)
        _box(rgb, 2, 4, left_y, left_y + 3, 0, 1, SLATE)
        _box(rgb, 2, 4, left_y + 1, left_y + 2, 2, 6 + bob, STEEL)
        _box(rgb, 7, 9, right_y, right_y + 3, 0, 1, SLATE)
        _box(rgb, 7, 9, right_y + 1, right_y + 2, 2, 6 + bob, STEEL)

        # Hip block connecting both legs cleanly (same y span as torso)
        _box(rgb, 2, 9, 3, 8, 6 + bob, 8 + bob, SLATE)
        # Torso
        _box(rgb, 2, 9, 3, 8, 9 + bob, 14 + bob, WHITE)
        _box(rgb, 4, 7, 8, 8, 10 + bob, 13 + bob, TEAL)  # chest badge on front (+y)
        _box(rgb, 3, 8, 3, 3, 10 + bob, 13 + bob, STEEL)  # backpack plate

        # Left arm (x=0..1) empty, swinging opposite left leg
        ay = max(0, min(l - 2, 5 - swing))
        _box(rgb, 0, 1, ay, ay + 1, 10 + bob, 13 + bob, STEEL)
        _box(rgb, 0, 1, ay, ay + 1, 9 + bob, 10 + bob, AMBER)

        # Right side (x=10..13): parcel strapped to one side (asymmetric!)
        _box(rgb, 10, 13, 3, 8, 9 + bob, 13 + bob, WOOD)
        _box(rgb, 10, 13, 5, 6, 9 + bob, 13 + bob, RED)  # tape band
        _box(rgb, 11, 12, 3, 8, 13 + bob, 13 + bob, AMBER)

        # Head & visor
        _box(rgb, 3, 8, 4, 7, 15 + bob, 19 + bob, WHITE)
        _box(rgb, 4, 7, 7, 7, 16 + bob, 18 + bob, TEAL)  # glowing visor
        _box(rgb, 5, 6, 5, 6, 20 + bob, 20 + bob, AMBER)  # stubby 2x2 antenna beacon
        frames.append(_tight_trim(Model(rgb=rgb)))

    # Keep the shared bounding box tight to the union of all frames while grounded at z = 0.
    max_h = max(m.rgb.shape[0] for m in frames)
    max_l = max(m.rgb.shape[1] for m in frames)
    max_w = max(m.rgb.shape[2] for m in frames)
    padded: list[Model] = []
    for m in frames:
        mh, ml, mw = m.rgb.shape
        if (mh, ml, mw) == (max_h, max_l, max_w):
            padded.append(m)
            continue
        out = np.zeros((max_h, max_l, max_w), dtype=np.int32)
        y0 = (max_l - ml) // 2
        x0 = (max_w - mw) // 2
        out[:mh, y0 : y0 + ml, x0 : x0 + mw] = m.rgb
        padded.append(Model(rgb=out))
    return padded


def pine_tree() -> Model:
    """Layered voxel pine tree with thick trunk and three stepped foliage tiers."""
    w, l, h = 14, 14, 24
    rgb = np.zeros((h, l, w), dtype=np.int32)
    # Roots + trunk (4x4 base, 2x2 upper core)
    _box(rgb, 5, 8, 5, 8, 0, 1, WOOD_DARK)
    _box(rgb, 5, 8, 5, 8, 2, 7, BROWN)
    # Bottom foliage tier
    _box(rgb, 0, 13, 0, 13, 6, 8, LEAF_DARK)
    _box(rgb, 1, 12, 1, 12, 9, 10, LEAF_MID)
    # Middle tier
    _box(rgb, 2, 11, 2, 11, 11, 13, LEAF_DARK)
    _box(rgb, 3, 10, 3, 10, 14, 16, LEAF_MID)
    # Top tier
    _box(rgb, 4, 9, 4, 9, 17, 19, LEAF_MID)
    _box(rgb, 5, 8, 5, 8, 20, 21, LEAF_LIGHT)
    _box(rgb, 6, 7, 6, 7, 22, 23, LEAF_LIGHT)
    return _tight_trim(Model(rgb=rgb))


def stone_well() -> Model:
    """Village stone well with visible water basin, timber posts, and pitched roof."""
    w, l, h = 14, 14, 22
    rgb = np.zeros((h, l, w), dtype=np.int32)
    # Stone base ring (hollow middle filled with water below rim)
    _box(rgb, 2, 11, 2, 11, 0, 6, STONE)
    _box(rgb, 3, 10, 3, 10, 0, 1, STONE_DARK)
    _box(rgb, 4, 9, 4, 9, 2, 5, WATER)
    _box(rgb, 5, 8, 5, 8, 5, 5, WATER_LIGHT)
    # Upper stone rim
    _box(rgb, 1, 12, 1, 12, 6, 7, STONE_LIGHT)
    _box(rgb, 4, 9, 4, 9, 6, 7, WATER)
    # Two thick side posts (2x2)
    _box(rgb, 2, 3, 6, 7, 8, 15, WOOD_DARK)
    _box(rgb, 10, 11, 6, 7, 8, 15, WOOD_DARK)
    # Crossbar & bucket rope
    _box(rgb, 4, 9, 6, 7, 12, 13, ROPE)
    # Pitched wooden roof (2+ voxel steps)
    _box(rgb, 0, 13, 2, 11, 15, 16, WOOD_DARK)
    _box(rgb, 0, 13, 3, 10, 17, 18, WOOD)
    _box(rgb, 0, 13, 4, 9, 19, 20, WOOD)
    _box(rgb, 0, 13, 5, 8, 21, 21, BROWN)
    return _tight_trim(Model(rgb=rgb))


def rowboat() -> Model:
    """Wooden rowboat with a seat, bow trim, and one oar on the starboard (+x) side."""
    w, l, h = 14, 22, 10
    rgb = np.zeros((h, l, w), dtype=np.int32)
    # Keel & bottom hull (solid enough to survive carving cleanly)
    _box(rgb, 3, 8, 2, 19, 0, 1, WOOD_DARK)
    _box(rgb, 2, 9, 4, 17, 0, 4, WOOD)
    _box(rgb, 3, 8, 1, 20, 2, 4, WOOD)
    _box(rgb, 4, 7, 0, 21, 3, 4, WOOD_DARK)  # bow & stern points
    # Inner water/deck seating
    _box(rgb, 2, 9, 4, 17, 4, 4, WOOD_DARK)
    _box(rgb, 2, 9, 9, 12, 4, 5, BROWN)  # bench seat
    _box(rgb, 4, 7, 19, 20, 5, 5, BLUE)  # bow painted stripe
    _box(rgb, 4, 7, 1, 2, 5, 5, RED)     # stern painted stripe
    # Single oar mounted on starboard (+x) side (asymmetric!)
    _box(rgb, 9, 13, 9, 11, 4, 5, ROPE)
    _box(rgb, 11, 13, 6, 11, 3, 4, WOOD_DARK)  # paddle blade
    return _tight_trim(Model(rgb=rgb))


def lamp_post() -> Model:
    """Street lamp post with heavy base, 2x2 iron pole, arm, and glowing lantern."""
    w, l, h = 10, 12, 26
    rgb = np.zeros((h, l, w), dtype=np.int32)
    # Base plinth
    _box(rgb, 2, 7, 2, 7, 0, 1, IRON_LIGHT)
    _box(rgb, 3, 6, 3, 6, 2, 4, IRON)
    # 2x2 main pole (never 1 px wide so it never blinks)
    _box(rgb, 4, 5, 4, 5, 5, 21, IRON)
    # Bracket arm reaching forward (+y)
    _box(rgb, 4, 5, 4, 9, 20, 21, IRON_LIGHT)
    # Lantern cap, glowing glass, bottom tray
    _box(rgb, 3, 6, 7, 10, 19, 19, IRON)
    _box(rgb, 3, 6, 7, 10, 16, 18, LAMP_GLOW)
    _box(rgb, 4, 5, 8, 9, 17, 17, LAMP_CORE)
    _box(rgb, 3, 6, 7, 10, 15, 15, IRON_LIGHT)
    return _tight_trim(Model(rgb=rgb))


SAMPLES: dict[str, dict] = {
    "courier_bot": {"fn": courier_bot, "fps": 6, "clips": {"walk": [0, 1, 2, 3]}},
    "pine_tree": {"fn": pine_tree, "fps": 8, "clips": {}},
    "stone_well": {"fn": stone_well, "fps": 8, "clips": {}},
    "rowboat": {"fn": rowboat, "fps": 8, "clips": {}},
    "lamp_post": {"fn": lamp_post, "fps": 8, "clips": {}},
}
