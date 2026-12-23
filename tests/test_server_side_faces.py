#!/usr/bin/env python3
"""Tests for server.py side_faces validation and note forwarding."""

from __future__ import annotations

import io
import json
import sys
import threading
import zipfile
from pathlib import Path
from urllib import request as urlreq
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import server as server_mod  # noqa: E402
from server import make_server  # noqa: E402


def start():
    server = make_server(0)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"


def post_sheet(base: str, data: bytes, filename: str = "rover_views.png", side_faces: str | None = None):
    boundary = "ghostsideboundary"
    parts = [
        (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="sheet"; filename="{filename}"\r\n'
            "Content-Type: application/octet-stream\r\n\r\n"
        ).encode()
        + data
        + b"\r\n"
    ]
    if side_faces is not None:
        parts.append(
            (
                f"--{boundary}\r\n"
                'Content-Disposition: form-data; name="side_faces"\r\n\r\n'
                f"{side_faces}\r\n"
            ).encode()
        )
    parts.append(f"--{boundary}--\r\n".encode())
    req = urlreq.Request(
        base + "/build",
        data=b"".join(parts),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urlreq.urlopen(req, timeout=60) as r:
            return r.status, r.read()
    except HTTPError as e:
        return e.code, e.read()


def test_invalid_side_faces_returns_400_with_clear_message():
    server, base = start()
    try:
        sheet = (ROOT / "art" / "rover_views.png").read_bytes()
        status, body = post_sheet(base, sheet, side_faces="up")
        assert status == 400
        assert "side_faces must be 'left' or 'right'" in body.decode()
    finally:
        server.shutdown()


def test_valid_side_faces_right_forwards_notes(monkeypatch):
    orig = server_mod.load_views

    def spy(path, side_faces="right", notes=None):
        if notes is not None:
            notes.append("fit note from test")
        return orig(path, side_faces=side_faces, notes=notes)

    monkeypatch.setattr(server_mod, "load_views", spy)
    server, base = start()
    try:
        sheet = (ROOT / "art" / "rover_views.png").read_bytes()
        status, body = post_sheet(base, sheet, side_faces="right")
        assert status == 200, body.decode(errors="replace")
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            meta = json.loads(z.read("rover_strip.json"))
        assert "fit note from test" in meta["source"]["notes"]
    finally:
        server.shutdown()


def test_left_side_faces_accepted():
    from test_view_sheet import sheet_from
    from voxel_rover import dune_rover, project
    import numpy as np

    views = project(dune_rover())
    views["side"] = np.ascontiguousarray(views["side"][:, ::-1])
    buf = io.BytesIO()
    from PIL import Image

    Image.fromarray(sheet_from(views).astype(np.uint8)).save(buf, format="PNG")
    server, base = start()
    try:
        status, body = post_sheet(base, buf.getvalue(), filename="rover_left_views.png", side_faces="left")
        assert status == 200, body.decode(errors="replace")
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            meta = json.loads(z.read("rover_left_strip.json"))
        assert meta["source"]["side_faces"] == "left"
    finally:
        server.shutdown()
