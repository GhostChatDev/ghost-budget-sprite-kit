#!/usr/bin/env python3
"""B7: the kit as a service. Upload a four-view sheet, get a zip back.

  python3 server.py            -> http://127.0.0.1:8000
  python3 server.py --port 9000

GET  /        an upload page (one file box, one button)
POST /build   multipart form with a "sheet" picture file. On success: a zip
              holding <name>_strip.png and <name>_strip.json, the same numbers
              build.py writes. On a bad sheet: HTTP 400 and plain sentences
              naming the problem, never a stack trace.

Same carver, same checks as the command line: this file only moves bytes.
Work is capped per request (file size, pixel count), never per person.
"""

from __future__ import annotations

import argparse
import io
import json
import re
import tempfile
import warnings
import zipfile
from email.parser import BytesParser
from email.policy import default as email_policy
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image

from build import (
    MAX_STRIP_W,
    hollow_voxels,
    outline_pixels_lost,
    side_pixels_lost,
    strip_from_views,
    strip_problems,
)
from carve import count_key_pixels, thin_parts
from check_views import check_views
from view_sheet import load_views, shrink_views

# The largest sheet accepted. A four-view sprite sheet is tiny (the rover's is
# under 1 KB); 2 MB already holds a photo far bigger than any sprite needs.
MAX_UPLOAD = 2 * 1024 * 1024
# A body bigger than this is refused before it is read, so one request can
# never make the server hold an arbitrary amount of memory.
HARD_MAX = 16 * 1024 * 1024
# Views are cut down to this many pixels tall, the same default as build.py.
HEIGHT = 64

# The most pixels a sheet may hold (width x height). A tiny file can still unpack
# into a huge picture (a 2 MB PNG can be 100 million pixels), so size in bytes is
# not enough. 4 million pixels is a 2000 x 2000 picture: far more than four
# sprite views need. Checked from the file header, before any pixel is decoded.
MAX_PIXELS = 4_000_000

PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sprite strip service</title>
<style>
 body{font-family:system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1rem;
      background:#14161f;color:#e8e6f0}
 h1{font-size:1.3rem} p{color:#a9a6bd;line-height:1.5}
 input,button{font:inherit;padding:.7rem;min-height:44px}
 button{background:#7c5cff;color:#fff;border:0;border-radius:.4rem;cursor:pointer}
 #out{white-space:pre-wrap;margin-top:1rem;color:#ff9d9d}
</style></head><body>
<h1>Sheet in, sprite strip out</h1>
<p>Upload one picture with the top, side, front and back views in a row on a
flat magenta background. You get a zip with the strip PNG and its JSON.</p>
<form id="f"><input type="file" name="sheet" id="sheet" accept="image/*" required
 aria-label="Four-view sheet picture">
<button type="submit">Build the strip</button></form>
<div id="out" role="status"></div>
<script>
const f = document.getElementById('f'), out = document.getElementById('out');
f.onsubmit = async (e) => {
  e.preventDefault(); out.textContent = 'building...';
  const body = new FormData(); body.append('sheet', document.getElementById('sheet').files[0]);
  try {
    const r = await fetch('/build', {method: 'POST', body});
    if (!r.ok) { out.textContent = await r.text(); return; }
    const blob = await r.blob(), a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (r.headers.get('X-Strip-Name') || 'strip') + '.zip';
    a.click(); URL.revokeObjectURL(a.href);
    out.textContent = 'done: the zip is downloading';
  } catch (err) { out.textContent = 'could not reach the server: ' + err; }
};
</script></body></html>
"""


class SheetError(Exception):
    """A bad sheet, as sentences a person can act on."""


def check_pixel_limit(data: bytes) -> None:
    """Refuse a picture with too many pixels, reading only its header.

    Image.open() only reads the header here; no pixel is decoded until load().
    Raises SheetError when width x height is over MAX_PIXELS.
    """
    try:
        with warnings.catch_warnings():
            # Pillow warns (between its own limit and twice that) before it refuses;
            # our own limit is far lower, so the warning is noise.
            warnings.simplefilter("ignore", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as img:
                width, height = img.size
    except Image.DecompressionBombError as err:
        # Pillow's own guard fires inside open() for huge pictures (over about 179
        # million pixels). Answer with our sentence, not Pillow's.
        found = re.search(r"\((\d+) pixels\)", str(err))
        size = f" ({int(found.group(1)) / 1_000_000:.0f} million pixels)" if found else ""
        raise SheetError(
            f"the picture is far too large{size}: the limit is {MAX_PIXELS / 1_000_000:.0f} million "
            "pixels. Export a smaller picture and upload again"
        ) from err
    except (ValueError, OSError) as err:
        raise SheetError(f"sheet refused: {err}") from err
    if width * height > MAX_PIXELS:
        raise SheetError(
            f"the picture is {width} x {height} px ({width * height / 1_000_000:.1f} million pixels): "
            f"the limit is {MAX_PIXELS / 1_000_000:.0f} million. Export a smaller picture and upload again"
        )


def sheet_bytes_to_zip(data: bytes, filename: str) -> tuple[bytes, str]:
    """One uploaded sheet in, (zip bytes, strip name) out. Raises SheetError."""
    if len(data) > MAX_UPLOAD:
        raise SheetError(
            f"the sheet is {len(data) / (1024 * 1024):.1f} MB: the limit is "
            f"{MAX_UPLOAD // (1024 * 1024)} MB. Export a smaller picture and upload again"
        )
    if not data:
        raise SheetError("the upload is empty: choose a four-view sheet picture first")
    check_pixel_limit(data)
    name = re.sub(r"[^A-Za-z0-9_-]", "_", Path(filename).stem.removesuffix("_views")) or "sheet"
    with tempfile.NamedTemporaryFile(suffix=".png") as tmp:
        tmp.write(data)
        tmp.flush()
        try:
            views = load_views(tmp.name)
        except (ValueError, OSError, Image.DecompressionBombError) as err:
            raise SheetError(f"sheet refused: {err}") from err
    problems = check_views(views)
    if problems:
        raise SheetError("\n".join(f"sheet refused: {p}" for p in problems))
    views = shrink_views(views, HEIGHT)
    too_wide = views["side"].shape[0] * views["front"].shape[1]
    if too_wide > MAX_STRIP_W:
        raise SheetError(
            f"strip would be {too_wide} px wide, over the {MAX_STRIP_W} px a texture can hold: "
            "shrink the sheet and upload again"
        )
    try:
        strip, occ = strip_from_views(views)
    except ValueError as err:
        raise SheetError(f"sheet refused: {err}") from err
    checks = {
        "missing_voxels": None,  # a sheet has no model to compare with
        "hull_extras": None,
        "thin_parts": thin_parts(occ),
        "repair_refused": thin_parts(occ) if "top" in views else None,
        "key_pixels": count_key_pixels(strip),
        "hollow_voxels": hollow_voxels(strip, occ),
        "side_pixels": int((views["side"] != 0).sum()),
        "side_pixels_lost": side_pixels_lost(views),
        "front_pixels": int((views["front"] != 0).sum()),
        "back_pixels": int((views["back"] != 0).sum()),
        **outline_pixels_lost(views),
    }
    problems = strip_problems(strip, checks)
    if problems:
        raise SheetError("\n".join(f"sheet refused: {p}" for p in problems))
    h, l, w = occ.shape
    meta = {
        "name": name,
        "count": strip.count,
        "slice_w": strip.slice_w,
        "slice_h": strip.slice_h,
        "strip_w": int(strip.rgba.shape[1]),
        "strip_h": int(strip.rgba.shape[0]),
        "squash": 0.75,
        "spacing": 1.0,
        "source": {"w": w, "l": l, "h": h, "sheet": filename,
                   "top_view": "top" in views, "height": HEIGHT},
        "checks": checks,
    }
    png = io.BytesIO()
    Image.fromarray(strip.rgba, mode="RGBA").save(png, format="PNG")
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(f"{name}_strip.png", png.getvalue())
        z.writestr(f"{name}_strip.json", json.dumps(meta, indent=2) + "\n")
    return out.getvalue(), name

class Handler(BaseHTTPRequestHandler):
    def _text(self, code: int, body: str) -> None:
        raw = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path in ("/", "/index.html"):
            raw = PAGE.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
        else:
            self._text(404, "no such page: open / for the upload form")

    def do_POST(self) -> None:
        if self.path != "/build":
            self._text(404, "no such page: POST the sheet to /build")
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = -1
        if length <= 0:
            self._text(400, "the request has no body: send the sheet as a multipart form")
            return
        if length > HARD_MAX:
            self.close_connection = True
            self._text(413, f"the upload is over {HARD_MAX // (1024 * 1024)} MB: it was not read")
            return
        body = self.rfile.read(length)
        ctype = self.headers.get("Content-Type", "")
        data, filename = None, "sheet.png"
        if ctype.startswith("multipart/form-data"):
            # Parse with the standard library: no web framework, no new package.
            msg = BytesParser(policy=email_policy).parsebytes(
                b"Content-Type: " + ctype.encode("utf-8") + b"\r\nMIME-Version: 1.0\r\n\r\n" + body
            )
            for part in msg.iter_parts() if msg.is_multipart() else []:
                if part.get_param("name", header="content-disposition") == "sheet":
                    data = part.get_payload(decode=True)
                    filename = part.get_filename() or "sheet.png"
                    break
        else:
            data = body  # a raw picture body works too (curl --data-binary)
        if data is None:
            self._text(400, 'no file named "sheet" in the form: choose a picture and try again')
            return
        try:
            zipped, name = sheet_bytes_to_zip(data, filename)
        except SheetError as err:
            self._text(400, str(err) + "\n")
            return
        except Exception:
            # Never a stack trace to the person; the server log keeps the detail.
            import traceback

            traceback.print_exc()
            self._text(400, "the sheet could not be read as a picture: export it as PNG and try again\n")
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Disposition", f'attachment; filename="{name}.zip"')
        self.send_header("X-Strip-Name", name)
        self.send_header("Content-Length", str(len(zipped)))
        self.end_headers()
        self.wfile.write(zipped)

    def log_message(self, fmt: str, *args) -> None:  # quiet, one line per request
        print(f"{self.address_string()} {fmt % args}")


def make_server(port: int = 8000) -> ThreadingHTTPServer:
    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


def main() -> int:
    ap = argparse.ArgumentParser(description="Sheet-to-strip service.")
    ap.add_argument("--port", type=int, default=8000)
    args = ap.parse_args()
    server = make_server(args.port)
    print(f"sprite strip service on http://127.0.0.1:{server.server_address[1]}  (Ctrl+C stops it)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
