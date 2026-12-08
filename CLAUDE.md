# CLAUDE.md — islesInstitute_dissolution_panelTool

Parametric planner for the acrylic panels of *dissolution* (Dhiya / mdrndesigns, Isles Institute, SAW 2027, opens 21 Jan 2027).
V0.1 was built in one pass on 1 Dec 2026; this file is the handover.

## Commands

    python3 server.py --no-open          # http://localhost:8151
    python3 -m unittest discover tests   # must stay green; the Record tests pin the figures on record
    node --check web/app.js
    node tests/faceplate.mjs             # the faceplate tool (web/faceplate), also run by tests/test_faceplate.py

## Architecture

- The Python engine owns every number. `engine.build(state)` returns the sheet, holes, tiles, outputs, wires, scored
  lines, the played loop (`sim`), tables, derived readout rows and warnings. Standard library only, so it also runs
  under Pyodide for the internal site. `BuildError` is a refused state (HTTP 400, the page keeps its last drawing).
- `py/dispanel/sim.py` is the system simulation (ported from `islesInstitute_dissolution_simTool` on 8 Dec 2026): the 10 panels
  in one loop, the firmware caps and faults, the data jacks (DAC, cables, ADC, the `fixed` / `routed` board states of the audit
  of 7 Dec 2026), the rail and bank currents and the copper necks (`catalog.NECKS`, IPC-2221). `build()` takes its panel's loop
  from `sim.system(P)` (cached on `sim.config`), `installation()['system']` carries all of it, and `web/simwin.js` draws it in
  window S. The `sim_*` keys change the build; a test holds that `build()['sim']` and the system agree.
- `web/faceplate/` is the faceplate tool (merged from `islesInstitute_dissolution_faceplateTool` on 8 Dec 2026): its own page in an
  iframe in window L, ES modules, `build.js` owns its numbers, shares `../controlgui.js`. The page posts the engine's answer
  to it (`dp-panel`) after every build; `js/panel.js` (`fromPanel`, `mergePanel`, `tilesFromPreview`) places the sheet, the
  frame screws (`design.screws`), the tiles and the mounts (`output`) from it and keeps what the designer added; it posts
  back the face (`fp-face`: cuts it adds, scoring, fills) and `drawFace()` draws that on the sheet. It fetches only beside
  its own page (`fonts/`, `pcbs/`, `logos/` with `index.json` lists, `data/` snapshots), so it runs on a static site.
- `web/app.js` only draws and plays what `/preview.json` returns. Do not compute a length, a current or a level in JS.
  Display keys (`engine.DISPLAY`) change the drawing and never the build; a test holds that.
- Panel frame: origin lower left seen from the front, x right, y up, z out of the face (0 = front face). The scene
  maps X = x, Z = y, Y = -z. Layers are pulled apart along Y only.
- `engine.structure()` returns the Rev E container system as profile members, the ten boards and the frame schedule, in
  the installation frame (x along the row, y front to rear, z up); `structure.origin` places this panel in it. The
  display key `scope` (panel / unit / all) selects how much of it the page draws. `frame` selects 30 × 120 or 30 × 30; `fr_120` defaults to 1 profile (depth 120), 2 is Rev E.
- `engine.installation(state)` (`/installation.json`) builds all 10 panels (A and B of each unit; B is A turned to the
  rear, `dir = -1`), the 12 V supplies (`psus`), the strips, the RS-485 bus and every cable C01… / M1… with its
  route, length to buy, current and drop, the connector list and the checks. `engine.cable_ids()` and `engine.patch_list()` are the one source of the cable IDs and the patch
  plan for both the panel and the installation; a test holds that they agree. Every wire in a panel names its two ends
  (`a`, `b`); a panel's own checks are in `build()["checks"]`.
- `engine.depth()` and `engine.placement()` give the box depth and where panels A and B stand for each `frame`,
  `fr_120`, `cross_n` and `mount`; `structure.origin.y0` is the face of the panel being edited (the page maps from it).
- `engine.dims(P)` is the one source of box length, height, legs, depth and the place of each unit (`catalog.PLACE` is
  in box lengths). `engine.fastener()` picks a stock length from the grip and checks it against `SLOT_DEPTH`.
- `engine.clip_section()` / `clip_layout()` define the clip bar; `parts.py` (CadQuery, imported only by the export)
  makes the solids. Keep CadQuery out of the engine: it must still run under Pyodide.
- The output field (8 Dec 2026): a 3 × 3 grid of 9 on every panel, whatever the family (`catalog.GRID_N`, `ARRAYS`, pitch 75).
  The brief's 16 / 4 / 8 are superseded. Scent (U3): 9 silicone tubes (`TUBE_OD`) through 9 holes (`TUBE_HOLE`) in printed
  collars, 1 atomiser module for each tube, at most 4 misting at once (`max_on`), enables CH01–09 and the pump on CH10.
  Sound (U5): 3 speakers in series on each of 3 amplifiers (`per_amp`), AUDIO4 spare. DRIVE keeps 16 channels (9 or 10 used).
- The PCB design brief (2 Dec 2026) is the electrical truth: `tileset` `brief` = CORE + DRIVE (`catalog.TILES`,
  `BOM`, `RIBBON`, `TERMINALS`, `BUS`, `POWER`, `SUPPLIES`, `STRIP`, `CALENDAR`, `RISKS`); `4` is the first split, kept for
  comparison. Code finds a board by what it carries (XT30-IN, IN1, MCU, LEVEL, SINK), never by its key.
- Decisions of 3 Dec 2026 are the defaults: `sol_v=12` (Matthew's advice; `sol_v=5` adds a second DRIVE,
  `pos_drive2=auto`, placed from `catalog.DRIVE2_POS`), `supply=central`, PJ-301M jacks. `build()['thru']` names the panel's free XT30 THRU.
- Power is 12 V per container (or 1 central LRS-350): `engine.play()` returns 5 V and 12 V currents; `peak_amps()` is
  within the firmware caps (`capped=False` for the worst case); `build()` gives `peak5`, `peak12`, `peak_in` against
  `POWER.buck_a` (6) and `POWER.fuse_in` (7.5). A part with `rear=True` is on the wiring side; `kind` oled / pixel /
  toggle / term / xt30 / rj45 / ribbon / usb / dip. `strip` per panel (A top, B bottom), `mist` for the reservoir.
- `mount` face/inset: inset has no frame screws, 3 clip bars per sheet (`catalog.CLIP`, NOMINAL) and `LAYOUT_COMPACT`.
- `patch_route` (face, window, rear, weave) changes the sheet (jack holes, `cutouts`, pass holes), the jack side in
  `tiles.json`, the patch cable routes and a panel check; `installation()['routing']` compares the 4.
- `data_U*`, `sense_U*`, `out_U*`, `side_U*` set what each unit is; `family`/`side` are derived (and accepted as input).
- `out_U1…out_U5` set each unit's output; `family` is derived (and still accepted as input for the unit being edited).
- `catalog.py` holds the units (Rev E sides), the container system (`PLACE`, `UNIT_*`, `PROFILES`), output families, tiles and bought-part sizes. A tile's parts are in the
  tile's own frame; a part with `hole` comes through the sheet, `CLEAR` is what stands round it on the face.
- `font.py` is a single-line stroke alphabet: scored names need no font on the laser's computer.
  `engine.letter()` places a name only where it is clear of holes, plugs, knob caps and other names, tries the next
  spot, and otherwise leaves it off and warns. Keep every new name on that path.
- `export.py`: SVG (blue `#score` first, black `#cut` after, the outline last), `tiles.json`, CSV tables, parameters.
- The engine also owns the words: `hint` on every schema item, `engine.GROUPS`, the notes of `figures`, `tables`,
  `sim.rows`, `sim.notes` and `flow` (power path, signal path, what the model leaves out). Write them in Simplified
  Technical English (ASD-STE100): short, active, one meaning for each word. A test holds that every control has a hint.
- `web/windows.js` is the window manager of the stage: a window floats or docks to an edge zone (left, right, top, bottom;
  drag to an edge, or the ▦ menu), minimizes (docked: folds in its zone; floating: the tray), maximizes; `arrange()` takes
  `{ id: { dock, size, min } | { x, y, w, h } | { max } }`; it sets `--dp-l/r/t/b` on the stage and the canvas keeps the
  middle. Kept in localStorage (`dispanel.windows.v4`). The window buttons sit on the second row in 5 groups (`GROUPS`).
  `web/app.js` fills six windows: Loop, Power + signal, Figures, Tables, Warnings, Key. Names on the drawing are
  placed by priority and one never covers another.
- `controlgui.js` / `controlgui.css` are copied unmodified. Page additions live in `web/app.css`. Overlays on the
  stage use a 92 % white ground like the library's readout card.

## House rules

- IDs on everything: `P-U1` panel, `T1…` tiles, `A01…` outputs, `H001…` holes, `W01…` wires.
- Millimetres. Black, white and blue `#0000FF` only; blue means live.
- Text never over a line, a hole or another text.
- Warnings never block, refusals always do.

## Nominal values to confirm on the parts in hand

- `catalog.JACK_BODY`, `JACK_BUSH` (10, 5.5) and the hole sizes `JACK_HOLE`, `KNOB_HOLE`, `SWITCH_HOLE`.
- `catalog.CLEAR` radii (plug 5, knob cap 8, switch 4.5) and `KNOB_CAP` 14.
- Output mounts in `catalog.FAMILIES`: body, lead hole, screw spacing. They stand in for Dhiya's own mount designs.
- Speaker, pump, strip and converter figures (marked NOMINAL in `catalog.py`).
- Power: the per-container Mean Well model (≥ 100 W, GST-class), the deck hole position, the strip position (60 LED/m
  assumed), the XT30 mating sex, the terminal part. Everything marked "verify" in `catalog.BOM` and the actuator `buy`.
- Solenoid: Adafruit 412 coil (40 / 48 Ω listings conflict); DigiKey numbers for 412 and 2776.
- Stack ties: the 400 mm sheets cover the U3–U5 seam, so the Rev E plates clash with the sheets (a check fails).
- `catalog.CLIP` (clip bar sizes), `SLOT_DEPTH`, `TNUT_THREAD`: check on a printed sample and the profile in hand.
- The corner bracket: leg 60, taken as standing 2 mm behind the frame's face. Its depth with 30 × 30 (`BRACKET_DEPTH`).
- The 30 × 30 frame: how the members are spaced and where the cross members go. The tool draws rails and posts only.

## Open items, in order

1. The laser bed: the R1 works 600 × 300, the sheet is 400 × 400. Conveyor feed, two pieces, or another machine.
2. The free edge has nothing behind it to screw into. A printed clip or a 3030 stile would hold it.
3. Field data: `engine.stream()` is a stand-in. Load the logger's CSV per container and resample it to the loop.
4. Tiles to circuit boards: `tiles.json` (CORE + DRIVE, front / rear parts, BOM, ribbon pinout, bus, limits) is the
   hand-off to `~/cad/dissolution_pcbs/spec`. Generate KiCad 10 boards from it with kicad-mcp-pro (read-only first),
   scripted placement, ERC / DRC, then a pin-by-pin netlist review; JLCPCB rev A at full quantity 12–15 Dec 2026.
   Matthew's repo is KiCad 9 and must not be saved from 10.
5. Dhiya's own mounts per output family, as printable parts (CadQuery), replacing the stand-in footprints.
6. More than one driver tile, and a second output field on one sheet.
7. Solvent strips: where they meet the sheet's edge, and whether edge light makes the scored lines glow at 5 mm.
8. Saves (`saves.js` of the other tools). The window manager here is local (`web/windows.js`); align it with theirs.
9. The internal site: restyle to the Isles identity and pass `npm run audit:identity` before it goes on internal.isles.institute.
