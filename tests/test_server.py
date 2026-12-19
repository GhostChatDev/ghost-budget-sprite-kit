#!/usr/bin/env python3
"""B7 service tests: a real server on a real socket, real uploads over HTTP.

Each test posts bytes to /build and reads the answer back: the good sheet must
give a zip whose JSON says 16 slices of 11x14, an oversized upload must be
refused with a clear sentence, and a misaligned sheet must come back as a
readable sentence with HTTP 400, never a 500.
"""

from __future__ import annotations

import io
import json
import sys
import threading
import zipfile
from pathlib import Path
from urllib import request as urlreq
from urllib.error import HTTPError

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

from server import MAX_UPLOAD, make_server  # noqa: E402
from test_check_views import taller  # noqa: E402
from test_view_sheet import sheet_from  # noqa: E402
from voxel_rover import dune_rover, project  # noqa: E402


def start():
    server = make_server(0)  # port 0: the OS picks a free one
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"


def post_multipart(base: str, data: bytes, filename: str = "sheet.png"):
    boundary = "ghostboundary42"
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="sheet"; filename="{filename}"\r\n'
        "Content-Type: application/octet-stream\r\n\r\n"
    ).encode() + data + f"\r\n--{boundary}--\r\n".encode()
    req = urlreq.Request(
        base + "/build",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urlreq.urlopen(req, timeout=60) as r:
            return r.status, r.read(), dict(r.headers)
    except HTTPError as e:
        return e.code, e.read(), dict(e.headers)


def png_bytes(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr.astype(np.uint8)).save(buf, format="PNG")
    return buf.getvalue()


def test_the_upload_page_loads():
    server, base = start()
    try:
        with urlreq.urlopen(base + "/", timeout=10) as r:
            page = r.read().decode()
        assert r.status == 200
        assert 'name="sheet"' in page and "/build" in page
    finally:
        server.shutdown()


def test_the_rover_sheet_comes_back_as_a_zip_with_the_contract_numbers():
    server, base = start()
    try:
        sheet = (ROOT / "art" / "rover_views.png").read_bytes()
        status, body, headers = post_multipart(base, sheet, "rover_views.png")
        assert status == 200, body.decode(errors="replace")
        assert headers.get("Content-Type") == "application/zip"
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            assert sorted(z.namelist()) == ["rover_strip.json", "rover_strip.png"]
            meta = json.loads(z.read("rover_strip.json"))
            with Image.open(io.BytesIO(z.read("rover_strip.png"))) as img:
                assert img.size == (meta["strip_w"], meta["strip_h"])
        assert meta["count"] == 16
        assert (meta["slice_w"], meta["slice_h"]) == (11, 14)
        assert meta["strip_w"] == meta["count"] * meta["slice_w"]
        assert meta["squash"] == 0.75 and meta["spacing"] == 1.0
        assert meta["checks"]["key_pixels"] == 0
    finally:
        server.shutdown()


def test_a_4_mb_upload_is_refused_with_a_clear_message():
    server, base = start()
    try:
        status, body, _ = post_multipart(base, b"x" * (4 * 1024 * 1024))
        assert status == 400
        text = body.decode()
        assert "4.0 MB" in text and f"{MAX_UPLOAD // (1024 * 1024)} MB" in text
        assert "Traceback" not in text
    finally:
        server.shutdown()


def test_a_misaligned_sheet_is_a_sentence_not_a_500():
    server, base = start()
    try:
        views = project(dune_rover())
        views["side"] = taller(views["side"], 3)
        status, body, _ = post_multipart(base, png_bytes(sheet_from(views)))
        assert status == 400
        text = body.decode()
        assert "the side view is 3 px too tall" in text
        assert "Traceback" not in text
    finally:
        server.shutdown()


def test_garbage_bytes_are_a_sentence_not_a_500():
    server, base = start()
    try:
        status, body, _ = post_multipart(base, b"this is not a picture at all")
        assert status == 400
        assert "sheet refused" in body.decode()
    finally:
        server.shutdown()


def test_a_form_without_a_sheet_file_is_named():
    server, base = start()
    try:
        req = urlreq.Request(
            base + "/build",
            data=b"--b\r\nContent-Disposition: form-data; name=\"other\"\r\n\r\nhi\r\n--b--\r\n",
            headers={"Content-Type": "multipart/form-data; boundary=b"},
            method="POST",
        )
        try:
            with urlreq.urlopen(req, timeout=10) as r:
                status, text = r.status, r.read().decode()
        except HTTPError as e:
            status, text = e.code, e.read().decode()
        assert status == 400 and '"sheet"' in text
    finally:
        server.shutdown()
