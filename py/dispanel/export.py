"""The production pack: the sheet for the laser, the tiles for the circuit boards, and the tables."""
import csv
import io
import json
import zipfile

from . import catalog as C

CUT, SCORE = "#000000", "#0000FF"          # two colours, two laser operations: black is cut through, blue is scored


def svg(b):
    """The sheet at 1 : 1 in millimetres, y turned for the page. Cut lines black, scored lines blue, hairlines both."""
    W, H = b["panel"]["w"], b["panel"]["h"]
    f = lambda v: f"{v:.3f}".rstrip("0").rstrip(".")
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{f(W)}mm" height="{f(H)}mm" viewBox="0 0 {f(W)} {f(H)}">',
           f'<title>{b["id"]} · {b["tool"]} {b["version"]}</title>',
           f'<g id="score" fill="none" stroke="{SCORE}" stroke-width="0.1">']
    for line in b["score"]:
        out.append('<polyline points="' + " ".join(f"{f(x)},{f(H - y)}" for x, y in line) + '"/>')
    out.append("</g>")
    out.append(f'<g id="cut" fill="none" stroke="{CUT}" stroke-width="0.1">')
    for h in b["holes"]:
        out.append(f'<circle id="{h["id"]}" cx="{f(h["x"])}" cy="{f(H - h["y"])}" r="{f(h["d"] / 2)}"/>')
    for cu in b.get("cutouts", []):
        out.append(f'<rect id="{cu["id"]}" x="{f(cu["x0"])}" y="{f(H - cu["y1"])}" width="{f(cu["x1"] - cu["x0"])}" '
                   f'height="{f(cu["y1"] - cu["y0"])}" rx="{f(cu["r"])}"/>')
    out.append(f'<rect id="{b["id"]}" x="0" y="0" width="{f(W)}" height="{f(H)}"/>')      # the outline last: inside cuts first
    out.append("</g></svg>")
    return "\n".join(out)


def tiles(b):
    """spec/tiles.json: what the circuit board generator needs. Each tile type: outline, M3 holes with their keep-outs,
    every part in the tile's own frame (centre 0, 0; x right, y up; seen from the front of the panel), on the front
    (sheet) side or the rear (wiring) side, the BOM with its status, the ribbon pinout, the terminals, the bus, the
    power limits, the CV standard and the GPIO budget (brief §4). Also where each tile stands on this panel."""
    ts = b["state"]["tile"]
    ins = ts / 2.0 - 4.0
    kinds = {}
    for key in C.TILESETS[b["state"]["tileset"]]:
        if key == "drive2":                                      # the same board as DRIVE: 1 type, placed twice on a 5 V solenoid panel
            continue
        K = C.TILES[key]
        front = [dict(p, side="front") for p in K["parts"] if not p.get("rear")]
        rear = [dict({k: v for k, v in p.items() if k != "rear"}, side="rear") for p in K["parts"] if p.get("rear")]
        kinds[key] = dict(code=K["code"], name=K["name"], outline=[ts, ts], thickness=1.6, layers=K.get("layers", 2),
                          fixing=[dict(x=sx * ins, y=sy * ins, d=3.2, keepout_d=C.M3_KEEPOUT) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
                          front=front, rear=rear, parts=K["parts"], idle_a=K["idle"], channels=K.get("channels"), amps=K.get("amps"),
                          bom=[dict(block=r[0], part=r[1], number=r[2], status=r[3], note=r[4]) for r in C.BOM.get(key, [])])
    placed = [dict(id=t["id"], type="drive" if t["key"] == "drive2" else t["key"], code=t["code"], x=t["x"], y=t["y"], z=t["z"]) for t in b["tiles"]]
    return dict(tool=b["tool"], version=b["version"], panel=b["id"], brief="PCB design brief, 2 Dec 2026", standoff=b["state"]["stand"],
                decisions=dict(date="3 Dec 2026", solenoid="12 V Adafruit 412 (Matthew's advice): 0.3 A each, at most 6 on at once, no second DRIVE",
                               supply="1 central Mean Well LRS-350-12", jacks="XKB PJ-301M-2-B (LCSC C381126), assembled"),
                sheet=dict(w=b["panel"]["w"], h=b["panel"]["h"], t=b["panel"]["t"]),
                jack_side="rear" if b["state"]["patch_route"] == "rear" else "front", patch_route=b["state"]["patch_route"],
                jack=dict(body=C.JACK_BODY, bushing=C.JACK_BUSH, hole=C.JACK_HOLE, part="XKB PJ-301M-2-B (LCSC C381126, verify) or Thonkiconn PJ398SM (Thonk, hand-soldered)"),
                knob=dict(hole=C.KNOB_HOLE, cap=C.KNOB_CAP), toggle=dict(hole=C.SWITCH_HOLE), oled=C.OLED,
                cv=dict(v_max=C.CV_MAX, out="MCP4728 → rail-to-rail op-amp → 1 kΩ → jack; codes capped at 2.5 V",
                        inp="jack tip → 10 kΩ → BAT54S clamp to 3.3 V / GND → 100 nF → ADS1115 (± 4.096 V); 5 V TVS at each jack",
                        normalling="each IN jack's switch lug → 100 kΩ → one shared probe GPIO; the ADC follows the probe when the jack is unpatched"),
                ribbon=C.RIBBON, terminals=C.TERMINALS, bus=C.BUS, power=C.POWER, gpio=C.GPIO, strip=C.STRIP,
                field=dict(cols=C.GRID_N, rows=C.GRID_N, n=C.GRID_N ** 2, decided="8 Dec 2026: a 3 × 3 grid of 9 outputs on every panel, whatever the family",
                           channels_used={"sink": 9, "mist": "CH01–09 (5 V bank, switched) + AUX pump", "amp": "AUDIO1–3, 3 speakers in series on each; AUDIO4 spare", "chain": "PIXEL, 1 chain of 9"}),
                families={k: dict(name=v["name"], part=v["part"], each_a=v["each"], rail=v["rail"], max_on=v["max_on"], channel=v["channel"], vact=v["vact"],
                                  per_panel=C.GRID_N ** 2, **({"per_amp": v["per_amp"]} if "per_amp" in v else {}), **({"tube_od": v["tube"], "hole": v["wire"]} if "tube" in v else {}))
                          for k, v in C.FAMILIES.items()},
                rules=["Every IC pin is checked against its datasheet and recorded in pins.md.",
                       "A clean ERC or DRC does not prove the circuit: compare the netlist pin by pin.",
                       "Front side: only parts that pass through or show through the acrylic, plus all SMD parts (single-sided assembly).",
                       "Rear side: all hand-soldered THT wiring parts: terminals, XT30, RJ45, the ribbon header.",
                       "Power never on a 3.5 mm jack and never on the public face.",
                       "Basic parts preferred; the stock of every LCSC part checked on order day."],
                types=kinds, placed=placed)


def _csv(head, rows):
    s = io.StringIO()
    w = csv.writer(s)
    w.writerow(head)
    w.writerows(rows)
    return s.getvalue()


def pack(b, name, inst=None):
    z = io.BytesIO()
    with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as f:
        f.writestr(f"{name}_sheet.svg", svg(b))
        f.writestr(f"{name}_tiles.json", json.dumps(tiles(b), indent=1))
        for key, t in b["tables"].items():
            f.writestr(f"{name}_{key}.csv", _csv(t["head"], t["rows"]))
        for key, t in ((inst or {}).get("tables") or {}).items():
            f.writestr(f"{name}_installation_{key}.csv", _csv(t["head"], t["rows"]))
        if b["state"]["mount"] == "inset":                      # the printed clip bars, as solids for the printer and for CAD
            try:
                import tempfile, os
                import cadquery as cq
                from . import parts
                with tempfile.TemporaryDirectory() as d:
                    for part, (wp, n, length) in parts.clip_bars(b).items():
                        ok, vol = parts.check(wp)
                        for ext in ("stl", "step"):
                            fn = os.path.join(d, f"x.{ext}"); cq.exporters.export(wp, fn)
                            f.write(fn, f"{name}_clipbar_{part}_{length:g}mm.{ext}")
                        f.writestr(f"{name}_clipbar_{part}.txt", f"{n} for each panel, 10 panels: print {10 * n}. Length {length:g} mm. "
                                   f"Valid solid: {ok}. Volume {vol / 1000:.1f} cm3. PETG, on its side, 3 walls, 30 % infill.\n")
            except ImportError:
                f.writestr(f"{name}_clipbar_README.txt", "CadQuery is not installed here: run the export where it is to get the STL and STEP files.\n")
        f.writestr(f"{name}_parameters.json", json.dumps(dict(tool=b["tool"], version=b["version"], state=b["state"]), indent=1))
        f.writestr(f"{name}_notes.txt", "\n".join(
            [f"{b['id']} · {b['tool']} {b['version']}", "",
             "sheet.svg is 1 : 1 in millimetres. Black lines are cut through, blue lines are scored (a light vector pass).",
             "Use cast acrylic: it scores white. Cut the inside holes before the outline.",
             "tiles.json is the hand-off to dissolution_pcbs/spec: CORE and DRIVE, front and rear parts, BOM, ribbon, bus, limits.",
             "", "Warnings at export:"] + [f"- {w}" for w in b["warnings"]] + ([] if b["warnings"] else ["- none"])
            + ([] if not inst else ["", "Installation checks:"] + [f"- {({True: 'pass', False: 'FAIL', None: 'open'})[c['ok']]}: {c['name']}. {c['detail']}" for c in inst["checks"]])))
    return z.getvalue()
