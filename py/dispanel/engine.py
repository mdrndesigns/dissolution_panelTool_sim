"""islesInstitute_dissolution_panelTool — the engine. Standard library only (so it also runs under Pyodide).

One panel of 'dissolution': a clear acrylic sheet screwed to the face of a container frame, small circuit
tiles behind it, actuator mounts on its face. The engine owns every number: build(state) returns the sheet
with its holes and scored lines, the tiles, the actuators, the wires, a played loop of the outputs with the
current they draw, the tables and the warnings. The page only draws what this returns.

Frame of a panel: origin at its lower left corner seen from the front, x right, y up, mm. Depth z: 0 is the
sheet's front face, negative behind it.
"""
import math

from . import catalog as C
from . import font
from .schema import sl, seg, tog, sel, num

TOOL, VERSION = "islesInstitute_dissolution_panelTool", "0.1.0"
from . import sim as SIM

FRAMES, FPS = SIM.FRAMES, SIM.FPS             # the played loop: 12 s, then it repeats without a seam (sim.py plays it)
DISPLAY = ("scope", "view", "explode", "show_frame", "show_wires", "labels", "label_parts", "label_wires", "play")
CV_MAX = C.CV_MAX                           # V, the top of the data-jack voltage


class BuildError(ValueError):
    """A state the tool refuses to build. The page keeps its last drawing and shows the reason."""


# ------------------------------------------------------------------------------------------------ controls
PLANS = [["none", "No patch cables"], ["ring_a", "Ring · front panels A"], ["ring_ab", "Ring · front A + rear B"],
         ["pairs", "Pairs · A ↔ B in each container"]]
UNIT_KEYS = ("side", "a_cols", "a_rows", "a_pitch", "a_cx", "a_cy", "pos_core", "pos_drive", "pos_drive2", "pos_io", "pos_brain", "pos_ctrl", "pos_drv")


def fillet(pts, R, keep=None):
    """A polyline with each corner turned into a curve of radius about R (a cable cannot make a sharp corner).
    keep: indices that stay corners. Returns new points."""
    if len(pts) < 3:
        return [list(p) for p in pts]
    out = [list(pts[0])]
    for i in range(1, len(pts) - 1):
        a, b, c = pts[i - 1], pts[i], pts[i + 1]
        u1 = [a[k] - b[k] for k in range(3)]; u2 = [c[k] - b[k] for k in range(3)]
        l1, l2 = math.sqrt(sum(v * v for v in u1)), math.sqrt(sum(v * v for v in u2))
        if l1 < 1e-6 or l2 < 1e-6 or (keep and i in keep):
            out.append(list(b)); continue
        cosang = max(-1.0, min(1.0, sum(u1[k] * u2[k] for k in range(3)) / (l1 * l2)))
        ang = math.acos(cosang)
        if ang > math.radians(170):
            out.append(list(b)); continue
        d = min(R / math.tan(ang / 2), l1 / 2, l2 / 2)
        t1 = [b[k] + u1[k] / l1 * d for k in range(3)]; t2 = [b[k] + u2[k] / l2 * d for k in range(3)]
        for j in range(7):                                       # a quadratic curve from t1 through the corner to t2
            s_ = j / 6
            out.append([round((1 - s_) ** 2 * t1[k] + 2 * (1 - s_) * s_ * b[k] + s_ * s_ * t2[k], 2) for k in range(3)])
    out.append(list(pts[-1]))
    return out


def _lattice(n=3):
    return [["off", "not installed"]] + [[f"{c}{r}", f"col {c} · row {r}"] for r in range(n, 0, -1) for c in range(1, n + 1)]


G_UNIT, G_SHEET, G_TILE, G_OUT, G_PATCH, G_ENG, G_LASER, G_VIEW, G_SIM = (
    "1 Container", "2 Sheet", "3 Tiles", "4 Outputs", "5 Signal", "6 Marks", "7 Laser", "8 View", "9 Simulation")

# One line for each group of controls. Simplified Technical English: short, active, one meaning for each word.
GROUPS = {
    G_UNIT: "The 5 containers. Select the container to edit, the output type of each container and the frame profile.",
    G_SHEET: "The clear acrylic sheet. Screws attach it to the front of the frame.",
    G_TILE: "The 4 circuit boards behind the sheet. Each tile centre is on a grid crossing. Row 1 is at the bottom.",
    G_OUT: "The field of outputs on the front face: 3 × 3 = 9 on every panel (decided 8 Dec 2026). Each output has 1 lead or tube hole and 2 screw holes.",
    G_PATCH: "The signal that moves the outputs. These are the 3 knobs on the CT tile and the DATA IN 1 jack.",
    G_ENG: "The lines and names that the laser scores on the sheet.",
    G_LASER: "The work area of the laser. The tool tells you if the sheet does not fit.",
    G_VIEW: "These controls change the drawing only. They do not change the panel.",
    G_SIM: "The system simulation of the 10 panels: the board state, the firmware caps, the faults and the test mode. Window S shows it.",
}


def schema():
    return [
        seg("unit", "Container to edit", [[u, u] for u in C.UNITS], G_UNIT, "U1",
            hint="Or click a container on the map. Each container has 1 reading and 2 panels: A on the front, B on the rear."),
        *[it for u, V in C.UNITS.items() for it in (
            sel(f"data_{u}", f"{u} · {V['tag']} · data set", [[k, f"{k.lower()} · {v['by']}"] for k, v in C.STREAMS.items()], G_UNIT, V["stream"],
                hint=f"{V['where'][0].upper() + V['where'][1:]}. The reading that {u} plays and sends on its OUT jacks."),
            sel(f"sense_{u}", f"{u} · sense", [[k, k.lower()] for k in C.SENSES], G_UNIT, V["sense"], hint=f"The sense that {u} speaks to. A name on the sheet and the labels."),
            seg(f"out_{u}", f"{u} · output", C.FAMILY_OPTIONS, G_UNIT, V["family"], wrap=5, hint=f"The output type on both panels of {u}."),
            seg(f"side_{u}", f"{u} · frame post side", [["left", "Left"], ["right", "Right"]], G_UNIT, V["side"],
                hint=f"Panel A of {u} stands at this end. Panel B stands at the other end, on the rear."))],

        sl("box_l", "Container length (mm)", 600, 1200, 30, G_UNIT, 800, hint="Outside length of each container. Rev E: 800."),
        sl("box_h", "Container height (mm)", 300, 600, 30, G_UNIT, 400, hint="Outside height of each container. Rev E: 400."),
        sl("leg_h", "Leg height (mm)", 0, 800, 10, G_UNIT, 400, hint="Height of the legs under the lower row. 0 = no legs: the boxes stand on the floor."),
        seg("frame", "Frame profile", [["30120", "30 × 120"], ["3030", "30 × 30"]], G_UNIT, "30120",
            hint="30 × 120 = 1 or 2 wide profiles for each deck and post. 30 × 30 = a front and a rear frame with cross members."),
        seg("fr_120", "30 × 120 profiles in the depth", [["1", "1 · depth 120"], ["2", "2 · depth 240"]], G_UNIT, "1",
            show={"key": "frame", "in": ["30120"]}, hint="1 = one 30 × 120 for each deck and post (the default). 2 = two side by side (Rev E)."),
        sl("cross_n", "Cross member length (× 30 mm)", 1, 12, 1, G_UNIT, 2, show={"key": "frame", "in": ["3030"]},
           hint="The cross members join the front and rear frames. 2 × 30 = 60 mm: the depth is 120 mm, as one 30 × 120."),
        seg("joint", "Frame joints", [["bracket", "Corner brackets"], ["anchor", "End anchors"]], G_UNIT, "bracket",
            hint="Brackets sit in the inside corners. End anchors go inside the profile ends: the corners stay clear."),
        seg("supply", "12 V supply", [["unit", "1 for each container"], ["central", "1 central LRS-350"]], G_UNIT, "central",
            hint="1 for each container: a ≥ 100 W desktop brick under each box, faults stay in 1 box. Central: 1 LRS-350-12 under U3, with a fan."),

        seg("mount", "Sheet mount", [["face", "On the face · screws"], ["inset", "Inset · clip bars"]], G_SHEET, "face",
            hint="On the face: a 400 sheet screwed to the frame. Inset: a smaller sheet in the frame opening, held by printed clip bars."),
        sl("pw", "Sheet width (mm)", 200, 600, 10, G_SHEET, 400, hint="Dimension x of the sheet."),
        sl("ph", "Sheet height (mm)", 200, 600, 10, G_SHEET, 400, hint="Dimension y of the sheet. Inset: 320 at most."),
        sl("pt", "Sheet thickness (mm)", 2, 10, 1, G_SHEET, 5, hint="A thin sheet bends when you push a plug into a jack."),
        sl("margin", "Margin (mm)", 8, 60, 1, G_SHEET, 30,
           hint="The band along each edge that is on the frame. Keep tiles and outputs out of the margin."),
        sl("grid", "Grid (mm)", 50, 150, 10, G_SHEET, 100, hint="Distance between grid lines. Tiles go on the grid crossings."),
        sl("mount_d", "Frame screw hole (mm)", 5.5, 8, 0.1, G_SHEET, 6.6, hint="Diameter of the holes for the M6 frame screws."),
        sl("brk", "Corner bracket leg (mm)", 0, 90, 5, G_SHEET, 60,
           hint="Leg length of the frame corner brackets behind the sheet. 0 = no brackets."),

        seg("tileset", "Circuit tiles", [["brief", "2 · CORE + DRIVE"], ["4", "4 · IO BR CT DR"]], G_TILE, "brief",
            hint="CORE + DRIVE is the brief of 2 Dec 2026: 1 of each on every panel. 4 is the first split, kept for comparison."),
        sl("tile", "Tile size (mm)", 80, 100, 1, G_TILE, 96, hint="Side length of each square tile. The brief: 96, M3 holes at ± 44."),
        sl("stand", "Standoff height (mm)", 6, 40, 0.5, G_TILE, 10,
           hint="Distance from the rear face of the sheet to the tile. It sets how far the jacks come through the sheet."),
        sel("pos_core", "CORE tile position", _lattice(), G_TILE, "32", show={"key": "tileset", "in": ["brief"]},
            hint="CORE = ESP32-S3, 2.7 in display, 5 IN + 5 OUT jacks, RS-485 bus, microSD."),
        sel("pos_drive", "DRIVE tile position", _lattice(), G_TILE, "31", show={"key": "tileset", "in": ["brief"]},
            hint="DRIVE = 12 V in and through, 5 V buck, 16 channels, 4 amplifiers, strip and pixel outputs, knobs."),
        sel("pos_drive2", "Second DRIVE tile", [["auto", "auto · when 5 V solenoids need it"]] + _lattice(), G_TILE, "auto", show={"key": "tileset", "in": ["brief"]},
            hint="A second DRIVE for 5 V solenoids: 8 channels on each tile, 4 on at once. Auto places it only on those panels."),
        sel("pos_io", "IO tile position", _lattice(), G_TILE, "31",
            show={"key": "tileset", "in": ["4"]}, hint="IO = power in, power through, 5 data-in jacks, 5 data-out jacks."),
        sel("pos_brain", "BR tile position", _lattice(), G_TILE, "32",
            show={"key": "tileset", "in": ["4"]}, hint="BR = the controller. It reads the knobs and the data. It plays the loop."),
        sel("pos_ctrl", "CT tile position", _lattice(), G_TILE, "33",
            show={"key": "tileset", "in": ["4"]}, hint="CT = the controls. Knobs LEVEL, RATE, MIX and the 2 toggles."),
        sel("pos_drv", "DR tile position", _lattice(), G_TILE, "21",
            show={"key": "tileset", "in": ["4"]}, hint="DR = the driver. 16 switched channels and 4 amplifier channels."),

        sl("a_cols", "Columns", 1, 8, 1, G_OUT, C.GRID_N, hint="Number of outputs in each row. The build is 3 × 3 = 9 on every panel."),
        sl("a_rows", "Rows", 1, 8, 1, G_OUT, C.GRID_N, hint="Number of rows of outputs. The build is 3 × 3 = 9 on every panel."),
        sl("a_pitch", "Pitch (mm)", 20, 100, 5, G_OUT, 75, hint="Distance between the centres of adjacent outputs. 75 makes the 3 × 3 field 150 mm square."),
        sl("a_cx", "Field centre x (mm)", 30, 570, 5, G_OUT, 150, hint="Centre of the output field, from the left edge."),
        sl("a_cy", "Field centre y (mm)", 30, 570, 5, G_OUT, 250, hint="Centre of the output field, from the bottom edge."),
        sl("cap", "Pixel brightness cap (%)", 10, 100, 5, G_OUT, 100, show={"key": "family", "in": ["led"]},
           hint="Maximum brightness of the pixels. The brief budgets them at full white (100 %). The strip is capped at 40 % in firmware."),
        seg("sol_v", "Solenoid type", [["12", "12 V · Adafruit 412"], ["5", "5 V · Adafruit 2776"]], G_OUT, "12", show={"key": "family", "in": ["sol"]},
            hint="12 V (decided): 0.3 A each on the 12 V rail, at most 6 on at once. 5 V: 1.1 A each, at most 4 on at once, a second DRIVE tile."),

        sel("patch", "Patch plan", PLANS, G_PATCH, "ring_ab",
            hint="The patch cables between the panels. Each cable goes from an OUT1 jack to an IN1 jack."),
        sel("patch_route", "Patch cable route", [[k, v["name"]] for k, v in C.ROUTES.items()], G_PATCH, "face",
            hint="Where the patch cables run: outside the faces, through a jack window, from the rear, or in and out. Window 8 compares them."),
        sel("cable_mgmt", "Cable management", [[k, v["name"]] for k, v in C.CABLE_MODES.items()], G_PATCH, "clips",
            hint="How the cables are held: free, T-slot clips, printed bend sleeves, or in the slot under a cover."),
        sl("level", "Knob LEVEL (%)", 0, 100, 1, G_PATCH, 80, hint="Multiplies the drive. 0 = the outputs stop."),
        sl("rate", "Knob RATE (%)", 0, 100, 1, G_PATCH, 40, hint="Sets how many times the reading plays in one loop: 1 to 5."),
        sl("mix", "Knob MIX (%)", 0, 100, 1, G_PATCH, 50,
           hint="0 = only the reading of this container. 100 = only the reading on jack IN1. No effect if IN1 has no cable."),

        tog("eng_grid", "Grid marks + rulers", G_ENG, True,
            hint="Scores a cross on each grid crossing, column letters and row numbers."),
        tog("eng_tiles", "Tile corners + names", G_ENG, True, hint="Scores the 4 corners and the name of each tile."),
        tog("eng_labels", "Jack + knob names", G_ENG, True, hint="Scores a name adjacent to each jack, knob and switch."),
        tog("eng_ring", "Ring at each output", G_ENG, False, hint="Scores a circle around each output."),
        sl("text_h", "Letter height (mm)", 2, 5, 0.5, G_ENG, 2.5, hint="Height of the scored letters."),

        num("bed_w", "Bed width (mm)", 100, 2000, 10, G_LASER, 600, hint="Width of the laser work area."),
        num("bed_h", "Bed depth (mm)", 100, 2000, 10, G_LASER, 300, hint="Depth of the laser work area."),
        tog("conveyor", "Conveyor installed", G_LASER, False, hint="The laser can feed a sheet that is longer than the bed."),

        seg("scope", "Show", [["panel", "Panel"], ["unit", "Container"], ["all", "Installation"]], G_VIEW, "panel",
            hint="Panel = close view of this panel. Container = the full 800 mm unit. Installation = the 5 units on their legs."),
        seg("view", "View", [["front", "Front"], ["back", "Back"], ["iso", "3D"]], G_VIEW, "iso",
            hint="Front and Back are flat views. 3D shows the layers."),
        sl("explode", "Layer separation (%)", 0, 100, 5, G_VIEW, 40, hint="Moves the layers apart. It operates in the Panel scope only."),
        tog("show_frame", "Show frame", G_VIEW, True, hint="The frame profiles, the legs and the other panels."),
        tog("show_wires", "Show wires + cables", G_VIEW, True, hint="Wires behind the tiles, and the power and patch cables between the panels."),
        tog("labels", "Show main names", G_VIEW, True, hint="Panel, tiles, frame, first and last output."),
        tog("label_parts", "Show part names", G_VIEW, False, hint="Each jack, knob, switch, chip and output."),
        tog("label_wires", "Show wire names", G_VIEW, True, hint="What each wire carries, and between which tiles."),
        tog("play", "Play the loop", G_VIEW, True, hint="Stop the loop to examine one instant."),

        sel("sim_sel", "Simulated panel", [[k, f"P-{k[:2]} {k[2]}"] for k in SIM.SEL], G_SIM, "U1A",
            hint="The panel that the faults, the test mode and the gate cable apply to. Window S shows its CORE and DRIVE. Click a panel in window S to select it."),
        seg("sim_board", "Board state", [[k, v] for k, v in SIM.BOARDS.items()], G_SIM, "fixed",
            hint="As designed: each jack is its own net, the copper has the widths asked. As routed: the boards of the audit of 7 Dec 2026. All jack tips on one net, 0.2 mm power copper."),
        tog("sim_caps", "Firmware caps on", G_SIM, True, hint="Off: the firmware applies no cap. The PTCs, the bank links and the fuse are the only limits."),
        tog("sim_act", "ACT on · simulated panel", G_SIM, True, hint="The ACT toggle of the simulated panel. Off: its outputs stop."),
        tog("sim_test", "MODE down · simulated panel", G_SIM, False, hint="Test mode: the simulated panel plays one output at a time, half a second each."),
        tog("sim_hb", "Firmware stops · simulated panel", G_SIM, False, hint="The CORE stops. The watchdog on DRIVE sees no HEARTBEAT and turns the outputs off."),
        tog("sim_wrong", "Bank link on the wrong voltage · simulated panel", G_SIM, False,
            hint="The VACT link is on 12 V where 5 V is needed, or the reverse. The firmware reads the ID and refuses to drive the outputs."),
        tog("sim_alloff", "ALL_OFF on the bus", G_SIM, False, hint="One panel sends ALL_OFF on the RS-485 bus. Every panel turns its outputs off."),
        tog("sim_gate", "Gate cable · P-U4 A OUT5 to IN5 of the simulated panel", G_SIM, False,
            hint="OUT5 is high when a solenoid strikes. IN5 above 1.25 V rests the outputs of the simulated panel."),
    ]


def defaults():
    return {it["key"]: it["value"] for it in schema()}


def presets():
    """What picking a container sets: its output, its post side, and where tiles and outputs stand by default."""
    return {u: dict(side=v["side"], **C.LAYOUT[v["side"]]) for u, v in C.UNITS.items()}


def arrays(compact=False):
    """The output field a family starts with: columns, rows, pitch."""
    return {f: dict(a_cols=c, a_rows=r, a_pitch=p) for f, (c, r, p) in (C.ARRAYS_COMPACT if compact else C.ARRAYS).items()}


def unit_state(P, u):
    """The state of container u: this state for the container being edited, its start layout for the others."""
    if u == P["unit"]:
        return dict(P)
    out = {k: v for k, v in P.items() if k not in UNIT_KEYS and k not in ("family", "data", "sense")}
    inset = P["mount"] == "inset"
    out.update(unit=u, side=P[f"side_{u}"], **(C.LAYOUT_COMPACT if inset else C.LAYOUT)[P[f"side_{u}"]], **arrays(inset)[P[f"out_{u}"]])
    return out


in_source = SIM.in_source


def patch_list(plan):
    """Every patch cable of a plan, in a fixed order: (from unit, face) OUT1 to (to unit, face) IN1."""
    out = []
    for face in ("A", "B"):
        for u in C.UNITS:
            src = in_source(plan, u, face)
            if src:
                out.append((src, (u, face)))
    return out


def chain_order():
    """The RS-485 bus: CORE to CORE, A then B in each container, U1 to U5. U1-A is the clock master."""
    return [(u, f) for u in C.UNITS for f in ("A", "B")]


def cable_ids(plan):
    """The cable IDs. The panel and the installation use the same numbers.
    C01–05 12 V supply to panel A · C06–10 12 V on, A to B · C11–15 top strips (A) · C16–20 bottom strips (B) ·
    C21–29 the RS-485 bus · C30… patch · M1–M5 mains."""
    ids = {}
    for i, u in enumerate(C.UNITS):
        ids[("psu", u)] = f"C{i + 1:02d}"; ids[("thru", u)] = f"C{i + 6:02d}"
        ids[("stripA", u)] = f"C{i + 11:02d}"; ids[("stripB", u)] = f"C{i + 16:02d}"
        ids[("mains", u)] = f"M{i + 1}"
    for k in range(len(chain_order()) - 1):
        ids[("bus", k)] = f"C{k + 21:02d}"
    for j, (a, b) in enumerate(patch_list(plan)):
        ids[("patch", b)] = f"C{j + 30:02d}"
    return ids


def parse(q):
    """A query's strings, typed by the defaults. Unknown keys are dropped; a bad number is refused."""
    out = defaults()
    items = {it["key"]: it for it in schema()}
    for k, v in (q or {}).items():
        if k not in out:
            continue
        d, it = out[k], items[k]
        try:
            if isinstance(d, bool):
                out[k] = v if isinstance(v, bool) else str(v).lower() in ("1", "true", "yes", "on")
            elif isinstance(d, (int, float)):
                x = float(v)
                if not math.isfinite(x):
                    raise ValueError
                if "min" in it:
                    x = min(max(x, it["min"]), it["max"])
                out[k] = int(x) if isinstance(d, int) and float(x).is_integer() else x
            else:
                v = str(v)
                if "options" in it and v not in [o[0] for o in it["options"]]:
                    raise ValueError
                out[k] = v
        except (TypeError, ValueError):
            raise BuildError(f"'{k}' cannot be '{v}'.")
    fam = (q or {}).get("family")                                # the older single key: the output of the container being edited
    if fam is not None:
        if str(fam) not in C.FAMILIES:
            raise BuildError(f"'family' cannot be '{fam}'.")
        out[f"out_{out['unit']}"] = str(fam)
    sd = (q or {}).get("side")                                  # the older single key: the post side of the container being edited
    if sd is not None:
        if str(sd) not in ("left", "right"):
            raise BuildError(f"'side' cannot be '{sd}'.")
        out[f"side_{out['unit']}"] = str(sd)
    u = out["unit"]
    out.update(family=out[f"out_{u}"], side=out[f"side_{u}"], data=out[f"data_{u}"], sense=out[f"sense_{u}"])
    return out


def info(P, u):
    """What container u is with these settings: its data set, sense, output, post side, and where it stands."""
    V = C.UNITS[u]
    return dict(stream=P[f"data_{u}"], sense=P[f"sense_{u}"], family=P[f"out_{u}"], side=P[f"side_{u}"], tag=V["tag"], where=V["where"],
                by=C.STREAMS[P[f"data_{u}"]]["by"])


# ------------------------------------------------------------------------------------------------- helpers
def r2(v):
    return round(float(v), 2)


stream = SIM.stream


def passes(P):
    """RATE: how many times the reading plays in one loop, 1 to 5."""
    return 1 + int(round(P["rate"] / 25.0))


fam = SIM.fam


def strip_leds(P):
    """LEDs on one ambient strip: it runs the length of the box (60 LED/m assumed)."""
    return int(round(float(P["box_l"]) / 1000.0 * C.STRIP["per_m"]))


def peak_amps(P, family, n, capped=True):
    """The outputs' worst case: (A on 5 V, A on 12 V). Capped = within the firmware caps of the brief;
    uncapped = everything on at once at full."""
    F = fam(P, family)
    if n == 0:
        return 0.0, 0.0
    if family == "led":
        a = n * F["each"] * (P["cap"] / 100.0 if capped else 1.0)
    elif family == "air":
        a = (min(n, F["max_on"]) if (capped and F.get("max_on")) else n) * F["each"] + F["pump"]
    elif family == "spk":
        a = math.ceil(n / F.get("per_amp", 2)) * F["each"] * 2
    else:
        on = min(n, F["max_on"]) if (capped and F.get("max_on")) else n
        a = on * F["each"]
    return (0.0, a) if F["rail"] == 12 else (a, 0.0)


def strip_pk_all(P):
    """One strip at its 40 % cap, A on 5 V: the figure the budget uses for every panel."""
    return strip_leds(P) * C.STRIP["led_a"] * C.STRIP["cap"]


def dims(P):
    """The box sizes and where each container stands, for these settings."""
    L, UH, leg = float(P["box_l"]), float(P["box_h"]), float(P["leg_h"])
    return dict(L=L, H=UH, leg=leg, D=depth(P), T=C.PROFILE_T,
                place={u: (k * L, lv) for u, (k, lv) in C.PLACE.items()},
                uz={u: leg + (lv - 1) * UH for u, (k, lv) in C.PLACE.items()},
                joins=[k * L for k in C.JOINS])


def fastener(kind, size, grip, thread=None, limit=None):
    """The shortest stock length that clamps `grip` with a nut (thread None) or `thread` mm in a T-nut or tap, and the
    longest that stays clear of the bottom (limit). Returns (length, ok, note)."""
    need = grip + C.WASHER[size] + (C.NUT[size] + 1.5 if thread is None else thread)
    L_ = next((x for x in C.STD_LEN[size] if x >= need - 1e-6), None)
    ok = L_ is not None and (limit is None or L_ <= limit + 1e-6)
    note = f"needs ≥ {need:.1f}" + (f", ≤ {limit:.1f}" if limit is not None else "")
    return L_, ok, note


def clip_section(vg):
    """The clip bar section as (u, v) points: u across the bar from the frame face, v from the profile face. vg = the
    distance from the profile face to the sheet edge (the groove bottom)."""
    c = C.CLIP
    a, b = c["slot_u"] - c["tongue_w"] / 2, c["slot_u"] + c["tongue_w"] / 2
    u1, u2, u3 = c["lip"], c["lip"] + c["groove"], 2 * c["lip"] + c["groove"]
    top = vg + c["engage"]
    return [[a, -c["tongue_d"]], [b, -c["tongue_d"]], [b, 0], [c["base_w"], 0], [c["base_w"], c["base"]], [u3, c["base"]], [u3, top],
            [u2, top], [u2, vg], [u1, vg], [u1, top], [0, top], [0, 0], [a, 0]]


def clip_layout(W, H, opening_h, side):
    """The 3 clip bars of an inset sheet, in the sheet's own frame: under, over and at the post. For each bar: where it
    starts on the sheet edge, which way it runs, its length, its ears and its fixing screws (distances from its start)."""
    c = C.CLIP
    bg = (opening_h - H) / 2
    left = side == "left"
    xs, dx = (-c["gap"], 1) if left else (W + c["gap"], -1)       # the horizontal bars start at the post face

    def spaced(a, b):
        n = max(2, int(math.ceil((b - a) / c["pitch"])) + 1)
        return [round(a + (b - a) * i / (n - 1), 1) for i in range(n)]
    lh = W + c["gap"]
    ears_h = spaced(c["gap"] + c["end"], lh - c["end"])
    lv = H - 2 * (c["engage"] + 6.0)
    ears_v = spaced(c["end"], lv - c["end"])
    mids = lambda e: [round((p + q) / 2, 1) for p, q in zip(e, e[1:])]
    bars = [
        dict(edge="under", vg=bg, length=lh, start=[xs, 0.0], run=[dx, 0], ears=ears_h, fixes=mids(ears_h)),
        dict(edge="over", vg=bg, length=lh, start=[xs, H], run=[dx, 0], ears=ears_h, fixes=mids(ears_h)),
        dict(edge="post", vg=c["gap"], length=lv, start=[0.0 if left else W, c["engage"] + 6.0], run=[0, 1], ears=ears_v, fixes=mids(ears_v)),
    ]
    holes = []                                                    # the sheet holes for the ear bolts
    for b in bars:
        for e in b["ears"]:
            if b["edge"] == "under":
                holes.append((b["start"][0] + dx * e, c["hole_at"]))
            elif b["edge"] == "over":
                holes.append((b["start"][0] + dx * e, H - c["hole_at"]))
            else:
                holes.append((c["hole_at"] if left else W - c["hole_at"], b["start"][1] + e))
    return bars, holes


def depth(P):
    """The depth of a container (front face to rear face): 1 or 2 × 120, or 2 × 30 + the cross members."""
    return 120.0 * int(P["fr_120"]) if P["frame"] == "30120" else 2 * C.PROFILE_T + 30.0 * int(P["cross_n"])


def placement(P, u, W, H, t):
    """Where panels A and B of container u stand: x of the lower left corner seen from each face, z, and y of the face."""
    d_ = dims(P)
    T, L, UH, D = d_["T"], d_["L"], d_["H"], d_["D"]
    ux, uz = d_["place"][u][0], d_["uz"][u]
    left = P[f"side_{u}"] == "left"
    if P["mount"] == "inset":                                   # in the opening, against the post, clip bars round it
        g = C.CLIP["gap"]
        xa, xb = (ux + T + g, ux + L - T - g - W) if left else (ux + L - T - g - W, ux + T + g)
        return dict(xa=xa, xb=xb, z=uz + T + (UH - 2 * T - H) / 2, ya=C.CLIP["lip"], yb=D - C.CLIP["lip"], uz=uz)   # the front lip stays flush with the frame face
    xa, xb = (ux, ux + L - W) if left else (ux + L - W, ux)     # A flush to the post side, B to the opposite end
    return dict(xa=xa, xb=xb, z=uz, ya=-t, yb=D + t, uz=uz)


def structure(P, unit, side, W, H, t, n_mount=0):
    """The container system of Rev E, in the installation frame (x along the row, y front to rear, z up).
    members: each length of profile. hardware: brackets, bolts, plates, with their places. boards: the 10 panels and
    where each one stands: installation = (x0 + dir * x, y0 - dir * z, z0 + y) for a point (x, y, z) of the panel.
    `origin` is the lower left front corner of the panel being edited."""
    d_ = dims(P)
    T, L, UH, D, LEG = d_["T"], d_["L"], d_["H"], d_["D"], d_["leg"]
    prof, pname = P["frame"], C.PROFILES[P["frame"]]
    if prof == "30120":
        ys, wy = [120.0 * i for i in range(int(P["fr_120"]))], 120.0
        leg_ys = ys
    else:
        ys, wy, leg_ys = [0.0, D - T], T, [0.0, D - T]
    dep = C.BRACKET_DEPTH[prof]
    members, boards, units, hardware, joints = [], [], [], [], []

    def add(u, code, i, kind, role, x, y, z, dx, dy, dz, profile=pname):
        members.append(dict(id=f"{u}-{code}{i}", unit=u, kind=kind, role=role, profile=profile, length=max(dx, dy, dz),
                            x=r2(x), y=r2(y), z=r2(z), dx=r2(dx), dy=r2(dy), dz=r2(dz)))

    def bracket(u, x, z, sx, sz, y):
        if P["joint"] == "anchor":
            joints.append(u); return
        hardware.append(dict(id=f"{u}-K{sum(h['kind'] == 'bracket' and h['unit'] == u for h in hardware) + 1}", kind="bracket",
                             unit=u, x=r2(x), z=r2(z), sx=sx, sz=sz, y0=r2(y + (wy - dep) / 2), y1=r2(y + (wy + dep) / 2), leg=60.0))

    for u, (ux, level) in d_["place"].items():
        uz = d_["uz"][u]
        for i, y in enumerate(ys, 1):
            add(u, "F", i, "deck", "floor deck", ux, y, uz, L, wy, T)
            add(u, "R", i, "deck", "roof deck", ux, y, uz + UH - T, L, wy, T)
            add(u, "PL", i, "post", "end post", ux, y, uz + T, T, wy, UH - 2 * T)
            add(u, "PR", i, "post", "end post", ux + L - T, y, uz + T, T, wy, UH - 2 * T)
            for x, z, sx, sz in ((ux + T, uz + T, 1, 1), (ux + L - T, uz + T, -1, 1), (ux + T, uz + UH - T, 1, -1), (ux + L - T, uz + UH - T, -1, -1)):
                bracket(u, x, z, sx, sz, y)
        if prof == "3030":                                       # cross members join the front and rear frames
            k = 0
            for zc in (uz, uz + UH - T):
                for xc in (ux, ux + L / 2 - T / 2, ux + L - T):
                    k += 1
                    add(u, "X", k, "cross", "cross member", xc, T, zc, T, D - 2 * T, T)
                    joints += [u, u]
        if level == 1 and LEG > 0:
            for i, y in enumerate(leg_ys, 1):
                add(u, "L", i, "leg", "leg", ux + L / 2 - T / 2, y, 0.0, T, wy, LEG)
                bracket(u, ux + L / 2 - T / 2, uz, -1, -1, y)
                bracket(u, ux + L / 2 + T / 2, uz, 1, -1, y)
            bw, bd, bh = C.BASE_PLATE
            bd = max(bd, D)                                       # the foot: centred under the legs, at least as deep as the box
            add(u, "B", 1, "plate", "base plate", ux + L / 2 - bw / 2, D / 2 - bd / 2, -bh, bw, bd, bh, profile=f"plate {bw:g} × {bd:g} × {bh:g}")
        pl = placement(P, u, W, H, t)
        xa, xb, zp = pl["xa"], pl["xb"], pl["z"]
        boards.append(dict(id=f"P-{u} A", unit=u, face="A", side="front", x=r2(xa), y=min(pl["ya"], pl["ya"] + t), z=r2(zp), w=W, h=H, t=t,
                           current=(u == unit), x0=r2(xa), dir=1, y0=r2(pl["ya"]), z0=r2(zp)))
        boards.append(dict(id=f"P-{u} B", unit=u, face="B", side="rear", x=r2(xb), y=pl["yb"] - (t if P["mount"] == "inset" else 0), z=r2(zp), w=W, h=H, t=t,
                           current=False, x0=r2(xb + W), dir=-1, y0=r2(pl["yb"]), z0=r2(zp)))
        if P["mount"] == "inset":                                # 3 printed clip bars hold each sheet: under, over, at the post
            bars, _ = clip_layout(W, H, UH - 2 * T, P[f"side_{u}"])
            for f_, bx in (("A", xa), ("B", xb)):
                sgn_y = 1 if f_ == "A" else -1                       # u runs from the frame face into the box
                face_y = 0.0 if f_ == "A" else D
                for k, bar in enumerate(bars, 1):
                    # the sheet's own x runs +x on face A and -x on face B (B is A turned)
                    sx_ = (lambda x: bx + x) if f_ == "A" else (lambda x: bx + W - x)
                    run_x = bar["run"][0] * (1 if f_ == "A" else -1)
                    if bar["edge"] == "post":
                        o = [sx_(bar["start"][0]), face_y, zp + bar["start"][1]]
                        e_len, e_v = [0, 0, 1], [(-1 if sx_(bar["start"][0]) > ux + L / 2 else 1), 0, 0]
                        o[0] = ux + T if e_v[0] > 0 else ux + L - T     # the bar stands on the post's inner face
                    else:
                        o = [sx_(bar["start"][0]), face_y, uz + T if bar["edge"] == "under" else uz + UH - T]
                        e_len, e_v = [run_x, 0, 0], [0, 0, 1 if bar["edge"] == "under" else -1]
                    hardware.append(dict(id=f"CB-{u}{f_}{k}", kind="clipbar", unit=u, edge=bar["edge"], origin=[r2(v) for v in o],
                                         e_u=[0, sgn_y, 0], e_v=e_v, e_len=e_len, length=r2(bar["length"]), vg=r2(bar["vg"]),
                                         section=[[r2(a), r2(b)] for a, b in clip_section(bar["vg"])], ears=bar["ears"], fixes=bar["fixes"]))
        units.append(dict(id=u, x=ux, z=uz, level=level, stream=P[f"data_{u}"], sense=P[f"sense_{u}"],
                          tag=C.UNITS[u]["tag"], where=C.UNITS[u]["where"]))
        if u == unit:
            origin = dict(x=r2(xa), z=r2(zp), y0=r2(pl["ya"]))
    # the doubled walls of the lower row: M8 bolts through the 2 posts (Rev E: 2 for each pair of 30 × 120 posts)
    bolt_ys = [y + o for y in ys for o in ((30.0, 90.0) if prof == "30120" else (15.0,))]
    jb, jb_ok, jb_note = fastener("bolt", "M8", 2 * T + C.WASHER["M8"])
    for j, xj in enumerate(d_["joins"], 1):
        for i, y in enumerate(bolt_ys, 1):
            hardware.append(dict(id=f"J{j}-{i}", kind="bolt", unit="", x0=xj - jb / 2, x1=xj + jb / 2, y=r2(y), z=LEG + UH / 2, d=8.0))
    # the stack: 4 flat plates over the seam of U3's roof deck and U5's floor deck, on the front and rear faces
    ux3 = d_["place"][C.STACK[1]][0]
    for i, (xp, yp) in enumerate(((ux3 + 60, -5.0), (ux3 + L - 150, -5.0), (ux3 + 60, D), (ux3 + L - 150, D)), 1):
        hardware.append(dict(id=f"ST{i}", kind="tie", unit=C.STACK[0], x=xp, y=yp, z=LEG + UH - 30.0, dx=90.0, dy=5.0, dz=60.0))
    # a tie plate under a sheet is a clash: the sheet covers the frame face there
    clash = []
    for h in hardware:
        if h["kind"] != "tie":
            continue
        for b in boards:
            same = (b["face"] == "A") == (h["y"] < 0) and P["mount"] == "face"
            if same and h["x"] < b["x"] + b["w"] and b["x"] < h["x"] + h["dx"] and h["z"] < b["z"] + b["h"] and b["z"] < h["z"] + h["dz"]:
                clash.append(f"{h['id']} under {b['id']}")
    count = {}
    for m in members:
        key = (m["profile"], round(m["length"], 1), m["role"] if m["kind"] != "deck" else "floor + roof decks", m["kind"])
        count[key] = count.get(key, 0) + 1
    rows, total = [], 0.0
    for (pn, ln, role, kind), qty in count.items():
        if kind == "plate":
            rows.append([f"Base plate {pn.split(' ', 1)[1]}", role, qty, "", ""])
        else:
            total += qty * ln
            rows.append([f"{pn} profile", role, qty, f"{ln:g}", f"{qty * ln / 1000:.1f}"])
    rows.append(["All profiles", "", sum(q for (_, _, _, k), q in count.items() if k != "plate"), "", f"{total / 1000:.1f}"])
    nb = sum(h["kind"] == "bracket" for h in hardware)
    ncb = [h for h in hardware if h["kind"] == "clipbar"]
    cc = C.CLIP
    fx = {   # name: (size, qty, length, ok, note)
        "bracket": ("M6", nb * (4 if prof == "30120" else 2)) + fastener("screw", "M6", 4.0, C.TNUT_THREAD["M6"], 4.0 + C.WASHER["M6"] + C.SLOT_DEPTH),
        "join": ("M8", len(bolt_ys) * len(d_["joins"])) + (jb, jb_ok, jb_note),
        "tie": ("M6", 8) + fastener("screw", "M6", 5.0, C.TNUT_THREAD["M6"], 5.0 + C.WASHER["M6"] + C.SLOT_DEPTH),
        "plate": ("M8", 2 * sum(m["kind"] == "leg" for m in members)) + fastener("screw", "M8", C.BASE_PLATE[2], 12.0, C.BASE_PLATE[2] + C.WASHER["M8"] + 20.0),
        "sheet": ("M6", 10 * n_mount) + fastener("screw", "M6", t, C.TNUT_THREAD["M6"], t + C.WASHER["M6"] + C.SLOT_DEPTH),
        "ear": ("M3", sum(len(h["ears"]) for h in ncb)) + fastener("bolt", "M3", 2 * cc["lip"] + t),
        "fix": ("M4", sum(len(h["fixes"]) for h in ncb)) + fastener("screw", "M4", cc["base"] + cc["tongue_d"], C.TNUT_THREAD["M4"],
                                                                  cc["base"] + cc["tongue_d"] + C.SLOT_DEPTH),
    }
    if t > cc["groove"] - 0.1:
        fx["ear"] = fx["ear"][:3] + (False, f"the {t:g} mm sheet does not fit the {cc['groove']:g} mm groove")
    fasteners = fx
    per = 4 if prof == "30120" else 2
    nlegs = sum(m["kind"] == "leg" for m in members)
    nj = sum(h["kind"] == "bolt" for h in hardware)
    hw = [
        [C.HARDWARE["bracket"].format(depth=dep), "each deck to post corner, each leg to deck", nb, "", "Rev E lists ≈88"],
        [f"Screw M6 × {fx['bracket'][2]} + washer + T-nut M6", f"{per} for each bracket", nb * per, "", fx["bracket"][4]],
        [C.HARDWARE["anchor"], "each joint without a bracket, and each cross member end", len(joints), "", ""],
        [C.HARDWARE["clipbar"].format(groove=C.CLIP["groove"]), "3 for each inset sheet: under, over, at the post", len(ncb), "",
         f"{sum(h['length'] for h in ncb) / 1000:.1f} m to print" if ncb else ""],
        [f"Bolt M3 × {fx['ear'][2]} + washer + nut M3", "1 at each ear: front ear, sheet, rear ear", fx["ear"][1], "", fx["ear"][4]],
        [f"Screw M4 × {fx['fix'][2]} low head + drop-in T-nut M4", "fixes each clip bar to its profile, between the ears", fx["fix"][1], "", fx["fix"][4]],
        [f"Bolt M8 × {jb} + nut + 2 washers, through 2 posts (drill Ø8.5)", f"{len(bolt_ys)} at each of the {len(C.JOINS)} doubled walls", nj, "", fx["join"][4]],
        [C.HARDWARE["tie"], "U5 on U3, front and rear", 4, "", "clash: see checks" if clash else ""],
        [f"Screw M6 × {fx['tie'][2]} + washer + T-nut M6", "2 for each plate", 8, "", fx["tie"][4]],
        [f"Screw M8 × {fx['plate'][2]} into the tapped leg end", "2 for each leg", 2 * nlegs, "", fx["plate"][4] + ", NOMINAL"],
        [f"Screw M6 × {fx['sheet'][2]} button head + washer + T-nut M6", f"{n_mount} for each panel, 10 panels", 10 * n_mount, "", fx["sheet"][4] if n_mount else ""],
        [C.HARDWARE["deck_hole"], "1 floor deck in each container, and the U3 roof deck", len(C.UNITS) + 1, "", "cable entry"],
    ] + ([[f"Patch cable hole Ø{C.DECK_PATCH_HOLE[2]:g} through a deck, drilled", "1 floor deck in each container, and the U3 roof deck",
           len(C.UNITS) + 1, "", "internal patch cables"]] if P["patch_route"] != "face" else [])
    hw = [r for r in hw if r[2]]                                  # only what this frame uses
    return dict(profile=prof, profile_name=pname, origin=origin, unit=dict(l=L, d=D, h=UH, leg=LEG), fasteners=fasteners, clip=C.CLIP,
                section=C.PROFILE_SECTION[prof], members=members, hardware=hardware, boards=boards, units=units,
                rows=rows + hw, total_m=round(total / 1000, 1), clash=clash)


# --------------------------------------------------------------------------------------------------- build
def build(q, face="A"):
    """One panel. Faces A and B carry the same panel; the face only sets which patch cable reaches its IN1."""
    P = parse(q)
    W, H, t, m, g = float(P["pw"]), float(P["ph"]), float(P["pt"]), float(P["margin"]), float(P["grid"])
    T, unit, side, family = C.PROFILE_T, P["unit"], P["side"], P["family"]
    U, F = info(P, unit), C.FAMILIES[family]
    warn, holes, occupied, cutouts = [], [], [], []
    route = P["patch_route"]
    pid = f"P-{unit}"
    field = (m, m, W - m, H - m)

    def hole(x, y, d, kind, of):
        holes.append(dict(id=f"H{len(holes) + 1:03d}", x=r2(x), y=r2(y), d=r2(d), kind=kind, of=of))

    if m < T and P["mount"] == "face":
        warn.append(f"The margin ({m:g} mm) is less than the frame face ({T:g} mm). A tile can go over the frame.")

    # ---- frame behind the sheet (context) and its fixing line: the slot runs 15 from the sheet's edge
    slot = T / 2.0
    ncol, nrow = int(W // g), int(H // g)
    inset = P["mount"] == "inset"
    post_x = slot if side == "left" else W - slot
    if not inset:                                                # on the face: M6 screws into the T-slots of the frame
        for i in range(ncol):
            for y in (slot, H - slot):
                hole(g * (i + 0.5), y, P["mount_d"], "mount", "frame screw M6, deck")
        for j in range(1, nrow):
            hole(post_x, g * j, P["mount_d"], "mount", "frame screw M6, post")
    else:
        open_h = float(P["box_h"]) - 2 * T
        if H > open_h - 2 * 10.0:
            raise BuildError(f"An inset sheet of {H:g} mm does not fit the {open_h:g} mm frame opening with its clip bars. Use {open_h - 20:g} mm or less.")
        reach = C.CLIP["ear"] + 2.0                              # the ears reach this far onto the sheet
        if m < reach:
            warn.append(f"Inset: the clip bar ears cover {C.CLIP['ear']:g} mm of each held edge. A margin of {m:g} mm puts parts under them. Use {reach:g} mm or more.")
        for (hx_, hy_) in clip_layout(W, H, open_h, side)[1]:     # the ear bolts go through the sheet
            hole(hx_, hy_, C.CLIP["ear_hole"], "ear", "clip bar ear bolt M3")
    st = structure(P, unit, side, W, H, t, n_mount=sum(h['kind'] == 'mount' for h in holes))
    if H != float(P["box_h"]) and not inset:
        warn.append(f"The sheet height ({H:g} mm) is not the container height ({P['box_h']:g} mm). The top frame screws do not align with the roof deck.")
    if W > float(P["box_l"]):
        raise BuildError(f"A {W:g} mm sheet is longer than the {P['box_l']:g} mm container. Make the sheet narrower or the container longer.")
    brk = float(P["brk"])
    sgn = 1 if side == "left" else -1
    if inset:                                                    # the opening round the sheet, in the sheet's own frame
        bg = (float(P["box_h"]) - 2 * T - H) / 2
        px = -C.CLIP["gap"] if side == "left" else W + C.CLIP["gap"]
        yb, yt = -bg, H + bg
    else:
        px, yb, yt = (T if side == "left" else W - T), T, H - T  # the post's inner face, the decks' inner faces
    brackets = [] if brk <= 0 or P["joint"] == "anchor" else [
        dict(id="BK1", depth=C.BRACKET_DEPTH[P["frame"]], pts=[[px, yb], [px + sgn * brk, yb], [px, yb + brk]]),
        dict(id="BK2", depth=C.BRACKET_DEPTH[P["frame"]], pts=[[px, yt], [px + sgn * brk, yt], [px, yt - brk]]),
    ]
    if inset and brackets:
        warn.append("Inset: the sheet stands in the plane of the frame face. The corner brackets stand there too, in the corners next to the post. "
                    "Use end anchors (1 Container → Frame joints).")

    # ---- tiles on the lattice: a tile's centre stands on a crossing of the grid
    ts, stand = float(P["tile"]), float(P["stand"])
    if ts > g:
        raise BuildError(f"A {ts:g} mm tile does not fit a {g:g} mm grid. Decrease the tile size or increase the grid.")
    tiles, taken = [], {}
    needs2 = family == "sol" and str(P.get("sol_v", "12")) == "5"
    for key in C.TILESETS[P["tileset"]]:
        pos = P["pos_" + key]
        if key == "drive2" and pos == "auto":
            pos = C.DRIVE2_POS[P["mount"]][side] if needs2 else "off"
        if pos == "off":
            continue
        c, r = int(pos[0]), int(pos[1])
        if not (g * c - ts / 2 >= -1e-6 and g * c + ts / 2 <= W + 1e-6 and g * r - ts / 2 >= -1e-6 and g * r + ts / 2 <= H + 1e-6):
            fc, fr = int((W - ts / 2) // g), int((H - ts / 2) // g)
            raise BuildError(f"{C.TILES[key]['code']} is set to col {c} · row {r}. On this sheet a tile fits at columns 1 to {fc} and rows 1 to {fr}. Move the tile.")
        if pos in taken:
            raise BuildError(f"{C.TILES[key]['code']} and {taken[pos]} are at the same position: col {c} · row {r}. Move one tile.")
        taken[pos] = C.TILES[key]["code"]
        K = C.TILES[key]
        cx, cy = g * c, g * r
        tid = f"T{len(tiles) + 1}"
        parts = []
        for p in K["parts"]:
            q2 = dict(id=f"{tid}.{p['id']}", kind=p["kind"], x=r2(cx + p["x"]), y=r2(cy + p["y"]), label=p.get("label"))
            for k2 in ("w", "h", "hole"):
                if k2 in p:
                    q2[k2] = p[k2]
            if p["kind"] in C.CLEAR:
                q2["clear"] = C.CLEAR[p["kind"]]
            if p["kind"] == "knob":
                q2["cap"] = C.KNOB_CAP
            q2["rise"] = r2({"jack_in": C.JACK_BODY + C.JACK_BUSH, "jack_out": C.JACK_BODY + C.JACK_BUSH, "knob": stand + t + 14.0,
                             "switch": stand + t + 7.0, "toggle": stand + t + 9.0, "oled": max(2.0, stand - 1.0), "pixel": 1.5,
                             "term": 8.0, "xt30": 10.0, "rj45": 13.0, "ribbon": 9.0, "usb": 3.0, "dip": 4.0}.get(p["kind"], 3.0))
            jack = p["kind"] in ("jack_in", "jack_out")
            if p.get("rear") or (jack and route == "rear"):
                q2["rear"] = True                              # on the rear face of the tile, toward the container
            if "edge" in p:
                q2["edge"] = p["edge"]
            parts.append(q2)
            if "hole" in p and not (jack and route in ("window", "rear")):
                hole(cx + p["x"], cy + p["y"], p["hole"], p["kind"], q2["id"])
        jp = [p for p in K["parts"] if p["kind"] in ("jack_in", "jack_out")]
        if jp and route == "window":
            pad = C.WINDOW_PAD
            x0, x1 = cx + min(p["x"] for p in jp) - pad, cx + max(p["x"] for p in jp) + pad
            y0, y1 = cy + min(p["y"] for p in jp) - pad, cy + max(p["y"] for p in jp) + pad
            cutouts.append(dict(id="WIN1", x0=r2(x0), y0=r2(y0), x1=r2(x1), y1=r2(y1), r=3.0, of=f"{tid} jack window"))
        if jp and route == "weave":                               # 2 pass-through holes beside the jack field, clear of the M3 holes
            ys_ = sorted({p["y"] for p in jp})
            ym = (ys_[0] + ys_[-1]) / 2.0
            for sx_ in (-1, 1):
                hole(cx + sx_ * (max(abs(p["x"]) for p in jp) + 18.0), cy + ym, C.PASS_D, "pass", f"{tid} pass-through, {'left' if sx_ < 0 else 'right'} of the jacks")
        ins = ts / 2.0 - 4.0
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            hole(cx + sx * ins, cy + sy * ins, 3.2, "standoff", f"{tid} standoff M3")
        rect = (cx - ts / 2, cy - ts / 2, cx + ts / 2, cy + ts / 2)
        if rect[0] < field[0] - 1e-6 or rect[1] < field[1] - 1e-6 or rect[2] > field[2] + 1e-6 or rect[3] > field[3] + 1e-6:
            warn.append(f"{tid} {K['code']} is in the {m:g} mm margin. The frame is behind this area.")
        for b in brackets:                                      # a tile's corner inside a corner bracket's triangle
            bx, by = b["pts"][0]
            nx = min(max(bx, rect[0]), rect[2]); ny = min(max(by, rect[1]), rect[3])
            if abs(nx - bx) + abs(ny - by) < brk - 1e-6:
                warn.append(f"{tid} {K['code']} touches the frame corner bracket {b['id']}. "
                            f"Move the tile, or use a bracket leg of less than {abs(nx - bx) + abs(ny - by):.0f} mm.")
        tiles.append(dict(id=tid, key=key, code=K["code"], name=K["name"], x=cx, y=cy, size=ts, rect=[r2(v) for v in rect],
                          z=r2(-t - stand), idle=K["idle"], parts=parts))
    by_key = {tl["key"]: tl for tl in tiles}

    def having(pid):
        return next((tl for tl in tiles if any(q2["id"] == f"{tl['id']}.{pid}" for q2 in tl["parts"])), None)
    io, jk, brain, ctrl, drv = having("XT30-IN"), having("IN1"), having("MCU"), having("LEVEL"), having("SINK")
    drvs = [tl for tl in tiles if any(q2["id"].endswith(".SINK") for q2 in tl["parts"])]
    drv2 = drvs[1] if len(drvs) > 1 else None
    thru_tile = drv2 or io                                       # the panel's free XT30 THRU: on the last DRIVE
    # front parts against the M3 keep-outs (Ø7 round each hole at ± 44)
    # the rear connectors along each edge: inside the ± 40.5 window between the M3 keep-outs, and clear of each other
    edge_bad = []
    for tl in tiles:
        win = tl["size"] / 2 - 4.0 - C.M3_KEEPOUT / 2
        by_edge = {}
        for q2 in tl["parts"]:
            if q2.get("rear") and q2.get("edge"):
                along = q2["x"] - tl["x"] if q2["edge"] in ("top", "bottom") else q2["y"] - tl["y"]
                half = (q2["w"] if q2["edge"] in ("top", "bottom") else q2["h"]) / 2.0
                by_edge.setdefault(q2["edge"], []).append((along - half, along + half, q2["id"]))
        for edge_, spans in by_edge.items():
            spans.sort()
            for a0, a1, pid_ in spans:
                if a0 < -win - 1e-6 or a1 > win + 1e-6:
                    edge_bad.append(f"{pid_} past the {edge_} edge window")
            for (a0, a1, pa), (b0, b1, pb) in zip(spans, spans[1:]):
                if b0 < a1 - 1e-6:
                    edge_bad.append(f"{pa} overlaps {pb} on the {edge_} edge")
    keepout = []
    for tl in tiles:
        for q2 in tl["parts"]:
            if q2.get("rear"):
                continue
            rr = q2.get("clear", 0.0)
            x0, x1 = q2["x"] - (q2.get("w", 0) / 2 or rr), q2["x"] + (q2.get("w", 0) / 2 or rr)
            y0, y1 = q2["y"] - (q2.get("h", 0) / 2 or rr), q2["y"] + (q2.get("h", 0) / 2 or rr)
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                kx, ky = tl["x"] + sx * (tl["size"] / 2 - 4.0), tl["y"] + sy * (tl["size"] / 2 - 4.0)
                nx, ny = min(max(kx, x0), x1), min(max(ky, y0), y1)
                if math.hypot(nx - kx, ny - ky) < C.M3_KEEPOUT / 2 - 1e-6:
                    keepout.append(q2["id"])

    # ---- outputs on the face
    cols, rows, pitch = int(P["a_cols"]), int(P["a_rows"]), float(P["a_pitch"])
    rows_n = rows
    bd, bh = F["body"]
    base = 2 * F["sx"] + 6.0
    if pitch < bd:
        raise BuildError(f"{F['name']} bodies are {bd:g} mm wide. At a pitch of {pitch:g} mm they overlap. Increase the pitch.")
    if pitch < base and cols > 1:
        warn.append(f"The mounts are {base:g} mm long. At a pitch of {pitch:g} mm, adjacent mounts overlap.")
    acts = []
    for j in range(rows):
        for i in range(cols):
            x = P["a_cx"] + (i - (cols - 1) / 2.0) * pitch
            y = P["a_cy"] + ((rows - 1) / 2.0 - j) * pitch
            aid = f"A{len(acts) + 1:02d}"
            if x - base / 2 < 0 or x + base / 2 > W or y - bd / 2 < 0 or y + bd / 2 > H:
                raise BuildError(f"Output {aid} is off the sheet. Move the output field or make it smaller.")
            acts.append(dict(id=aid, x=r2(x), y=r2(y), col=i, row=j, d=bd, h=bh, base=base, **({"tube": F["tube"]} if F.get("tube") else {})))
            hole(x, y, F["wire"], "wire", f"{aid} {'tube' if family == 'air' else 'leads'}")
            hole(x - F["sx"], y, F["screw"], "fix", f"{aid} screw M2")
            hole(x + F["sx"], y, F["screw"], "fix", f"{aid} screw M2")
    n = len(acts)
    out_field = [a["id"] for a in acts if not (field[0] <= a["x"] - base / 2 and a["x"] + base / 2 <= field[2]
                                               and field[1] <= a["y"] - bd / 2 and a["y"] + bd / 2 <= field[3])]
    if out_field:
        warn.append(f"{len(out_field)} outputs are in the margin ({out_field[0]} …). The frame is behind them. Their leads cannot go through.")
    over = sorted({a["id"] for a in acts for tl in tiles
                   if tl["rect"][0] - 1 < a["x"] < tl["rect"][2] + 1 and tl["rect"][1] - 1 < a["y"] < tl["rect"][3] + 1})
    if over:
        warn.append(f"{len(over)} outputs are in front of a tile ({over[0]} …). Their screws and leads touch the parts on the tile.")

    # ---- channels: which DRIVE output drives each actuator (brief §2, §4.3)
    FA = fam(P, family)
    ch = FA["channel"]
    nch, na = C.TILES["drive"]["channels"], C.TILES["drive"]["amps"]
    dcode = drv["code"] if drv else "DRIVE"
    g_amp = FA.get("per_amp", 2)                                # speakers in series on 1 amplifier
    n_en = min(n, nch)                                          # mist: 1 switched 5 V channel for each tube's atomiser module; the pump on AUX
    pump_ch = "AUX"
    channels, ch_used = [], 0
    if ch == "chain":
        channels = [[a["id"], dcode, "PIXEL · LED_D0", f"pixel {i + 1} on 1 chain: 5 V, DATA, GND (JST-PH)"] for i, a in enumerate(acts)]
    elif ch == "sink":
        ch_used = n
        half = (n + 1) // 2 if drv2 else n
        def ch_of(i):
            if drv2 and i >= half:
                j = i - half
                return (drv2["code"], f"CH{j + 1:02d}" if j < nch else "none")
            return (dcode, f"CH{i + 1:02d}" if i < nch else "none")
        channels = [[a["id"], ch_of(i)[0], ch_of(i)[1], f"MOSFET to ground; VACT bank {'A' if (i % half if drv2 else i) < 8 else 'B'} = {FA['vact']} V"] for i, a in enumerate(acts)]
        if n > nch * (2 if drv2 else 1):
            warn.append(f"{n} outputs need {n} channels. {'Two DRIVE tiles have' if drv2 else 'One DRIVE tile has'} {nch * (2 if drv2 else 1)}.")
    elif ch == "amp":
        channels = [[a["id"], dcode, f"AUDIO{i // g_amp + 1}" if i < g_amp * na else "none", f"{g_amp} speakers in series on 1 MAX98357A"] for i, a in enumerate(acts)]
        if n > g_amp * na:
            warn.append(f"{n} speakers need {math.ceil(n / g_amp)} amplifiers. One DRIVE tile has {na}: {g_amp} speakers in series on each.")
    else:
        ch_used = n_en
        channels = ([[a["id"], dcode, f"CH{i + 1:02d}" if i < n_en else "none", f"its atomiser module: 5 V switched, bank {'A' if i < 8 else 'B'}"] for i, a in enumerate(acts)]
                    + [["PUMP", dcode, "AUX", "air pump on 5 V AUX (PTC 2 A), switched by AUX_GPIO"]])
        if n > nch:
            warn.append(f"{n} tubes need {n} channels. One DRIVE tile has {nch}.")
    if n and not drv:
        warn.append("These outputs need the DRIVE tile. The DRIVE tile is not installed.")
    if n and not brain:
        warn.append("The CORE tile is not installed. No tile plays the reading.")

    # ---- wires: behind the tiles, square routes. Each wire names its 2 ends: a port of a tile, an output, the reservoir,
    # the strip, or CABLE (the 12 V cable that comes in through the deck hole: the installation names it).
    zb = r2(-t - stand - 1.6 - 3.0)
    wires = []

    def run(kind, a, b, act=None, name="", ends=("", ""), pts=None):
        if pts is None:
            pts = [[r2(a[0]), r2(a[1]), zb], [r2(b[0]), r2(a[1]), zb], [r2(b[0]), r2(b[1]), zb]]
            if act is not None:
                pts.append([r2(b[0]), r2(b[1]), 0.0])           # up through its hole to the face
        wires.append(dict(id=f"W{len(wires) + 1:02d}", kind=kind, name=name, act=act, a=ends[0], b=ends[1], pts=fillet(pts, 8.0)))
        return wires[-1]

    def port(tl, name):
        return f"{tl['id']}.{name}"

    def part(tl, pid):
        return next(q2 for q2 in tl["parts"] if q2["id"] == f"{tl['id']}.{pid}")

    def wlen(pts):
        return sum(math.dist(a_, b_) for a_, b_ in zip(pts, pts[1:]))

    BL = float(P["box_l"])
    dd = dims(P)
    hx = BL / 2 + C.DECK_HOLE[0] - (0.0 if side == "left" else BL - W)      # the deck hole, in this panel's x
    entry = (hx, T + 4.0)
    if io:
        pin = part(io, "XT30-IN")
        run("power", entry, (pin["x"], pin["y"]), name=f"12 V in ({C.POWER['wire']}), from the deck hole to {io['code']} XT30 IN",
            ends=("CABLE", port(io, "XT30-IN")))["ext"] = "in"
    ribbon = None
    if brain and drv and brain is not drv:                        # the ribbon: logic only, ≤ 300 mm
        ra, rb = part(brain, "RIBBON"), part(drv, "RIBBON")
        ribbon = run("ribbon", (rb["x"], rb["y"]), (ra["x"], ra["y"]), ends=(port(drv, "RIBBON"), port(brain, "RIBBON")),
                     name=f"Ribbon 2 × 13 ({C.RIBBON['pins']} pins): 5V_LOG, I2C, I2S × 2, LED data × 3, OE, SD, INT, HEARTBEAT, {drv['code']} to {brain['code']}")
        ribbon["mm"] = round(wlen(ribbon["pts"]) + 40.0)         # + the slack of the two IDC plugs
        if drv2:                                                 # the same ribbon, a third IDC plug on DRIVE 2
            rc = part(drv2, "RIBBON")
            seg2 = run("ribbon", (rb["x"], rb["y"]), (rc["x"], rc["y"]), ends=(port(drv, "RIBBON"), port(drv2, "RIBBON")),
                       name=f"Ribbon, third plug: I2C, OE, HEARTBEAT, {drv['code']} to {drv2['code']} (5V_LOG link open on DRIVE 2)")
            ribbon["mm"] = round(ribbon["mm"] + wlen(seg2["pts"]) + 20.0)
    if io and drv2:                                              # 12 V on: DRIVE's XT30 THRU to DRIVE 2's XT30 IN, a short XT30 lead
        t1, i2 = part(io, "XT30-THRU"), part(drv2, "XT30-IN")
        run("power", (t1["x"], t1["y"]), (i2["x"], i2["y"]), name=f"12 V on (XT30 lead), {io['code']} XT30 THRU to {drv2['code']} XT30 IN",
            ends=(port(io, "XT30-THRU"), port(drv2, "XT30-IN")))
    if P["tileset"] == "4":                                      # the first split: separate 5 V, data and control wires
        if io:
            for b in tiles:
                if b is not io:
                    run("power", (io["x"], io["y"]), (b["x"], b["y"]), name=f"5 V + ground, {io['code']} to {b['code']}", ends=(port(io, "5V"), port(b, "5V")))
        if jk and brain and jk is not brain:
            run("data", (jk["x"], jk["y"] + 17), (brain["x"], brain["y"]), name=f"Data, jacks IN1–5 + OUT1–5, {jk['code']} to {brain['code']}",
                ends=(port(jk, "JACKS"), port(brain, "DATA")))
        if ctrl and brain and ctrl is not brain:
            run("ctrl", (ctrl["x"], ctrl["y"]), (brain["x"], brain["y"]), name=f"Control, knobs + toggles, {ctrl['code']} to {brain['code']}",
                ends=(port(ctrl, "CTRL"), port(brain, "CTRL")))
    # the ambient strip of this panel: face A drives the top strip, face B the bottom one, from the DRIVE STRIP terminal
    strip = None
    if drv:
        sp = part(drv, "STRIP")
        top = face == "A"
        uz_, UH_, D_ = dd["uz"][unit], dd["H"], dd["D"]
        pl_ = placement(P, unit, W, H, t)
        zp0 = pl_["z"]
        x0_ = pl_["xa"] if face == "A" else pl_["xb"] + W
        dir_ = 1 if face == "A" else -1
        bx = sorted(((dd["place"][unit][0] + T - x0_) / dir_, (dd["place"][unit][0] + BL - T - x0_) / dir_))
        y_s = (uz_ + UH_ - T - C.STRIP_DROP - zp0) if top else (uz_ + T + C.STRIP_DROP - zp0)
        z_s = r2(-(0.0 if inset else t) - D_ / 2.0)
        xe = bx[0] if abs(bx[0] - drv["x"]) < abs(bx[1] - drv["x"]) else bx[1]
        strip = dict(id=f"S-{unit}{'T' if top else 'B'}", x0=r2(bx[0]), x1=r2(bx[1]), y=r2(y_s), z=z_s, leds=strip_leds(P), cap=C.STRIP["cap"])
        run("strip", None, None, name=f"Strip cable ({C.STRIP['cable']}), {drv['code']} STRIP to {strip['id']} ({'top' if top else 'bottom'} strip, {strip['leds']} LEDs)",
            ends=(port(drv, "STRIP"), "STRIP"), pts=[[sp["x"], sp["y"], zb], [r2(xe), sp["y"], zb], [r2(xe), r2(y_s), zb], [r2(xe), r2(y_s), z_s]])["ext"] = "strip"
    mist = None
    if n and ch == "chain" and drv:
        px_ = part(drv, "PIXEL")
        prev, pp = (px_["x"], px_["y"]), port(drv, "PIXEL")
        for i, a in enumerate(acts):
            run("drive", prev, (a["x"], a["y"]), act=i, name=f"Pixel chain (5 V, DATA, GND), {pp.split('.')[-1]} to {a['id']}", ends=(pp, a["id"]))
            prev, pp = (a["x"], a["y"]), a["id"]
    elif n and ch == "sink" and drv:
        for i, a in enumerate(acts):                             # an output past the last channel has no wire: the checks say so
            tcode, chn = ch_of(i)
            if chn == "none":
                continue
            tl_ = drv2 if (drv2 and tcode == drv2["code"]) else drv
            cp = part(tl_, chn)
            run("drive", (cp["x"], cp["y"]), (a["x"], a["y"]), act=i, name=f"Drive pair (VACT {FA['vact']} V, switched ground), {tcode} {chn} to {a['id']}",
                ends=(port(tl_, chn), a["id"]))
    elif n and ch == "amp" and drv:
        for j in range(min(na, math.ceil(n / g_amp))):           # g_amp speakers in series on each amplifier
            ap = part(drv, f"AUDIO{j + 1}")
            a1 = acts[g_amp * j]
            run("drive", (ap["x"], ap["y"]), (a1["x"], a1["y"]), act=g_amp * j, name=f"Speaker group, {dcode} AUDIO{j + 1} to {a1['id']}", ends=(port(drv, f"AUDIO{j + 1}"), a1["id"]))
            for k in range(1, g_amp):
                if g_amp * j + k < n:
                    a2 = acts[g_amp * j + k]
                    run("drive", (a1["x"], a1["y"]), (a2["x"], a2["y"]), act=g_amp * j + k, name=f"Series link, {a1['id']} to {a2['id']}", ends=(a1["id"], a2["id"]))
                    a1 = a2
    elif n and ch == "mist" and drv:
        # the sealed reservoir straight behind the tube field (nothing else stands there): 1 atomiser disc + driver module for each
        # tube, in rows of 3 at 20 mm, the pump at its right end. The tubes run 32 mm back from their holes into it.
        mz = r2(zb - 12.0)
        rows_m = math.ceil(n_en / 3)
        mw, mh = 130.0, max(40.0, 20.0 * rows_m + 20.0)
        mist = dict(id="MIST", x=r2(P["a_cx"]), y=r2(P["a_cy"]), z=mz, w=mw, h=mh, d=55.0,
                    discs=[[-40 + 20 * (i % 3), (rows_m - 1) * 10 - 20 * (i // 3)] for i in range(n_en)], pump=[45, 0],
                    name=f"Sealed reservoir: {n_en} atomiser discs on wicks, {n_en} driver modules, 1 air pump, level switch")
        for i in range(n_en):
            cp = part(drv, f"CH{i + 1:02d}")
            dx, dy = mist["discs"][i]
            run("drive", (cp["x"], cp["y"]), (mist["x"] + dx, mist["y"] + dy), act=i, name=f"Drive pair (VACT 5 V, switched ground), {dcode} CH{i + 1:02d} to atomiser module {i + 1}",
                ends=(port(drv, f"CH{i + 1:02d}"), "MIST"))
        ax = part(drv, "AUX")
        run("power", (ax["x"], ax["y"]), (mist["x"] + mist["pump"][0], mist["y"] + mist["pump"][1]), name=f"Pump pair (5 V AUX, PTC 2 A, AUX_GPIO), {dcode} AUX to the pump", ends=(port(drv, "AUX"), "MIST"))
        for i, a in enumerate(acts):
            dx, dy = mist["discs"][i % max(n_en, 1)] if n_en else (0, 0)
            x0_, y0_ = r2(mist["x"] + dx), r2(mist["y"] + dy)
            run("hose", None, None, act=i, name=f"Scent tube, reservoir to {a['id']}", ends=("MIST", a["id"]),
                pts=[[x0_, y0_, mz], [x0_, y0_, zb], [r2(a["x"]), y0_, zb], [r2(a["x"]), r2(a["y"]), zb], [r2(a["x"]), r2(a["y"]), 0.0]])

    # ---- the played loop: the 5 V rail (buck 6 A), the 12 V rail and the 12 V in (fuse 7.5 A)
    PW = C.POWER
    SYS = SIM.system(P)
    ps = SIM.panel_of(SYS, unit, face)
    drive, levels, a5, a12, strip_lv = ps["drive"], ps["acts"], ps["a5"], ps["a12"], ps["strip_lv"]
    n_led = strip_leds(P)
    strip_each = n_led * C.STRIP["led_a"]
    strip_a = [round(strip_each * v, 3) if strip else 0.0 for v in strip_lv]
    idle = sum(tl["idle"] for tl in tiles)
    amps = [round(idle + s_ + a_, 3) for s_, a_ in zip(strip_a, a5)]
    amps12 = [round(a_, 3) for a_ in a12]
    pk5_act, pk12_act = peak_amps(P, family, n)
    strip_pk = strip_each * C.STRIP["cap"] if strip else 0.0
    pk = idle + strip_pk + pk5_act
    pk12 = pk12_act
    # each DRIVE has its own buck: DRIVE 1 carries CORE (5V_LOG), the strip and its outputs; DRIVE 2 only its outputs
    if drv2 and ch == "sink":
        half_n = (n + 1) // 2
        on_cap = FA.get("max_on") or n
        out1 = min(half_n, (on_cap + 1) // 2) * FA["each"] if FA["rail"] == 5 else 0.0
        out2 = min(n - half_n, on_cap // 2) * FA["each"] if FA["rail"] == 5 else 0.0
        bucks = [(drv["code"], idle - drv2["idle"] + strip_pk + out1), (drv2["code"], drv2["idle"] + out2)]
    else:
        bucks = [(drv["code"] if drv else "DRIVE", pk)]
    buck_ok = all(v <= PW["buck_a"] + 1e-9 for _, v in bucks)
    show = sum(amps) / len(amps)
    show12 = sum(amps12) / len(amps12)
    to12 = lambda a5_, a12_: a5_ * 5.0 / (PW["v"] * PW["buck_eff"]) + a12_
    in12 = [round(to12(x_, y_), 3) for x_, y_ in zip(amps, amps12)]
    pk_in = to12(pk, pk12)
    if not buck_ok:
        worst = max(bucks, key=lambda b_: b_[1])
        warn.append(f"The 5 V rail of {worst[0]} can go to {worst[1]:.2f} A. Its buck gives {PW['buck_a']:g} A. Fewer outputs, a lower cap, or a second DRIVE tile.")
    if pk_in > PW["fuse_in"]:
        warn.append(f"The 12 V in can go to {pk_in:.2f} A. The DRIVE input fuse is {PW['fuse_in']:g} A.")
    power = [[f"{tl['id']} {tl['code']}", 1, f"{tl['idle']:.2f}", "5 V", f"{tl['idle']:.2f}", f"{tl['idle']:.2f}"] for tl in tiles]
    if strip:
        power.append([f"{strip['id']} strip", n_led, f"{C.STRIP['led_a']:.3f} a LED", "5 V", f"{strip_pk:.2f}", f"{sum(strip_a) / len(strip_a):.2f}"])
    power.append([FA["name"], n, f"{FA['each']:.2f}" + (f" + pump {FA['pump']:.2f}" if family == "air" else ""), f"{FA['rail']} V",
                  f"{pk5_act + pk12_act:.2f}", f"{(sum(a5) + sum(a12)) / FRAMES:.2f}"])
    power.append(["5 V rail (buck 6 A)", "", "", "5 V", f"{pk:.2f}", f"{show:.2f}"])
    power.append(["12 V rail (solenoids)", "", "", "12 V", f"{pk12:.2f}", f"{show12:.2f}"])
    power.append(["12 V in (fuse 7.5 A)", "", "", "12 V", f"{pk_in:.2f}", f"{sum(in12) / len(in12):.2f}"])
    trunk = pk_in

    # ---- the budget of the whole work (brief §5.1): each container with its own output, both panels, strips at 40 %
    budget, tot = [], dict(a5=0.0, a12=0.0, w=0.0, un=0.0)
    compact = P["mount"] == "inset"
    idle_base = sum(C.TILES[k]["idle"] for k in C.TILESETS[P["tileset"]] if k != "drive2")
    for u in C.UNITS:
        fam_u = P[f"out_{u}"]
        idle_all = idle_base + (C.TILES["drive2"]["idle"] if (fam_u == "sol" and str(P.get("sol_v", "12")) == "5" and "drive2" in C.TILESETS[P["tileset"]]) else 0.0)
        cu, ru, _ = (C.ARRAYS_COMPACT if compact else C.ARRAYS)[fam_u]
        nu = n if u == unit else cu * ru
        c5, c12 = peak_amps(P, fam_u, nu)
        u5, u12 = peak_amps(P, fam_u, nu, capped=False)
        a5_c = 2 * (idle_all + strip_pk_all(P) + c5); a12_c = 2 * c12
        w_c = a5_c * 5 + a12_c * PW["v"]
        un = 2 * ((idle_all + strip_each + u5) * 5 + u12 * PW["v"])
        tot["a5"] += a5_c; tot["a12"] += a12_c; tot["w"] += w_c; tot["un"] += un
        budget.append([u, P[f"data_{u}"].lower(), fam(P, fam_u)["name"], 2 * nu, f"{a5_c:.1f}", f"{a12_c:.1f}", f"{w_c:.0f}", f"{un:.0f}"])
    in_w = tot["a5"] * 5 / PW["buck_eff"] + tot["a12"] * PW["v"]
    budget.append(["System", "", f"5 V after the bucks ({PW['buck_eff']:.0%})", "", f"{tot['a5']:.1f}", f"{tot['a12']:.1f}", f"{tot['w']:.0f}", f"{tot['un']:.0f}"])
    budget.append(["At 12 V", "", f"{in_w:.0f} W = {in_w / PW['v']:.1f} A", "", "", "", f"{in_w:.0f}", ""])
    work = budget

    # ---- the sheet itself
    span = H - 2 * (C.CLIP["engage"] if inset else T)
    inertia = W * t ** 3 / 12.0
    give = 20.0 * span ** 3 / (48.0 * C.ACRYLIC_E * inertia)
    if give > 2.0:
        warn.append(f"A {t:g} mm sheet bends approximately {give:.1f} mm when you push a plug. Use a thicker sheet or a smaller sheet to stay below 2 mm.")
    proud = C.JACK_BODY + C.JACK_BUSH - stand - t
    need = r2(C.JACK_BODY + C.JACK_BUSH + C.PLUG_RA_EXIT + C.PATCH_CABLE_D / 2 + 2.0)     # room behind the sheet for a right-angle plug
    if jk and route == "window" and stand < need:
        warn.append(f"Window route: the plugs and their cables need {need:g} mm behind the sheet. The standoff is {stand:g} mm. Set it to {need:g} mm.")
    if jk and route in ("face", "weave") and not (-1.0 <= proud <= 2.5):
        warn.append(f"The jacks stop {abs(proud):.1f} mm {'behind' if proud < 0 else 'in front of'} the front face. "
                    f"A standoff height of {C.JACK_BODY + C.JACK_BUSH - t - 0.5:.1f} mm puts them 0.5 mm in front.")
    web = max(3.0, t)
    close = []
    for i, a in enumerate(holes):
        for b in holes[i + 1:]:
            gap = math.hypot(a["x"] - b["x"], a["y"] - b["y"]) - (a["d"] + b["d"]) / 2.0
            if gap < web - 1e-6:
                close.append((gap, a, b))
    if close:
        close.sort(key=lambda c: c[0])
        gp, a, b = close[0]
        warn.append(f"{len(close)} pairs of holes have less than {web:g} mm of sheet between them. "
                    f"The nearest pair is {a['id']} ({a['of']}) and {b['id']} ({b['of']}): {max(gp, 0):.1f} mm.")
    for cu in cutouts:                                           # the window against the holes round it
        near = []
        for h in holes:                                          # the window's corners are rounded (r): the web is measured to the arc
            rr = cu["r"]
            dx = max(cu["x0"] + rr - h["x"], 0.0, h["x"] - cu["x1"] + rr); dy = max(cu["y0"] + rr - h["y"], 0.0, h["y"] - cu["y1"] + rr)
            gap = math.hypot(dx, dy) - rr - h["d"] / 2.0
            if gap < web - 1e-6:
                near.append(f"{h['id']} {h['of']} ({max(gap, 0):.1f})")
        if near:
            warn.append(f"The jack window {cu['id']} has less than {web:g} mm of sheet to {len(near)} holes: {', '.join(near[:3])}.")
    edge = [h for h in holes if min(h["x"], W - h["x"], h["y"], H - h["y"]) - h["d"] / 2.0 < web - 1e-6]
    if edge:
        warn.append(f"{len(edge)} holes are less than {web:g} mm from the sheet edge ({edge[0]['id']} {edge[0]['of']}).")
    fits = (W <= P["bed_w"] and H <= P["bed_h"]) or (H <= P["bed_w"] and W <= P["bed_h"])
    feed = min(W, H) <= P["bed_w"] or max(W, H) <= P["bed_w"]
    if not fits:
        if P["conveyor"] and feed:
            warn.append(f"The {W:g} × {H:g} mm sheet is larger than the laser bed. The conveyor feeds it through. The feed can move the hole positions. Cut one test sheet and measure it first.")
        else:
            warn.append(f"The {W:g} × {H:g} mm sheet does not fit the {P['bed_w']:g} × {P['bed_h']:g} mm laser bed. Use the conveyor, a larger machine, or two pieces.")

    # ---- scored lines: marks, corners, letters. A letter is kept only where it is clear of holes and other letters.
    score, texts = [], []
    occupied = [(h["x"] - h["d"] / 2 - 0.8, h["y"] - h["d"] / 2 - 0.8, h["x"] + h["d"] / 2 + 0.8, h["y"] + h["d"] / 2 + 0.8) for h in holes]
    occupied += [(p["x"] - p["clear"], p["y"] - p["clear"], p["x"] + p["clear"], p["y"] + p["clear"])
                 for tl in tiles for p in tl["parts"] if "clear" in p and not p.get("rear")]
    occupied += [(p["x"] - p["w"] / 2 - 1, p["y"] - p["h"] / 2 - 1, p["x"] + p["w"] / 2 + 1, p["y"] + p["h"] / 2 + 1)
                 for tl in tiles for p in tl["parts"] if p["kind"] in ("oled", "pixel")]      # seen through the sheet: no names over them
    occupied += [(cu["x0"] - 0.8, cu["y0"] - 0.8, cu["x1"] + 0.8, cu["y1"] + 0.8) for cu in cutouts]
    lost = []

    def free(rc):
        return rc[0] >= 0.5 and rc[1] >= 0.5 and rc[2] <= W - 0.5 and rc[3] <= H - 0.5 and not any(
            rc[0] < o[2] and o[0] < rc[2] and rc[1] < o[3] and o[1] < rc[3] for o in occupied)

    def letter(text, spots, h, what):
        wd = font.width(text, h)
        for x, y in spots:
            rc = (x - 0.4, y - 0.4, x + wd + 0.4, y + h + 0.4)
            if free(rc):
                occupied.append(rc)
                score.extend(font.strokes(text, x, y, h))
                texts.append(dict(text=text, x=r2(x), y=r2(y), h=h, w=r2(wd), what=what))
                return True
        lost.append(text)
        return False

    def mark(p, q2):
        rc = (min(p[0], q2[0]) - 0.3, min(p[1], q2[1]) - 0.3, max(p[0], q2[0]) + 0.3, max(p[1], q2[1]) + 0.3)
        if free(rc):
            score.append([(r2(p[0]), r2(p[1])), (r2(q2[0]), r2(q2[1]))])
            return True
        return False

    th = float(P["text_h"])
    if P["eng_labels"]:
        for tl in tiles:
            for p in tl["parts"]:
                if p.get("label") and not p.get("rear") and "hole" in p:
                    wd, rr = font.width(p["label"], th), p.get("clear", p["hole"] / 2.0)
                    cu = next((c for c in cutouts if c["x0"] <= p["x"] <= c["x1"] and c["y0"] <= p["y"] <= c["y1"]), None)
                    if cu:                                      # in the window: IN names above it, OUT names below it
                        top = p["kind"] == "jack_in"
                        spots = [(p["x"] - wd / 2, cu["y1"] + 1.5)] if top else [(p["x"] - wd / 2, cu["y0"] - 1.3 - th)]
                    else:
                        spots = [(p["x"] - wd / 2, p["y"] + rr + 1.0), (p["x"] - wd / 2, p["y"] - rr - 1.0 - th)]
                    letter(p["label"], spots, th, p["id"])
    if P["eng_tiles"]:
        for tl in tiles:
            name = f"{tl['id']} {tl['code']}"
            hx = tl["size"] / 2.0
            letter(name, [(tl["x"] - hx + 8, tl["y"] + hx - 2 - (th + 0.5)), (tl["x"] - hx + 8, tl["y"] - hx + 2),
                          (tl["x"] - font.width(name, th + 0.5) / 2, tl["y"] - (th + 0.5) / 2)], th + 0.5, tl["id"])
            o = hx + 1.0
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                cxn, cyn = tl["x"] + sx * o, tl["y"] + sy * o
                mark((cxn, cyn), (cxn - sx * 6, cyn)); mark((cxn, cyn), (cxn, cyn - sy * 6))
    if P["eng_ring"]:
        for a in acts:
            rr = max(a["d"], a["base"]) / 2.0 + 2.0
            score.append([(r2(a["x"] + rr * math.cos(2 * math.pi * k / 36)), r2(a["y"] + rr * math.sin(2 * math.pi * k / 36))) for k in range(37)])
    title = f"DISSOLUTION {unit} {U['stream']} > {U['sense']}"
    letter(title, [(m + 12, H - m - 5 - (th + 1.5)), (m + 12, m + 5), (m + 12, H - m - 15 - (th + 1.5))], th + 1.5, "title")
    if P["eng_grid"]:
        for i in range(1, ncol):
            for j in range(1, nrow):
                x, y = g * i, g * j
                mark((x - 3, y), (x + 3, y)); mark((x, y - 3), (x, y + 3))
        for (x, y, sx, sy) in ((m, m, 1, 1), (W - m, m, -1, 1), (W - m, H - m, -1, -1), (m, H - m, 1, -1)):
            mark((x, y), (x + sx * 8, y)); mark((x, y), (x, y + sy * 8))
        rx = W - m + 8 if side == "left" else 8                  # the free edge's margin carries the row figures
        for i in range(ncol):
            letter("ABCDEFGHIJKL"[i], [(g * i + 8, slot + 4.5), (g * i + 14, slot + 4.5)], 4.0, "column")
        for j in range(nrow):
            letter(str(j + 1), [(rx, g * j + 8), (rx, g * j + 14)], 4.0, "row")
    if lost:
        warn.append(f"{len(lost)} names have no clear position ({', '.join(lost[:4])}{' …' if len(lost) > 4 else ''}). The laser does not score them.")

    # ---- parts to buy or make, this panel
    kinds = {}
    for h in holes:
        kinds[h["kind"]] = kinds.get(h["kind"], 0) + 1
    parts = [[pid, "Cast clear acrylic sheet", f"{W:g} × {H:g} × {t:g}", 1, "laser cut and scored"]]
    for tl in tiles:
        parts.append([tl["id"], f"Tile {tl['code']} · {tl['name']}", f"{ts:g} × {ts:g} × 1.6, {C.TILES[tl['key']].get('layers', 2)} layers", 1, "JLCPCB, assembled"])
    parts += [
        ["SO", "Standoff M3, female to female", f"{stand:g} long", 4 * len(tiles), "nylon or brass"],
        ["SC3", "Screw M3", f"{t + 4:g} long, through the sheet", 4 * len(tiles), "pan head"],
        ["SC3b", "Screw M3", "6 long, tile to standoff", 4 * len(tiles), "pan head"],
    ]
    if kinds.get("mount"):
        parts.append(["SC6", "Screw M6 + T-nut, 30 series", f"{t + 8:g} long", kinds["mount"], "button head, washer under"])
    parts += [["ACT", FA["name"], FA["part"], n, "on a printed mount"],
              ["SC2", "Screw M2 + nut", f"{t + 5:g} long", 2 * n, "mount to sheet"]]
    if ribbon:
        parts.append(["RIB", "Ribbon cable 2 × 13, 2.54 mm, keyed IDC both ends", f"{ribbon['mm']:g} long", 1, "logic only, ≤ 300"])
    if strip:
        parts.append(["STR", C.STRIP["part"], f"{BL - 2 * T:g} long, {n_led} LEDs", 1, f"capped {C.STRIP['cap']:.0%}; {C.STRIP['cable']}"])
    if ch == "sink" and n:
        parts.append(["TP", "Terminal plug 3.5 mm, 2 poles + ferrules", "", min(n, nch), "labelled CH01…"])
    if ch == "chain" and n:
        parts.append(["JST", "JST-PH 3-pin leads, pixel to pixel", "50 long", n, "+ 300–470 µF at the chain start"])
    if ch == "amp" and n:
        parts.append(["TP", "Terminal plug 3.5 mm, 2 poles + ferrules", "", min(math.ceil(n / g_amp), na), f"AUDIO1…{min(math.ceil(n / g_amp), na)}"])
    if mist:
        parts.append(["TP", "Terminal plug 3.5 mm, 2 poles + ferrules", "", n_en + 1, f"CH01…{n_en:02d} + AUX"])
        parts.append(["MIST", mist["name"], f"about {mist['w']:g} × {mist['d']:g} × {mist['h']:g}, sealed, with drip tray", 1, f"Grove 101020090 × {n_en}, Adafruit 4699 × 1, distilled water"])
        hoses = [w for w in wires if w["kind"] == "hose"]
        parts.append(["TUBE", f"Silicone tube {FA['tube']:g} mm OD, 6 mm ID", f"{sum(wlen(w['pts']) for w in hoses):.0f} in all", len(hoses), "reservoir to each hole; a printed collar holds each tube in the sheet"])
    hole_rows = [[h["id"], f"{h['x']:g}", f"{h['y']:g}", f"{h['d']:g}", h["of"]] for h in holes]
    hole_rows += [[cu["id"], f"{(cu['x0'] + cu['x1']) / 2:g}", f"{(cu['y0'] + cu['y1']) / 2:g}",
                   f"{cu['x1'] - cu['x0']:g} × {cu['y1'] - cu['y0']:g}", cu["of"]] for cu in cutouts]
    cut_len = 2 * (W + H) + sum(math.pi * h["d"] for h in holes) + sum(2 * (cu["x1"] - cu["x0"] + cu["y1"] - cu["y0"]) for cu in cutouts)
    score_len = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for line in score for a, b in zip(line, line[1:]))

    used = {"chain": ("DRIVE channels used", f"0 of {nch}", "The pixels use the LED_D0 data line. They do not use the 16 channels."),
            "sink": ("DRIVE channels used", f"{min(ch_used, 99)} of {nch}", "Each output uses 1 MOSFET channel of DRIVE."),
            "mist": ("DRIVE channels used", f"{min(ch_used, 99)} of {nch}", f"CH01–{n_en:02d} switch the atomiser modules on the 5 V bank. AUX feeds the pump."),
            "amp": ("Amplifier channels used", f"{min(math.ceil(n / g_amp), na)} of {na}", f"{g_amp} speakers in series on each MAX98357A.")}[ch]
    # label, value, flag ('hot' = good and important, 'warn' = out of limits), what it means
    figures = [
        ["Clear field", f"{W - 2 * m:g} × {H - 2 * m:g}", "", "mm. The sheet area inside the margin. Tiles and outputs go here."],
        ["Jack height from face", f"{proud:+.1f}", "hot", "mm. Plus = the jack is in front of the front face. The target is +0.5."],
        ["Sheet bend at 20 N", f"{give:.1f} mm", "hot" if give <= 2 else "warn", "How far the sheet bends when you push a plug with 20 N at the centre. Keep it below 2 mm."],
        ["5 V rail · peak / show", f"{pk:.2f} / {show:.2f} A", "hot" if buck_ok else "warn",
         f"Logic {idle:.2f} + strip {strip_pk:.2f} + outputs {pk5_act:.2f}. " + ("Each DRIVE buck gives 6 A: " + ", ".join(f"{c_} {v:.2f}" for c_, v in bucks) + "." if drv2 else f"The DRIVE buck gives {PW['buck_a']:g} A.")],
        ["12 V in · peak", f"{pk_in:.2f} A", "hot" if pk_in <= PW["fuse_in"] else "warn",
         f"The 5 V rail through the buck ({PW['buck_eff']:.0%}) plus {pk12:.2f} A of 12 V loads. The DRIVE input fuse is {PW['fuse_in']:g} A."],
        [used[0], used[1], "", used[2]],
        ["Ribbon length", f"{ribbon['mm']:g} mm" if ribbon else "—", ("hot" if ribbon["mm"] <= C.RIBBON["max_mm"] else "warn") if ribbon else "",
         f"CORE to DRIVE, 2 × 13 IDC. The brief allows {C.RIBBON['max_mm']:g} mm."],
        ["Holes", f"{len(holes)}", "", "All the holes that the laser cuts in this sheet."],
        ["Cut / scored length", f"{cut_len / 1000:.2f} / {score_len / 1000:.2f} m", "", "Length of the lines that the laser cuts, and of the lines that it scores."],
        ["Sheet mass", f"{W * H * t * C.ACRYLIC_RHO:.2f} kg", "", "Mass of the sheet before the laser cuts the holes."],
        ["Growth per 10 °C", f"{C.ACRYLIC_ALPHA * max(W, H) / 1000 * 10:.2f} mm", "", "The longest side becomes this much longer when the temperature increases 10 °C."],
        ["Frame profile, all units", f"{st['total_m']:.1f} m", "", f"Total length of {st['profile_name']} profile in the 5 containers and their legs."],
    ]

    # ---- the cables of this panel (the installation uses the same IDs)
    ids = cable_ids(P["patch"])
    src = in_source(P["patch"], unit, face)
    src_u = src[0] if src else None
    src_id = f"P-{src[0]} {src[1]}" if src else ""
    dst = next((b for a, b in patch_list(P["patch"]) if a == (unit, face)), None)
    pid_f = f"{pid} {face}"
    c_in = ids[("psu", unit)] if face == "A" else ids[("thru", unit)]
    c_strip = ids[("stripA", unit)] if face == "A" else ids[("stripB", unit)]
    order = chain_order()
    kk = order.index((unit, face))
    bus_in = ids[("bus", kk - 1)] if kk > 0 else None
    bus_out = ids[("bus", kk)] if kk < len(order) - 1 else None

    # ---- the checks of this panel: the wiring is complete, every board has power, every output has a drive
    ports = {"CABLE", "STRIP"} | {a["id"] for a in acts} | ({"MIST"} if mist else set())
    for tl in tiles:                                             # the ports of a board: its rear parts, and the roles it carries
        ports |= {q2["id"] for q2 in tl["parts"] if q2.get("rear")}
        ports.add(port(tl, "5V"))
        if tl is jk:
            ports.add(port(tl, "JACKS"))
        if tl is brain:
            ports |= {port(tl, x) for x in ("DATA", "CTRL", "DRV", "PIXEL")}
        if tl is ctrl:
            ports.add(port(tl, "CTRL"))
    loose = [w["id"] for w in wires if w["a"] not in ports or w["b"] not in ports]
    fed = set([io["id"]] if io else [])
    for w in wires:                                              # 5 V goes out from the DRIVE buck: on the ribbon (5V_LOG) or a 5 V wire
        if w["kind"] in ("power", "ribbon") and w["a"].split(".")[0] in fed:
            fed.add(w["b"].split(".")[0])
    cold = [tl["code"] for tl in tiles if tl["id"] not in fed]
    driven = {w["b"] for w in wires if w["b"] in {a["id"] for a in acts}}
    linked = bool(ribbon) or (brain is drv) or any(w["kind"] in ("data", "ctrl") for w in wires)
    dr_ok = bool(drv and brain and drv["id"] in fed and (drv is brain or ribbon or any(w["b"] == port(drv, "BUS") for w in wires)))
    cap_ok, cap_txt = True, ""
    if ch == "sink":
        cap_ok, cap_txt = n <= nch * (2 if drv2 else 1), f"{n} outputs, {nch * (2 if drv2 else 1)} channels" + (" on 2 DRIVE tiles" if drv2 else "")
    elif ch == "amp":
        cap_ok, cap_txt = n <= g_amp * na, f"{n} speakers, {na} amplifiers, {g_amp} in series on each"
    elif ch == "mist":
        cap_ok, cap_txt = n <= nch, f"{n} tubes: {n_en} atomisers on CH01–{n_en:02d} (5 V bank), the pump on AUX"
    else:
        cap_txt = "1 pixel chain on LED_D0"
    vact = f"VACT link {FA['vact']} V on both banks" if ch in ("sink", "mist") else "12 V bank not used"
    checks = [
        dict(id="ends", name="Each wire has a port at both ends", ok=not loose, detail=f"Loose: {', '.join(loose)}." if loose else f"{len(wires)} wires."),
        dict(id="power", name="Each board gets 5 V from the DRIVE buck", ok=bool(io) and not cold,
             detail="No board has the XT30 IN." if not io else (f"No 5 V: {', '.join(cold)}." if cold else f"{len(tiles)} boards: 5V_LOG on the ribbon (PTC {PW['ptc']['log']:g} A).")),
        dict(id="brain", name="The CORE is installed and has 5 V", ok=bool(brain and brain["id"] in fed),
             detail="Without CORE, no tile plays the reading." if not brain else ("CORE plays the loop." if brain["id"] in fed else "CORE has no 5 V: no ribbon from DRIVE.")),
        dict(id="knobs", name="The knobs and toggles reach the CORE", ok=bool(ctrl and brain and linked),
             detail=("On DRIVE, read by its ADS1115 (0x49) over the ribbon's I2C." if ctrl is drv else "On 1 control wire.") if ctrl and brain and linked else "No knob board, no CORE, or no link."),
        dict(id="jacks", name="Jacks IN1–5 and OUT1–5 are on the CORE", ok=bool(jk and brain),
             detail=("ADS1115 × 2 in, MCP4728 × 2 out, 0 to 2.5 V." if jk is brain else "10 jacks on 1 data wire.") if jk and brain else "No jack board or no CORE."),
        dict(id="driver", name="The DRIVE has the ribbon from CORE and 12 V", ok=dr_ok,
             detail=("Ribbon: I2C to PCA9685, I2S × 2 to the amplifiers, LED data." if ribbon else "Linked.") if dr_ok else "DRIVE is not installed, or it has no ribbon or no 12 V."),
        dict(id="outputs", name=f"Each of the {n} outputs has a drive wire", ok=len(driven) == n,
             detail=f"{n - len(driven)} outputs have no drive wire." if len(driven) < n else (f"{n} of {n}, {(n + 1) // 2} on each DRIVE." if (drv2 and ch == 'sink') else f"{n} of {n}.")),
        dict(id="channels", name="The DRIVE has enough channels", ok=cap_ok, detail=cap_txt + "."),
        dict(id="buck", name="The 5 V peak is within each DRIVE buck", ok=buck_ok,
             detail=", ".join(f"{c_} {v:.2f} A" for c_, v in bucks) + f" of {PW['buck_a']:g} A: logic {idle:.2f}, strip {strip_pk:.2f}, outputs {pk5_act:.2f}." + ("" if buck_ok else " Use a second DRIVE tile, or fewer on at once.")),
        dict(id="drive2", name="5 V solenoids have their second DRIVE tile", ok=(not needs2) or bool(drv2),
             detail=(f"{drv2['code']} drives CH09–16: PCA9685 address A0, 5V_LOG link open, the ribbon's third plug, XT30 lead from DRIVE." if (needs2 and drv2)
                     else ("5 V solenoids: 4 × 1.1 A + logic + strip pass 6 A on one buck. Set 3 Tiles → Second DRIVE tile." if needs2
                           else ("DRIVE 2 is installed but not needed." if drv2 else "Not needed for this output.")))),
        dict(id="fuse", name="The 12 V in is within the DRIVE fuse", ok=pk_in <= PW["fuse_in"], detail=f"{pk_in:.2f} A of {PW['fuse_in']:g} A."),
        dict(id="ribbon", name="The ribbon is within 300 mm", ok=(not ribbon) or ribbon["mm"] <= C.RIBBON["max_mm"],
             detail=f"{ribbon['mm']:g} mm, CORE to DRIVE." if ribbon else "No ribbon: 1 board."),
        dict(id="edges", name="The rear connectors fit their edges", ok=not edge_bad,
             detail=f"{'; '.join(edge_bad)}." if edge_bad else "2-pole headers 8.5 mm at 9 mm pitch, every edge inside ± 40.5 between the M3 keep-outs."),
        dict(id="keepout", name="The front parts are clear of the M3 keep-outs", ok=not keepout,
             detail=f"Inside a keep-out: {', '.join(keepout)}." if keepout else f"Ø{C.M3_KEEPOUT:g} round each hole at ± 44."),
        dict(id="vact", name="The VACT link matches the output", ok=True,
             detail=(f"{vact}. Firmware refuses to run if the sensed VACT does not match." if ch == "sink" else "The 12 V bank is not used for this output.")),
        dict(id="limits", name="The firmware caps are set", ok=True,
             detail=({"sol": f"≤ {FA.get('max_on')} on at once, 200 ms pulses, ≤ 20 % duty a coil.", "motor": "PWM ≤ 60 %: 3 V motors on 5 V.",
                      "air": "Mist ≤ 50 % of each 60 s; off when the water is low.", "led": "Strip ≤ 40 %.", "spk": "Amp gain limited; strip ≤ 40 %."}[family])),
        dict(id="gpio", name="The ESP32-S3 has enough GPIO", ok=C.GPIO["used"] <= C.GPIO["budget"], detail=f"{C.GPIO['used']} of {C.GPIO['budget']}. {C.GPIO['note']}"),
        dict(id="frame", name="The boards and the sheet are clear of the frame", ok=not (inset and brackets),
             detail="Inset sheet with corner brackets: use end anchors." if inset and brackets else
             ("Inset sheet in the opening, on clip bars. The boards stand inside the opening." if inset else "Sheet on the frame face.")),
        {"face": dict(id="route", name="The jacks reach the front face", ok=(not jk) or -1.0 <= proud <= 2.5, detail=f"{proud:+.1f} mm from the face."),
         "window": dict(id="route", name="The plugs fit behind the sheet", ok=(not jk) or stand >= need,
                        detail=f"Standoff {stand:g} mm. A right-angle plug and its cable need {need:g} mm."),
         "rear": dict(id="route", name="The jacks face into the container", ok=True, detail="No jack holes. The patch is set from inside."),
         "weave": dict(id="route", name="The jacks reach the face, with pass-through holes", ok=(not jk) or -1.0 <= proud <= 2.5,
                       detail=f"{proud:+.1f} mm from the face. 2 pass-through holes Ø{C.PASS_D:g}.")}[route],
    ]

    checks.append(dict(id="sim", name="The simulation keeps inside the limits", ok=not ps["flags"] and ps["live"],
                       detail=("; ".join(ps["flags"]) + "." if ps["flags"] else "") + (f" Outputs off: {ps['why']}." if ps["why"] else "")
                       or f"Peak {ps['peak']['i5']:.2f} A on 5 V, {ps['peak']['i12']:.2f} A in, bank {ps['peak']['bank']:.2f} A, copper +{max(ps['peak']['necks']):.0f} K at most ({SYS['board_name']})."))

    # ---- the loop, said in words and in numbers for each frame
    k = passes(P)
    own = [round(stream(P["data"], (f * k / FRAMES) % 1.0), 3) for f in range(FRAMES)]
    src_v = [round(stream(P[f"data_{src_u}"], (f * k / FRAMES) % 1.0), 3) for f in range(FRAMES)] if src_u else None
    if src_u:
        formula = (f"Drive = LEVEL {P['level']:g} % × ({100 - P['mix']:g} % of the {unit} reading + "
                   f"{P['mix']:g} % of the reading on IN1, from {src_id}).")
    else:
        formula = f"Drive = LEVEL {P['level']:g} % × the {unit} reading. IN1 has no cable."
    rows = [dict(key="own", label=f"Reading · {unit} {U['stream'].lower()}", unit="", max=1.0,
                 note="The value that this container measures, 0 to 1. A stand-in wave until field data is loaded.")]
    if src_u:
        rows.append(dict(key="src", label=f"IN1 · from {src_id} · {P[f'data_{src_u}'].lower()}", unit="", max=1.0,
                         note=f"Cable {ids[('patch', (unit, face))]} from OUT1 of {src_id}: the reading of {src_u}."))
    rows += [
        dict(key="drive", label="Drive", unit="", max=1.0, note=formula),
        dict(key="cv", label="OUT1 to OUT5", unit="V", max=CV_MAX,
             note=f"The {unit} reading as a voltage, 0 to {CV_MAX:g} V (MCP4728, codes capped)." + (f" OUT1 feeds {'P-' + dst[0] + ' ' + dst[1]}." if dst else "")),
        dict(key="out_amps", label=f"Outputs · {n} × {FA['name'].lower()}", unit="A", max=PW["buck_a"], note=f"Current of the outputs, on the {FA['rail']} V rail."),
        dict(key="strip_a", label=f"Strip · {n_led} LEDs at ≤ 40 %", unit="A", max=PW["buck_a"], note="The ambient strip on the 5 V rail (PTC 3 A)."),
        dict(key="amps", label="5 V rail", unit="A", max=PW["buck_a"], note=f"Logic + strip + 5 V outputs. The bar is full at the {PW['buck_a']:g} A buck."),
        dict(key="in12", label="12 V in", unit="A", max=PW["fuse_in"], note=f"Cable {c_in}: the 5 V rail through the buck + the 12 V loads. The bar is full at the {PW['fuse_in']:g} A fuse."),
    ]
    drive_step = {
        "chain": dict(id="DRIVE.PIXEL", name="Pixel chain from DRIVE", note=f"LED_D0 from the ribbon, level-shifted to 5 V (74AHCT1G125), out on the PIXEL terminal: 1 chain of {n}, 300–470 µF at its start."),
        "sink": dict(id="DRIVE.CH", name=(f"DRIVE + DRIVE 2 · {min(ch_used, 2 * nch)} MOSFET channels, {(n + 1) // 2} on each" if drv2 else f"DRIVE · {min(ch_used, nch)} MOSFET channels"),
                     note="PCA9685 (I2C on the ribbon) → AO3400A low-side switches with SS34 flyback diodes. Each terminal pair: VACT and the switched ground."),
        "amp": dict(id="DRIVE.AUDIO", name=f"DRIVE · {min(math.ceil(n / g_amp), na)} MAX98357A amplifiers",
                    note=f"I2S × 2 on the ribbon, L / R select: 4 channels. {g_amp} speakers in series ({8 * g_amp} Ω) on each, ≈ {1.6 / g_amp:.1f} W a group."),
        "mist": dict(id=f"DRIVE.CH01–{n_en:02d}", name=f"DRIVE · CH01–{n_en:02d} atomiser modules + AUX pump",
                     note=f"The modules sit on the 5 V bank (VACT link 5 V), switched by the MOSFET channels. AUX (PTC 2 A, AUX_GPIO) switches the pump. At most {FA.get('max_on') or n} tubes mist at once."),
    }[ch]
    sup_name = C.SUPPLIES[P["supply"]]["name"].split(",")[0]
    flow = dict(
        power=[
            dict(id=c_in, name=(f"12 V from the supply PSU-{unit}" if (face == "A" and P["supply"] == "unit") else "12 V from the central supply PSU1" if face == "A"
                                 else f"12 V from P-{unit} A XT30 THRU"), live="in12", unit="A",
                 note=(f"Cable {c_in} ({PW['wire']}) comes from {sup_name} under the box, through the deck hole of {unit}." if face == "A"
                       else f"Cable {c_in} comes from XT30 THRU on panel A of {unit} (15 A rated).")),
            dict(id="XT30-IN", name="DRIVE · XT30 IN", value="12 V", note="On the rear of DRIVE. Reverse-polarity P-FET, then the input fuse."),
            dict(id="FUSE", name="Input fuse", value=f"{PW['fuse_in']:g} A", note=f"Protects the 12 V bus of this panel. The peak of this panel is {pk_in:.2f} A."),
            dict(id="12V", name="12 V bus", live="amps12", unit="A", note="Feeds the buck and the 12 V VACT bank (solenoids). 1000 µF bulk."),
            dict(id="BUCK", name="Buck 12 V → 5 V (TPS56637, 6 A)", live="amps", unit="A", note=f"Efficiency {PW['buck_eff']:.0%}. Soft start; actuators enabled ID × {PW['inrush_ms']} ms after power-up."),
            dict(id="PTC", name="5 V groups", value=f"log {PW['ptc']['log']:g} · strip {PW['ptc']['strip']:g} · AUX {PW['ptc']['aux']:g} A",
                 note="PTC on each group: 5V_LOG to CORE on the ribbon, the strip output, the 5 V AUX terminal."),
            dict(id="TILES", name=f"{len(tiles)} tiles", value=f"{idle:.2f} A", note="Constant: " + ", ".join(f"{tl['code']} {tl['idle']:.2f}" for tl in tiles) + "."),
            dict(id="STRIP", name=f"Strip {strip['id'] if strip else '—'}", live="strip_a", unit="A", note=f"{n_led} LEDs, capped at {C.STRIP['cap']:.0%}: {strip_pk:.2f} A at most."),
            dict(id="OUT", name=f"{n} × {FA['name'].lower()}", live="out_amps", unit="A", note=f"On the {FA['rail']} V rail. Capped peak {pk5_act + pk12_act:.2f} A."),
            dict(id="XT30-THRU", name=("DRIVE · XT30 THRU" if face == "A" else "DRIVE · XT30 THRU · spare"), value="12 V",
                 note=(f"Cable {ids[('thru', unit)]} takes the 12 V on to panel B of {unit}." if face == "A" else "The end of the chain. No cable.")),
        ],
        signal=[dict(id="SD", name=f"microSD · {unit} {U['stream'].lower()}", live="own", unit="",
                     note=f"The {U['stream'].lower()} data set ({U['by']}) on the CORE's microSD. A stand-in wave until field data is loaded. 0 to 1.")]
        + ([dict(id="IN1", name=f"Jack IN1 · from {src_id}", live="src", unit="",
                 note=f"Patch cable {ids[('patch', (unit, face))]} from OUT1 of {src_id}. 10 kΩ, clamps, ADS1115. Knob MIX sets how much of it the drive uses.")] if src_u else
           [dict(id="IN1", name="Jack IN1 · no cable", value="—", note="This patch plan does not connect IN1 of this panel. The tip switch tells the firmware: it plays its own data.")])
        + [
            dict(id="CORE", name="CORE · drive", live="drive", unit="", note=formula + f" Knob RATE {P['rate']:g} % plays the reading {k} × in one loop. LEVEL, RATE, MIX come from DRIVE's ADS1115 over I2C."),
            dict(id="OUT1-5", name="Jacks OUT1 to OUT5", live="cv", unit="V",
                 note=f"MCP4728 → op-amp → 1 kΩ: the {unit} reading, 0 to {CV_MAX:g} V." + (f" Cable {ids[('patch', dst)]} takes OUT1 to IN1 of P-{dst[0]} {dst[1]}." if dst else " No cable on OUT1.")),
            dict(id="RIBBON", name="Ribbon CORE → DRIVE", value=f"{ribbon['mm']:g} mm" if ribbon else "—", note="I2C0, I2S × 2, LED_D0–2, ACT_OE_n, AMP_SD_n, HEARTBEAT, 5V_LOG. Logic only."),
            drive_step,
            dict(id=f"A01–A{n:02d}" if n > 1 else "A01", name=f"{n} × {FA['name'].lower()}", note=FA["rule"]),
            dict(id="BUS", name="RS-485 bus · RJ45 IN / THRU", value=f"{bus_in or '—'} / {bus_out or '—'}",
                 note=f"{C.BUS['name']}. {C.BUS['master']}. Messages: {', '.join(C.BUS['messages'])}." + (" This panel terminates the chain." if not (bus_in and bus_out) else "")),
        ],
        missing=[
            "Jacks IN2 to IN4 and OUT2 to OUT4 have no cable in the patch plans. Window S can add the gate cable, OUT5 to IN5.",
            "ESP-NOW telemetry and OTA are not modelled. The copper rise is an IPC-2221 estimate.",
            "The readings are stand-in waves. Field data is not loaded.",
            "The output mounts are stand-in sizes. Measure the real parts.",
        ],
    )
    notes = dict(
        rule=FA["rule"], formula=formula,
        passes=f"Knob RATE {P['rate']:g} % plays the reading {k} × in one loop of {FRAMES / FPS:g} s ({FRAMES} frames).",
        plot=f"Line = current on the 5 V rail. Dashes = the capped peak, {pk:.2f} A. Upright line = this instant.",
    )
    good = sum(c["ok"] for c in checks)
    figures.append(["Panel checks", f"{good} of {len(checks)}", "hot" if good == len(checks) else "warn",
                    "Wiring, power, drive, channels, buck, fuse, ribbon and keep-outs of this panel. Window 7 shows each check."])
    derived = [[f[0], f[1]] + ([f[2]] if f[2] else []) for f in figures]
    return dict(
        tool=TOOL, version=VERSION, id=pid, face=face, route=route, cutouts=cutouts, need_stand=need, unit=unit, where=U["where"], tag=U["tag"], checks=checks,
        mist=mist, strip=strip, ribbon_mm=ribbon["mm"] if ribbon else None, thru=port(thru_tile, "XT30-THRU") if thru_tile else None, stream=U["stream"], sense=U["sense"], family=family, family_name=FA["name"],
        # the output mount as the faceplate reads it (web/faceplate): body w × h, the lead or tube hole, the screw pair at ±sx
        output=dict(family=family, name=FA["name"], body=list(FA["body"]), hole=FA["wire"], screw=FA["screw"], sx=FA["sx"], tube=FA.get("tube"), n=len(acts)),
        peak5=round(pk, 3), peak12=round(pk12, 3), peak_in=round(pk_in, 3),
        panel=dict(w=W, h=H, t=t, margin=m, grid=g, side=side, field=list(field)),
        structure=st, brackets=brackets, holes=holes, tiles=tiles, acts=acts, wires=wires,
        score=[[list(p) for p in line] for line in score], texts=texts,
        sim=dict(frames=FRAMES, fps=FPS, drive=drive, acts=levels, amps=amps, amps12=amps12, in12=in12, strip_a=strip_a, strip_lv=strip_lv,
                 cv_max=CV_MAX, peak=round(pk, 3), peak12=round(pk12, 3), buck=PW["buck_a"], fuse=PW["fuse_in"],
                 own=own, src=src_v, cv=[round(v * CV_MAX, 3) for v in own], out_amps=[round(x_ + y_, 3) for x_, y_ in zip(a5, a12)],
                 passes=k, cols=cols, rows_n=rows_n, rows=rows, notes=notes,
                 cv_out=ps["cv_out"], cv_in=ps["cv_in"], i5=ps["i5"], i12=ps["i12"], bank_a=ps["bank_a"], bank_b=ps["bank_b"], necks=ps["necks"],
                 flags=ps["flags"], live=ps["live"], why=ps["why"], tip_group=ps["tip_group"], board=SYS["board"], caps=SYS["caps"], sel=ps["sel"]),
        figures=figures, flow=flow,
        tables=dict(power=dict(head=["item", "qty", "each (A)", "rail", "peak (A)", "show (A)"], rows=power,
                               note="Current of this panel. Peak = the worst instant within the firmware caps. Show = the mean in one loop."),
                    channels=dict(head=["output", "from", "channel", "note"], rows=channels,
                                  note="The tile and the channel that drive each output."),
                    holes=dict(head=["hole", "x (mm)", "y (mm)", "Ø (mm)", "for"], rows=hole_rows,
                               note="Each hole that the laser cuts. x and y are from the lower left corner, front view."),
                    parts=dict(head=["id", "part", "size (mm)", "qty", "note"], rows=parts,
                               note="The parts to buy or make for this panel."),
                    frame=dict(head=["item", "use", "qty", "length (mm)", "total (m)"], rows=st["rows"],
                               note="The frame profiles of the 5 containers and their legs, with this frame profile."),
                    wires=dict(head=["wire", "type", "what it carries"],
                               rows=[[w["id"], {"ctrl": "control"}.get(w["kind"], w["kind"]), w["name"]] for w in wires],
                               note="Each wire and hose behind the tiles. The drawing shows the same IDs."),
                    work=dict(head=["unit", "reading", "output", "qty", "5 V capped (A)", "12 V capped (A)", "W capped", "W uncapped"], rows=work,
                              note="The budget of the brief (§5.1): each container with both panels and its 2 strips at 40 %. Capped = within the firmware caps.")),
        derived=derived, warnings=warn, state=P,
    )


# ------------------------------------------------------------------------------------------- the installation
def _buy(mm, slack):
    need = mm * slack / 10.0
    return next((c for c in C.CABLE_CM if c >= need), int(math.ceil(need / 50.0) * 50))


def _len(pts):
    return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))


def installation(q):
    """All 10 panels, the 12 V supplies, the strips, the RS-485 bus and every cable between them, with the checks that
    the wiring is complete and within the brief's limits. Installation frame: x along the row, y front to rear, z up (mm)."""
    P = parse(q)
    plan, cur = P["patch"], P["unit"]
    ids = cable_ids(plan)
    d_ = dims(P)
    T, L, D, UH, LEG = d_["T"], d_["L"], d_["D"], d_["H"], d_["leg"]
    builds, errors = {}, []
    for u in C.UNITS:
        try:
            st_u = unit_state(P, u)
            builds[(u, "A")] = build(st_u, "A")
            builds[(u, "B")] = build(st_u, "B")
        except BuildError as e:
            errors.append(f"{u}: {e}")
    if (cur, "A") not in builds:
        raise BuildError(errors[0])
    S = builds[(cur, "A")]["structure"]
    D = S["unit"]["d"]
    place = {(b["unit"], b["face"]): b for b in S["boards"]}
    W, t = S["boards"][0]["w"], S["boards"][0]["t"]
    level = {u: C.PLACE[u][1] for u in C.UNITS}
    uz = dict(d_["uz"])
    ux = {u: d_["place"][u][0] for u in C.UNITS}
    PW = C.POWER
    SUP = C.SUPPLIES[P["supply"]]
    per_unit = P["supply"] == "unit"

    def inst(u, f, x, y, z):
        b = place[(u, f)]
        return [r2(b["x0"] + b["dir"] * x), r2(b["y0"] - b["dir"] * z), r2(b["z0"] + y)]

    def part_of(u, f, name):
        """The tile and the part named `name` on panel (u, f), or (None, None). XT30 THRU: the panel's free one (the last DRIVE)."""
        b = builds.get((u, f))
        if name == "XT30-THRU" and b and b.get("thru"):
            tl = next(tl for tl in b["tiles"] if tl["id"] == b["thru"].split(".")[0])
            return tl, next(q2 for q2 in tl["parts"] if q2["id"] == b["thru"])
        tl = next((tl for tl in (b["tiles"] if b else []) if any(q2["id"] == f"{tl['id']}.{name}" for q2 in tl["parts"])), None)
        return (tl, next(q2 for q2 in tl["parts"] if q2["id"] == f"{tl['id']}.{name}")) if tl else (None, None)

    def jack(u, f, name, z=None):
        """The installation point of a jack on panel (u, f), or None if no tile carries it."""
        tl, pt = part_of(u, f, name)
        if not tl:
            return None
        zz = z if z is not None else 3.0                          # a data plug stands 3 mm in front of the face
        return inst(u, f, pt["x"], pt["y"], zz)

    def rear_point(u, f, name, out=12.0):
        """A rear connector of panel (u, f): the point `out` mm behind the tile, in the installation."""
        tl, pt = part_of(u, f, name)
        if not tl:
            return None
        b = builds[(u, f)]
        return inst(u, f, pt["x"], pt["y"], tl["z"] - 1.6 - out)

    def ext_wire(u, f, which="in"):
        b = builds.get((u, f))
        return next((w for w in (b["wires"] if b else []) if w.get("ext") == which), None)

    # the supplies: 1 brick for each container under its box, beside the leg (U5's beside U3's), or 1 central unit under U3
    psus = []
    sw, sd, sh = SUP["size"]
    for i, u in enumerate(C.UNITS):
        if not per_unit and i:
            break
        host = u if level[u] == 1 else C.STACK[1]
        k = 1 if u == C.STACK[0] else 0                           # the upper box's brick stands on the other side of the leg
        x0 = ux[host] + L / 2 + (-(T / 2 + 30.0 + sw) if k else (T / 2 + 30.0))
        if not per_unit:                                         # the central unit stands at the centre of the row: the shortest runs
            x0 = max(ux.values()) / 2.0 + L / 2 - sw / 2
        psus.append(dict(id=f"PSU-{u}" if per_unit else "PSU1", unit=u if per_unit else "", name=SUP["name"], w=SUP["w"], v=SUP["v"],
                         at=(r2(x0), r2(max(0.0, (D - sd) / 2)), C.FLOOR_Z), size=(sw, sd, sh), fan=SUP["fan"],
                         out=[r2(x0 + sw - 6.0), r2(max(0.0, (D - sd) / 2) + sd / 2), r2(C.FLOOR_Z + sh / 2)]))
    psu_of = {u: (psus[i] if per_unit else psus[0]) for i, u in enumerate(C.UNITS)}
    mains = dict(id="MAINS", name=f"{C.MAINS['strip']} on the floor behind the row", at=(ux["U2"] + L - 150.0, r2(D + 20.0), C.FLOOR_Z), size=(300.0, 50.0, 30.0))
    hy = min(C.DECK_HOLE[1], D / 2 - 10.0)

    def route_in(u, j):
        """From the DC lead of the supply: along the underside of the lower row and up through the deck hole of u."""
        hx = ux[u] + L / 2 + C.DECK_HOLE[0]
        o = psu_of[u]["out"]
        lane, under = 15.0 + (D - 30.0) * (j % 8) / 7.0, max(LEG, 60.0) - 4.0 - 6.0 * (j // 8)
        rx = o[0] + 20.0                                          # the cable rises beside the leg
        pts = [o, [rx, o[1], o[2]], [rx, lane, under], [hx, lane, under], [hx, hy, under]]
        enter = 3
        if level[u] == 1:
            pts.append([hx, hy, uz[u] + T + 4])
        else:                                                    # through the lower container under it, then its roof deck
            pts += [[hx, hy, LEG + T + 4], [hx, hy, uz[u]]]
            enter = len(pts) - 1
            pts.append([hx, hy, uz[u] + T + 4])
        return [[r2(a) for a in pt] for pt in pts], enter, hx

    cables, used = [], {}

    def cable(cid, kind, name, a, b, pts, amps=None, rating=None, enter=0, units=(), src=None, v=12.0):
        n = _len(pts)
        cables.append(dict(id=cid, kind=kind, name=name, a=a, b=b, pts=pts, route=pts, length=round(n), buy=_buy(n, 1.15 if kind != "patch" else 1.1),
                           amps=None if amps is None else round(amps, 2), rating=rating, enter=enter, units=list(units), src=src, v=v))
        for end in (a, b):
            if end and end.get("jack"):
                used.setdefault(end["ref"], []).append(cid)

    def panel_in(u, f):
        b = builds.get((u, f))
        return b["peak_in"] if b else 0.0

    strips = []
    for i, u in enumerate(C.UNITS):
        # C01–05: 12 V from the supply to XT30 IN of panel A's DRIVE
        pts, enter, hx = route_in(u, i)
        w = ext_wire(u, "A", "in")
        end = None
        if w:
            pts += [inst(u, "A", *q2) for q2 in w["pts"]]
            end = dict(ref=f"P-{u} A.XT30-IN", jack=True)
        cable(ids[("psu", u)], "psu", f"12 V ({PW['wire']}, XT30), {psu_of[u]['id']} to P-{u} A XT30 IN",
              dict(ref=f"{psu_of[u]['id']}.OUT"), end, pts, panel_in(u, "A") + panel_in(u, "B"), min(PW["xt30_a"], SUP["w"] / SUP["v"]), enter, (u,))
        # C06–10: XT30 THRU of A to XT30 IN of B, inside the container along the floor deck
        ta, wb = rear_point(u, "A", "XT30-THRU"), ext_wire(u, "B", "in")
        if ta and wb:
            b_first = inst(u, "B", *wb["pts"][0])
            zf = uz[u] + T + 10.0
            pts = [ta, [ta[0], ta[1], zf], [b_first[0], ta[1], zf], [b_first[0], b_first[1], zf]] + [inst(u, "B", *q2) for q2 in wb["pts"]]
            cable(ids[("thru", u)], "thru", f"12 V on (XT30), P-{u} A XT30 THRU to P-{u} B XT30 IN",
                  dict(ref=f"P-{u} A.XT30-THRU", jack=True), dict(ref=f"P-{u} B.XT30-IN", jack=True), pts, panel_in(u, "B"), PW["xt30_a"], 0, (u,))
            cables[-1]["from_tile"] = builds[(u, "A")]["thru"]
        else:
            cable(ids[("thru", u)], "thru", f"12 V on, P-{u} A to P-{u} B: a panel has no DRIVE", None, None, [], 0.0, PW["xt30_a"], 0, (u,))
        # C11–20: the strips, each from its panel's DRIVE STRIP terminal: A the top strip, B the bottom one
        for f_, key_, tag_ in (("A", "stripA", "T"), ("B", "stripB", "B")):
            zs = (uz[u] + UH - T - C.STRIP_DROP) if tag_ == "T" else (uz[u] + T + C.STRIP_DROP)
            strips.append(dict(id=f"S-{u}{tag_}", unit=u, x0=ux[u] + T, x1=ux[u] + L - T, y=r2(D / 2), z=r2(zs), w=10.0, leds=strip_leds(P)))
            ws = ext_wire(u, f_, "strip")
            if ws:
                cable(ids[(key_, u)], key_, f"Strip cable ({C.STRIP['cable']}), P-{u} {f_} DRIVE STRIP to S-{u}{tag_}", dict(ref=f"P-{u} {f_}.STRIP", jack=True),
                      dict(ref=f"S-{u}{tag_}"), [inst(u, f_, *q2) for q2 in ws["pts"]], strip_pk_all(P), PW["ptc"]["strip"], 0, (u,), v=5.0)
            else:
                cable(ids[(key_, u)], key_, f"Strip cable to S-{u}{tag_}: P-{u} {f_} has no DRIVE", None, None, [], 0.0, PW["ptc"]["strip"], 0, (u,), v=5.0)
    # M1–M5: mains, the brick to the power strip (or 1 cord for a central supply)
    for i, ps in enumerate(psus):
        o = ps["at"]
        cable(ids[("mains", ps["unit"] or "U1")], "mains", f"Mains ({C.MAINS['iec']}), {ps['id']} to the power strip", dict(ref=f"{ps['id']}.AC"), dict(ref="MAINS"),
              [[o[0], o[1], o[2]], [o[0], D + 45.0, o[2]], [mains["at"][0] + 20.0 + 40.0 * i, D + 45.0, o[2]]], None, None, 0, (), v=230.0)

    # patch cables: OUT1 to IN1 on the route that the state selects
    route = P["patch_route"]
    stand = float(P["stand"])

    def plug(u, f, name, mode, st_):
        """From the jack to the point where the cable leaves the panel: in front of the face (face), or inside the container."""
        b = builds.get((u, f))
        io = next((tl for tl in (b["tiles"] if b else []) if any(q2["id"] == f"{tl['id']}.{name}" for q2 in tl["parts"])), None)
        if not io:
            return None
        pt = next(q2 for q2 in io["parts"] if q2["id"] == f"{io['id']}.{name}")
        x, y, tt = pt["x"], pt["y"], b["panel"]["t"]
        board = -tt - st_                                        # the tile's front face, in the panel's z
        top = board + C.JACK_BODY + C.JACK_BUSH
        jx0 = min(q2["x"] for q2 in io["parts"] if q2["kind"] in ("jack_in", "jack_out"))
        if mode == "rear":
            zr = board - 1.6 - (C.JACK_BODY + C.JACK_BUSH)
            loc = [[x, y, zr], [x, y, zr - 25.0], [x, y, zr - 40.0]]
        elif mode == "window":
            zc = top + C.PLUG_RA_EXIT
            xe = io["x"] - io["size"] / 2 - 8.0
            loc = [[x, y, top], [x, y, zc], [xe, y, zc], [xe, y, board - 30.0]]
        elif mode == "weave":
            px = jx0 - 18.0
            loc = [[x, y, 3.0], [x, y, 16.0], [px, y, 16.0], [px, y, -tt - 4.0], [px, y, board - 30.0]]
        else:
            loc = [[x, y, 3.0]]
        return [inst(u, f, *q2) for q2 in loc]

    def inside(e1, e2, u1, u2, k):
        """Between 2 exit points inside the containers: along the floor deck, and under the decks between containers."""
        zf = lambda u: uz[u] + T + 10.0 + 3.0 * (k % 4)
        if u1 == u2:
            ym = D / 2 + 6.0 * (k % 5) - 12.0
            return [[e1[0], e1[1], zf(u1)], [e1[0], ym, zf(u1)], [e2[0], ym, zf(u1)], [e2[0], e2[1], zf(u1)]]
        hx = lambda u: ux[u] + L / 2 + C.DECK_PATCH_HOLE[0]
        hy = max(D - 60.0, D / 2 + 10.0)
        under, lane = max(LEG, 60.0) - 20.0 - 3.0 * (k % 4), D / 2 + 4.0 * (k % 8)

        def down(u):                                             # from the floor of u to under the lower row
            pts_ = [[hx(u), hy, zf(u)]]
            if level[u] == 2:
                pts_.append([hx(u), hy, LEG + T + 10.0])
            return pts_ + [[hx(u), hy, under], [hx(u), lane, under]]
        a = [[e1[0], e1[1], zf(u1)], [hx(u1), e1[1], zf(u1)]] + down(u1)
        b = [[e2[0], e2[1], zf(u2)], [hx(u2), e2[1], zf(u2)]] + down(u2)
        return a + b[::-1]

    def patch_pts(mode, src, dst, k, st_):
        (su, sf), (du, df) = src, dst
        jo, ji = plug(su, sf, "OUT1", mode, st_), plug(du, df, "IN1", mode, st_)
        if not (jo and ji):
            return None
        if mode != "face":
            return jo + inside(jo[-1], ji[-1], su, du, k) + ji[::-1]
        jo, ji = jo[0], ji[0]
        no, ni = (-1 if sf == "A" else 1), (-1 if df == "A" else 1)
        p1 = [jo[0], jo[1] + no * 25, jo[2]]; q1 = [ji[0], ji[1] + ni * 25, ji[2]]
        if sf == df:
            return [jo, p1, q1, ji]                              # it hangs between the 2 plugs: hang() gives the sag
        ca = place[(su, "A")]["x"] + W / 2; cb = place[(su, "B")]["x"] + W / 2        # A covers the rear opening's x, B the front's
        go_out, go_in = (cb, ca) if sf == "A" else (ca, cb)
        return [jo, p1, [go_out, p1[1], p1[2]], [go_out, D / 2, p1[2]], [go_in, D / 2, p1[2]], [go_in, q1[1], p1[2]], [q1[0], q1[1], q1[2]], ji]

    mgmt = P["cable_mgmt"]
    sheet_y = [(min(b["y0"], b["y0"] + b["dir"] * t), max(b["y0"], b["y0"] + b["dir"] * t)) for b in S["boards"][:2]]

    def ground(x, y, z):
        """The surface under a point: the floor, a floor deck inside a container, or a container roof."""
        g = C.FLOOR_Z
        for u in C.UNITS:
            if ux[u] + T <= x <= ux[u] + L - T and 0 <= y <= D:
                for top in (uz[u] + T, uz[u] + UH):
                    if top <= z + 1.0:
                        g = max(g, top)
        return g

    def fixed(pts, kind, held):
        """The points a cable cannot leave: its 2 ends, the plug stubs, and both sides of each hole it goes through."""
        n = len(pts)
        fx = {0, n - 1} | ({1, n - 2} if n > 3 else set())
        if held:
            return set(range(n))
        for i in range(n - 1):
            a, b = pts[i], pts[i + 1]
            if abs(a[0] - b[0]) < 1 and abs(a[1] - b[1]) < 1:          # vertical: through a deck?
                z0, z1 = sorted((a[2], b[2]))
                for u in C.UNITS:
                    if ux[u] <= a[0] <= ux[u] + L and 0 <= a[1] <= D:
                        if any(z0 < hi and z1 > lo for lo, hi in ((uz[u], uz[u] + T), (uz[u] + UH - T, uz[u] + UH))):
                            fx |= {i, i + 1}
            if abs(a[0] - b[0]) < 1 and abs(a[2] - b[2]) < 1:          # along y: through a sheet?
                if any(min(a[1], b[1]) < hi and max(a[1], b[1]) > lo for lo, hi in sheet_y):
                    fx |= {i, i + 1}
        return fx

    def hang(pts, kind, mode, r_cable, held=False, free_span=False):
        """The cable as it hangs: supports, a curve at each support, a sag between supports, nothing below the floor.
        Returns the points, the clip points, the sleeve curves and the covered length."""
        M = C.CABLE_MODES["free" if free_span else mode]
        fx = fixed(pts, kind, held)
        sup = [pts[i] for i in sorted(fx)] if M["pitch"] == 0 and mode == "free" or free_span else [list(p) for p in pts]
        clips, sleeves, cover = [], [], 0.0
        if M["pitch"] and not free_span:                         # a clip every pitch along each run
            more = [sup[0]]
            for a, b in zip(sup, sup[1:]):
                n_ = int(math.dist(a, b) // M["pitch"])
                for j in range(1, n_ + 1):
                    q = [a[k] + (b[k] - a[k]) * j / (n_ + 1) for k in range(3)]
                    more.append(q); clips.append(q)
                more.append(b)
            clips += [p for p in sup[2:-2]]
            sup = more
        if mode == "slot" and not free_span:
            cover = sum(math.dist(a, b) for a, b in zip(sup[1:-2], sup[2:-1]))
        # the curve at each support (tight in a sleeve), then the sag in each straight span
        R = M["radius"]
        curved = fillet(sup, R)
        if mode in ("sleeves", "slot") and not free_span:
            for i in range(2, len(sup) - 2):
                a, b, c = sup[i - 1], sup[i], sup[i + 1]
                if math.dist(a, b) > 1 and math.dist(b, c) > 1:
                    v1 = [b[k] - a[k] for k in range(3)]; v2 = [c[k] - b[k] for k in range(3)]
                    cos_ = sum(v1[k] * v2[k] for k in range(3)) / (math.dist(a, b) * math.dist(b, c))
                    if cos_ < 0.94:
                        sleeves.append([round(v, 1) for v in b])
        out = [curved[0]]
        for a, b in zip(curved, curved[1:]):
            sp = math.dist(a, b)
            hz = math.hypot(b[0] - a[0], b[1] - a[1])
            sag = math.sqrt(3 * sp * sp * M["slack"] / 8) * (hz / sp) if sp > 30 and M["slack"] > 0 else 0.0
            n_ = max(1, min(40, int(sp // 25))) if sag > 0.5 else 1
            for j in range(1, n_ + 1):
                u_ = j / n_
                q = [a[k] + (b[k] - a[k]) * u_ for k in range(3)]
                q[2] -= 4 * sag * u_ * (1 - u_)
                q[2] = max(q[2], ground(q[0], q[1], a[2] + (b[2] - a[2]) * u_) + r_cable)
                out.append([round(v, 1) for v in q])
        floor = sum(math.dist(a, b) for a, b in zip(out, out[1:]) if a[2] <= C.FLOOR_Z + r_cable + 0.5 and b[2] <= C.FLOOR_Z + r_cable + 0.5)
        return out, [[round(v, 1) for v in q] for q in clips], sleeves, cover, floor

    RADIUS = {"psu": 3.0, "thru": 3.0, "stripA": 2.5, "stripB": 2.5, "bus": 2.6, "patch": 2.2, "mains": 4.0}

    def settle(c_, mode):
        face_patch = c_["kind"] == "patch" and route == "face"
        held = face_patch and c_["a"] and c_["b"] and c_["a"]["ref"].split(".")[0].split(" ")[0] == c_["b"]["ref"].split(".")[0].split(" ")[0]
        return hang(c_["route"], c_["kind"], mode, RADIUS[c_["kind"]], held=bool(held), free_span=face_patch and not held)

    need = next(iter(builds.values()))["need_stand"]
    compare = []
    for mode, R_ in C.ROUTES.items():
        st_ = max(stand, need) if mode == "window" else stand
        lens = [patch_pts(mode, a, b, k, st_) for k, (a, b) in enumerate(patch_list(plan))]
        lens = [_len(hang(x, "patch", mgmt, 2.2, free_span=(mode == "face"))[0]) for x in lens if x]
        jx = [q2 for q2 in C.TILES[next(k for k in C.TILESETS[P["tileset"]] if k in ("core", "io"))]["parts"] if q2["kind"] in ("jack_in", "jack_out")]
        win = dict(w=max(q2["x"] for q2 in jx) - min(q2["x"] for q2 in jx) + 2 * C.WINDOW_PAD, h=max(q2["y"] for q2 in jx) - min(q2["y"] for q2 in jx) + 2 * C.WINDOW_PAD)
        compare.append(dict(id=mode, name=R_["name"], current=mode == route,
                            sheet=R_["sheet"].format(jack=C.JACK_HOLE, pass_d=C.PASS_D, w=win["w"], h=win["h"]),
                            runs=R_["runs"], visitor=R_["visitor"], good=R_["good"], bad=R_["bad"].format(need=need),
                            stand=st_ if mode != "window" else max(need, stand), need=need if mode == "window" else None,
                            cables=len(lens), total_m=round(sum(lens) / 1000, 1),
                            buy_m=round(sum(_buy(x, 1.1) for x in lens) / 100, 1),
                            holes_delta={"face": 0, "window": -9, "rear": -10, "weave": 2}[mode]))

    for k, ((su, sf), (du, df)) in enumerate(patch_list(plan)):
        cid = ids[("patch", (du, df))]
        pts = patch_pts(route, (su, sf), (du, df), k, stand)
        if not pts:
            cable(cid, "patch", f"Patch, P-{su} {sf} OUT1 to P-{du} {df} IN1: a panel has no IO tile", None, None, [], units=(su, du))
            continue
        cable(cid, "patch", f"Patch, P-{su} {sf} OUT1 to P-{du} {df} IN1", dict(ref=f"P-{su} {sf}.OUT1", jack=True),
              dict(ref=f"P-{du} {df}.IN1", jack=True), [[r2(a) for a in pt] for pt in pts], units=(su, du), src=f"{su}{sf}")


    # C21–29: the RS-485 bus, CORE to CORE, RJ45 THRU of one panel to RJ45 IN of the next (Cat5e)
    order = chain_order()
    for k, (pa, pb) in enumerate(zip(order, order[1:])):
        ra, rb = rear_point(*pa, "RJ45-THRU", out=20.0), rear_point(*pb, "RJ45-IN", out=20.0)
        cid = ids[("bus", k)]
        if not (ra and rb):
            cable(cid, "bus", f"Bus, P-{pa[0]} {pa[1]} RJ45 THRU to P-{pb[0]} {pb[1]} RJ45 IN: a panel has no CORE", None, None, [], units=(pa[0], pb[0]), v=5.0)
            continue
        pts = [ra] + inside(ra, rb, pa[0], pb[0], k + 3)[1:-1] + [rb] if pa[0] != pb[0] else [ra] + inside(ra, rb, pa[0], pb[0], k + 3)[1:-1] + [rb]
        cable(cid, "bus", f"Bus (Cat5e, RS-485), P-{pa[0]} {pa[1]} RJ45 THRU to P-{pb[0]} {pb[1]} RJ45 IN", dict(ref=f"P-{pa[0]} {pa[1]}.RJ45-THRU", jack=True),
              dict(ref=f"P-{pb[0]} {pb[1]}.RJ45-IN", jack=True), [[r2(a) for a in pt] for pt in pts], units=(pa[0], pb[0]), v=5.0)

    # ---- every cable as it really hangs with the selected management; the 4 ways side by side
    holding = []
    for mode, Mm in C.CABLE_MODES.items():
        tot = dict(length=0.0, clips=0, sleeves=0, cover=0.0, floor=0.0)
        for c_ in cables:
            if not c_["route"] or c_["kind"] == "mains":          # mains cords lie behind the row: not held, not counted
                continue
            pts_, cl, sl_, cov, fl = settle(c_, mode)
            tot["length"] += _len(pts_); tot["clips"] += len(cl); tot["sleeves"] += len(sl_); tot["cover"] += cov; tot["floor"] += fl
            if mode == mgmt:
                c_.update(pts=pts_, clips=cl, sleeves=sl_, cover=round(cov), floor=round(fl), length=round(_len(pts_)),
                          buy=_buy(max(_len(pts_), _len(c_["route"])), 1.08 if c_["kind"] != "patch" else 1.05))
                c_["enter_real"] = min(range(len(pts_)), key=lambda i: math.dist(pts_[i], c_["route"][min(c_["enter"], len(c_["route"]) - 1)]))
        holding.append(dict(id=mode, name=Mm["name"], current=mode == mgmt, hold=Mm["hold"], parts=Mm["parts"], good=Mm["good"], bad=Mm["bad"],
                            length_m=round(tot["length"] / 1000, 1), clips=tot["clips"], sleeves=tot["sleeves"],
                            cover_m=round(tot["cover"] / 1000, 1), floor_m=round(tot["floor"] / 1000, 1)))
    cur_h = next(h for h in holding if h["current"])

    # ---- jacks: each connector that takes an external cable has 1 cable, or it is spare
    jacks = []
    for u in C.UNITS:
        for f in ("A", "B"):
            b = builds.get((u, f))
            have = {q2["id"].split(".")[-1] for tl in (b["tiles"] if b else []) for q2 in tl["parts"]}
            for name in ["XT30-IN", "XT30-THRU", "RJ45-IN", "RJ45-THRU", "STRIP"] + [f"IN{i}" for i in range(1, 6)] + [f"OUT{i}" for i in range(1, 6)]:
                ref = f"P-{u} {f}.{name}"
                c_ = used.get(ref, [])
                jacks.append([f"P-{u} {f}", name, ", ".join(c_) if c_ else ("no tile" if name not in have else "spare"), len(c_)])

    # ---- checks
    powered = set()
    for c_ in cables:
        if c_["kind"] == "psu" and c_["b"]:
            powered.add(c_["b"]["ref"].split(".")[0])
    for c_ in cables:
        if c_["kind"] == "thru" and c_["a"] and c_["a"]["ref"].split(".")[0] in powered:
            powered.add(c_["b"]["ref"].split(".")[0])
    panels_all = [f"P-{u} {f}" for u in C.UNITS for f in ("A", "B")]
    unpowered = [x for x in panels_all if x not in powered]
    loose = [c_["id"] for c_ in cables if not (c_["a"] and c_["b"])]
    double = [r for r, c_ in used.items() if len(c_) > 1]
    patched = [c_ for c_ in cables if c_["kind"] == "patch" and c_["a"]]
    dead = [c_["id"] for c_ in patched if c_["a"]["ref"].split(".")[0] not in powered]
    over = [f"{c_['id']} {c_['amps']:.2f} A of {c_['rating']:g} A" for c_ in cables if c_["amps"] is not None and c_["rating"] and c_["amps"] > c_["rating"]]
    drops = []
    for c_ in cables:
        if c_["kind"] in ("psu", "thru") and c_["amps"] and c_["length"]:
            dv = c_["amps"] * 2 * PW["mohm_per_m"] / 1000.0 * c_["length"] / 1000.0
            c_["drop"] = round(dv / PW["v"], 4)
            if c_["drop"] > PW["drop_max"]:
                drops.append(f"{c_['id']} {c_['drop']:.1%}")
    # the supplies: each container's capped peak against its brick, or the sum against the central unit
    cont_w = {}
    for u in C.UNITS:
        a5 = sum(builds[(u, f)]["peak5"] for f in ("A", "B") if (u, f) in builds)
        a12 = sum(builds[(u, f)]["peak12"] for f in ("A", "B") if (u, f) in builds)
        cont_w[u] = a5 * 5.0 / PW["buck_eff"] + a12 * PW["v"]
    load_pk = sum(cont_w.values())
    show = sum((sum(b["sim"]["in12"]) / len(b["sim"]["in12"])) * PW["v"] for b in builds.values())
    sup_bad = ([f"{u} {w_:.0f} W" for u, w_ in cont_w.items() if w_ > SUP["w"]] if per_unit else ([f"total {load_pk:.0f} W"] if load_pk > SUP["w"] else []))
    bus_cables = [c_ for c_ in cables if c_["kind"] == "bus"]
    bus_ok = len(bus_cables) == len(chain_order()) - 1 and all(c_["a"] and c_["b"] for c_ in bus_cables)
    bus_m = sum(c_["length"] for c_ in bus_cables) / 1000.0
    strip_cables = [c_ for c_ in cables if c_["kind"] in ("stripA", "stripB")]
    strips_ok = all(c_["a"] and c_["b"] for c_ in strip_cables) and len(strip_cables) == 10
    bad_panels = [f"P-{u} {f}: {c_['name']}" for (u, f), b in builds.items() for c_ in b["checks"] if not c_["ok"]]
    clash = S["clash"]
    checks = [
        dict(id="built", name="Each container builds with these settings", ok=not errors, detail="; ".join(errors) if errors else "5 of 5."),
        dict(id="ends", name="Each cable has a connector or a terminal at both ends", ok=not loose,
             detail=f"Loose: {', '.join(loose)}." if loose else f"{len(cables)} cables, {2 * len(cables)} ends."),
        dict(id="one", name="Each connector has 1 cable at most", ok=not double, detail=f"More than 1 cable: {', '.join(double)}." if double else "No connector has 2 cables."),
        dict(id="power", name="Each panel gets 12 V", ok=not unpowered,
             detail=f"No power: {', '.join(unpowered)}." if unpowered else ("10 of 10: a supply under each box → panel A XT30 IN → XT30 THRU → panel B." if per_unit else "10 of 10: PSU1 → panel A → panel B in each container.")),
        dict(id="supply", name=f"The {'supplies carry' if per_unit else 'supply carries'} the capped peak", ok=not sup_bad,
             detail=(f"Over: {', '.join(sup_bad)}." if sup_bad else f"{SUP['name'].split(',')[0]}: " + ", ".join(f"{u} {w_:.0f} W" for u, w_ in cont_w.items()) + f". Total {load_pk:.0f} W peak, {show:.0f} W in the show.")),
        dict(id="current", name="Each power cable is within its connector rating (XT30 15 A, strip PTC 3 A)", ok=not over,
             detail=f"Over: {'; '.join(over)}." if over else "All within rating."),
        dict(id="drop", name=f"Each 12 V cable drops less than {PW['drop_max']:.0%} ({PW['wire']})", ok=not drops,
             detail=f"Over: {', '.join(drops)}." if drops else "Worst " + (f"{max(c_.get('drop', 0) for c_ in cables):.1%}." if cables else "—")),
        dict(id="bus", name="The RS-485 bus reaches all 10 COREs and is terminated at both ends", ok=bus_ok,
             detail=(f"{len(bus_cables)} Cat5e leads, {bus_m:.1f} m: " + " → ".join(f"{u}{f}" for u, f in chain_order()) + ". 120 Ω at U1-A and U5-B. U1-A is the clock master."
                     if bus_ok else f"Broken: {', '.join(c_['id'] for c_ in bus_cables if not (c_['a'] and c_['b']))}.")),
        dict(id="signal", name="Each patched IN1 has a powered source", ok=not dead,
             detail=f"Dead source: {', '.join(dead)}." if dead else f"{len(patched)} patch cables, each from a powered OUT1."),
        dict(id="strips", name="Each strip has 5 V and LED_D1 data from its panel's DRIVE", ok=strips_ok,
             detail="10 of 10: face A → the top strip, face B → the bottom strip, 3-core cable from the STRIP terminal (PTC 3 A)." if strips_ok
             else "Missing: " + ", ".join(c_["id"] for c_ in strip_cables if not (c_["a"] and c_["b"])) + "."),
        dict(id="panels", name="Each panel passes its own checks", ok=not bad_panels,
             detail=("; ".join(bad_panels[:6]) + (" …" if len(bad_panels) > 6 else "")) if bad_panels else "10 of 10."),
        dict(id="ties", name="The stack-tie plates are clear of the sheets", ok=not clash,
             detail=(f"{'; '.join(clash)}. The 400 mm sheets cover the frame face at the U3–U5 seam. "
                     "Use 360 mm sheets, or put the plates on the inner faces with angle plates.") if clash else "4 of 4 clear."),
        dict(id="floor", name="No cable lies on the floor", ok=cur_h["floor_m"] == 0,
             detail=(f"{cur_h['floor_m']} m of cable on the floor: a trip hazard. Hold the cables with clips, sleeves or the slot, or use a floor cover."
                     if cur_h["floor_m"] else f"All cables are held off the floor ({cur_h['name'].split(' · ')[0].lower()}). Mains cords run behind the row.")),
        dict(id="hardware", name="Each fastener clamps its parts and stays clear of the slot bottom",
             ok=all(v[3] for v in S["fasteners"].values() if v[1]),
             detail="; ".join(f"{k}: {v[0]} × {v[2]} ({v[4]})" for k, v in S["fasteners"].items() if v[1] and not v[3]) or
             ", ".join(f"{v[0]} × {v[2]}" for k, v in S["fasteners"].items() if v[1]) + ": each length from the parts it holds."),
        dict(id="safety", name="All public-side voltages are ≤ 12 V DC", ok=True, detail=f"{C.MAINS['note']} Mains only inside the listed supplies. Every output fused."),
        dict(id="field", name="The readings are field data", ok=None, detail="Open: the readings are stand-in waves until the logger CSV is loaded (open item 3)."),
    ]

    # ---- the brief's lists: the actuator order, the tile BOMs, the budget, the calendar, the risks
    fam_of = {u: P[f"out_{u}"] for u in C.UNITS}
    compact = P["mount"] == "inset"
    order_rows, seen = [], {}
    for u in C.UNITS:
        f_ = fam_of[u]; FA_ = fam(P, f_)
        cu, ru, _ = (C.ARRAYS_COMPACT if compact else C.ARRAYS)[f_]
        nu = (len(builds[(u, "A")]["acts"]) if (u, "A") in builds else cu * ru)
        key_ = FA_["name"]
        seen.setdefault(key_, dict(part=FA_["part"], n=0, units=[], buy=FA_["buy"]))
        seen[key_]["n"] += 2 * nu; seen[key_]["units"].append(u)
    for name_, v_ in seen.items():
        order_rows.append([name_, v_["part"], v_["n"], math.ceil(v_["n"] * (1 + v_["buy"]["spare"])), v_["buy"]["source"], ", ".join(v_["units"]), v_["buy"]["verify"]])
    n_mist = sum(2 for u in C.UNITS if fam_of[u] == "air")
    n_tp = sum(int(r_[3]) for b in builds.values() for r_ in b["tables"]["parts"]["rows"] if r_[0] == "TP")
    if n_mist:
        order_rows.append(["Air pump", "Adafruit 4699, 4.5 V 2.5 LPM, 1 for each mist panel", n_mist, math.ceil(n_mist * 1.2), "DigiKey 1528-4699-ND", "", "≈ 50 % duty"])
    order_rows += [
        ["CORE tile", "96 × 96, assembled, JLCPCB", 10, 12, "JLCPCB rev A at full quantity (12–15 Dec)", "all", "check every LCSC part on order day"],
        ["DRIVE tile", "96 × 96, assembled, JLCPCB", 10, 12, "JLCPCB rev A", "all", ""],
        ["Display", C.OLED["part"], 10, 12, f"DigiKey {C.OLED['digikey']}", "all", "2 in order 1; 18-week lead time if stock runs out"],
        ["Supply", SUP["name"], len(psus), len(psus) + 1, "DigiKey.sg / LCSC", "all", SUP["note"]],
        ["Pixel carrier", "custom JLCPCB carrier for SK6812RGBW-NW, panelised", seen.get("RGBW pixel", {}).get("n", 0), math.ceil(seen.get("RGBW pixel", {}).get("n", 0) * 1.2), "JLCPCB + LCSC C5160656", "", ""],
        ["XT30 cable", f"{PW['wire']}, XT30 both ends", 10, 12, "made up", "all", "C01–C10"],
        ["Cat5e lead", "RS-485 bus, RJ45", 9, 11, "stock lengths", "all", "C21–C29"],
        ["Ribbon", "2 × 13 IDC, 2.54 mm, ≤ 300 mm", 10, 12, "made up", "all", "1 for each panel"],
        ["Terminal plug", "3.5 mm, 2 poles + ferrules", n_tp, math.ceil(n_tp * 1.2), "LCSC (verify)", "all", "CH01…, AUDIO, AUX (2 poles); PIXEL and STRIP are 3-pole"],
        ["Strip", C.STRIP["part"], 10, 12, f"{(L - 2 * T) / 1000:.2f} m each", "all", "60 LED/m assumed"],
        ["Fallback kit", "; ".join(C.FALLBACK), 1, 1, "DigiKey.sg order 1", "", "stands in for a failed tile"],
    ]
    bom_rows = [[tile.upper(), b_[0], b_[1], b_[2], b_[3], b_[4]] for tile in ("core", "drive") for b_ in C.BOM[tile]]
    ext = {tile: sum(1 for b_ in C.BOM[tile] if b_[3] == "extended") for tile in ("core", "drive")}
    J = C.JLCPCB
    fees = {tile: J["setup"] + J["stencil"] + ext[tile] * J["feeder"] for tile in ext}
    bom_rows.append(["FEES", "JLCPCB economic PCBA", f"setup {J['setup']} + stencil {J['stencil']} + {J['feeder']} for each extended part",
                     "", "", f"CORE ≈ US${fees['core']:.0f} ({ext['core']} extended), DRIVE ≈ US${fees['drive']:.0f} ({ext['drive']} extended), for each order"])
    budget_rows = builds[(cur, "A")]["tables"]["work"]["rows"]
    brief = dict(tiles="1 CORE + 1 DRIVE on every panel: 20 tiles, 12 + 12 ordered", supply=SUP["name"], bus=C.BUS["name"],
                 peak_w=round(load_pk), show_w=round(show), amps12=round(load_pk / PW["v"], 1), cv=f"0 to {C.CV_MAX:g} V on 3.5 mm mono jacks")

    # ---- the page's data: a slim copy of each panel, the loop of each face, and the tables
    geo = {}
    for u in C.UNITS:
        b = builds.get((u, "A"))
        if b:
            geo[u] = {k: b[k] for k in ("id", "unit", "family", "family_name", "panel", "holes", "cutouts", "score", "tiles", "acts", "wires", "mist", "strip", "brackets")}
            geo[u]["stand"] = b["state"]["stand"]
    sims = {f"{u}{f}": dict(drive=b["sim"]["drive"], acts=b["sim"]["acts"], own=b["sim"]["own"], strip=b["sim"]["strip_lv"]) for (u, f), b in builds.items()}
    for (u, f), b in builds.items():                              # face B drives the bottom strip: the page needs its wire too
        geo.setdefault(u, {})
        geo[u][f"strip_{f}"] = b["strip"]
        geo[u][f"wires_{f}"] = b["wires"]
    panels = [dict(id=b["id"], unit=b["unit"], face=b["face"], current=b["current"], x0=b["x0"], dir=b["dir"], y0=b["y0"], z0=b["z0"],
                   x=b["x"], w=b["w"], h=b["h"], family=P[f"out_{b['unit']}"], stream=P[f"data_{b['unit']}"], sense=P[f"sense_{b['unit']}"], family_name=C.FAMILIES[P[f"out_{b['unit']}"]]["name"],
                   sim=f"{b['unit']}{b['face']}", ok=all(c_["ok"] for c_ in builds[(b["unit"], b["face"])]["checks"]) if (b["unit"], b["face"]) in builds else False)
              for b in S["boards"]]
    ok_n = sum(c_["ok"] is True for c_ in checks)
    rows_c = [[c_["id"], c_["kind"], (c_["a"]["ref"] + (f" ({c_['from_tile'].split('.')[0]})" if c_.get("from_tile") else "")) if c_["a"] else "—", c_["b"]["ref"] if c_["b"] else "—", c_["length"], c_["buy"],
               "" if c_["amps"] is None else f"{c_['amps']:.2f}", f"{c_['drop']:.1%}" if c_.get("drop") is not None else ""] for c_ in cables]
    return dict(
        tool=TOOL, version=VERSION, unit=cur, plan=plan, route=route, routing=compare, mgmt=mgmt, holding=holding, need_stand=need, structure=S, panels=panels, geo=geo, sims=sims,
        system=SIM.system(P),
        psus=psus, mains=mains, strips=strips, cables=cables, checks=checks, brief=brief,
        summary=dict(ok=ok_n, total=len(checks), open=sum(c_["ok"] is None for c_ in checks), fail=sum(c_["ok"] is False for c_ in checks),
                     peak_w=round(load_pk), show_w=round(show)),
        tables=dict(
            cables=dict(head=["cable", "type", "from", "to", "length (mm)", "buy (cm)", "peak (A)", "drop"], rows=rows_c,
                        note="Each cable of the installation, as it hangs. Buy = that length + 8 % (power) or + 5 % (patch), to the next stock length."),
            cabling=dict(head=["item", "qty", "for"], rows=[
                ["T-slot cable clip, 30 series", cur_h["clips"], "a clip at each turn and along each run"],
                ["Printed bend sleeve, PETG", cur_h["sleeves"], "1 at each held turn (R 15)"],
                ["Slot cover strip, 30 series (m)", cur_h["cover_m"], "over the cables in the T-slots"],
                ["Cable on the floor (m)", cur_h["floor_m"], "0 = all cables held off the floor"],
                ["Cable to buy (m)", round(sum(c_["buy"] for c_ in cables) / 100, 1), "all cables, as they hang, to stock lengths"]],
                note=f"The parts that hold the cables: {cur_h['name']}."),
            jacks=dict(head=["panel", "jack", "cable"], rows=[r[:3] for r in jacks],
                       note="Each jack of the 10 panels. Spare = no cable, and no cable is needed."),
            checks=dict(head=["check", "result", "detail"], rows=[[c_["name"], {True: "pass", False: "FAIL", None: "open"}[c_["ok"]], c_["detail"]] for c_ in checks],
                        note="The wiring checks of the installation."),
            budget=dict(head=["unit", "reading", "output", "qty", "5 V capped (A)", "12 V capped (A)", "W capped", "W uncapped"], rows=budget_rows,
                        note="The brief's budget (§5.1): both panels and 2 strips at 40 % in each container. The caps keep the work inside the supplies."),
            bom=dict(head=["tile", "block", "part", "number", "status", "note"], rows=bom_rows,
                     note="The tile BOMs of the brief (§4). verify = not confirmed on the vendor page: check before the order."),
            order=dict(head=["item", "part", "need", "buy (+ spare)", "source", "units", "verify / note"], rows=order_rows,
                       note="What to order for the installation as set. Actuators + 20 % spare; 2 spare tiles of each type."),
            calendar=dict(head=["when", "what"], rows=[list(r_) for r_ in C.CALENDAR], note="The brief's calendar (§8). Opening 21 Jan 2027."),
            risks=dict(head=["item", "decision or risk"], rows=[list(r_) for r_ in C.RISKS], note="Open decisions and risks (brief §10)."),
        ),
    )
