"""Local back-end: serves the UI and talks to KiCad.

    python server.py            # then open http://localhost:8765

Only the standard library is needed. Listens on this computer only.
"""
import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "backend"))
import brief_ai  # noqa: E402

PORT = int(os.environ.get("PORT", 8765))
OUT = os.path.join(ROOT, "kicad_output")
PCB = os.path.join(OUT, "quad-mc.kicad_pcb")
STAMP = os.path.join(OUT, ".generated")
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}
kicad_lock = threading.Lock()


def find_kicad():
    """Return KiCad's bin folder (newest version), or None."""
    if os.environ.get("KICAD_BIN"):
        return os.environ["KICAD_BIN"]
    found = glob.glob(r"C:\Program Files\KiCad\*\bin\kicad-cli.exe")
    found.sort(key=lambda p: [int(n) if n.isdigit() else 0 for n in p.split(os.sep)[-3].split(".")])
    return os.path.dirname(found[-1]) if found else None


KICAD = find_kicad()


def run(args, **kwargs):
    done = subprocess.run(args, capture_output=True, text=True, timeout=180, **kwargs)
    if done.returncode != 0:
        raise RuntimeError((done.stderr or done.stdout).strip()[-600:])
    return done.stdout


def bridge(mode, stdin=None):
    out = run([os.path.join(KICAD, "python.exe"), os.path.join(ROOT, "backend", "kicad_build.py"), mode, PCB],
              input=stdin)
    line = next(l for l in out.splitlines() if l.startswith("RESULT "))
    return json.loads(line[7:])


def digest(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def keep_hand_edits():
    """If the board was changed in KiCad since we wrote it, copy it before overwriting."""
    if not os.path.exists(PCB):
        return None
    last = open(STAMP).read() if os.path.exists(STAMP) else ""
    if digest(PCB) == last:
        return None
    backup = f"quad-mc.edited-{time.strftime('%Y%m%d-%H%M%S')}.kicad_pcb"
    shutil.copy2(PCB, os.path.join(OUT, backup))
    return backup


def build(parts):
    os.makedirs(OUT, exist_ok=True)
    backup = keep_hand_edits()
    result = bridge("build", json.dumps(parts))
    with open(STAMP, "w") as f:
        f.write(digest(PCB))
    cli = os.path.join(KICAD, "kicad-cli.exe")

    report = os.path.join(OUT, "drc.json")
    run([cli, "pcb", "drc", "--format", "json", "--severity-error", "-o", report, PCB])
    with open(report, encoding="utf-8") as f:
        drc = json.load(f)

    fab = os.path.join(OUT, "fab")
    shutil.rmtree(fab, ignore_errors=True)
    os.makedirs(fab)
    run([cli, "pcb", "export", "gerbers", "-o", fab + os.sep, PCB])
    run([cli, "pcb", "export", "drill", "-o", fab + os.sep, PCB])
    run([cli, "pcb", "export", "pos", "--format", "csv", "--units", "mm", "-o", os.path.join(fab, "positions.csv"), PCB])
    with zipfile.ZipFile(os.path.join(OUT, "fab.zip"), "w", zipfile.ZIP_DEFLATED) as z:
        for name in os.listdir(fab):
            z.write(os.path.join(fab, name), name)

    image = None
    try:
        run([cli, "pcb", "render", "--side", "top", "--width", "900", "--height", "650",
             "-o", os.path.join(OUT, "render.png"), PCB])
        image = f"kicad_output/render.png?t={int(time.time())}"
    except (RuntimeError, subprocess.TimeoutExpired) as error:
        print("render failed:", error)

    return {**result,
            "errors": len(drc.get("violations", [])),
            "unrouted": len(drc.get("unconnected_items", [])),
            "image": image, "zip": "kicad_output/fab.zip",
            "board": "kicad_output/quad-mc.kicad_pcb", "backup": backup}


def clean_parts(parts):
    return [{"ref": str(p["ref"])[:8], "x": float(p["x"]), "y": float(p["y"]), "locked": bool(p.get("locked"))}
            for p in parts[:200]]


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def reply(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def allowed(self):
        """Reject requests that other websites try to send to this local server."""
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in HOSTS and (origin is None or origin.split("//")[-1] in HOSTS)

    def do_GET(self):
        if not self.allowed():
            return self.reply({"error": "forbidden"}, 403)
        path = self.path.split("?")[0]
        if path == "/api/status":
            version = None
            if KICAD:
                try:
                    version = run([os.path.join(KICAD, "kicad-cli.exe"), "version"]).strip()
                except (OSError, RuntimeError):
                    pass
            return self.reply({"kicad": version})
        if path == "/api/vendors":
            vendors = []
            for name in sorted(glob.glob(os.path.join(ROOT, "vendors", "*.json"))):
                with open(name, encoding="utf-8") as f:
                    vendors.append(json.load(f))
            return self.reply(vendors)
        if any(part.startswith(".") for part in path.split("/") if part):
            return self.reply({"error": "forbidden"}, 403)
        return super().do_GET()

    def do_POST(self):
        if not self.allowed() or self.headers.get_content_type() != "application/json":
            return self.reply({"error": "forbidden"}, 403)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if length > 200_000:
                return self.reply({"error": "request too large"}, 413)
            data = json.loads(self.rfile.read(length) or b"{}")

            if self.path == "/api/brief":
                description = str(data.get("description", "")).strip()[:1000]
                if not description:
                    return self.reply({"error": "Describe your project first."}, 400)
                return self.reply(brief_ai.generate(description))

            if self.path.startswith("/api/kicad/"):
                if not KICAD:
                    return self.reply({"error": "KiCad was not found. Set KICAD_BIN to its bin folder."}, 503)
                with kicad_lock:
                    if self.path == "/api/kicad/build":
                        return self.reply(build(clean_parts(data["parts"])))
                    if not os.path.exists(PCB):
                        return self.reply({"error": "Build the board in KiCad first."}, 409)
                    if self.path == "/api/kicad/read":
                        return self.reply(bridge("read"))
                    if self.path == "/api/kicad/open":
                        subprocess.Popen([os.path.join(KICAD, "pcbnew.exe"), PCB])
                        return self.reply({"ok": True})
            return self.reply({"error": "not found"}, 404)
        except Exception as error:
            print("error:", error)
            return self.reply({"error": str(error)}, 500)


if __name__ == "__main__":
    print(f"CoPCB on http://localhost:{PORT}  (KiCad: {KICAD or 'not found'})")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
