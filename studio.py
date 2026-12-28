"""Local SPX Studio server. Run with python studio.py --open."""
import argparse
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import struct
import subprocess
import sys
import threading
import webbrowser

ROOT = Path(__file__).resolve().parent
CACHE = Path(os.environ.get("SPX_SKILL_HOME", Path.home() / ".cache/spx-aligner")).expanduser() / "0.1.0rc2"
ENV = CACHE / "venv"
PY = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
MIME = {".html": "text/html", ".css": "text/css", ".mjs": "text/javascript",
        ".mp4": "video/mp4", ".json": "application/json", ".svg": "image/svg+xml",
        ".txt": "text/plain"}
engine = None
busy = threading.Lock()


def discover():
    pointer = CACHE / "model-path.txt"
    return os.environ.get("SPX_MODEL") or (pointer.read_text(encoding="utf8").strip()
                                            if pointer.exists() else CACHE / "model")


class InputError(ValueError):
    """Stable error identifiers mapped to the interface language by the client."""


def infer(options, samples):
    global engine
    import numpy as np
    import torch
    from spxalign import ForcedAligner, __version__
    from spxalign.transcript import units, ACTION_RE

    text = options["text"]
    quality = options["quality"]
    language = options["language"]
    if quality not in ("fast", "balanced", "pro") or language not in ("auto", "zh", "en", "mixed"):
        raise InputError("badOptions")
    pcm = np.frombuffer(samples, dtype="<f4").copy()
    if not 1600 <= len(pcm) <= 16000 * 1800 or not np.isfinite(pcm).all():
        raise InputError("badTrack")
    if not isinstance(text, str) or not text.strip() or len(text) > min(70000, len(pcm) // 120 + 80):
        raise InputError("scriptLength")
    if ACTION_RE.search(text) or not units(text):
        raise InputError("spokenOnly")
    if engine is None:
        torch.set_num_threads(4)
        engine = ForcedAligner(config.model, device=config.device, quality=quality)
    engine.quality = quality
    out = engine.align((pcm, 16000), text, language=language)
    out.update(runtime=__version__, device=str(engine.device), quality=quality)
    return out


class Handler(BaseHTTPRequestHandler):
    def local(self):
        return self.headers.get("Host") in (f"127.0.0.1:{config.port}", f"localhost:{config.port}")

    def respond(self, status, payload, mime="application/json"):
        if not isinstance(payload, bytes):
            payload = json.dumps(payload, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; media-src 'self' blob:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if not self.local():
            return self.respond(403, {})
        if self.path == "/api/status":
            return self.respond(200, {"ready": available, "device": config.device})
        name = "index.html" if self.path == "/" else self.path[1:]
        if name not in files:
            return self.respond(404, {})
        asset = files[name]
        self.respond(200, asset.read_bytes(), MIME[asset.suffix])

    def do_POST(self):
        if (not self.local() or self.path != "/api/align" or
                self.headers.get("Origin") != "http://" + self.headers["Host"] or
                self.headers.get("Transfer-Encoding") or
                self.headers.get("Content-Type") != "application/octet-stream"):
            return self.respond(403, {})
        if not available:
            return self.respond(503, {"code": "missingModel"})
        if not busy.acquire(False):
            return self.respond(409, {"code": "modelBusy"})
        try:
            self.connection.settimeout(60)
            size = int(self.headers.get("Content-Length", "0"))
            if not 8 < size <= 115_600_004:
                raise InputError("trackLimit")
            header, = struct.unpack("<I", self.rfile.read(4))
            if not 1 < header <= min(400000, size - 8) or (size - header - 4) % 4:
                raise InputError("trackFormat")
            opts = json.loads(self.rfile.read(header))
            data = self.rfile.read(size - header - 4)
            if len(data) != size - header - 4:
                raise InputError("incomplete")
            self.respond(200, infer(opts, data))
        except InputError as e:
            self.respond(400, {"code": str(e)})
        except (ValueError, TypeError, KeyError, RuntimeError, ImportError, OSError, struct.error) as e:
            self.respond(400, {"error": str(e)[:260]})
        finally:
            busy.release()


if __name__ == "__main__":
    if PY.is_file() and Path(sys.prefix).resolve() != ENV.resolve() and not os.getenv("SPX_USE_CURRENT_PYTHON"):
        sys.exit(subprocess.call([PY, "-X", "utf8", __file__, *sys.argv[1:]]))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8791)
    parser.add_argument("--model", type=Path, default=discover())
    parser.add_argument("--device", default="cpu", choices=["cpu", "cuda"])
    parser.add_argument("--open", action="store_true")
    config = parser.parse_args()
    files = {p.name: p for p in (ROOT / "public").iterdir() if p.suffix in MIME and p.is_file()}
    try:
        import spxalign
        available = all((config.model / f).exists() for f in ("config", "model.json", "weights.safetensors"))
    except ImportError:
        available = False
    server = ThreadingHTTPServer(("127.0.0.1", config.port), Handler)
    url = f"http://127.0.0.1:{config.port}/"
    print(f"SPX Studio • {url} • " + (config.device if available else "offline editor only"), flush=True)
    if config.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
