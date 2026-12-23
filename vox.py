#!/usr/bin/env python3
"""MagicaVoxel .vox reader and writer (uses numpy only).

Format summary (RIFF-style little-endian chunks):
  - Magic: b"VOX " + uint32 version (writer emits 150; reader accepts 150 or 200)
  - MAIN chunk containing:
      - optional PACK chunk
      - one or more pairs of SIZE (uint32 x, y, z) and XYZI (uint32 n, n * (x,y,z,c))
      - optional RGBA chunk (256 * 4 bytes; palette row 0 belongs to colour index 1)

Array format (matches voxel_rover.Model.rgb):
  Each frame is a 3D int32 array with shape (height, length, width) holding
  0xRRGGBB values, where 0 means empty.

Orientation convention:
  MagicaVoxel uses right-handed +Z up with y flipped relative to the kit's y axis,
  so we store y as `length - 1 - y`. Skipping this flip mirrors the model in
  MagicaVoxel and three.js VOXLoader.

Limits:
  - MAX_VOX_BYTES = 8 MB for reading
  - MAX_SIDE = 256 voxels per axis
  - MAX_COLORS = 255 non-empty colours per file
  - Pure black (0, 0, 0) in a .vox file becomes 0x050505 because the kit reads 0 as empty.
"""

from __future__ import annotations

import struct

import numpy as np

MAX_VOX_BYTES = 8 * 1024 * 1024
MAX_SIDE = 256
MAX_COLORS = 255
BLACK_REPLACEMENT = 0x050505
MAGIC = b"VOX "
WRITE_VERSION = 150
ACCEPTED_VERSIONS = (150, 200)


class VoxError(ValueError):
    """A plain-language error when reading or writing a .vox file."""


def _pack_chunk(chunk_id: bytes, content: bytes, children: bytes = b"") -> bytes:
    if len(chunk_id) != 4:
        raise ValueError("chunk id must be 4 bytes")
    return chunk_id + struct.pack("<II", len(content), len(children)) + content + children


def _normalize_frame(frame: object) -> np.ndarray:
    arr = getattr(frame, "rgb", frame)
    if not isinstance(arr, np.ndarray) or arr.ndim != 3:
        raise VoxError("each frame must be a 3D numpy array with shape (height, length, width) of 0xRRGGBB ints")
    h, length, w = arr.shape
    if h == 0 or length == 0 or w == 0:
        raise VoxError(f"model has an empty axis ({w}x{length}x{h}); every axis must be at least 1")
    for axis_name, size in (("width (x)", w), ("length (y)", length), ("height (z)", h)):
        if size > MAX_SIDE:
            raise VoxError(
                f"model {axis_name} is {size} voxels; MagicaVoxel .vox supports at most {MAX_SIDE} per side"
            )
    return arr.astype(np.int32, copy=False)


def write_vox(frames: list[np.ndarray]) -> bytes:
    """Encode a list of (height, length, width) int32 0xRRGGBB arrays to .vox bytes."""
    if not frames:
        raise VoxError("cannot write a .vox file with zero frames")
    norm_frames = [_normalize_frame(f) for f in frames]
    ref_shape = norm_frames[0].shape
    for i, f in enumerate(norm_frames[1:], start=1):
        if f.shape != ref_shape:
            raise VoxError(
                f"frame {i} has size {f.shape[2]}x{f.shape[1]}x{f.shape[0]}, "
                f"expected {ref_shape[2]}x{ref_shape[1]}x{ref_shape[0]} to match frame 0"
            )

    h, length, w = ref_shape
    color_to_index: dict[int, int] = {}
    palette: list[int] = []
    frame_chunks: list[bytes] = []

    if len(norm_frames) > 1:
        frame_chunks.append(_pack_chunk(b"PACK", struct.pack("<I", len(norm_frames))))

    for rgb in norm_frames:
        zs, ys, xs = np.nonzero(rgb != 0)
        voxel_buf = bytearray(4 + len(zs) * 4)
        struct.pack_into("<I", voxel_buf, 0, len(zs))
        offset = 4
        for z_i, y_i, x_i in zip(zs.tolist(), ys.tolist(), xs.tolist()):
            c = int(rgb[z_i, y_i, x_i]) & 0xFFFFFF
            idx = color_to_index.get(c)
            if idx is None:
                if len(palette) >= MAX_COLORS:
                    raise VoxError(
                        f"model has more than {MAX_COLORS} colours; MagicaVoxel .vox supports at most {MAX_COLORS} colours"
                    )
                palette.append(c)
                idx = len(palette)  # 1-based; palette row 0 belongs to index 1
                color_to_index[c] = idx
            y_out = length - 1 - y_i
            voxel_buf[offset] = x_i
            voxel_buf[offset + 1] = y_out
            voxel_buf[offset + 2] = z_i
            voxel_buf[offset + 3] = idx
            offset += 4

        frame_chunks.append(_pack_chunk(b"SIZE", struct.pack("<III", w, length, h)))
        frame_chunks.append(_pack_chunk(b"XYZI", bytes(voxel_buf)))

    rgba_buf = bytearray(256 * 4)
    for i, c in enumerate(palette):
        off = i * 4
        rgba_buf[off] = (c >> 16) & 0xFF
        rgba_buf[off + 1] = (c >> 8) & 0xFF
        rgba_buf[off + 2] = c & 0xFF
        rgba_buf[off + 3] = 255
    frame_chunks.append(_pack_chunk(b"RGBA", bytes(rgba_buf)))

    main = _pack_chunk(b"MAIN", b"", b"".join(frame_chunks))
    return MAGIC + struct.pack("<I", WRITE_VERSION) + main


def _default_palette() -> list[int]:
    return [0xFFFFFF] * 256


def _read_u32(data: bytes, pos: int, end: int, label: str) -> tuple[int, int]:
    if pos + 4 > end:
        raise VoxError(f"cut-off .vox file while reading {label}")
    return struct.unpack_from("<I", data, pos)[0], pos + 4


def _read_chunk_header(data: bytes, pos: int, end: int) -> tuple[bytes, int, int, int]:
    if pos + 12 > end:
        raise VoxError("cut-off .vox file: incomplete chunk header")
    chunk_id = data[pos : pos + 4]
    content_size, children_size = struct.unpack_from("<II", data, pos + 4)
    header_end = pos + 12
    content_end = header_end + content_size
    total_end = content_end + children_size
    if content_end > end or total_end > end:
        name = chunk_id.decode("ascii", errors="replace")
        raise VoxError(f"cut-off .vox file: chunk {name!r} extends past the end of the file")
    return chunk_id, header_end, content_end, total_end


def read_vox(data: bytes) -> list[np.ndarray]:
    """Decode .vox bytes into a list of (height, length, width) int32 0xRRGGBB arrays."""
    if not isinstance(data, (bytes, bytearray, memoryview)):
        raise VoxError("expected raw bytes for .vox file")
    raw = bytes(data)
    if len(raw) > MAX_VOX_BYTES:
        mb = len(raw) / (1024 * 1024)
        raise VoxError(f".vox file is {mb:.1f} MB; the limit is {MAX_VOX_BYTES // (1024 * 1024)} MB")
    if len(raw) < 20:
        raise VoxError("cut-off .vox file: shorter than the 20-byte header")
    if raw[:4] != MAGIC:
        raise VoxError("not a MagicaVoxel .vox file (missing 'VOX ' header)")
    version = struct.unpack_from("<I", raw, 4)[0]
    if version not in ACCEPTED_VERSIONS:
        raise VoxError(
            f"unsupported .vox version {version}; expected one of {', '.join(str(v) for v in ACCEPTED_VERSIONS)}"
        )

    main_id, _main_content_start, main_content_end, main_end = _read_chunk_header(raw, 8, len(raw))
    if main_id != b"MAIN":
        raise VoxError("invalid .vox file: first chunk is not 'MAIN'")

    pos = main_content_end
    pending_size: tuple[int, int, int] | None = None
    raw_models: list[tuple[tuple[int, int, int], bytes]] = []
    palette: list[int] | None = None

    while pos < main_end:
        chunk_id, c_start, c_end, next_pos = _read_chunk_header(raw, pos, main_end)
        if chunk_id == b"SIZE":
            if c_end - c_start < 12:
                raise VoxError("cut-off .vox file: SIZE chunk shorter than 12 bytes")
            w, length, h = struct.unpack_from("<III", raw, c_start)
            for axis_name, size in (("width (x)", w), ("length (y)", length), ("height (z)", h)):
                if size == 0 or size > MAX_SIDE:
                    raise VoxError(
                        f"SIZE chunk has invalid {axis_name} = {size}; must be between 1 and {MAX_SIDE}"
                    )
            pending_size = (w, length, h)
        elif chunk_id == b"XYZI":
            if pending_size is None:
                raise VoxError("invalid .vox file: XYZI chunk appeared before SIZE")
            count, v_start = _read_u32(raw, c_start, c_end, "voxel count")
            needed = count * 4
            if v_start + needed > c_end:
                raise VoxError(f"cut-off .vox file: XYZI claims {count} voxels, but data is shorter")
            raw_models.append((pending_size, raw[v_start : v_start + needed]))
            pending_size = None
        elif chunk_id == b"RGBA":
            if c_end - c_start < 256 * 4:
                raise VoxError("cut-off .vox file: RGBA palette chunk shorter than 1024 bytes")
            palette = []
            for i in range(256):
                r, g, b, _a = struct.unpack_from("<BBBB", raw, c_start + i * 4)
                colour = (r << 16) | (g << 8) | b
                palette.append(BLACK_REPLACEMENT if colour == 0 else colour)
        # Skip unknown chunks cleanly using their declared byte sizes.
        pos = next_pos

    if not raw_models:
        raise VoxError(".vox file contains no voxel models")

    ref_size = raw_models[0][0]
    for i, (size, _) in enumerate(raw_models[1:], start=1):
        if size != ref_size:
            raise VoxError(
                f"frame {i} has size {size[0]}x{size[1]}x{size[2]}, "
                f"expected {ref_size[0]}x{ref_size[1]}x{ref_size[2]} to match frame 0"
            )

    pal = palette if palette is not None else _default_palette()
    w, length, h = ref_size
    frames: list[np.ndarray] = []

    for _size, voxel_bytes in raw_models:
        rgb = np.zeros((h, length, w), dtype=np.int32)
        for off in range(0, len(voxel_bytes), 4):
            x, y_vox, z, c_idx = voxel_bytes[off], voxel_bytes[off + 1], voxel_bytes[off + 2], voxel_bytes[off + 3]
            if x >= w or y_vox >= length or z >= h:
                raise VoxError(
                    f"voxel coordinate ({x}, {y_vox}, {z}) is outside model size ({w}, {length}, {h})"
                )
            if c_idx == 0:
                continue
            y_kit = length - 1 - y_vox
            rgb[z, y_kit, x] = pal[c_idx - 1]
        frames.append(rgb)

    return frames
