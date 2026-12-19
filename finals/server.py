#!/usr/bin/env python3
"""
Local HTTP Server with yt-dlp Audio Bypass & Range-enabled Cache for History of Western Music Finals Revision App.
Bypasses YouTube IFrame Embed Restrictions (Error 101 / 150) by streaming/caching m4a audio locally.
"""
import os
import re
import sys
import time
import shutil
import subprocess
import threading
import urllib.parse
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

APP_DIR = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(APP_DIR, "audio_cache")
os.makedirs(CACHE_DIR, exist_ok=True)

# In-memory cache of direct stream URLs: ytId -> (url, timestamp)
STREAM_URL_CACHE = {}
DOWNLOAD_LOCKS = {}
LOCK_GUARD = threading.Lock()

# Pre-warm known embed-restricted tracks immediately on server start (populated if any track triggers Error 101/150)
PREWARM_YT_IDS = []


def is_valid_yt_id(yt_id: str) -> bool:
    return bool(yt_id and re.match(r"^[A-Za-z0-9_-]{6,15}$", yt_id))


def get_cached_file(yt_id: str):
    path = os.path.join(CACHE_DIR, f"{yt_id}.m4a")
    if os.path.isfile(path) and os.path.getsize(path) > 16384:
        return path
    return None


def find_yt_dlp():
    which = shutil.which("yt-dlp")
    if which:
        return which
    for candidate in [
        "/opt/homebrew/bin/yt-dlp",
        "/usr/local/bin/yt-dlp",
        os.path.expanduser("~/.local/bin/yt-dlp"),
        "C:\\yt-dlp\\yt-dlp.exe",
    ]:
        if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return None


def ensure_cached_file(yt_id: str):
    if not is_valid_yt_id(yt_id):
        return None
    existing = get_cached_file(yt_id)
    if existing:
        return existing

    yt_bin = find_yt_dlp()
    if not yt_bin:
        return None

    with LOCK_GUARD:
        lock = DOWNLOAD_LOCKS.setdefault(yt_id, threading.Lock())

    with lock:
        existing = get_cached_file(yt_id)
        if existing:
            return existing
        try:
            tmp_path = os.path.join(CACHE_DIR, f"{yt_id}.part.m4a")
            final_path = os.path.join(CACHE_DIR, f"{yt_id}.m4a")
            cmd = [
                yt_bin,
                "--no-playlist",
                "-f", "bestaudio[ext=m4a]/bestaudio",
                "-o", tmp_path,
                f"https://www.youtube.com/watch?v={yt_id}"
            ]
            subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
            if os.path.isfile(tmp_path) and os.path.getsize(tmp_path) > 16384:
                os.replace(tmp_path, final_path)
                return final_path
        except Exception:
            pass
    return get_cached_file(yt_id)


def download_audio_bg(yt_id: str):
    threading.Thread(target=ensure_cached_file, args=(yt_id,), daemon=True).start()


class RevisionAppHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=APP_DIR, **kwargs)

    def log_message(self, format, *args):
        pass

    def end_headers(self):
        parsed_path = urllib.parse.urlparse(self.path).path.lower()
        if parsed_path != "/api/audio" and (
            parsed_path.endswith((".html", ".css", ".js", "/")) or "." not in os.path.basename(parsed_path)
        ):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        super().end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/audio":
            qs = urllib.parse.parse_qs(parsed.query)
            yt_id = (qs.get("id") or [""])[0].strip()
            if not is_valid_yt_id(yt_id):
                self.send_error(400, "Invalid YouTube ID")
                return

            local_file = ensure_cached_file(yt_id)
            if local_file:
                self.serve_range_file(local_file, "audio/mp4")
                return

            self.send_error(502, "Could not extract audio stream")
            return

        return super().do_GET()

    def serve_range_file(self, filepath: str, mime_type: str):
        file_size = os.path.getsize(filepath)
        range_header = self.headers.get("Range")
        start = 0
        end = file_size - 1
        status = 200

        if range_header:
            m = re.match(r"bytes=(\d+)-(\d*)", range_header)
            if m:
                start = int(m.group(1))
                if m.group(2):
                    end = min(file_size - 1, int(m.group(2)))
                if start < file_size:
                    status = 206

        length = end - start + 1
        self.send_response(status)
        self.send_header("Content-Type", mime_type)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        self.send_header("Cache-Control", "public, max-age=86400")
        self.end_headers()

        try:
            with open(filepath, "rb") as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = f.read(min(65536, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass


def auto_open_browser(url: str):
    time.sleep(0.6)
    try:
        webbrowser.open_new_tab(url)
    except Exception:
        pass


if __name__ == "__main__":
    no_open = "--no-open" in sys.argv
    positional = [a for a in sys.argv[1:] if not a.startswith("-")]
    port = int(positional[0]) if positional else 8766
    for yid in PREWARM_YT_IDS:
        download_audio_bg(yid)
    url = f"http://localhost:{port}"
    if not no_open:
        threading.Thread(target=auto_open_browser, args=(url,), daemon=True).start()
    server = ThreadingHTTPServer(("0.0.0.0", port), RevisionAppHandler)
    print("==================================================", flush=True)
    print(" History of Western Music Finals Revision Server", flush=True)
    print(f" URL: {url}", flush=True)
    print(" Press Ctrl+C to stop.", flush=True)
    print("==================================================", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped gracefully.")
