"""The system simulation (py/dispanel/sim.py) against the reference behaviour of the simulation tool it was ported from
(islesInstitute_dissolution_simTool/tests/run.js, 8 Dec 2026) and of dissolution_pcbs/tools/check_install.py, re-pinned
for the 3 × 3 field of 9. The Record figures are on record: a change here is a change of the build."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "py"))
from dispanel import catalog as C, engine as E, sim as SIM     # noqa: E402


def run(**kw):
    q = {k: (str(v).lower() if isinstance(v, bool) else str(v)) for k, v in kw.items()}
    return SIM.system(E.parse(q))


def on(p):
    return [sum(1 for v in r if v == 100) for r in p["acts"]]


class Shape(unittest.TestCase):
    def test_10_panels_in_the_bus_order(self):
        S = run()
        self.assertEqual([p["id"] for p in S["panels"]], ["P-U1 A", "P-U1 B", "P-U2 A", "P-U2 B", "P-U3 A", "P-U3 B", "P-U4 A", "P-U4 B", "P-U5 A", "P-U5 B"])
        self.assertEqual(S["frames"], E.FRAMES)
        for p in S["panels"]:
            for k in ("drive", "own", "acts", "cv_out", "cv_in", "a5", "a12", "i5", "i12", "bank_a", "bank_b", "strip_lv", "necks"):
                self.assertEqual(len(p[k]), E.FRAMES, (p["id"], k))
            self.assertEqual(p["n"], 9); self.assertTrue(all(len(r) == 9 for r in p["acts"]))
            self.assertTrue(all(len(v) == 5 for v in p["cv_out"]) and all(len(v) == 6 for v in p["necks"]))

    def test_build_plays_the_system(self):
        """build() takes its loop from the system: the drawing, the Loop window and the Simulation window agree."""
        P = E.parse({})
        S = SIM.system(P)
        for u in C.UNITS:
            b = E.build(E.unit_state(P, u))
            p = SIM.panel_of(S, u, "A")
            self.assertEqual(b["sim"]["acts"], p["acts"], u); self.assertEqual(b["sim"]["drive"], p["drive"], u)
            self.assertEqual(b["sim"]["cv_out"], p["cv_out"]); self.assertTrue(next(c for c in b["checks"] if c["id"] == "sim")["ok"])
        I = E.installation({})
        self.assertEqual(I["system"]["i12"], S["i12"]); self.assertEqual(I["system"]["warnings"], [])
        self.assertTrue(any("outputs off" in w for w in run(sim_alloff=True)["warnings"]))

    def test_the_simulation_keys_change_the_build_and_the_display_keys_do_not(self):
        a = E.build({})
        self.assertNotEqual(a["sim"]["acts"], E.build({"sim_alloff": "true"})["sim"]["acts"])
        self.assertEqual(a["sim"]["acts"], E.build({"scope": "all", "play": "false"})["sim"]["acts"])
        self.assertFalse(any(k.startswith("sim_") for k in E.DISPLAY))


class Record(unittest.TestCase):
    def test_designed_boards_ring_supply_peak(self):
        S = run()
        self.assertEqual(S["board"], "fixed"); self.assertEqual(S["patch"], "ring_ab")
        self.assertEqual(round(max(S["i12"]), 1), 12.0)                              # A at 12 V, all 10 panels, within the caps
        self.assertTrue(S["supply"]["ok"]); self.assertLess(max(S["i12"]), 29 * 0.8)
        self.assertEqual([round(max(p["i12"]), 2) for p in S["panels"][::2]], [1.02, 1.03, 1.85, 1.78, 1.14])
        self.assertEqual([p["tip_group"] for p in S["panels"]], [1] * 10)

    def test_caps_hold(self):
        S = run(level=100)
        for p in S["panels"]:
            self.assertLessEqual(max(p["i5"]), 6.0, p["id"]); self.assertLessEqual(max(max(p["bank_a"]), max(p["bank_b"])), 2.0, p["id"])
            self.assertEqual(p["flags"], [], p["id"])
        sol = SIM.panel_of(S, "U4", "A"); air = SIM.panel_of(S, "U3", "A")
        self.assertLessEqual(max(on(sol)), 6); self.assertLessEqual(sum(on(sol)) / len(on(sol)) / 9, 0.2 + 1e-6)
        self.assertLessEqual(max(on(air)), 4); self.assertLessEqual(sum(on(air)) / len(on(air)) / 4, 0.5 + 1e-6)   # 4 of 9 tubes, half of each window at most
        self.assertEqual(sorted({i for r in air["acts"] for i, v in enumerate(r) if v}), list(range(9)))           # every tube takes its turn
        self.assertLessEqual(max(SIM.panel_of(S, "U1", "A")["strip_lv"]), 0.4)

    def test_caps_off_shows_what_the_hardware_allows(self):
        S = run(sim_caps=False, sim_sel="U4A", level=100)
        sol = SIM.panel_of(S, "U4", "A")
        self.assertGreater(max(on(sol)), 6)
        self.assertTrue(any("bank link" in f for f in sol["flags"]))
        self.assertTrue(any("caps are off" in w for w in S["warnings"]))

    def test_designed_boards_a_cable_carries_out1_to_in1(self):
        S = run()
        p = SIM.panel_of(S, "U2", "A")
        self.assertTrue(all(v[0] is not None and v[1] is None and v[4] is None for v in p["cv_in"]))
        q = SIM.panel_of(S, "U1", "A")                                                  # the ring: U1 feeds U2
        self.assertEqual([round(v[0] / SIM.DIVIDER, 3) for v in p["cv_in"]], [v[0] for v in q["cv_out"]])
        self.assertTrue(all(v[0] is None for v in SIM.panel_of(run(patch="none"), "U2", "A")["cv_in"]))

    def test_routed_boards_all_ten_tips_are_one_node(self):
        S = run(sim_board="routed")
        self.assertEqual([p["tip_group"] for p in S["panels"]], [5] * 10)            # the ring joins the 5 front panels, and the 5 rear ones
        p = S["panels"][0]
        self.assertTrue(all(len(set(v)) == 1 and v[0] is not None for v in p["cv_in"]))
        self.assertTrue(any("one net" in w for w in S["warnings"]))
        self.assertEqual([p["tip_group"] for p in run(sim_board="routed", patch="none")["panels"]], [1] * 10)
        self.assertTrue(all(v[0] is not None for v in run(sim_board="routed", patch="none")["panels"][2]["cv_in"]))   # it still reads its own outputs

    def test_copper_as_routed_runs_hot_and_as_asked_stays_cool(self):
        hot, cool = run(sim_board="routed", level=100), run(level=100)
        sw = [n["net"] for n in C.NECKS].index("BUCK_SW")
        for p in hot["panels"]:
            self.assertGreater(p["peak"]["necks"][sw], 40, p["id"])
        for p in cool["panels"]:
            self.assertLess(max(p["peak"]["necks"]), 15, p["id"])

    def test_each_fault_turns_the_outputs_off(self):
        for kw, why in ((dict(sim_act=False), "ACT off"), (dict(sim_alloff=True), "ALL_OFF"), (dict(sim_hb=True), "HEARTBEAT"), (dict(sim_wrong=True), "bank")):
            S = run(sim_sel="U4A", **kw)
            p = SIM.panel_of(S, "U4", "A")
            self.assertFalse(p["live"]); self.assertIn(why, p["why"]); self.assertEqual(max(max(r) for r in p["acts"]), 0, kw)
            other = SIM.panel_of(S, "U2", "A")
            self.assertEqual(other["live"], "sim_alloff" not in kw)                      # ALL_OFF stops every panel; the others stop this one only
            b = E.build(E.unit_state(E.parse({k: (str(v).lower() if isinstance(v, bool) else v) for k, v in dict(sim_sel="U4A", **kw).items()}), "U4"))
            self.assertFalse(next(c for c in b["checks"] if c["id"] == "sim")["ok"])
        self.assertTrue(SIM.panel_of(run(sim_sel="U1A", sim_wrong=True), "U1", "A")["live"])   # pixels use no bank: the link cannot be wrong

    def test_mode_down_plays_one_output_at_a_time(self):
        p = SIM.panel_of(run(sim_sel="U3A", sim_test=True), "U3", "A")
        self.assertTrue(all(sum(1 for v in r if v) <= 1 for r in p["acts"]))
        self.assertEqual(sorted({i for r in p["acts"] for i, v in enumerate(r) if v}), list(range(9)))

    def test_gate_cable_rests_the_selected_panel(self):
        S = run(sim_sel="U2A", sim_gate=True)
        p = SIM.panel_of(S, "U2", "A")
        self.assertIn(["U4A", "U2A", 5, 5], S["cables"])
        self.assertTrue(any(v[4] is not None for v in p["cv_in"]))
        rest = [f for f, v in enumerate(p["cv_in"]) if v[4] is not None and v[4] > 1.25]
        self.assertTrue(rest); self.assertTrue(all(p["drive"][f] == 0 for f in rest))

    def test_dac_and_adc(self):
        for k in range(0, 101, 7):
            x = k / 100
            self.assertLess(abs(SIM.adc(SIM.dac(x)) * SIM.CV_MAX - SIM.dac(x)), 0.0002)
        self.assertEqual(SIM.dac(2), SIM.CV_MAX); self.assertEqual(SIM.adc(-1), 0.0)

    def test_words(self):
        S = run()
        for k in ("board", "copper", "jacks", "click"):
            self.assertTrue(S["notes"][k].endswith("."))
        self.assertTrue(all(n["what"] and n["net"] for n in S["necks"]))


if __name__ == "__main__":
    unittest.main()
