"""The system simulation: the 10 panels together, in one loop of 120 frames.

Ported on 8 Dec 2026 from islesInstitute_dissolution_simTool (model.js) and merged with the panel loop that was in
engine.play(): the firmware of each panel (the caps of the brief, the faults, the test mode), the data jacks (DAC,
patch cables, ADC, the two board states of the audit of 7 Dec 2026), the currents on each rail and bank, and the
heating of the narrowest copper on each DRIVE power path (IPC-2221). Standard library only: it runs under Pyodide.

engine.build() takes the loop of its panel from here, so the drawing, the Loop window and the Simulation window all
play the same numbers."""
import json
import math

from . import catalog as C

FRAMES, FPS = 120, 10                       # the loop: 12 s, then it repeats without a seam
CV_MAX = C.CV_MAX
DAC_LSB, ADC_LSB = 0.001, 0.000125          # MCP4728 (12 bit over 4.096 V) and ADS1115 at ± 4.096 V
R_OUT, R_IN, R_ADC = 1000.0, 10000.0, 6.0e6  # OUT: follower → 1 kΩ → jack. IN: jack → 10 kΩ → clamp → ADC (about 6 MΩ)
DIVIDER = R_ADC / (R_ADC + R_OUT + R_IN)    # what a cable delivers of the output voltage
BOARDS = {"fixed": "As designed", "routed": "As routed, 7 Dec 2026"}
SEL = [f"{u}{f}" for u in C.UNITS for f in ("A", "B")]      # the 10 panels, in the bus order: U1A, U1B, U2A …


def clamp(x, a=0.0, b=1.0):
    return min(b, max(a, x))


def dac(x):
    """The voltage the DAC makes for a value 0..1."""
    return round(clamp(x) * CV_MAX / DAC_LSB) * DAC_LSB


def adc(v):
    """The value 0..1 the ADC reads for a voltage."""
    return clamp(round(v / ADC_LSB) * ADC_LSB / CV_MAX)


def rise(amps, width_mm, inner=False):
    """IPC-2221: the temperature rise (K) of a long track of this width at this current. 1 oz outer, 0.5 oz inner copper."""
    area = width_mm * (0.0175 if inner else 0.035) * 1550.0      # mil²
    k = 0.024 if inner else 0.048
    return (max(amps, 0.0) / (k * area ** 0.725)) ** (1 / 0.44)


def _hash01(i, f):
    return (((i + 1) * 73856093) ^ ((f + 1) * 19349663)) % 1000 / 1000.0


def stream(key, p):
    """A unit's reading over one loop, 0..1. A stand-in built from three waves until field data is loaded:
    whole-number harmonics, so the loop closes."""
    ph = C.STREAMS[key]["phase"] * 2 * math.pi
    s = 0.5 + 0.28 * math.sin(2 * math.pi * p + ph) + 0.14 * math.sin(4 * math.pi * p + 2 * ph) + 0.08 * math.sin(10 * math.pi * p + 3 * ph)
    return min(1.0, max(0.0, s))


def fam(P, family):
    """The output family with these settings: the 5 V solenoid stands in for the 12 V one when selected."""
    F = dict(C.FAMILIES[family])
    if family == "sol" and str(P.get("sol_v", "12")) == "5":
        F.update(C.SOL_5V)
    return F


def in_source(plan, unit, face):
    """The panel whose OUT1 feeds IN1 of this panel: (unit, face), or None."""
    order = list(C.UNITS)
    prev = order[order.index(unit) - 1]
    if plan == "ring_ab" or (plan == "ring_a" and face == "A"):
        return prev, face
    if plan == "pairs":
        return unit, ("B" if face == "A" else "A")
    return None


def config(P):
    """What the simulation depends on, as one small dict: the cache key and the input of system()."""
    inset = P["mount"] == "inset"
    units = {}
    for u in C.UNITS:
        f_ = P[f"out_{u}"]
        if u == P["unit"]:
            cols, rows = int(P["a_cols"]), int(P["a_rows"])
        else:
            cols, rows, _ = (C.ARRAYS_COMPACT if inset else C.ARRAYS)[f_]
        drv2 = f_ == "sol" and str(P.get("sol_v", "12")) == "5" and P.get("pos_drive2", "auto") != "off" and "drive2" in C.TILESETS[P["tileset"]]
        units[u] = dict(family=f_, n=cols * rows, cols=cols, data=P[f"data_{u}"], drv2=bool(drv2))
    tiles = [k for k in C.TILESETS[P["tileset"]] if k != "drive2"]
    return dict(units=units, patch=P["patch"], level=float(P["level"]), rate=float(P["rate"]), mix=float(P["mix"]), cap=float(P["cap"]),
                sol_v=str(P.get("sol_v", "12")), leds=int(round(float(P["box_l"]) / 1000.0 * C.STRIP["per_m"])),
                idle=round(sum(C.TILES[k]["idle"] for k in tiles), 3), idle2=C.TILES["drive2"]["idle"], supply=P["supply"],
                board=P["sim_board"], caps=bool(P["sim_caps"]), sel=P["sim_sel"], act=bool(P["sim_act"]), test=bool(P["sim_test"]),
                hb=not bool(P["sim_hb"]), wrong=bool(P["sim_wrong"]), alloff=bool(P["sim_alloff"]), gate=bool(P["sim_gate"]))


_CACHE = {}


def system(P):
    """The simulation for this state (cached on its config)."""
    cfg = config(P)
    key = json.dumps(cfg, sort_keys=True)
    if key not in _CACHE:
        if len(_CACHE) > 16:
            _CACHE.clear()
        _CACHE[key] = _run(cfg)
    return _CACHE[key]


def panel_of(S, unit, face):
    """The simulated panel (unit, face) of a system()."""
    return S["panels"][SEL.index(f"{unit}{face}")]


class _Panel:
    def __init__(self, i, u, f, cfg):
        U = cfg["units"][u]
        self.i, self.u, self.f, self.id = i, u, f, f"P-{u} {f}"
        self.family, self.n, self.cols, self.data, self.drv2 = U["family"], U["n"], U["cols"], U["data"], U["drv2"]
        self.F = fam({"sol_v": cfg["sol_v"]}, self.family)
        self.sel = cfg["sel"] == f"{u}{f}"
        self.act = cfg["act"] if self.sel else True
        self.test = cfg["test"] if self.sel else False
        self.hb = cfg["hb"] if self.sel else True
        self.wrong = cfg["wrong"] if self.sel else False
        uses_bank = self.family in ("motor", "air", "sol")
        self.why = ("ACT off" if not self.act else "ALL_OFF on the bus" if cfg["alloff"] else "watchdog: no HEARTBEAT" if not self.hb
                    else "bank link on the wrong voltage for this output" if (self.wrong and uses_bank) else "")
        self.live = not self.why
        self.idle = cfg["idle"] + (cfg["idle2"] if self.drv2 else 0.0)
        # firmware state that carries from frame to frame
        self.acc, self.nxt, self.until = 0.0, 0, {}
        self.ms = {}
        self.cv_out = [0.0] * 5
        self.out = dict(drive=[], own=[], acts=[], cv_out=[], cv_in=[], a5=[], a12=[], i5=[], i12=[], bank_a=[], bank_b=[],
                        strip_lv=[], strip_a=[], aux_a=[], amp_a=[], pix_a=[], necks=[], passes=[])

    def step(self, f, cv_in, cfg, record):
        F, n, fam_, cols = self.F, self.n, self.family, self.cols
        caps = cfg["caps"]
        t = f / FRAMES
        # --- the knobs, and what the data jacks add to them (brief: IN2 adds to LEVEL, IN3 to RATE, IN4 shifts, IN5 gates)
        level = cfg["level"] / 100.0 + (adc(cv_in[1]) if cv_in[1] is not None else 0.0)
        rate = cfg["rate"] / 100.0 + (adc(cv_in[2]) if cv_in[2] is not None else 0.0)
        level, rate = min(1.0, level), min(1.0, rate)
        k = 1 + int(round(rate * 4))
        shift = adc(cv_in[3]) if cv_in[3] is not None else 0.0
        gated = cv_in[4] is not None and adc(cv_in[4]) > 0.5
        p = (f * k / FRAMES) % 1.0
        own = stream(self.data, p)
        mix = cfg["mix"] / 100.0 if cv_in[0] is not None else 0.0
        d = level * ((1 - mix) * own + mix * adc(cv_in[0])) if cv_in[0] is not None else level * own
        if gated or self.test or not self.live:
            d = 0.0
        live = self.live
        # --- the outputs (the firmware of each family, with the caps of the brief; caps off = everything the hardware allows)
        cap = cfg["cap"] / 100.0 if caps else 1.0
        max_on = (F.get("max_on") or n) if caps else n
        row = [0] * n
        a5 = a12 = aux = amp_a = pix_a = 0.0
        bank_a = bank_b = 0.0
        fired = 0
        g = F.get("per_amp", 2)
        if self.test and live and n:
            kk = (f // 5) % n                                   # MODE down: one output at a time, half a second each
            row[kk] = int(round(100 * (cap if fam_ == "led" else 0.6 if fam_ == "motor" else 1)))
            if fam_ == "sol":
                fired = 1
        elif live and n:
            if fam_ == "led":
                for i in range(n):
                    row[i] = int(round(100 * d * (0.55 + 0.45 * math.sin(2 * math.pi * (3 * f / FRAMES - (i % cols) / max(cols, 1) + shift)))))
            elif fam_ == "motor":
                for i in range(n):
                    row[i] = int(round(100 * d * (0.6 + 0.4 * math.sin(2 * math.pi * (2 * f / FRAMES + i * 0.37 + shift)))))
            elif fam_ == "sol":
                # a strike is a 200 ms pulse (2 frames); each coil is on 20 % of the time at most; at most max_on at once
                self.until = {i: e for i, e in self.until.items() if e > f}
                self.acc += d * (n * (0.2 if caps else 1.0) / 2.0)
                while self.acc >= 1.0 and len(self.until) < max_on:
                    self.acc -= 1.0
                    j = self.nxt % n
                    self.nxt += 1
                    half = (n + 1) // 2
                    i = (j // 2 + (half if j % 2 else 0)) if (self.drv2 and n > 1) else j      # 2 DRIVEs: alternate the tiles
                    if i >= n:
                        i = j
                    if i not in self.until:
                        self.until[i] = f + 2
                        fired += 1
                for i in self.until:
                    row[i] = 100
            elif fam_ == "spk":
                for i in range(n):
                    row[i] = int(round(100 * d)) if _hash01(i // g, f) < 0.15 + 0.5 * d else 0
            else:                                               # mist: bursts of at most 50 % of each 4 s window, at most max_on tubes at once; the tubes take turns, all 9 in one loop
                burst = int(round((20 if caps else 40) * d))
                v = 100 if (f % 40) < burst and d >= 0.02 else 0
                w_ = f // 40
                turn = [(w_ * max_on + q) % n for q in range(min(max_on, n))]
                row = [v if i in turn else 0 for i in range(n)]
        else:
            self.until = {}
        # --- the currents: what each output takes, on which rail and bank (CH01–08 bank A, CH09–16 bank B)
        if fam_ == "led":
            pix_a = sum(row) / 100.0 * F["each"] * cap
            a5 = pix_a
        elif fam_ == "spk":
            amp_a = sum(max(row[j:j + g]) for j in range(0, n, g)) / 100.0 * F["each"] * 2     # 1 amplifier at full: 0.3 A
            a5 = amp_a
        else:
            # the bank links: CH01–08 bank A, CH09–16 bank B on each tile; with 2 DRIVEs the worst tile is reported
            half = (n + 1) // 2
            banks = [[0.0, 0.0], [0.0, 0.0]]
            for i, lv in enumerate(row):
                cur = lv / 100.0 * F["each"]
                tile = 1 if (self.drv2 and fam_ == "sol" and i >= half) else 0
                ch_ = i - half * tile
                banks[tile][0 if ch_ < 8 else 1] += cur
            bank_a, bank_b = max(b[0] for b in banks), max(b[1] for b in banks)
            if fam_ == "air" and any(row):
                aux = F["pump"]                                 # the pump runs with the mist, on 5 V AUX
            total = sum(lv / 100.0 * F["each"] for lv in row)
            if F["rail"] == 12:
                a12 = total
            else:
                a5 = total + aux
        strip_lv = (C.STRIP["cap"] if caps else 1.0) * ((0.6 + 0.4 * own) if live else 0.1)
        strip_a = cfg["leds"] * C.STRIP["led_a"] * strip_lv
        i5 = self.idle + strip_a + a5
        i12 = i5 * 5.0 / (C.POWER["v"] * C.POWER["buck_eff"]) + a12
        # --- the copper: the current of the last 10 s (mean square), the rise of the narrowest track on each path
        cur = dict(i12=i12, i5=i5, v12=a12, bank5a=(bank_a if F["rail"] == 5 else 0.0) + amp_a, spk=(max(row) / 100.0 if (fam_ == "spk" and row) else 0.0) * 5.0 / (8.0 * g))
        necks = []
        for nk in C.NECKS:
            I = cur[nk["cur"]]
            self.ms[nk["id"]] = I * I if nk["id"] not in self.ms else self.ms[nk["id"]] * 0.98 + I * I * 0.02
            w = nk["routed"] if cfg["board"] == "routed" else nk["asked"]
            necks.append(round(rise(math.sqrt(self.ms[nk["id"]]), w, nk.get("inner", False)), 1))
        act = sum(row) / (100.0 * n) if n else 0.0
        self.cv_out = [dac(own), dac(d), dac(t), dac(min(1.0, act * 2)), dac(1.0 if (fired or (fam_ != "sol" and d > 0.5)) else 0.0)]
        if record:
            o = self.out
            o["drive"].append(round(d, 3)); o["own"].append(round(own, 3)); o["acts"].append(row); o["passes"].append(k)
            o["cv_out"].append([round(v, 3) for v in self.cv_out]); o["cv_in"].append([None if v is None else round(v, 3) for v in cv_in])
            o["a5"].append(round(a5, 3)); o["a12"].append(round(a12, 3)); o["i5"].append(round(i5, 3)); o["i12"].append(round(i12, 3))
            o["bank_a"].append(round(bank_a, 3)); o["bank_b"].append(round(bank_b, 3)); o["strip_lv"].append(round(strip_lv, 3))
            o["strip_a"].append(round(strip_a, 3)); o["aux_a"].append(round(aux, 3)); o["amp_a"].append(round(amp_a, 3)); o["pix_a"].append(round(pix_a, 3))
            o["necks"].append(necks)


def _cables(cfg):
    """Every cable: (from panel index, to panel index, OUT jack 0..4, IN jack 0..4). OUT1 → IN1 from the patch plan,
    and the gate cable U4-A OUT5 → IN5 of the selected panel when it is on."""
    out = []
    for face in ("A", "B"):
        for u in C.UNITS:
            src = in_source(cfg["patch"], u, face)
            if src:
                out.append((SEL.index(f"{src[0]}{src[1]}"), SEL.index(f"{u}{face}"), 0, 0))
    if cfg["gate"] and cfg["sel"] in SEL:
        out.append((SEL.index("U4A"), SEL.index(cfg["sel"]), 4, 4))
    return out


def _run(cfg):
    panels = [_Panel(i, s[:2], s[2], cfg) for i, s in enumerate(SEL)]
    cab = _cables(cfg)
    # the routed board: all ten tips of a CORE are one net, and a cable joins the nets of two panels
    g = list(range(len(panels)))

    def find(i):
        while g[i] != i:
            g[i] = g[g[i]]
            i = g[i]
        return i
    for s, d_, _, _ in cab:
        g[find(s)] = find(d_)
    group = {}
    for i in range(len(panels)):
        group.setdefault(find(i), []).append(i)
    tip_group = {i: (len(group[find(i)]) if cfg["board"] == "routed" else 1) for i in range(len(panels))}
    k_rate = 1 + int(round(cfg["rate"] / 100.0 * 4))             # in the designed boards IN3 has no cable: RATE is the knob alone
    # two passes: the first warms the copper and the jacks; the second is recorded
    for rec in (False, True):
        for f in range(FRAMES):
            if cfg["board"] == "fixed":
                cv_in = [[None] * 5 for _ in panels]
                for s, d_, o, j in cab:
                    v = dac(stream(panels[s].data, (f * k_rate / FRAMES) % 1.0)) if o == 0 else panels[s].cv_out[o]   # OUT1: the reading of this frame; OUT5: the last frame's gate
                    cv_in[d_][j] = v * DIVIDER
            else:
                tips = {}
                for r, members in group.items():
                    tips[r] = sum(sum(panels[i].cv_out) for i in members) / (5.0 * len(members))
                cv_in = [[tips[find(i)]] * 5 for i in range(len(panels))]
            for i, p in enumerate(panels):
                p.step(f, cv_in[i], cfg, rec)
    PW = C.POWER
    SUP = C.SUPPLIES[cfg["supply"]]
    a_max = SUP["w"] / SUP["v"]
    out_panels = []
    for p in panels:
        o = p.out
        flags = []
        pk = lambda key: max(o[key])
        if pk("strip_a") + pk("pix_a") > PW["ptc"]["strip"] * 0.8:
            flags.append(f"strip + pixel PTC over its warm hold: {pk('strip_a') + pk('pix_a'):.2f} A of {PW['ptc']['strip'] * 0.8:.1f}")
        if pk("aux_a") > PW["ptc"]["aux"] * 0.8:
            flags.append(f"AUX PTC over its warm hold: {pk('aux_a'):.2f} A of {PW['ptc']['aux'] * 0.8:.1f}")
        if pk("i5") > PW["buck_a"]:
            flags.append(f"buck over {PW['buck_a']:g} A: {pk('i5'):.2f} A")
        if max(pk("bank_a"), pk("bank_b")) > PW["bank_link_a"]:
            flags.append(f"bank link over {PW['bank_link_a']:g} A: {max(pk('bank_a'), pk('bank_b')):.2f} A")
        if pk("i12") > PW["fuse_in"]:
            flags.append(f"input fuse over {PW['fuse_in']:g} A: {pk('i12'):.2f} A")
        hot = [(C.NECKS[j]["net"], max(r[j] for r in o["necks"])) for j in range(len(C.NECKS))]
        for net, dT in hot:
            if dT > 100:
                flags.append(f"copper {net} +{dT:.0f} K")
        out_panels.append(dict(id=p.id, unit=p.u, face=p.f, family=p.family, n=p.n, cols=p.cols, live=p.live, why=p.why, sel=p.sel,
                               tip_group=tip_group[p.i], idle=round(p.idle, 3), flags=flags,
                               peak=dict(i5=round(pk("i5"), 3), i12=round(pk("i12"), 3), bank=round(max(pk("bank_a"), pk("bank_b")), 3),
                                         necks=[round(dT, 1) for _, dT in hot]), **o))
    i12 = [round(sum(p["i12"][f] for p in out_panels), 3) for f in range(FRAMES)]
    chain = {u: [round(out_panels[2 * k]["i12"][f] + out_panels[2 * k + 1]["i12"][f], 3) for f in range(FRAMES)] for k, u in enumerate(C.UNITS)}
    peak = max(i12)
    per_unit = cfg["supply"] == "unit"
    peak_unit = max(max(v) for v in chain.values())
    sup_ok = (peak_unit if per_unit else peak) <= a_max * 0.8
    warnings = [f"{p['id']}: {fl}" for p in out_panels for fl in p["flags"]] + [f"{p['id']}: outputs off, {p['why']}." for p in out_panels if not p["live"]]
    if cfg["board"] == "routed":
        warnings.insert(0, "CORE as routed on 7 Dec: all ten jack tips are one net. The cables carry no data; every IN reads the mean of the outputs.")
    if not cfg["caps"]:
        warnings.append("Firmware caps are off: the PTCs, the bank links and the fuse are the only limits.")
    if not sup_ok:
        warnings.append(f"The supply is over 80 % of its {a_max:.0f} A: {(peak_unit if per_unit else peak):.1f} A.")
    return dict(frames=FRAMES, fps=FPS, board=cfg["board"], board_name=BOARDS[cfg["board"]], caps=cfg["caps"], sel=cfg["sel"], patch=cfg["patch"],
                cables=[[SEL[s], SEL[d_], o + 1, j + 1] for s, d_, o, j in cab], panels=out_panels, i12=i12, chain=chain,
                supply=dict(name=SUP["name"], a_max=round(a_max, 1), per_unit=per_unit, peak=round(peak_unit if per_unit else peak, 2), ok=sup_ok),
                necks=[dict(id=nk["id"], net=nk["net"], what=nk["what"], w=nk["routed"] if cfg["board"] == "routed" else nk["asked"], len=nk["len"]) for nk in C.NECKS],
                limits=dict(buck=PW["buck_a"], fuse=PW["fuse_in"], bank=PW["bank_link_a"], ptc=PW["ptc"], cv_max=CV_MAX), warnings=warnings,
                notes=dict(
                    board=("Each jack is its own net and the copper has the widths asked: the boards as designed." if cfg["board"] == "fixed"
                           else "The boards of the audit of 7 Dec 2026: all ten jack tips on one net, DRIVE power in 0.2 mm copper."),
                    copper="Rise by IPC-2221 for the current of the last 10 s. 1 oz outer and 0.5 oz inner copper. An estimate, not a measurement.",
                    jacks="OUT: DAC → follower → 1 kΩ → jack. IN: jack → 10 kΩ → clamp → ADC. An empty IN jack reads as empty: the firmware plays its own data.",
                    click="Click a panel to select it. The faults and the test mode apply to the selected panel."))
