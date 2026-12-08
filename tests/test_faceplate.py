"""The faceplate tool (web/faceplate) against the engine it reads. The tool itself is JavaScript (node tests/faceplate.mjs);
here: the engine's answer carries what web/faceplate/js/panel.js reads, the snapshots the tool starts from on its own are
the engine's current answer, and the file lists beside the page are true.

    python3 tests/test_faceplate.py --write     refreshes web/faceplate/data/panel_U1.json and tiles.json from the engine
"""
import json
import os
import subprocess
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "py"))
from dispanel import engine as E, export as X     # noqa: E402

FP = os.path.join(ROOT, "web", "faceplate")
KEEP = ("tool", "version", "id", "unit", "stream", "sense", "family", "family_name", "panel", "holes", "cutouts", "tiles", "acts", "state", "output")


def snapshot():
    """The engine's answer for U1 with the defaults, cut to what the faceplate reads, and the tile spec."""
    b = E.build({})
    return json.loads(json.dumps({k: b[k] for k in KEEP})), json.loads(json.dumps(X.tiles(b)))     # as the files hold them


def write():
    panel, tiles = snapshot()
    with open(os.path.join(FP, "data", "panel_U1.json"), "w") as f:
        json.dump(panel, f, indent=None, separators=(",", ":"))
    with open(os.path.join(FP, "data", "tiles.json"), "w") as f:
        json.dump(tiles, f, indent=1)
    for sub, ext in (("fonts", (".otf", ".ttf", ".woff")), ("pcbs", (".svg",)), ("logos", (".svg",))):
        d = os.path.join(FP, sub)
        with open(os.path.join(d, "index.json"), "w") as f:
            json.dump(sorted(n for n in os.listdir(d) if n.lower().endswith(ext)), f, indent=1)


def load(*p):
    with open(os.path.join(FP, *p)) as f:
        return json.load(f)


class Link(unittest.TestCase):
    def test_the_answer_carries_what_the_faceplate_reads(self):
        b = E.build({})
        for k in KEEP:
            self.assertIn(k, b)
        for k in ("w", "h", "t", "grid", "side", "field", "margin"):
            self.assertIn(k, b["panel"])
        o = b["output"]
        self.assertEqual(o["n"], len(b["acts"])); self.assertEqual(o["family"], b["family"])
        self.assertEqual(sorted(o), ["body", "family", "hole", "n", "name", "screw", "sx", "tube"])
        for t in b["tiles"]:
            self.assertTrue({"id", "key", "code", "name", "x", "y", "size", "parts"} <= set(t))
            for p in t["parts"]:
                if p.get("hole"):
                    self.assertTrue({"id", "kind", "x", "y", "hole", "label"} <= set(p), p)
        self.assertTrue(any(h["kind"] == "mount" and ("deck" in h["of"] or "post" in h["of"]) for h in b["holes"]))
        self.assertIn("frame", b["state"]); self.assertIn("mount", b["state"])

    def test_the_output_block_follows_the_family(self):
        for u, fam in (("U1", "led"), ("U3", "air"), ("U4", "sol"), ("U5", "spk")):
            b = E.build(E.unit_state(E.parse({}), u))
            o = b["output"]
            self.assertEqual(o["family"], fam, u)
            self.assertEqual(sum(1 for h in b["holes"] if h["kind"] == "fix"), 2 * o["n"], u)       # the screw pair of each mount
            self.assertEqual(sum(1 for h in b["holes"] if h["kind"] == "wire"), o["n"], u)          # one lead or tube hole each
            if fam == "air":
                self.assertEqual(o["tube"], 8.0)


class Snapshots(unittest.TestCase):
    def test_the_snapshots_are_the_engine_s_answer(self):
        panel, tiles = snapshot()
        have = load("data", "panel_U1.json")
        self.assertEqual(sorted(have), sorted(panel))
        for k in ("panel", "holes", "tiles", "acts", "state", "output", "unit", "family"):
            self.assertEqual(have[k], panel[k], f"{k}: run  python3 tests/test_faceplate.py --write")
        self.assertEqual(load("data", "tiles.json"), tiles, "run  python3 tests/test_faceplate.py --write")

    def test_the_file_lists_beside_the_page_are_true(self):
        for sub, ext in (("fonts", (".otf", ".ttf", ".woff")), ("pcbs", (".svg",)), ("logos", (".svg",))):
            d = os.path.join(FP, sub)
            self.assertEqual(load(sub, "index.json"), sorted(n for n in os.listdir(d) if n.lower().endswith(ext)), sub)
        roles = load("fonts", "fonts.json")
        for k in ("primary", "secondary"):
            self.assertIn(roles[k], load("fonts", "index.json"), k)

    def test_the_page_is_complete_and_shares_controlgui(self):
        for p in ("index.html", "app.css", "js/app.js", "js/build.js", "js/panel.js", "js/library.js", "js/view.js", "vendor/opentype.module.js"):
            self.assertTrue(os.path.isfile(os.path.join(FP, p)), p)
        html = open(os.path.join(FP, "index.html")).read()
        self.assertIn('href="../controlgui.css"', html); self.assertIn('src="../controlgui.js"', html)
        self.assertFalse(os.path.exists(os.path.join(FP, "controlgui.js")), "one copy of controlGUI: web/controlgui.js")
        app = open(os.path.join(FP, "js", "app.js")).read()
        self.assertNotIn("fetch('/", app, "the faceplate fetches beside its own page, never from the server root")

    def test_the_javascript_tests_pass(self):
        r = subprocess.run(["node", os.path.join(HERE, "faceplate.mjs")], capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertRegex(r.stdout, r"(\d+) of \1 faceplate tests pass")


if __name__ == "__main__":
    if "--write" in sys.argv:
        write(); print("web/faceplate/data and the file lists refreshed from the engine")
    else:
        unittest.main()
