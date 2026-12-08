#!/usr/bin/env python3
"""islesInstitute_dissolution_panelTool — local server. Standard library only.

    python3 server.py            → http://localhost:8151 (opens the browser)
    python3 server.py 9000       → another port
    python3 server.py --no-open  → do not open the browser
    python3 server.py --log      → log every request (default: errors and exports only)

If the port is busy with this tool, it says so and opens it. If something else has the port, it takes the next free one.

GET /defaults              schema, defaults, and what picking a container sets
GET /preview.json?<state>  sheet, holes, tiles, outputs, wires, the played loop, tables, warnings   (400 → {"errors": [...]})
GET /installation.json?<state>  all 10 panels, the supply, every cable, the wiring checks
GET /export?<state>&name=  the production pack as a zip
"""
import errno
import json
import os
import re
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import URLError
from urllib.parse import parse_qsl, urlparse
from urllib.request import urlopen

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "py"))
from dispanel import engine, export            # noqa: E402


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=os.path.join(HERE, "web"), **k)

    def _send(self, code, body, ctype="application/json", extra=None):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        u = urlparse(self.path)
        q = dict(parse_qsl(u.query, keep_blank_values=True))
        try:
            if u.path == "/defaults":
                return self._send(200, dict(defaults=engine.defaults(), catalog=dict(schema=engine.schema(), presets=engine.presets(), arrays=engine.arrays(), layouts=engine.C.LAYOUT, arrays_compact=engine.arrays(True),
                                                         layouts_compact=engine.C.LAYOUT_COMPACT, compact=engine.C.COMPACT, groups=engine.GROUPS,
                                                         units=[dict(id=u, x=engine.C.PLACE[u][0] * 800, level=engine.C.PLACE[u][1], **v) for u, v in engine.C.UNITS.items()],
                                                         families=dict(engine.C.FAMILY_OPTIONS)),
                                            display=list(engine.DISPLAY), tool=engine.TOOL, version=engine.VERSION))
            if u.path == "/favicon.ico":
                return self._send(204, b"", "image/x-icon")
            if u.path == "/preview.json":
                return self._send(200, engine.build(q))
            if u.path == "/installation.json":
                return self._send(200, engine.installation(q))
            if u.path == "/export":
                name = re.sub(r"[^A-Za-z0-9._-]+", "_", q.get("name", "") or "panel")[:80]
                return self._send(200, export.pack(engine.build(q), name, engine.installation(q)), "application/zip",
                                  {"Content-Disposition": f'attachment; filename="{name}.zip"'})
        except engine.BuildError as e:
            return self._send(400, dict(errors=[str(e)]))
        return super().do_GET()

    def end_headers(self):
        if not any(h.lower().startswith(b"cache-control") for h in getattr(self, "_headers_buffer", [])):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_request(self, code="-", size="-"):
        """Quiet: only refusals, errors and exports. --log prints every request."""
        path = urlparse(self.path).path
        if VERBOSE or str(code)[:1] in ("4", "5") or path == "/export":
            what = "export" if path == "/export" else f"{code}"
            print(f"  {self.log_date_time_string()[-8:]}  {what:<6} {self.command} {path}", flush=True)

    def log_error(self, fmt, *args):
        pass                                                    # log_request already says it


VERBOSE = "--log" in sys.argv


def ours(port):
    """True if this tool already answers on the port."""
    try:
        with urlopen(f"http://127.0.0.1:{port}/defaults", timeout=1) as r:
            return json.load(r).get("tool") == engine.TOOL
    except (URLError, OSError, ValueError):
        return False


if __name__ == "__main__":
    want = next((int(a) for a in sys.argv[1:] if a.isdigit()), 8151)
    opening = "--no-open" not in sys.argv
    srv = None
    for port in range(want, want + 10):
        try:
            srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            break
        except OSError as e:
            if e.errno != errno.EADDRINUSE:
                raise
            if ours(port):
                url = f"http://localhost:{port}"
                print(f"{engine.TOOL} is already running → {url}")
                print(f"  To restart it: stop the other terminal with ctrl-c, or run:  lsof -ti:{port} | xargs kill")
                if opening:
                    webbrowser.open(url)
                sys.exit(0)
    if srv is None:
        sys.exit(f"Ports {want} to {want + 9} are busy. Give another port:  python3 server.py 9000")
    url = f"http://localhost:{port}"
    print(f"{engine.TOOL} {engine.VERSION}")
    print(f"  → {url}" + (f"   (port {want} is busy with another program)" if port != want else ""))
    print("  ctrl-c stops it. Only refusals, errors and exports are printed (--log prints everything).")
    if opening:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n  Stopped.")
    finally:
        srv.server_close()
