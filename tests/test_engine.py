"""python3 -m unittest discover tests   — must stay green. The Record tests pin the figures on record."""
import io
import json
import math
import os
import sys
import unittest
import zipfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "py"))
from dispanel import catalog as C, engine as E, export as X, font     # noqa: E402


def unit(u, **kw):
    return E.build({"unit": u, **E.presets()[u], **E.arrays()[C.UNITS[u]["family"]], **kw})


class Record(unittest.TestCase):
    def test_sheet_on_record(self):
        b = E.build({})
        self.assertEqual((b["panel"]["w"], b["panel"]["h"], b["panel"]["t"], b["panel"]["margin"]), (400, 400, 5, 30))
        self.assertEqual(b["panel"]["field"], [30, 30, 370, 370])                 # 340 × 340 clear, as Rev E's frame leaves
        self.assertEqual(b["derived"][0][1], "340 × 340")

    def test_frame_screws_on_the_slot_line(self):
        b = E.build({})
        m = [h for h in b["holes"] if h["kind"] == "mount"]
        self.assertEqual(len(m), 11)                                             # four in each deck, three in the post
        self.assertTrue(all(h["y"] in (15, 385) or h["x"] == 15 for h in m))
        self.assertEqual(sum(1 for h in m if h["x"] == 385), 0)                    # nothing behind the free edge to screw into
        r = unit("U2")
        self.assertEqual(sum(1 for h in r["holes"] if h["kind"] == "mount" and h["x"] == 385), 3)

    def test_units_as_rev_e(self):
        want = {"U1": ("led", "left"), "U2": ("motor", "right"), "U3": ("air", "left"), "U4": ("sol", "right"), "U5": ("spk", "right")}
        for u, (fam, side) in want.items():
            b = unit(u)
            self.assertEqual((b["family"], b["panel"]["side"]), (fam, side))

    def test_jack_half_a_millimetre_proud(self):
        self.assertEqual(E.build({})["derived"][1][1], "+0.5")                    # 10 body + 5.5 bushing - 10 standoff - 5 sheet

    def test_give_matches_hand_figure(self):
        # 20 N at the middle of a 340 span, 400 wide, E 3210: 5 mm sheet 1.22 mm, 3 mm sheet 5.67 mm
        self.assertEqual(E.build({})["derived"][2][1], "1.2 mm")
        self.assertEqual(E.build(dict(pt=3))["derived"][2][1], "5.7 mm")


class Build(unittest.TestCase):
    def test_every_unit_builds_with_only_the_bed_warning(self):
        for u in C.UNITS:
            b = unit(u)
            self.assertEqual([w for w in b["warnings"] if "bed" not in w], [], u)
            self.assertEqual(len(b["warnings"]), 1, u)

    def test_tiles_keep_inside_the_field_and_clear_of_brackets(self):
        for u in C.UNITS:
            b = unit(u)
            for t in b["tiles"]:
                self.assertGreaterEqual(t["rect"][0], 30); self.assertLessEqual(t["rect"][2], 370)
                self.assertGreaterEqual(t["rect"][1], 30); self.assertLessEqual(t["rect"][3], 370)

    def test_bracket_corner_is_warned(self):
        b = E.build(dict(pos_core="11", pos_drive="32"))
        self.assertTrue(any("corner bracket BK1" in w for w in b["warnings"]))
        self.assertFalse(any("corner bracket" in w for w in E.build(dict(pos_core="11", pos_drive="32", brk=0))["warnings"]))

    def test_refusals(self):
        with self.assertRaises(E.BuildError):
            E.build(dict(pos_core="32", pos_drive="32"))                         # two tiles on one crossing
        with self.assertRaises(E.BuildError):
            E.build(dict(family="spk", a_pitch=20))                              # 28 mm bodies at 20 pitch
        with self.assertRaises(E.BuildError):
            E.build(dict(a_cx=395))                                              # field off the sheet
        with self.assertRaises(E.BuildError):
            E.build(dict(pw="wide"))

    def test_no_two_holes_share_a_place_and_ids_are_unique(self):
        for u in C.UNITS:
            b = unit(u)
            ids = [h["id"] for h in b["holes"]]
            self.assertEqual(len(ids), len(set(ids)))
            for i, a in enumerate(b["holes"]):
                for c in b["holes"][i + 1:]:
                    self.assertGreater(math.hypot(a["x"] - c["x"], a["y"] - c["y"]), (a["d"] + c["d"]) / 2, (u, a["id"], c["id"]))

    def test_names_clear_of_holes_plugs_and_each_other(self):
        for u in C.UNITS:
            b = unit(u, eng_ring=True)
            boxes = [(t["x"], t["y"], t["x"] + t["w"], t["y"] + t["h"]) for t in b["texts"]]
            for i, a in enumerate(boxes):
                self.assertTrue(a[0] >= 0 and a[1] >= 0 and a[2] <= 400 and a[3] <= 400)
                for c in boxes[i + 1:]:
                    self.assertFalse(a[0] < c[2] and c[0] < a[2] and a[1] < c[3] and c[1] < a[3], (u, a, c))
                for h in b["holes"]:
                    nx, ny = min(max(h["x"], a[0]), a[2]), min(max(h["y"], a[1]), a[3])
                    self.assertGreater(math.hypot(nx - h["x"], ny - h["y"]), h["d"] / 2, (u, b["texts"][i]["text"], h["id"]))
                for t in b["tiles"]:
                    for p in t["parts"]:
                        if "clear" in p:
                            nx, ny = min(max(p["x"], a[0]), a[2]), min(max(p["y"], a[1]), a[3])
                            self.assertGreaterEqual(math.hypot(nx - p["x"], ny - p["y"]), p["clear"] - 1e-6, (u, b["texts"][i]["text"], p["id"]))

    def test_every_letter_has_strokes(self):
        for u in C.UNITS:
            for d in C.STREAMS:
                for se in C.SENSES:
                    font.strokes(f"DISSOLUTION {u} {d} > {se}", 0, 0, 4)
        for K in C.TILES.values():
            for p in K["parts"]:
                if p.get("label"):
                    font.strokes(p["label"], 0, 0, 2.5)
        self.assertAlmostEqual(font.width("OUT5", 2.5), 9.167, 2)


class Loop(unittest.TestCase):
    def test_loop_shape_and_bounds(self):
        for u in C.UNITS:
            b = unit(u)
            s = b["sim"]
            self.assertEqual((len(s["drive"]), len(s["acts"]), len(s["amps"])), (E.FRAMES,) * 3)
            self.assertTrue(all(0 <= d <= 1 for d in s["drive"]))
            self.assertTrue(all(len(r) == len(b["acts"]) and all(0 <= v <= 100 for v in r) for r in s["acts"]))
            self.assertLessEqual(max(s["amps"]), s["peak"] + 1e-6, u)             # the played loop never passes the stated worst case

    def test_level_zero_is_silence(self):
        for u in C.UNITS:
            b = unit(u, level=0)
            self.assertEqual(max(max(r) for r in b["sim"]["acts"]), 0, u)
            self.assertTrue(all(d == 0 for d in b["sim"]["drive"]))
            self.assertEqual(max(b["sim"]["out_amps"]), 0.0)                                      # the outputs draw nothing
            self.assertLessEqual(max(b["sim"]["amps"]), sum(t["idle"] for t in b["tiles"]) + E.strip_pk_all(E.parse({})) + 1e-3)   # tiles + the ambient strip

    def test_solenoids_12v_at_most_six_at_once(self):
        b = unit("U4", level=100, sol_v="12")
        self.assertTrue(all(sum(1 for v in r if v == 100) <= 6 for r in b["sim"]["acts"]))
        self.assertTrue(any(sum(1 for v in r if v == 100) >= 2 for r in b["sim"]["acts"]))
        self.assertAlmostEqual(b["peak12"], 6 * 0.30, 2)                           # 1.8 A on 12 V, as the brief
        self.assertAlmostEqual(b["peak5"], 0.5 + 1.536, 2)                         # logic + strip: no solenoid on 5 V
        on = [sum(1 for v in r if v == 100) for r in b["sim"]["acts"]]
        self.assertLessEqual(sum(on) / len(on) / 9, 0.2 + 1e-6)                    # each coil ≤ 20 % duty (9 coils)
        self.assertEqual([t["code"] for t in b["tiles"]], ["CORE", "DRIVE"])       # no second DRIVE for 12 V

    def test_solenoids_5v_option_two_drives(self):
        b = unit("U4", level=100, sol_v="5")                                       # the 5 V option: Adafruit 2776, the brief's exception
        self.assertEqual([t["code"] for t in b["tiles"]], ["CORE", "DRIVE", "DRIVE 2"])
        self.assertTrue(all(sum(1 for v in r if v == 100) <= 4 for r in b["sim"]["acts"]))
        self.assertEqual(b["peak12"], 0.0); self.assertAlmostEqual(b["peak5"], 0.55 + 1.536 + 4.4, 2)
        self.assertTrue(all(c["ok"] for c in b["checks"]), [c["id"] for c in b["checks"] if not c["ok"]])
        self.assertLessEqual(max(b["sim"]["bank_a"]), 2.0)                        # the played strikes keep each tile's bank link under 2 A
        self.assertLessEqual(b["ribbon_mm"], 300)
        ch = {r[0]: (r[1], r[2]) for r in b["tables"]["channels"]["rows"]}
        self.assertEqual((ch["A01"], ch["A06"], ch["A09"]), (("DRIVE", "CH01"), ("DRIVE 2", "CH01"), ("DRIVE 2", "CH04")))   # 5 + 4 on the 2 tiles
        self.assertTrue(b["thru"].startswith("T3."))                              # the panel's free XT30 THRU is on DRIVE 2
        for r in b["sim"]["acts"]:                                                 # at most 2 coils on each tile at once
            self.assertLessEqual(sum(1 for v in r[:5] if v == 100), 2); self.assertLessEqual(sum(1 for v in r[5:] if v == 100), 2)

    def test_patch_changes_the_drive(self):
        a, c = unit("U1", patch="none"), unit("U1", patch="ring_ab", mix=100)
        self.assertNotEqual(a["sim"]["drive"], c["sim"]["drive"])
        for x, y in zip(c["sim"]["drive"], unit("U5", patch="none")["sim"]["drive"]):     # fully mixed, U1 A plays U5's reading (ring)
            self.assertAlmostEqual(x, y, delta=0.01)                                  # through DAC, 1 k + 10 k into the ADC, and back

    def test_too_many_speakers_is_warned(self):
        b = unit("U5", a_cols=4, a_rows=4, a_pitch=50)
        self.assertTrue(any("amplifiers" in w for w in b["warnings"]))
        self.assertFalse(next(c for c in b["checks"] if c["id"] == "channels")["ok"])

    def test_buck_limit_without_the_second_drive(self):
        b = unit("U4", sol_v="5", pos_drive2="off")                               # Adafruit 2776 on one DRIVE: the brief's exception
        bad = {c["id"] for c in b["checks"] if not c["ok"]}
        self.assertTrue({"buck", "drive2"} <= bad)                                 # 0.55 + 1.54 + 4.4 = 6.49 A > 6 A
        self.assertTrue(any("buck" in w for w in b["warnings"]))
        self.assertTrue(next(c for c in unit("U4")["checks"] if c["id"] == "buck")["ok"])    # the default: 12 V 412, decided 3 Dec 2026
        self.assertEqual([t["code"] for t in unit("U4")["tiles"]], ["CORE", "DRIVE"])


class Pack(unittest.TestCase):
    def test_pack(self):
        b = unit("U1")
        z = zipfile.ZipFile(io.BytesIO(X.pack(b, "P-U1")))
        names = set(z.namelist())
        for n in ("P-U1_sheet.svg", "P-U1_tiles.json", "P-U1_power.csv", "P-U1_channels.csv", "P-U1_holes.csv", "P-U1_parts.csv",
                  "P-U1_work.csv", "P-U1_parameters.json", "P-U1_notes.txt"):
            self.assertIn(n, names)
        svg = z.read("P-U1_sheet.svg").decode()
        self.assertEqual(svg.count("<circle"), len(b["holes"]))
        self.assertIn('width="400mm"', svg); self.assertIn('viewBox="0 0 400 400"', svg)
        self.assertLess(svg.index('id="score"'), svg.index('id="cut"'))            # scored before cut; the outline is the last cut
        self.assertTrue(svg.rstrip().endswith("</g></svg>") and '<rect id="P-U1"' in svg.split("<circle")[-1])
        t = json.loads(z.read("P-U1_tiles.json"))
        self.assertEqual(set(t["types"]), {"core", "drive"}); self.assertEqual(len(t["placed"]), 2)
        self.assertEqual(len(t["types"]["core"]["rear"]), 5); self.assertEqual(t["ribbon"]["pins"], 26); self.assertEqual(t["cv"]["v_max"], 2.5)
        self.assertEqual(json.loads(z.read("P-U1_parameters.json"))["state"]["unit"], "U1")

    def test_state_round_trip(self):
        b = unit("U4", level=37, text_h=3.5)
        self.assertEqual(E.build({k: str(v).lower() if isinstance(v, bool) else str(v) for k, v in b["state"].items()})["state"], b["state"])

    def test_display_keys_do_not_change_the_build(self):
        a = E.build({})
        c = E.build(dict(scope="all", view="back", explode=0, show_frame=False, show_wires=False, labels=False, play=False))
        for k in ("holes", "tiles", "acts", "wires", "score", "sim", "tables", "derived", "warnings"):
            self.assertEqual(a[k], c[k], k)


class Frame(unittest.TestCase):
    def test_default_is_one_30120(self):
        s = E.build({})["structure"]
        self.assertEqual((s["unit"]["d"], sum(m["kind"] == "deck" for m in s["members"]), s["total_m"]), (120.0, 10, 13.0))

    def test_rev_e_schedule_with_30120(self):
        s = E.build({"fr_120": "2"})["structure"]                                    # Rev E: 2 profiles side by side
        kinds = lambda k: [m for m in s["members"] if m["kind"] == k]
        self.assertEqual((len(kinds("deck")), len(kinds("post")), len(kinds("leg")), len(kinds("plate"))), (20, 20, 8, 4))
        self.assertEqual({m["length"] for m in kinds("deck")}, {800}); self.assertEqual({m["length"] for m in kinds("post")}, {340})
        self.assertEqual(s["total_m"], 26.0)                                      # 16.0 + 6.8 + 3.2, as Rev E
        self.assertEqual(len(s["boards"]), 10); self.assertEqual(sum(b["current"] for b in s["boards"]), 1)
        zs = [m["z"] + m["dz"] for m in s["members"]]
        self.assertEqual((min(m["x"] for m in s["members"]), max(m["x"] + m["dx"] for m in s["members"]), max(zs)), (0, 3200, 1200))

    def test_panel_origin_follows_the_post_side(self):
        xz = lambda u: {k: unit(u)["structure"]["origin"][k] for k in ("x", "z")}
        self.assertEqual(xz("U1"), dict(x=0, z=400))
        self.assertEqual(xz("U2"), dict(x=1200, z=400))                              # flush to the right post of 800 to 1600
        self.assertEqual(xz("U5"), dict(x=2000, z=800))                              # on U3

    def test_3030_frames_and_cross_members(self):
        b = E.build(dict(frame="3030", cross_n=6))
        s = b["structure"]
        self.assertEqual(sum(m["kind"] == "deck" for m in s["members"]), 20)              # a front and a rear frame
        cross = [m for m in s["members"] if m["kind"] == "cross"]
        self.assertEqual((len(cross), {m["dy"] for m in cross}, s["unit"]["d"]), (30, {180.0}, 240.0))
        self.assertEqual(E.build(dict(frame="3030", cross_n=3))["structure"]["unit"]["d"], 150.0)   # 3 × 30 + 2 × 30
        self.assertEqual(E.build({})["holes"], b["holes"])                         # the frame face is 30 wide with both profiles

    def test_single_30120(self):
        s = E.build(dict(fr_120="1"))["structure"]
        self.assertEqual((s["unit"]["d"], sum(m["kind"] == "deck" for m in s["members"]), s["total_m"]), (120.0, 10, 13.0))
        I = E.installation(dict(fr_120="1"))
        self.assertTrue(all(c["ok"] is not False for c in I["checks"] if c["id"] != "ties"))
        self.assertEqual(max(p["y0"] for p in I["panels"]), 125.0)                      # panel B on the rear face of a 120 box


class Installation(unittest.TestCase):
    """The 10 panels, the supply and every cable: complete, matched, powered."""

    def test_default_wiring_is_complete(self):
        I = E.installation({})
        ck = {c["id"]: c["ok"] for c in I["checks"]}
        for k in ("built", "ends", "one", "power", "signal", "current", "supply", "panels"):
            self.assertTrue(ck[k], k)
        self.assertTrue(ck["strips"] and ck["bus"] and ck["drop"])
        self.assertEqual(len(I["panels"]), 10)
        self.assertEqual(sorted(c["id"] for c in I["cables"]), [f"C{i:02d}" for i in range(1, 40)] + ["M1"])     # 1 central supply: 1 mains cord
        self.assertEqual(len(I["psus"]), 1)
        self.assertEqual(len(E.installation({"supply": "unit"})["psus"]), 5)
        for c in I["cables"]:
            self.assertTrue(c["a"] and c["b"] and len(c["pts"]) >= 2 and c["buy"] * 10 >= c["length"], c["id"])

    def test_every_jack_once_and_b_is_a_turned(self):
        I = E.installation({})
        refs = [e["ref"] for c in I["cables"] for e in (c["a"], c["b"]) if e.get("jack")]
        self.assertEqual(len(refs), len(set(refs)))                                 # no jack has 2 cables
        for u in C.UNITS:
            a, b = [p for p in I["panels"] if p["unit"] == u]
            self.assertEqual((a["dir"], b["dir"]), (1, -1))
            self.assertEqual(a["family"], b["family"])                               # the same panel on both faces
        free = [r for r in I["tables"]["jacks"]["rows"] if r[2] == "spare"]
        self.assertTrue(all(r[1] != "PWR-IN" for r in free))                       # every panel's power input is used

    def test_panel_and_installation_use_the_same_cables(self):
        for plan in ("ring_a", "ring_ab", "pairs"):
            I = E.installation({"patch": plan})
            for u in C.UNITS:
                b = E.build(E.unit_state(E.parse({"patch": plan}), u))
                sig = next(s for s in b["flow"]["signal"] if s["id"] == "IN1")
                c = next((c for c in I["cables"] if c["b"] and c["b"]["ref"] == f"P-{u} A.IN1"), None)
                self.assertEqual(c is None, "no cable" in sig["name"], (plan, u))
                if c:
                    self.assertIn(c["id"], sig["note"])
                    self.assertEqual(b["sim"]["src"], I["sims"][c["src"]]["own"])     # IN1 plays what that OUT1 sends

    def test_missing_io_tile_fails_loudly(self):
        I = E.installation({"pos_drive": "off"})
        bad = {c["id"] for c in I["checks"] if c["ok"] is False}
        self.assertTrue({"ends", "power", "panels", "strips"} <= bad)
        I = E.installation({"pos_core": "off"})
        self.assertFalse(next(c for c in I["checks"] if c["id"] == "bus")["ok"])

    def test_output_type_for_each_container(self):
        I = E.installation({"out_U2": "led", "out_U4": "spk"})
        fam = {p["unit"]: p["family"] for p in I["panels"]}
        self.assertEqual((fam["U2"], fam["U4"]), ("led", "spk"))
        self.assertEqual(E.build({"family": "sol"})["state"]["out_U1"], "sol")       # the older key still works

    def test_everything_assignable(self):
        q = {"data_U1": "SALINITY", "sense_U1": "TOUCH", "side_U2": "left", "out_U3": "led", "data_U5": "COLOUR"}
        b = E.build(q)
        self.assertEqual((b["stream"], b["sense"], b["state"]["side"]), ("SALINITY", "TOUCH", "left"))
        self.assertEqual(b["sim"]["own"], unit("U3", out_U1="led")["sim"]["own"])        # the wave follows the data set, not the box
        I = E.installation(q)
        p = {x["id"]: x for x in I["panels"]}
        self.assertEqual((p["P-U2 A"]["x"], p["P-U3 A"]["family"], p["P-U5 A"]["stream"]), (800, "led", "COLOUR"))
        self.assertTrue(all(c["ok"] is not False for c in I["checks"] if c["id"] != "ties"))
        with self.assertRaises(E.BuildError):
            E.build({"data_U1": "WIND"})

    def test_patch_routes(self):
        need = E.build({})["need_stand"]
        for r in ("face", "window", "rear", "weave"):
            q = {"patch_route": r, "stand": need if r == "window" else 10}
            b, I = E.build(q), E.installation(q)
            jack_holes = [h for h in b["holes"] if h["kind"] in ("jack_in", "jack_out")]
            self.assertEqual(len(jack_holes), 10 if r in ("face", "weave") else 0, r)
            self.assertEqual(len(b["cutouts"]), 1 if r == "window" else 0, r)
            self.assertEqual(sum(h["kind"] == "pass" for h in b["holes"]), 2 if r == "weave" else 0, r)
            self.assertTrue(all(c["ok"] for c in b["checks"]), (r, [c for c in b["checks"] if not c["ok"]]))
            self.assertEqual([w for w in b["warnings"] if "bed" not in w], [], r)
            self.assertTrue(all(c["ok"] is not False for c in I["checks"] if c["id"] != "ties"), r)
            if r in ("window", "rear"):                          # the patch cables never leave the containers
                for c in I["cables"]:
                    if c["kind"] == "patch":
                        self.assertTrue(all(-1 <= p[1] <= 241 for p in c["pts"][1:-1]), (r, c["id"]))
            self.assertEqual([o["current"] for o in I["routing"]].count(True), 1)
        self.assertFalse(next(c for c in E.build({"patch_route": "window"})["checks"] if c["id"] == "route")["ok"])   # 10 mm is too shallow
        svg = X.svg(E.build({"patch_route": "window", "stand": need}))
        self.assertIn('id="WIN1"', svg); self.assertLess(svg.index('id="WIN1"'), svg.index('id="P-U1"'))      # the window before the outline

    def test_cables_hang(self):
        free, clips = E.installation({"cable_mgmt": "free"}), E.installation({"cable_mgmt": "clips"})
        on_floor = lambda I: next(c for c in I["checks"] if c["id"] == "floor")["ok"]
        self.assertTrue(on_floor(clips))
        h = lambda I, k: next(x for x in I["holding"] if x["id"] == k)
        self.assertEqual(h(free, "free")["clips"], 0); self.assertGreater(h(free, "clips")["clips"], 100)   # the brief's short 12 V runs stay off the floor even free
        for I in (free, clips):
            for c in I["cables"]:
                self.assertTrue(all(p[2] >= -10 for p in c["pts"]), c["id"])     # nothing goes through the floor
                self.assertEqual(c["pts"][0], c["route"][0]); self.assertEqual(c["pts"][-1], c["route"][-1])   # the ends stay on their jacks
        sl = E.installation({"cable_mgmt": "sleeves"})
        h = {x["id"]: x for x in sl["holding"]}
        self.assertTrue(h["sleeves"]["sleeves"] > 0 and h["clips"]["clips"] > 0 and h["slot"]["cover_m"] > 0 and h["free"]["clips"] == 0)

    def test_compact_inset_panel(self):
        q = dict(C.COMPACT, joint="anchor", sol_v="12", **C.LAYOUT_COMPACT["left"], **E.arrays(True)["led"])
        for u in C.UNITS:
            st = E.unit_state(E.parse(q), u)
            b = E.build(st)
            self.assertFalse(any("bed" in w for w in b["warnings"]), u)              # 290 × 290 fits the R1 bed whole
            self.assertEqual(sum(h["kind"] == "mount" for h in b["holes"]), 0)        # no frame screws: clip bars hold it
            self.assertTrue(all(c["ok"] for c in b["checks"]), (u, [c for c in b["checks"] if not c["ok"]]))
        I = E.installation(q)
        self.assertTrue(all(c["ok"] is not False for c in I["checks"]), [c for c in I["checks"] if c["ok"] is False])
        self.assertEqual(sum(h["kind"] == "clipbar" for h in I["structure"]["hardware"]), 30)
        self.assertFalse(next(c for c in E.build(dict(q, joint="bracket"))["checks"] if c["id"] == "frame")["ok"])   # brackets clash with an inset sheet
        with self.assertRaises(E.BuildError):
            E.build(dict(q, ph=330))
        c5 = E.build(E.unit_state(E.parse(dict(q, sol_v="5")), "U4"))["checks"]    # 5 V solenoids do not fit a compact panel: no room for DRIVE 2
        self.assertFalse(next(c for c in c5 if c["id"] == "drive2")["ok"])

    def test_module_sets(self):
        for ts, n in (("brief", 2), ("4", 4)):
            I = E.installation({"tileset": ts, "sol_v": "12"})                      # the first split has no second DRIVE
            self.assertTrue(all(c["ok"] is not False for c in I["checks"] if c["id"] != "ties"), (ts, [c for c in I["checks"] if c["ok"] is False]))
            b = E.build({"tileset": ts})
            self.assertEqual(len(b["tiles"]), n)
            self.assertEqual(sum(h["kind"] in ("jack_in", "jack_out", "knob", "toggle") for h in b["holes"]), 15)   # the same front parts

    def test_box_dimensions(self):
        I = E.installation({"box_l": 900, "box_h": 450, "leg_h": 300, "ph": 450})
        S = I["structure"]
        self.assertEqual((S["unit"]["l"], S["unit"]["h"], S["unit"]["leg"]), (900, 450, 300))
        self.assertEqual({m["length"] for m in S["members"] if m["kind"] == "deck"}, {900}); self.assertEqual({m["length"] for m in S["members"] if m["kind"] == "post"}, {390})
        self.assertEqual(max(m["x"] + m["dx"] for m in S["members"]), 3600); self.assertEqual(max(m["z"] + m["dz"] for m in S["members"]), 1200)
        self.assertTrue(all(c["ok"] is not False for c in I["checks"] if c["id"] != "ties"))
        plate = next(m for m in S["members"] if m["kind"] == "plate")
        self.assertAlmostEqual(plate["y"] + plate["dy"] / 2, S["unit"]["d"] / 2)            # the feet are centred under the box
        self.assertAlmostEqual(plate["x"] + plate["dx"] / 2, 450)

    def test_fasteners_from_what_they_clamp(self):
        f = E.build({})["structure"]["fasteners"]
        self.assertEqual((f["join"][2], f["sheet"][2], f["bracket"][2], f["plate"][2]), (75, 12, 12, 25))
        self.assertTrue(all(v[3] for v in f.values()))
        self.assertEqual(E.build({"pt": 8})["structure"]["fasteners"]["sheet"][2], 16)   # a thicker sheet needs a longer screw

    def test_clip_bars_hold_the_inset_sheet(self):
        q = dict(C.COMPACT, joint="anchor", **C.LAYOUT_COMPACT["left"], **E.arrays(True)["led"])
        b = E.build(q)
        ears = [h for h in b["holes"] if h["kind"] == "ear"]
        bars, holes = E.clip_layout(290, 290, 340, "left")
        self.assertEqual(len(ears), sum(len(x["ears"]) for x in bars)); self.assertGreaterEqual(min(len(x["ears"]) for x in bars), 2)
        self.assertTrue(all(min(h["x"], 290 - h["x"], h["y"], 290 - h["y"]) == C.CLIP["hole_at"] for h in ears))
        sec = E.clip_section(25.0)
        self.assertEqual(max(p[1] for p in sec), 25.0 + C.CLIP["engage"]); self.assertEqual(min(p[1] for p in sec), -C.CLIP["tongue_d"])
        I = E.installation(q)
        self.assertTrue(next(c for c in I["checks"] if c["id"] == "hardware")["ok"])
        self.assertFalse(E.build(dict(q, pt=6))["structure"]["fasteners"]["ear"][3])     # 6 mm does not fit the 5.2 groove

    def test_rear_connectors_fit_their_edges(self):
        for ts in ("brief", "4"):
            b = E.build({"tileset": ts, "sol_v": "12"})
            self.assertTrue(next(c for c in b["checks"] if c["id"] == "edges")["ok"], ts)
        d = C.TILES["drive"]["parts"]
        top = sorted((q["x"] - q["w"] / 2, q["x"] + q["w"] / 2) for q in d if q.get("edge") == "top")
        self.assertLessEqual(top[-1][1], 40.5); self.assertGreaterEqual(top[0][0], -40.5)
        self.assertTrue(all(b0 >= a1 + 0.4 for (a0, a1), (b0, b1) in zip(top, top[1:])))                   # a gap between headers
        ch = [q for q in d if q["id"].startswith("CH")]
        self.assertEqual({round(q["w"] if q["edge"] == "bottom" else q["h"], 1) for q in ch}, {8.5})     # the 2-pole header is 8.5 long

    def test_hardware_schedule(self):
        s = E.build({"fr_120": "2"})["structure"]
        kind = lambda k: sum(h["kind"] == k for h in s["hardware"])
        self.assertEqual((kind("bracket"), kind("bolt"), kind("tie")), (56, 12, 4))  # 12 M8 bolts and 4 ties, as Rev E


class Brief(unittest.TestCase):
    """The figures of the PCB design brief (2 Dec 2026) with the 12 V solenoids it recommends, revised on 8 Dec 2026 to a
    3 × 3 field of 9 on every panel: pixels, motors and speakers draw less than the brief's 16 / 8, the mist panel the same
    (at most 4 of its 9 tubes at once), the solenoid panel the same (at most 6 of 9 at once)."""

    def test_panel_peaks_match_the_brief(self):
        want = {"U1": 2.8, "U2": 2.8, "U3": 4.2, "U4": 2.0, "U5": 2.9}            # 5 V peak, capped (brief §2 had 3.3 / 3.4 / 4.2 / 2.0 / 3.2 for 16 / 16 / 4 / 16 / 8)
        P = E.parse({"sol_v": "12"})
        for u, a in want.items():
            b = E.build(E.unit_state(P, u))
            self.assertAlmostEqual(b["peak5"], a, 1, u)
        self.assertAlmostEqual(E.build(E.unit_state(P, "U4"))["peak12"], 1.8, 2)

    def test_system_budget_matches_the_brief(self):
        rows = E.build({"sol_v": "12"})["tables"]["work"]["rows"]
        by = {r[0]: r for r in rows}
        self.assertEqual([by[u][6] for u in ("U1", "U2", "U3", "U4", "U5")], ["28", "28", "42", "64", "29"])   # brief §5.1 had 33 / 34 / 42 / 63 / 32 W for 16 / 16 / 4 / 16 / 8
        self.assertEqual(by["System"][6], "191"); self.assertEqual(by["At 12 V"][6], "207")               # brief: ~204 W, ~225 W after the bucks
        self.assertEqual([int(by[u][3]) for u in ("U1", "U2", "U3", "U4", "U5")], [18] * 5)              # 9 outputs on each of the 2 panels

    def test_installation_limits(self):
        I = E.installation({})
        ck = {c["id"]: c for c in I["checks"]}
        for k in ("power", "supply", "current", "drop", "bus", "strips", "safety"):
            self.assertTrue(ck[k]["ok"], k)
        self.assertEqual(I["brief"]["peak_w"], I["summary"]["peak_w"])
        bus = [c for c in I["cables"] if c["kind"] == "bus"]
        self.assertEqual(len(bus), 9); self.assertEqual(bus[0]["a"]["ref"], "P-U1 A.RJ45-THRU"); self.assertEqual(bus[-1]["b"]["ref"], "P-U5 B.RJ45-IN")
        strips = [c for c in I["cables"] if c["kind"] in ("stripA", "stripB")]
        self.assertEqual(len(strips), 10); self.assertTrue(all(c["a"]["ref"].endswith(".STRIP") for c in strips))
        order = {r[0]: r for r in I["tables"]["order"]["rows"]}
        self.assertEqual((order["RGBW pixel"][3], order["Coin motor"][3], order["Micro speaker"][3], order["Scent tube"][3], order["CORE tile"][3]), (22, 22, 22, 22, 12))   # 18 + 20 %
        self.assertEqual(order["Terminal plug"][2], 2 * (9 + 9 + 10 + 3))         # motor and solenoid CH01–09, mist CH01–09 + AUX, 3 AUDIO; pixels use none


class Words(unittest.TestCase):
    """What the page says comes from the engine: every control, figure, table and step says what it is."""

    def test_every_control_and_group_says_what_it_is(self):
        sch = E.schema()
        for it in sch:
            self.assertTrue(it.get("hint", "").endswith("."), it["key"])
            self.assertLessEqual(max(len(x.split()) for x in it["hint"].split(". ")), 20, it["key"])      # short sentences
        self.assertEqual({it["group"] for it in sch}, set(E.GROUPS))
        self.assertTrue(set(E.DISPLAY) <= {it["key"] for it in sch})

    def test_figures_tables_and_flow_carry_their_notes(self):
        for u in C.UNITS:
            for kw in ({"patch": "none"}, {"patch": "ring_ab"}):
                b = unit(u, **kw)
                self.assertEqual([[f[0], f[1]] + ([f[2]] if f[2] else []) for f in b["figures"]], b["derived"])
                self.assertTrue(all(f[3] for f in b["figures"]))
                self.assertTrue(all(t["note"] for t in b["tables"].values()))
                s = b["sim"]
                for part in ("power", "signal"):
                    for st in b["flow"][part]:
                        self.assertTrue(st["id"] and st["name"] and st["note"], (u, st))
                        self.assertTrue(("live" in st and len(s[st["live"]]) == E.FRAMES) or "live" not in st, (u, st))
                for r in s["rows"]:
                    self.assertTrue(r["note"] and r["max"] > 0)
                    self.assertTrue(all(0 <= v <= r["max"] + 1e-6 or r["key"] in ("amps", "out_amps", "trunk") for v in s[r["key"]]), (u, r["key"]))
                self.assertEqual("src" in [r["key"] for r in s["rows"]], kw["patch"] != "none")
                self.assertEqual(s["cv"], [round(v * 2.5, 3) for v in s["own"]])           # OUT carries the reading, 0 to 2.5 V
                idle = sum(t["idle"] for t in b["tiles"]); r5 = E.fam(E.parse({}), b["family"])["rail"] == 5
                self.assertEqual([round(idle + st + (a if r5 else 0.0), 3) for st, a in zip(s["strip_a"], s["out_amps"])], s["amps"])   # logic + strip + 5 V outputs

    def test_each_wire_has_a_name(self):
        for u in C.UNITS:
            self.assertTrue(all(w["name"] for w in unit(u)["wires"]), u)


if __name__ == "__main__":
    unittest.main()
