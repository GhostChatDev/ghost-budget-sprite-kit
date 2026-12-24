#!/usr/bin/env python3
"""Tests for MagicaVoxel .vox reader and writer (vox.py)."""

from __future__ import annotations

import struct
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from vox import BLACK_REPLACEMENT, MAX_COLORS, MAX_SIDE, MAX_VOX_BYTES, VoxError, read_vox, write_vox  # noqa: E402
from voxel_rover import dune_rover  # noqa: E402


def test_rover_round_trip_exact():
    rover = dune_rover()
    data = write_vox([rover.rgb])
    assert data[:4] == b"VOX "
    assert struct.unpack_from("<I", data, 4)[0] == 150
    frames = read_vox(data)
    assert len(frames) == 1
    assert np.array_equal(frames[0], rover.rgb)
    # write_vox also accepts Model directly
    assert read_vox(write_vox([rover]))[0].shape == rover.rgb.shape


def test_asymmetric_block_preserves_y_orientation():
    # Shape (height=2, length=4, width=3). Put one red voxel at y=0 and blue at y=3.
    model = np.zeros((2, 4, 3), dtype=np.int32)
    model[0, 0, 0] = 0xFF0000
    model[1, 3, 2] = 0x0000FF
    raw = write_vox([model])

    xyzi_pos = raw.index(b"XYZI")
    content_size = struct.unpack_from("<I", raw, xyzi_pos + 4)[0]
    count = struct.unpack_from("<I", raw, xyzi_pos + 12)[0]
    assert content_size == 4 + 4 * count
    assert count == 2
    entries = {
        (raw[xyzi_pos + 16 + i * 4], raw[xyzi_pos + 17 + i * 4], raw[xyzi_pos + 18 + i * 4])
        for i in range(count)
    }
    # y=0 -> y_vox=3, y=3 -> y_vox=0
    assert (0, 3, 0) in entries
    assert (2, 0, 1) in entries

    restored = read_vox(raw)[0]
    assert np.array_equal(restored, model)


def test_multiple_frames_round_trip():
    f0 = np.zeros((3, 3, 3), dtype=np.int32)
    f1 = np.zeros((3, 3, 3), dtype=np.int32)
    f0[0, 0, 0] = 0xC86432
    f1[2, 2, 2] = 0x3296DC
    out = read_vox(write_vox([f0, f1]))
    assert len(out) == 2
    assert np.array_equal(out[0], f0)
    assert np.array_equal(out[1], f1)


def test_pure_black_in_vox_becomes_050505():
    model = np.zeros((1, 2, 2), dtype=np.int32)
    model[0, 0, 0] = 0x0A141E
    raw = bytearray(write_vox([model]))
    # Overwrite palette row 0 (colour index 1) to pure black (0, 0, 0, 255).
    rgba_pos = raw.index(b"RGBA") + 12
    raw[rgba_pos : rgba_pos + 4] = b"\x00\x00\x00\xff"
    restored = read_vox(bytes(raw))[0]
    assert int(restored[0, 0, 0]) == BLACK_REPLACEMENT == 0x050505


def test_accepts_version_200_and_skips_unknown_chunks():
    rover = dune_rover()
    raw = bytearray(write_vox([rover.rgb]))
    struct.pack_into("<I", raw, 4, 200)
    junk = b"JUNK" + struct.pack("<II", 5, 0) + b"hello"
    children_size = struct.unpack_from("<I", raw, 16)[0]
    struct.pack_into("<I", raw, 16, children_size + len(junk))
    raw.extend(junk)
    restored = read_vox(bytes(raw))[0]
    assert np.array_equal(restored, rover.rgb)


def test_cut_off_file_refused_cleanly():
    raw = write_vox([dune_rover().rgb])
    for cut in (0, 3, 10, 24, len(raw) // 2, len(raw) - 1):
        with pytest.raises(VoxError, match="cut-off"):
            read_vox(raw[:cut])


def test_oversized_file_refused():
    with pytest.raises(VoxError, match="8 MB"):
        read_vox(b"VOX " + b"\x00" * (MAX_VOX_BYTES + 1))


def test_axis_and_color_limits_on_write():
    too_wide = np.zeros((1, 1, MAX_SIDE + 1), dtype=np.int32)
    with pytest.raises(VoxError, match=str(MAX_SIDE)):
        write_vox([too_wide])

    too_many = np.zeros((1, 16, 16), dtype=np.int32)
    for i in range(1, MAX_COLORS + 2):
        y, x = divmod(i - 1, 16)
        too_many[0, y, x] = (i << 16) | (((i * 3) & 0xFF) << 8) | 0x0A
    with pytest.raises(VoxError, match=str(MAX_COLORS)):
        write_vox([too_many])


def test_different_frame_sizes_refused_on_read_and_write():
    a = np.zeros((2, 2, 2), dtype=np.int32)
    b = np.zeros((2, 3, 2), dtype=np.int32)
    with pytest.raises(VoxError, match="size"):
        write_vox([a, b])

    def chunk(cid, content, children=b""):
        return cid + struct.pack("<II", len(content), len(children)) + content + children

    body = (
        chunk(b"SIZE", struct.pack("<III", 2, 2, 2))
        + chunk(b"XYZI", struct.pack("<I", 0))
        + chunk(b"SIZE", struct.pack("<III", 2, 3, 2))
        + chunk(b"XYZI", struct.pack("<I", 0))
    )
    raw = b"VOX " + struct.pack("<I", 150) + chunk(b"MAIN", b"", body)
    with pytest.raises(VoxError, match="size"):
        read_vox(raw)
