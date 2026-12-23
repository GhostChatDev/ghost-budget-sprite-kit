#!/usr/bin/env python3
"""One-command launcher for Ghost Budget Sprite Kit (standard library only).

Creates .venv if missing, installs requirements.txt, builds all sample strips,
assembles dist/site/, serves it on http://127.0.0.1:8000 (or the next free
port), and opens the browser.

Use --check to run the same steps without a browser, fetch '/' once, verify
HTTP 200, and exit cleanly.
"""

from __future__ import annotations

import argparse
import functools
import http.server
import socket
import subprocess
import sys
import threading
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV_DIR = ROOT / ".venv"
SITE_DIR = ROOT / "dist" / "site"
DEFAULT_PORT = 8000
MAX_PORT_TRIES = 50


def check_python_version() -> None:
    if sys.version_info < (3, 12):
        found = f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"
        print(f"Error: Python 3.12 or newer is required (found {found}).", file=sys.stderr)
        sys.exit(1)


def venv_python() -> Path:
    if sys.platform == "win32":
        return VENV_DIR / "Scripts" / "python.exe"
    return VENV_DIR / "bin" / "python"


def ensure_venv() -> Path:
    py = venv_python()
    if not py.is_file():
        print(f"Creating virtual environment at {VENV_DIR} ...")
        subprocess.run([sys.executable, "-m", "venv", str(VENV_DIR)], check=True)
    req = ROOT / "requirements.txt"
    print(f"Installing dependencies from {req.name} ...")
    subprocess.run([str(py), "-m", "pip", "install", "--quiet", "-r", str(req)], check=True)
    return py


def build_assets(py: Path) -> None:
    print("Building sample sprites ...")
    subprocess.run([str(py), str(ROOT / "build.py"), "--sample", "all"], check=True, cwd=str(ROOT))
    print("Assembling static site ...")
    subprocess.run([str(py), str(ROOT / "tools" / "make_site.py")], check=True, cwd=str(ROOT))


def find_free_port(start: int = DEFAULT_PORT, tries: int = MAX_PORT_TRIES) -> int:
    for port in range(start, start + tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    raise RuntimeError(f"No free port found in range {start}..{start + tries - 1}")


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        pass


def start_server(port: int, directory: Path) -> tuple[http.server.ThreadingHTTPServer, threading.Thread]:
    handler = functools.partial(_QuietHandler, directory=str(directory))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread


def main(argv: list[str] | None = None) -> int:
    check_python_version()
    ap = argparse.ArgumentParser(description="Build and serve Ghost Budget Sprite Kit.")
    ap.add_argument("--check", action="store_true", help="Do not open a browser; fetch / once and exit.")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Preferred port (default {DEFAULT_PORT}).")
    args = ap.parse_args(argv)

    py = ensure_venv()
    build_assets(py)

    port = find_free_port(args.port)
    url = f"http://127.0.0.1:{port}/"
    server, thread = start_server(port, SITE_DIR)
    try:
        if args.check:
            with urllib.request.urlopen(url, timeout=10) as resp:
                status = resp.status
                body = resp.read()
            if status != 200 or not body:
                print(f"Error: GET {url} returned HTTP {status} ({len(body)} bytes).", file=sys.stderr)
                return 1
            print(f"CHECK: PASS ({url} -> HTTP {status}, {len(body)} bytes)")
            return 0

        print(f"Serving Ghost Budget Sprite Kit at {url} (Ctrl+C to stop)")
        webbrowser.open(url)
        thread.join()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.shutdown()
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
