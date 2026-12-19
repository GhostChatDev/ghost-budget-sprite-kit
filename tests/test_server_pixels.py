#!/usr/bin/env python3
"""The upload server refuses a picture with too many pixels before decoding it.

A small file can hold a huge picture (a flat 20000 x 20000 PNG is a few KB), so
the byte limit alone does not protect memory. These tests send one over real HTTP
and also prove no pixel is decoded for it.
"""

from __future__ import annotations

import io
import sys
from pathlib import Path

import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

import server  # noqa: E402
from server import MAX_PIXELS, MAX_UPLOAD, SheetError, check_pixel_limit  # noqa: E402
from test_server import post_multipart, start  # noqa: E402


def flat_png(width: int, height: int) -> bytes:
    buf = io.BytesIO()
    Image.new("L", (width, height), 0).save(buf, format="PNG", compress_level=9)
    return buf.getvalue()


def test_a_tiny_file_with_too_many_pixels_is_refused_over_http():
    data = flat_png(5000, 5000)  # 25 million pixels
    assert len(data) < MAX_UPLOAD, "the test needs a file under the byte limit"
    server_, base = start()
    try:
        status, body, _ = post_multipart(base, data)
        text = body.decode()
        assert status == 400
        assert "5000 x 5000" in text and "million pixels" in text
        assert "Traceback" not in text
    finally:
        server_.shutdown()


def test_the_check_reads_the_header_and_never_decodes_pixels(monkeypatch):
    data = flat_png(3000, 3000)  # made first: saving a picture calls load() itself

    def boom(self, *args, **kwargs):
        raise AssertionError("pixels were decoded before the size check")

    monkeypatch.setattr(Image.Image, "load", boom)
    with pytest.raises(SheetError, match="million pixels"):
        check_pixel_limit(data)


def test_the_pixel_limit_is_checked_before_the_sheet_is_loaded(monkeypatch):
    data = flat_png(3000, 3000)

    def boom(*args, **kwargs):
        raise AssertionError("load_views ran on an over-limit picture")

    monkeypatch.setattr(server, "load_views", boom)
    with pytest.raises(SheetError, match="million pixels"):
        server.sheet_bytes_to_zip(data, "big.png")


def test_a_picture_over_pillows_own_bomb_guard_gets_our_sentence(monkeypatch):
    # Pillow refuses (DecompressionBombError) above twice its own limit. Lower that
    # limit so a small test picture trips the same guard a 12000 x 12000 one would.
    data = flat_png(3000, 3000)
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 1_000_000)  # error above 2 million
    with pytest.raises(SheetError) as caught:
        check_pixel_limit(data)
    text = str(caught.value)
    assert "far too large" in text and "9 million pixels" in text
    assert "limit is 4 million" in text and "Export a smaller picture" in text
    assert "DecompressionBomb" not in text and "exceeds limit" not in text


def test_a_picture_just_under_the_limit_passes_the_check():
    check_pixel_limit(flat_png(2000, MAX_PIXELS // 2000))  # exactly the limit
    with pytest.raises(SheetError):
        check_pixel_limit(flat_png(2000, MAX_PIXELS // 2000 + 1))


def test_the_real_rover_sheet_is_far_under_the_limit():
    check_pixel_limit((ROOT / "art" / "rover_views.png").read_bytes())
