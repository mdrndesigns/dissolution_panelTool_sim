# islesInstitute_dissolution_panelTool

Parametric planner for the panels of *dissolution* (Md Dhiya Rahman, Isles Institute, SAW 2027): a clear acrylic
sheet screwed to the face of a container frame, small circuit tiles behind it, actuator mounts on its face.
It draws the panel, plays what the outputs do, shows what power and data do, and exports the sheet for the laser
and the tile data for the circuit boards.

## Run

    python3 server.py              # http://localhost:8151
    python3 server.py 9000         # another port
    python3 server.py --log        # print every request (default: only errors and exports)
    python3 -m unittest discover tests      # the engine, the simulation and the link to the faceplate tool
    node tests/faceplate.mjs                # the faceplate tool (web/faceplate)

Python 3.10 or later, standard library only. Nothing to install.

## What is on the page

All the words on the page are in Simplified Technical English (ASD-STE100 rules): short sentences, one meaning for each word.

| Where | What |
| --- | --- |
| Left column | The controls in 8 numbered groups. Each group and each control has one line that tells you what it is |
| Top of the column | Jump buttons (one for each group), a search box, `Open all`, `Close all`, `Hints: on/off` |
| Top bars | Row 1: `Show` (panel, container, installation), the layouts, `Controls` (hides the column). Row 2: one button for each window, in 5 groups: Play, Electrics, Sheet, Plan, Check. Row 3: the panel that is drawn and its checks |
| Stage | The panel on its frame, with names. `Show` selects the scope: Panel (close view), Container (the 800 × 240 × 400 unit with both panels and its legs), Installation (the 5 units of Rev E). A name never covers another name |
| 1 Loop | What the simulation does: the rule, the drive formula, play / stop / step / scrub, the values at this instant, the level of each output |
| 2 Power + signal | The path of the power (supply to outputs) and of the signal (reading to outputs), with live values. Also what the model does not include |
| 3 Figures | Calculated values, each with its meaning |
| 4 Tables | Power, channels, wires, frame, holes, parts, all units |
| 5 Warnings | A warning does not stop the build |
| 6 Key | Colours, wire and cable types, IDs, layers, words, mouse and keys |
| 7 Wiring | The checks of the installation and of this panel: pass, FAIL or open, with the reason |
| 8 Cabling | The 4 patch-cable routes side by side (sheet, cable, visitor, good, bad, lengths). Click one to use it |
| 9 Brief | The build plan of the brief: decisions, budget, calendar, risks |
| S Simulation | The 10 panels playing together: outputs, strips, patch cables, the 12 V trunk. Click a panel: its CORE jacks in volts, DRIVE rails against their limits, channels, and the heating of the narrowest copper. Group 9 sets the board state, the firmware caps, the faults and the test mode |
| L Faceplate | The faceplate tool: what is cut through this panel's sheet and what is engraved on it, on a grid matrix. The sheet, the frame screws, the tiles and the outputs follow the engine; add holes, slots, windows, grilles, text, lines, shapes and patterns; export the laser file (SVG or DXF), the hole table and `faceplate.json`. The 3D view draws what it adds on the sheet. Layout `Face` opens it over the whole stage |

`web/simwin.js` draws window S from `installation.json` → `system` (`py/dispanel/sim.py`); the tests of the simulation are in `tests/test_sim.py`.

### Windows

- A window floats, or is docked to the left, right, top or bottom edge of the stage. The drawing keeps the space in the
  middle. Windows docked to one edge share it; drag the inner edge of that group to change its size.
- Drag the title bar to move a window. Drop it near an edge of the stage to dock it there (the edge lights up). Drag a
  docked window's title bar away to float it again. `▦` on the title bar gives the same choices.
- `▢` maximizes a window over the whole view; press it again to restore. `—` minimizes: a docked window folds to its
  title bar in its group, a floating one goes to the tray along the bottom of the view; click the bar to bring it back.
  Double-click the title bar also minimizes. `×` closes; the window's button on row 2, or its key, opens it again.
- The button of each window carries a mark for where it is: ◧ left, ◨ right, ⬒ top, ⬓ bottom, ▢ maximized; underlined = minimized.
- Drag the lower right corner of a floating window to change its size.
- Layouts: `Build`, `Power`, `Sheet`, `Cabling`, `Wiring`, `Brief`, `Outputs`, `Sim`, `Face`, `Clear`: arrangements on the
  edges, one for each kind of work (the tool tip of each button says what it opens where). The page keeps what you change in the browser.
- Keys: `1` to `9`, `S` and `L` show or hide a window, `0` hides all, `Space` plays or stops, `←` `→` step 1 frame,
  `F` `B` `D` front / back / 3D, `Q` `W` `E` panel / container / installation, `C` shows or hides the control column.

A refused state shows one blue line at the bottom, and the last good drawing stays.
Blue is what is on at this instant: an output, the data line, a jack that carries a signal.

## The faceplate (window L)

`web/faceplate/` is the faceplate tool (`islesInstitute_dissolution_faceplateTool`, merged on 8 Dec 2026): its own page, in
an iframe in window L, sharing `web/controlgui.js`. It designs the face of the sheet in 2D on a grid matrix and writes the
laser file. The two tools talk through `postMessage`:

- After every build this page posts the engine's answer (`/preview.json`) to the faceplate. With **File › Follow the
  panel tool** on (the default) the faceplate moves its tiles, output mounts and frame screws to where the engine put them,
  sets the sheet, the frame profile and the field, and keeps everything you added. **Start again from the panel tool
  layout** makes a new design from it.
- After every rebuild the faceplate posts back the face it made. The 3D view draws the cuts it adds and all its engraving
  on this panel's sheet, in place of the engine's own scored names; the window's title bar counts its holes and warnings.
- The engine owns where the sheet, the frame screws (`holes` of kind `mount`), the tiles (`tiles[].parts` with a `hole`)
  and the outputs (`acts`, `output`) are. The faceplate owns the rest of the face and the laser file: **File › Export for
  the laser (SVG)**, DXF, the hole table (CSV), `faceplate.json`. The engine's own export (the pinned button) still writes
  the sheet as the engine cuts it, without the faceplate's additions.
- Fonts: `web/faceplate/fonts/` (OTF, TTF, WOFF, listed in `index.json`; `fonts.json` names the primary and secondary face).
  PCB art templates: `web/faceplate/pcbs/`, logos: `web/faceplate/logos/`. `python3 tests/test_faceplate.py --write`
  refreshes the file lists and the snapshots in `web/faceplate/data/` (the engine's answer the tool starts from on its own,
  at `/faceplate/`).
- Colours on the faceplate's screen: cuts red, engraving and everything live blue, as in its own tool. The laser file's
  colours are its settings (Sheet › Laser): black cut, blue score, red fill.

## The frame

The container system is Rev E: 5 units of 800 × 240 × 400, U1 to U4 in a row on twin legs, U5 on U3. Each unit has
2 panels: A on the front face at the post side, B on the rear face at the opposite end.
`Frame profile` selects how the box frames are made:

- `30 × 120` (Rev E): 2 profiles side by side close each deck and each end. 26.0 m of profile in total.
- `30 × 120` with `1 · depth 120` (the default): one profile for each deck and post. The box is 800 × 120 × 400, 13.0 m of profile.
- `30 × 120` with `2 · depth 240`: Rev E, two profiles side by side, 26.0 m.
- `30 × 30`: a front frame and a rear frame, joined by 6 cross members in each box (4 corners + 2 at the leg).
  `Cross member length` is set in steps of 30 mm; the depth is the cross member + 60.
- `Frame joints`: corner brackets in the inside corners, or end anchors inside the profile ends (the corners stay clear).

## Sheet mount and modules (2 Sheet → Start from)

| Start from | Sheet | Held by | Modules | Fits the R1 bed (600 × 300) |
| --- | --- | --- | --- | --- |
| Rev E · 400 on the face | 400 × 400 on the frame face | M6 screws + T-nuts | CORE + DRIVE | no: conveyor or two pieces |
| Compact · 290 inset · R1 | 290 × 290 in the frame opening | 3 printed clip bars (T-slot tongue + 5.2 groove) | CORE + DRIVE | yes, cut whole |

- Tiles (3 Tiles → Circuit tiles): `brief` = 1 CORE + 1 DRIVE on every panel (the PCB design brief of 2 Dec 2026), or `4` =
  the first split (IO, BR, CT, DR), kept for comparison. Each tile is 96 × 96, M3 at ± 44 with Ø7 keep-outs, 10 mm standoff.
- CORE: ESP32-S3-WROOM-1-N16R8, 2.7 in OLED (seen through the sheet), 5 IN + 5 OUT jacks (CV 0–2.5 V), RS-485 bus on
  RJ45 IN / THRU, microSD, USB-C, ID switch. DRIVE: XT30 12 V in / through, 6 A buck, PCA9685 + 16 MOSFET channels on
  3.5 mm terminals (rear), 4 MAX98357A amplifiers, strip and pixel outputs, LEVEL / RATE / MIX knobs and 2 toggles.
- A 26-pin ribbon (logic only, ≤ 300 mm) joins them. The panel check says its length.
- Inset needs end anchors: the corner brackets would stand in the plane of the sheet (a check says so).
- The clip bar (printed PETG): a base on the profile face with a tongue in the T-slot, a fin with a 5.2 mm groove for
  the sheet edge, and ears on both lips. At each ear an M3 bolt goes through the front ear, the sheet and the rear ear,
  with a nut; the sheet gets an Ø3.4 hole there, 10 mm from its edge. M4 low-head screws go through the base into
  drop-in T-nuts between the ears. The export pack has each bar as STL and STEP (CadQuery), checked as 1 valid solid.

## Container size and fasteners

- 1 Container → Container length, Container height, Leg height (0 = no legs). Every member length, the joins, the
  supply position, the strips and the cables follow. The feet (base plates) are centred under the legs in x and y.
- Each fastener length comes from what it clamps and is checked against the slot bottom (Tables → frame, check
  "Each fastener …"): sheet M6 × 12, brackets M6 × 12, stack ties M6 × 12, base plates M8 × 25, doubled walls
  M8 × 75 through 2 posts, clip bar ears M3 × 16, clip bar fixing M4 × 12.
- The compact layout puts the 2 modules in the top row and a smaller output field below them.

The frame face is 30 mm wide with both profiles, so the sheet and its screw holes do not change.
Each profile is drawn with its T-slots. The hardware is drawn and counted in Tables → frame: corner brackets with
M6 T-nuts, M8 bolts through the doubled walls, the 4 stack-tie plates of U5 on U3, base plates, the M6 sheet screws
and the Ø16 cable holes in the decks.

## Containers, panels and cables

- The map in group 1 shows the 5 containers as the Rev E front elevation. Click one to edit it.
  Each container has its own output type (`U1 · Lower 1 · colour · output` and so on).
- Panels A and B of a container are the same panel. A is on the front face at the post end; B is A turned to face
  the rear, at the other end. Show → Container draws both; Show → Installation draws all 10 with their own loops.
- Power (brief §5): 12 V hybrid. 1 Container → 12 V supply: a ≥ 100 W Mean Well desktop brick under each box
  (PSU-U1 … U5), or 1 central LRS-350-12 under U3. Each supply feeds panel A's DRIVE (XT30 IN, 16 AWG); XT30 THRU
  passes 12 V to panel B. Each DRIVE bucks 12 V to 5 V (6 A, PTC groups: logic 0.5, strip 3, AUX 2 A); 12 V
  solenoids run from 12 V. The firmware caps (strip ≤ 40 %, ≤ 6 solenoids at once, motors ≤ 60 % PWM, mist ≤ 50 %)
  keep the work at 205 W capped, 223 W after the bucks (18.6 A at 12 V).
- Strips: each panel's DRIVE feeds its own strip (A the top, B the bottom), 3-core 5 V / DATA / GND.
- Bus: RS-485 over Cat5e, CORE RJ45 THRU to the next CORE RJ45 IN: U1-A → U1-B → U2-A … → U5-B, 120 Ω at both ends,
  U1-A is the clock master. Messages: CLOCK, SOLVENT_COLOUR, ALL_OFF, STATUS.
- Patch plan: no cables, a ring on the front panels, a ring on both faces (the default) or A ↔ B pairs. Each cable goes
  from OUT1 to IN1. OUT carries the container's reading as 0 to 2.5 V (MCP4728 → op-amp → 1 kΩ).
- Cable IDs: C01–C05 12 V supply to panel A, C06–C10 A to B, C11–C15 top strips, C16–C20 bottom strips, C21–C29 the
  bus, C30 on patch, M1–M5 mains. Tables → cables gives each route length, the length to buy and the voltage drop.
- Window 7 checks that each cable has 2 ends, each connector has 1 cable at most, each panel has 12 V, the supplies
  carry the capped peak, each 12 V cable drops < 3 %, the bus reaches all 10 COREs, each strip has power and data, and
  each panel passes its own checks (wires, 5 V to each board, drive to each output, channels, buck 6 A, fuse 7.5 A,
  ribbon ≤ 300 mm, M3 keep-outs, GPIO budget).
- Window 9 (Brief) shows the decisions, the budget of each container, the calendar and the open risks. Tables →
  tile BOM (LCSC / DigiKey numbers with their status), order list (+ 20 % spare), budget, calendar, risks. The export
  writes them as CSV and `tiles.json` as the hand-off to `dissolution_pcbs/spec`.
- Decisions of 3 Dec 2026 (the defaults): 12 V Adafruit 412 solenoids (Matthew's advice: no second DRIVE, 0.3 A each,
  at most 6 on at once); one central LRS-350-12 at the centre of the row; PJ-301M-2-B jacks assembled by JLCPCB.
  The 5 V 2776 option stays (4 Outputs → Solenoid type): it needs a second DRIVE on each U4 panel (3 Tiles → Second
  DRIVE tile, `auto`: 8 channels on each, at most 4 on at once, the ribbon's third plug). A compact (inset) panel has
  no room for it: a check says so.

## Patch cable routes (5 Signal → Patch cable route, or window 8)

| Route | Sheet | Cable | Visitor patches |
| --- | --- | --- | --- |
| Face | 10 jack holes | in front of the faces | yes, cable in view |
| Window | 1 window round the jack field (80 × 42) | right-angle plug turns into the gap behind the sheet, then inside | yes, only plug heads in view. Standoff ≥ 27.5 mm |
| Rear | no jack holes | jacks on the rear of the IO tile, all inside | no |
| Weave | 10 jack holes + 2 pass-through holes Ø14 | plug at the face, back in beside the jack row | yes, short loops in view |

Inside, the patch cables cross to the next container under the floor decks, through a Ø20 hole in each deck.

## Cable management (5 Signal → Cable management, or window 8)

Cables have weight. Between 2 supports a cable sags; on a long free span it lies on a deck or on the floor. It bends in
a curve: a turn is only as tight as the part that holds it. The drawing and the lengths to buy follow this.

| Option | Held by | Turns | Check |
| --- | --- | --- | --- |
| Free | the 2 ends and the holes only | wide curves, long sags | cables lie on the floor: the floor check fails |
| Clips | T-slot clips at each turn and every 200 mm | curves R 35, small sags | off the floor |
| Sleeves | printed bend sleeves at each turn, clips every 150 mm | tight R 15 | off the floor |
| Slot | in the T-slot under a slot cover strip, printed corner sleeves | tight R 15, no sag | off the floor, hidden |

Tables → cable parts counts the clips, sleeves, cover strip and cable to buy.

## The panel

- Sheet 400 × 400, margin 30 all round (the frame's own faces, where the screws go), clear field 340 × 340.
- Frame screws M6 on the slot line, 15 from the edge: four in each deck, three in the end post. The fourth edge is free.
- Grid 100. A tile stands with its centre on a crossing of the grid, so a 96 tile clears the margin: nine places, col 1–3 × row 1–3 (row 1 at the bottom).
- Tiles: IO (five data in, five data out, power in and through), BR (controller), CT (LEVEL, RATE, MIX, two switches), DR (sixteen switched outputs, four amplifier channels).
- Outputs: a field of columns × rows at a pitch, anywhere on the sheet. Each has a hole for its leads or hose and two M2 fixings.
- Picking a container sets its output, its post side, and a starting layout. Every figure stays free to change.

## The loop

Twelve seconds, 120 frames, closing on itself. The reading is a stand-in wave per container until field data is loaded.
LEVEL scales it, RATE sets how many passes of the reading fit the loop (one to five), MIX blends in the reading of
the container patched into DATA IN 1.

| Output | What the drive does |
| --- | --- |
| Light | brightness, travelling across the columns, under the brightness cap |
| Motor | duty, each reed a little out of step |
| Air | a dose, then a rest that shortens as the reading rises |
| Solenoid | strike rate, one at a time |
| Sound | density of short grains |

## Export

`Export production pack` writes a zip:

| File | For |
| --- | --- |
| `<name>_sheet.svg` | The laser. 1 : 1 in mm. Black = cut through, blue = scored. Inside holes come before the outline |
| `<name>_tiles.json` | The circuit boards: each tile's outline, fixing holes and the places of jacks, knobs and switches |
| `<name>_power.csv` `_channels.csv` `_wires.csv` `_frame.csv` `_holes.csv` `_parts.csv` `_work.csv` | The tables |
| `<name>_parameters.json` | The state. `?key=value` on the address reproduces it |

## Figures and where they are from

| Figure | Value | From |
| --- | --- | --- |
| Frame face, slot line | 30, 15 | 30 × 120 profile; `isles.institute_exhibitionStructures_tool`, dissolution |
| Corner bracket leg | 60 | the 60 × 60 × 116 bracket of the same tool |
| Sheet stiffness, growth | 3210 MPa, 0.077 mm/m/°C | Perspex cast sheet, typical properties |
| Jack body, bushing | 10, 5.5 | Thonkiconn WQP518MA |
| RGBW pixel | 80 mA at full white | SK6812 RGBW sheet (0.4 W) |
| Coin motor | 90 mA run, 150 mA start, 3 V | Precision Microdrives 310-103 |
| Solenoid | 1.1 A at 5 V | ZHO-0420S |
| Speaker, pump, strip, converter | 0.25–0.35 A, 0.5 A, 26 W/m, 90 % | nominal, to be measured |
