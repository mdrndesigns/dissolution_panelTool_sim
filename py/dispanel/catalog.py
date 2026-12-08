"""What the panels are built from: the five units, the output families, the tile types and the bought
parts whose sizes fix a hole or a height. Every figure that is not Dhiya's own decision names where it
is from; a figure marked NOMINAL has not been measured on the part in hand and is to be checked there."""

# ----------------------------------------------------------------------------------------------- units
# Rev E: the board flush to the left end post on U1 and U3, to the right on U2, U4 and U5. Board B stands
# on the rear face flush to the opposite end, so seen from its own face its post is on the same hand:
# the two panels of a unit are the same panel.
# where: the position in the installation, said in words. tag: the short form for buttons and the map.
UNITS = {
    "U1": dict(stream="COLOUR", sense="SIGHT", family="led", side="left", phase=0.00, tag="Lower 1", where="lower row, left end"),
    "U2": dict(stream="LIGHT", sense="MOTION", family="motor", side="right", phase=0.17, tag="Lower 2", where="lower row, 2nd from left"),
    "U3": dict(stream="SALINITY", sense="SMELL", family="air", side="left", phase=0.41, tag="Lower 3", where="lower row, 3rd from left, under U5"),
    "U4": dict(stream="MOTION", sense="TOUCH", family="sol", side="right", phase=0.63, tag="Lower 4", where="lower row, right end"),
    "U5": dict(stream="TEXTURE", sense="SOUND", family="spk", side="right", phase=0.86, tag="Upper", where="upper level, on U3"),
}

# What a container can be: each data set (with its stand-in wave until field data is loaded) and each sense.
# Any container takes any data set, any sense, any output and either post side.
STREAMS = {"COLOUR": dict(by="RGB / spectral sensor", phase=0.00), "LIGHT": dict(by="lux + UV sensor", phase=0.17),
           "SALINITY": dict(by="conductivity probe", phase=0.41), "MOTION": dict(by="IMU on a float", phase=0.63),
           "TEXTURE": dict(by="hydrophone / contact mic", phase=0.86)}
SENSES = ("SIGHT", "MOTION", "SMELL", "TOUCH", "SOUND")

# Where the tiles and the actuator field stand by default, by the side the post is on (lattice column, row;
# row 1 is the bottom). The tiles keep to the free edge: the frame's corner brackets fill the post corners.
LAYOUT = {
    "left": dict(pos_core="32", pos_drive="31", pos_io="31", pos_brain="32", pos_ctrl="33", pos_drv="21", a_cx=150, a_cy=250),
    "right": dict(pos_core="12", pos_drive="11", pos_io="11", pos_brain="12", pos_ctrl="13", pos_drv="21", a_cx=250, a_cy=250),
}
# The compact panel (inset in the frame, cut whole on the R1): the modules in the top row, the outputs below them.
LAYOUT_COMPACT = {
    "left": dict(pos_core="12", pos_drive="22", pos_io="22", pos_brain="12", pos_ctrl="21", pos_drv="11", a_cx=145, a_cy=85),
    "right": dict(pos_core="22", pos_drive="12", pos_io="12", pos_brain="22", pos_ctrl="11", pos_drv="21", a_cx=145, a_cy=85),
}
COMPACT = dict(mount="inset", pw=290, ph=290, margin=20, grid=100, tile=96, tileset="brief")   # fits the 600 × 300 bed of the R1

# ----------------------------------------------------------------------------------------- output families
# body: the mount's footprint on the front face (diameter, height). wire: the hole its leads or hose pass
# through. screws: two fixings on the x axis, `sx` either side of centre. Currents from the PCB design brief (2 Dec 2026):
#   each = one actuator fully driven (A)   rail = the rail it draws from (5 or 12 V)   max_on = at most this many at once
#   channel: chain = the pixel data line; sink = a DRIVE channel (MOSFET to ground); amp = a MAX98357A; mist = atomiser
#   modules on the 5 V bank, switched by CH01–09 (dissolution_pcbs docs/system.md); the pump on AUX (AUX_GPIO). per_amp: speakers in series on 1 amplifier.
# Parts (DigiKey / LCSC) are the brief's recommendations; "verify" = not confirmed on the vendor page at the time of the brief.
TUBE_OD, TUBE_HOLE = 8.0, 8.6          # the scent tube: 8 mm OD silicone through a Ø8.6 hole (NOMINAL: check the tube bought)
FAMILIES = {
    "led": dict(name="RGBW pixel", part="SK6812RGBW-NW on a custom JLCPCB carrier (LCSC C5160656), 2 × M2 holes, JST-PH in/out",
                body=(12, 5), wire=4.0, screw=2.0, sx=8, each=0.080, rail=5, max_on=None, channel="chain", vact=5,
                buy=dict(qty_per_panel=9, spare=0.2, source="JLCPCB (carrier) + LCSC C5160656", verify="LCSC stock"),
                rule="Each pixel shows the drive as brightness. A wave moves across the columns 3 times in one loop. 70–75 mA at full white."),
    "motor": dict(name="Coin motor", part="Vybronics VC1030B028F, 10 × 3 mm ERM, 3 V, 85 mA max (DigiKey 1670-VC1030B028F-ND)",
                  body=(14, 6), wire=2.5, screw=2.2, sx=9, each=0.085, rail=5, max_on=None, channel="sink", vact=5, duty=0.6,
                  buy=dict(qty_per_panel=9, spare=0.2, source="DigiKey 1670-VC1030B028F-ND", verify="stock counts conflict (8,045 / 522); 9-week lead time"),
                  rule="Each motor runs at a duty that follows the drive. Firmware caps the PWM at 60 %: a 3 V motor on the 5 V bank. Optional 10 Ω in series."),
    "air": dict(name="Scent tube", part="Silicone tube 8 × 6 mm through the sheet in a printed collar; fed by a Grove Water Atomization 101020090 (DigiKey 1597-1304-ND), 5 V ≤ 0.4 A each; Adafruit 4699 air pump (1528-4699-ND) 0.6 A",
                body=(16, 25), wire=TUBE_HOLE, screw=2.2, sx=11, each=0.40, rail=5, max_on=4, channel="mist", vact=5, pump=0.60,
                tube=TUBE_OD,
                buy=dict(qty_per_panel=9, spare=0.2, source="DigiKey 1597-1304-ND × 9 + 1 × 1528-4699-ND per panel; 8 × 6 silicone tube 3 m", verify="no vendor data on oils, dry run, hygiene; collar on a printed sample"),
                rule="Each tube stands in its own hole. Its atomiser mists in bursts: at most 4 of the 9 at once, 50 % of each 60 s at most, off when the water is low. The pump runs with the mist."),
    "sol": dict(name="Solenoid", part="Adafruit 412 push-pull, 12 V, 250–300 mA (confirm the coil: 40 / 48 Ω listings conflict)",
                body=(14, 22), wire=2.5, screw=2.2, sx=10, each=0.30, rail=12, max_on=6, channel="sink", vact=12,
                buy=dict(qty_per_panel=9, spare=0.2, source="DigiKey, search Adafruit 412", verify="DigiKey P/N and coil resistance"),
                rule="The drive sets the strike rate. A strike is a 200 ms pulse. At most 6 solenoids are on at once, and each coil is on 20 % of the time at most."),
    "spk": dict(name="Micro speaker", part="Same Sky CMS-28528N-L152, 28 mm, 8 Ω, 2 W (DigiKey 102-3841-ND); 3 in series on each MAX98357A",
                body=(28, 8), wire=2.5, screw=2.2, sx=16, each=0.15, rail=5, max_on=None, channel="amp", vact=5, per_amp=3,
                buy=dict(qty_per_panel=9, spare=0.2, source="DigiKey 102-3841-ND", verify="no mounting holes: laser-cut clamp ring"),
                rule="The drive sets how many speaker groups play a short grain in each frame, and the grain level. 3 speakers in series (24 Ω) on each of 3 amplifiers; the 4th amplifier is spare."),
}
# The 5 V solenoid alternative of the brief: Adafruit 2776 (ZHO-0420S class), 1.1 A. It needs a second DRIVE tile on each
# U4 panel (8 channels each) or at most 4 on at once; even then the 5 V budget passes 6 A, which the checks show.
SOL_5V = dict(name="Solenoid (5 V)", part="Adafruit 2776 mini push-pull, 5 V, 1.1 A, 4.5 Ω (DigiKey: search Adafruit 2776)",
              each=1.10, rail=5, max_on=4, vact=5, buy=dict(qty_per_panel=9, spare=0.2, source="DigiKey, search Adafruit 2776", verify="DigiKey P/N"),
              rule="The drive sets the strike rate. A strike is a 200 ms pulse. At most 4 solenoids are on at once: 1.1 A each on the 5 V bank.")
# The field a container starts with: columns, rows, pitch. Decided 8 Dec 2026: a 3 × 3 grid of 9 on every panel, whatever the
# output (the brief's 16 / 4 / 8 are superseded). Pitch 75 on the 400 sheet: the field is 150 square, as the 4 × 4 at 50 was.
GRID_N = 3
ARRAYS = {f: (GRID_N, GRID_N, 75) for f in ("led", "motor", "air", "sol", "spk")}
ARRAYS_COMPACT = {f: (GRID_N, GRID_N, 45) for f in ("led", "motor", "sol", "spk")} | {"air": (GRID_N, GRID_N, 55)}
FAMILY_OPTIONS = [["led", "Light"], ["motor", "Motor"], ["air", "Mist"], ["sol", "Solenoid"], ["spk", "Sound"]]

# ------------------------------------------------------------------------------------------------- tiles
# A tile is one circuit board behind the sheet. `parts` are in the tile's own frame (centre 0, 0; x right, y up;
# seen from the front of the panel). A part with a `hole` comes through the sheet; `label` is scored beside it.
# A part with rear=True is on the wiring side (inside the container): terminals, XT30, RJ45, the ribbon header.
# idle = what the tile draws from 5 V with nothing driven. Brief §4: 96 × 96, M3 at (±44, ±44), 10 mm standoff.
JACK_HOLE, KNOB_HOLE, SWITCH_HOLE = 6.4, 7.5, 6.2
# What stands on the face round each hole once it is in use, as a radius: a patch plug, a knob cap, a toggle bat / nut.
CLEAR = {"jack_in": 5.0, "jack_out": 5.0, "knob": 8.0, "switch": 4.5, "toggle": 6.0}
KNOB_CAP = 14.0
M3_KEEPOUT = 7.0            # mm, Ø keep-out round each M3 hole (brief §4.1)
OLED = dict(part="Newhaven NHD-2.7-12864WDW3, 2.7 in, 128 × 64, white, SSD1322, SPI", w=82.0, h=47.5, digikey="NHD-2.7-12864WDW3-ND",
            stack=4.5)      # mm from the tile's front face to the glass, raised on its own standoffs, NOMINAL
_JACKS = ([dict(id=f"IN{i + 1}", kind="jack_in", x=-32 + 16 * i, y=36, hole=JACK_HOLE, label=f"IN{i + 1}") for i in range(5)]
          + [dict(id=f"OUT{i + 1}", kind="jack_out", x=-32 + 16 * i, y=20, hole=JACK_HOLE, label=f"OUT{i + 1}") for i in range(5)])
# Rear connectors, real sizes along the edge × into the board: 2-pole 3.5 mm header 8.5 × 7.5, 3-pole 12 × 7.5, 3-pole 5.08 mm 17.2 × 8.5,
# XT30PW right-angle 10.5 × 9, 2 × 13 shrouded box header 38.5 × 8.9, RJ45 16 × 21.5, USB-C 9 × 7.5. 9 mm pitch leaves 0.5 between headers;
# every edge keeps inside ± 40.5 (the M3 keep-outs at ± 44, Ø7). The engine checks each edge (check "edges").
CONN = dict(t2=(8.5, 7.5), t3=(12.0, 7.5), t3w=(17.2, 8.5), xt30=(10.5, 9.0), ribbon=(38.5, 8.9), rj45=(16.0, 21.5), usb=(9.0, 7.5))
_CH = ([dict(id=f"CH{i + 1:02d}", kind="term", x=-31.5 + 9 * i, y=-44, w=CONN["t2"][0], h=CONN["t2"][1], rear=True, edge="bottom") for i in range(8)]
       + [dict(id=f"CH{i + 9:02d}", kind="term", x=-44, y=-31.5 + 9 * i, w=CONN["t2"][1], h=CONN["t2"][0], rear=True, edge="left") for i in range(8)])
TILES = {
    "core": dict(code="CORE", name="Brain + patch", idle=0.45, layers=4, parts=_JACKS + [
        dict(id="OLED", kind="oled", x=0, y=-16, w=OLED["w"], h=OLED["h"]),       # brief: y ≈ −12; −16 leaves room for the OUT names under a jack window
        dict(id="STATUS", kind="pixel", x=44, y=-44 + 14, w=5, h=5),
        dict(id="MCU", kind="chip", x=-30, y=-40, w=18, h=25.5, rot=90),
        dict(id="SD", kind="chip", x=-6, y=-40, w=14, h=15),
        dict(id="RIBBON", kind="ribbon", x=0, y=43.5, w=CONN["ribbon"][0], h=CONN["ribbon"][1], rear=True, edge="top"),
        dict(id="RJ45-IN", kind="rj45", x=-37, y=-24, w=CONN["rj45"][1], h=CONN["rj45"][0], rear=True, edge="left"),
        dict(id="RJ45-THRU", kind="rj45", x=37, y=-24, w=CONN["rj45"][1], h=CONN["rj45"][0], rear=True, edge="right"),
        dict(id="USB", kind="usb", x=0, y=-44, w=CONN["usb"][0], h=CONN["usb"][1], rear=True, edge="bottom"),
        dict(id="ID", kind="dip", x=20, y=-30, w=10, h=8, rear=True)]),
    "drive": dict(code="DRIVE", name="Power + actuators", idle=0.05, layers=2, channels=16, amps=4, parts=(
        [dict(id=n, kind="knob", x=-28 + 28 * i, y=22, hole=KNOB_HOLE, label=n) for i, n in enumerate(("LEVEL", "RATE", "MIX"))]
        + [dict(id="ACT", kind="toggle", x=-16, y=-14, hole=SWITCH_HOLE, label="ACT"), dict(id="MODE", kind="toggle", x=16, y=-14, hole=SWITCH_HOLE, label="MODE")]
        + [dict(id="BUCK", kind="chip", x=0, y=4, w=16, h=12), dict(id="SINK", kind="chip", x=-30, y=-30, w=22, h=12), dict(id="PWM", kind="chip", x=0, y=-30, w=8, h=10),
           dict(id="AMP", kind="chip", x=30, y=-30, w=22, h=12)]
        + _CH
        + [dict(id="XT30-IN", kind="xt30", x=43.5, y=34, w=CONN["xt30"][1], h=CONN["xt30"][0], rear=True, edge="right"),
           dict(id="XT30-THRU", kind="xt30", x=43.5, y=22, w=CONN["xt30"][1], h=CONN["xt30"][0], rear=True, edge="right"),
           dict(id="AUX", kind="term", x=44, y=11, w=CONN["t2"][1], h=CONN["t2"][0], rear=True, edge="right"),
           dict(id="PIXEL", kind="term", x=44, y=0, w=CONN["t3"][1], h=CONN["t3"][0], rear=True, edge="right"),
           dict(id="STRIP", kind="term", x=43.5, y=-16, w=CONN["t3w"][1], h=CONN["t3w"][0], rear=True, edge="right"),
           dict(id="RIBBON", kind="ribbon", x=-19.5, y=43.5, w=CONN["ribbon"][0], h=CONN["ribbon"][1], rear=True, edge="top")]
        + [dict(id=f"AUDIO{i + 1}", kind="term", x=6 + 9 * i, y=44, w=CONN["t2"][0], h=CONN["t2"][1], rear=True, edge="top") for i in range(4)])),
    # the first split (1 Dec 2026), kept for comparison
    "io": dict(code="IO", name="Power + data", idle=0.01, parts=(
        [dict(id=f"IN{i + 1}", kind="jack_in", x=-32 + 16 * i, y=30, hole=JACK_HOLE, label=f"IN{i + 1}") for i in range(5)]
        + [dict(id=f"OUT{i + 1}", kind="jack_out", x=-32 + 16 * i, y=4, hole=JACK_HOLE, label=f"OUT{i + 1}") for i in range(5)]
        + [dict(id="XT30-IN", kind="xt30", x=-22, y=-28, w=9, h=10.5, rear=True), dict(id="XT30-THRU", kind="xt30", x=22, y=-28, w=9, h=10.5, rear=True),
           dict(id="BUCK", kind="chip", x=0, y=-28, w=20, h=12)])),
    "brain": dict(code="BR", name="Controller", idle=0.12, parts=[
        dict(id="MCU", kind="chip", x=-18, y=8, w=18, h=25.5), dict(id="SD", kind="chip", x=20, y=18, w=14, h=15),
        dict(id="USB", kind="usb", x=20, y=-22, w=9, h=7.5, rear=True), dict(id="CV", kind="chip", x=-18, y=-26, w=24, h=10),
        dict(id="RIBBON", kind="ribbon", x=0, y=42, w=36, h=9, rear=True),
        dict(id="RJ45-IN", kind="rj45", x=-34, y=-34, w=16, h=22, rear=True), dict(id="RJ45-THRU", kind="rj45", x=34, y=-34, w=16, h=22, rear=True)]),
    "ctrl": dict(code="CT", name="Controls", idle=0.01, parts=(
        [dict(id=n, kind="knob", x=-28 + 28 * i, y=16, hole=KNOB_HOLE, label=n) for i, n in enumerate(("LEVEL", "RATE", "MIX"))]
        + [dict(id="ACT", kind="toggle", x=-16, y=-22, hole=SWITCH_HOLE, label="ACT"), dict(id="MODE", kind="toggle", x=16, y=-22, hole=SWITCH_HOLE, label="MODE")])),
    "drv": dict(code="DR", name="Driver", idle=0.02, channels=16, amps=4, parts=[
        dict(id="SINK", kind="chip", x=0, y=10, w=44, h=12), dict(id="AMP", kind="chip", x=0, y=-14, w=44, h=12),
        dict(id="RIBBON", kind="ribbon", x=0, y=42, w=36, h=9, rear=True)] + _CH
        + [dict(id="STRIP", kind="term", x=43.5, y=31.5, w=8.5, h=17.2, rear=True, edge="right"), dict(id="AUX", kind="term", x=44, y=17, w=7.5, h=8.5, rear=True, edge="right"),
           dict(id="PIXEL", kind="term", x=44, y=5.5, w=7.5, h=12, rear=True, edge="right")]
        + [dict(id=f"AUDIO{i + 1}", kind="term", x=44, y=-6 - 9 * i, w=7.5, h=8.5, rear=True, edge="right") for i in range(4)]),
}
# The brief's exception: 5 V solenoids (1.1 A) need a second DRIVE tile on each U4 panel, 8 channels each.
TILES["drive2"] = dict(TILES["drive"], code="DRIVE 2", name="Second DRIVE: CH09–16")
DRIVE2_POS = {"face": {"left": "21", "right": "21"}, "inset": {"left": "off", "right": "off"}}     # where "auto" puts it: beside DRIVE, so the 3-plug ribbon stays under 300
TILESETS = {"brief": ("core", "drive", "drive2"), "4": ("io", "brain", "ctrl", "drv")}
TILE_ORDER = TILESETS["brief"]
# The ribbon between CORE and DRIVE: 2 × 13, 2.54 mm, shrouded and keyed, logic only, ≤ 300 mm (brief §4.4).
RIBBON = dict(pins=26, max_mm=300.0, pitch=2.54, pinout=[
    (1, "+5V_LOG"), (2, "+5V_LOG"), (3, "GND"), (4, "GND"), (5, "I2C0_SDA"), (6, "I2C0_SCL"), (7, "GND"), (8, "INT_n"),
    (9, "ACT_OE_n"), (10, "AMP_SD_n"), (11, "GND"), (12, "LED_D0 (pixels)"), (13, "LED_D1 (strip)"), (14, "LED_D2 (spare)"),
    (15, "GND"), (16, "I2S0_BCLK"), (17, "I2S0_WS"), (18, "I2S0_DOUT"), (19, "GND"), (20, "I2S1_BCLK"), (21, "I2S1_WS"),
    (22, "I2S1_DOUT"), (23, "GND"), (24, "AUX_GPIO (pump PWM / spare)"), (25, "HEARTBEAT (watchdog)"), (26, "GND")])
# The rear terminals of DRIVE: 3.5 mm pluggable screw terminals, 2 poles for each channel, 8 channels on each of 2 edges.
TERMINALS = dict(pitch=3.5, poles_per_channel=2, per_edge=8, header_mm=8.5, header_pitch_mm=9.0, window_mm=81.0, sizes=CONN,
                 edges={"bottom": "CH01–CH08 (8 × 2-pole headers at 9 mm)", "left": "CH09–CH16 (8 × 2-pole headers at 9 mm)",
                        "right": "XT30 IN, XT30 THRU, 5 V AUX (2 poles), PIXEL (3 poles), STRIP (3 poles, 5.08 mm)", "top": "ribbon 2 × 13, AUDIO 4 × 2 poles"},
                 part="KF2EDGR-3.5 / 15EDGRC-3.5 class, ≥ 6 A per pole, 16–26 AWG, ferrules", verify="not verified on LCSC")
GPIO = dict(budget=33, used=31, note="ESP32-S3 N16R8: octal PSRAM takes GPIO35–37. SDMMC 6, OLED SPI 5, I2C × 2 = 4, I2S × 2 = 6, LED data 3, RS-485 3, probe 1, OE 1, AMP_SD 1, INT 1.")

# Thonkiconn 3.5 mm jack (WQP518MA): body about 10 mm above the board, bushing 5.5 mm long, 6 mm across
# (Amplified Parts' dimensions for the Qingpu part). NOMINAL until measured on the jacks bought.
JACK_BODY, JACK_BUSH = 10.0, 5.5

# ------------------------------------------------------------------------------------------ sheet and frame
ACRYLIC_E = 3210.0          # MPa, flexural modulus of cast sheet (Perspex typical properties)
ACRYLIC_ALPHA = 0.077       # mm per m per degree C (the same sheet)
ACRYLIC_RHO = 1.19e-6       # kg per mm3
PROFILE_T = 30.0            # the 30 x 120 profile's thin side: deck thickness, post thickness, and the slot line at 15

# ------------------------------------------------------------------------------------- container system, Rev E
# Five units of 800 x 240 x 400. U1 to U4 stand in a row on twin legs, U5 stands on U3. Installation frame:
# x along the row, y from the front face to the rear face, z up from the floor.
UNIT_L, UNIT_D, UNIT_H, LEG_H = 800.0, 240.0, 400.0, 400.0
PLACE = {"U1": (0, 1), "U2": (1, 1), "U3": (2, 1), "U4": (3, 1), "U5": (2, 2)}      # slot in the row (× box length), level
BASE_PLATE = (90.0, 240.0, 10.0)            # one under each leg pair
# Two ways to make the box frames. 30120: two 30 x 120 side by side close each deck and each end (Rev E).
# 3030: 30 x 30 members with gaps between them; the count across the 240 depth is a control.
PROFILES = {"30120": "30 × 120", "3030": "30 × 30"}
BRACKET_DEPTH = {"30120": 116.0, "3030": 26.0}          # 3030 figure NOMINAL
# Cross-section of each profile for the drawing: T-slots every 30 mm on each face (30 series: opening 8.2, depth 9).
PROFILE_SECTION = {"30120": dict(a=30.0, b=120.0, pitch=30.0, slot=8.2, depth=9.0),
                   "3030": dict(a=30.0, b=30.0, pitch=30.0, slot=8.2, depth=9.0)}
# The hardware of the frame. Counts follow from the rules in engine.structure(). NOMINAL where marked.
HARDWARE = {
    "bracket": "Corner bracket 90°, 60 × 60 × {depth:g}",
    "bracket_fix": "Screw M6 × 12 + T-nut M6, 30 series",
    "join": "Bolt M8 × 70 + nut + 2 washers, through 2 posts",                # length NOMINAL
    "tie": "Flat joining plate 90 × 60 × 5, steel",                           # size NOMINAL
    "tie_fix": "Screw M6 × 12 + T-nut M6, 30 series",
    "plate_fix": "Screw M8 × 20 into the tapped leg end",                     # NOMINAL: tap the profile's centre bore
    "sheet_fix": "Screw M6 × {len:g} button head + washer + T-nut M6",
    "deck_hole": "Cable hole Ø16 through a deck, drilled",
    "anchor": "End anchor fastener, 30 series, M6 (inside the profile end)",
    "clipbar": "Clip bar, printed PETG: T-slot tongue + {groove:g} mm groove for the sheet",
}
JOINS = (1, 2, 3)                          # the doubled walls of the lower row, × box length (Rev E: M8 thru-bolts, 2 per post pair)
STACK = ("U5", "U3")                       # U5 stands on U3: 4 flat plates tie the decks (Rev E)

# ---------------------------------------------------------------------------------- power + data, installation
# Brief §5: 12 V hybrid. One 12 V supply for each container feeds panel A's DRIVE (XT30 IN); XT30 THRU passes it to
# panel B. Each DRIVE bucks 12 V to 5 V (6 A). 12 V solenoids run from 12 V. Data: RS-485 over RJ45, CORE to CORE.
POWER = dict(v=12.0, buck_a=6.0, buck_eff=0.90, fuse_in=7.5, xt30_a=15.0, logic_a=0.50, bank_link_a=2.0,
             ptc=dict(log=0.5, strip=3.0, aux=2.0), wire="16 AWG silicone", mohm_per_m=13.0, drop_max=0.03,
             inrush_ms=500)       # actuator enable staggered by ID × 500 ms
SUPPLIES = {
    "unit": dict(name="Mean Well 12 V ≥ 100 W desktop (GST-class), 1 for each container", w=100.0, v=12.0, size=(150.0, 62.0, 32.0),
                 note="Mains stays in the certified brick with an IEC cord. Exact model, DigiKey.sg stock and price: not verified.", fan=False),
    "central": dict(name="Mean Well LRS-350-12, 12 V 29 A 348 W, 1 for all (DigiKey ~US$32.50, LCSC C95190)", w=348.0, v=12.0, size=(215.0, 115.0, 30.0),
                    note="Built-in fan: audible near the sound panel. Open terminals: a covered, strain-relieved installation.", fan=True),
}
MAINS = dict(strip="6-way power strip with individual fuses", iec="IEC C13 cord 1.8 m", note="All public-side voltages ≤ 12 V DC (SELV).")
BUS = dict(name="RS-485 half duplex, SP3485EN (LCSC C8963, basic), RJ45 IN / THRU, Cat5e patch leads", max_m=100.0,
           order="A then B in each container, U1 to U5", master="U1-A (ID 1) is the clock master", term="120 Ω jumper at both chain ends",
           messages=("CLOCK/TICK", "SOLVENT_COLOUR", "ALL_OFF/SAFE", "STATUS poll"))
# The ambient strip of each panel: face A drives the top strip, face B the bottom strip. SK6812 RGBW, 60 LED/m ASSUMED.
STRIP = dict(part="SK6812 RGBW strip, 60 LED/m (assumed: confirm the strip)", led_a=0.080, per_m=60, cap=0.4, cable="3-core 5 V / DATA / GND, 20 AWG",
             y_from_face=None)   # the strips lie at mid depth, under the roof deck and on the floor deck
DECK_HOLE = (25.0, 60.0)    # x from the unit centre, y from the front face: the 12 V cable enters each container here
STRIP_DROP = 3.0            # the strips: 3 below the roof deck, 3 above the floor deck
CABLE_CM = (15, 30, 45, 60, 90, 120, 150, 200, 250, 300, 400, 500)      # lengths to buy
CV_MAX = 2.5                # V, the patch jacks: analog CV 0 to 2.5 V (brief §1), MCP4728 codes capped at 2.5 V

# ------------------------------------------------------------------------------------- patch cable routing
# How a patch cable reaches its jack, and where it runs. Each choice changes the sheet, the standoff and the cables.
ROUTES = {
    "face": dict(name="Face · outside", sheet="1 round hole for each jack (Ø{jack:g})",
                 runs="In front of the sheets, from plug to plug.", visitor="Yes: patch at the face, the cable is in view.",
                 good="The Rev E idea: the visitor sees and traces each cable. Simple to cut.",
                 bad="Cables hang across the faces and the openings. They catch, and they cover the outputs."),
    "window": dict(name="Window · recessed jacks", sheet="1 window around the jack field ({w:g} × {h:g}, r 3) in place of 10 holes",
                   runs="The plug goes in through the window. A right-angle plug turns the cable into the gap behind the sheet, then into the container.",
                   visitor="Yes: patch through the window. Only the plug heads are in view.",
                   good="The faces stay clear. 1 cut in place of 10. The jack field reads as one object.",
                   bad="A deeper standoff (≥ {need:g} mm) for all tiles: longer knob and switch shafts. Right-angle plugs only."),
    "rear": dict(name="Rear · jacks face inside", sheet="No jack holes",
                 runs="The jacks are on the rear of the IO tile. All cables stay inside the containers and under the decks.",
                 visitor="No: the patch is set at the build. Change it from inside.",
                 good="Nothing on the faces. No cable is in view. The jacks are safe from visitors.",
                 bad="No visible patching. The IO tile is a different board (jacks on its rear face)."),
    "weave": dict(name="Weave · in and out", sheet="1 round hole for each jack (Ø{jack:g}) + 2 pass-through holes (Ø{pass_d:g})",
                  runs="The plug is in the face. The cable goes back in through a pass-through hole beside the jack row and runs inside.",
                  visitor="Yes: patch at the face. Only short loops are in view.",
                  good="Visible patching with clear faces. The standard straight plugs fit.",
                  bad="2 more holes on each sheet. The plug head must go through the pass-through hole."),
}
PLUG_RA_EXIT = 8.0          # mm, the cable centre of a right-angle 3.5 mm plug above the jack bushing, NOMINAL
PATCH_CABLE_D = 4.0         # mm, patch cable diameter, NOMINAL
WINDOW_PAD = 6.0            # mm, the window edge from the outer jack centres (plug body radius 5 + 1 clear): the M3 holes are 8 above the IN row
PASS_D = 14.0               # mm, the pass-through hole: a straight 3.5 mm plug head goes through it
# How the cables are held. A cable has weight: between 2 supports it sags, and on a long free span it lies on the
# floor or on a deck. It bends in a curve, not at a corner: a corner is only as tight as the part that holds it.
# slack: extra cable length in a free span (it sets the sag). radius: the bend at a support. pitch: a clip every … mm.
CABLE_MODES = {
    "free": dict(name="Free · hang and drape", slack=0.12, radius=40.0, pitch=0.0,
                 hold="Nothing. The cable is held only at its 2 ends and where it goes through a hole.",
                 parts="No parts.", good="Fast. No parts to make or buy. Easy to change a patch.",
                 bad="Cables sag between the containers and lie on the floor: a trip hazard in a public room. Loops hang into the openings."),
    "clips": dict(name="Clips · on the T-slots", slack=0.015, radius=35.0, pitch=200.0,
                  hold="A clip in the T-slot of a profile at each turn and every 200 mm along a run. The cable makes a natural curve at a turn.",
                  parts="T-slot cable clips, 30 series (bought or printed in PETG).", good="Neat and quick. The clips push into the slot. The cable stays off the floor.",
                  bad="Small sags between clips. The turns are wide curves (R 35)."),
    "sleeves": dict(name="Sleeves · printed bend guides", slack=0.005, radius=15.0, pitch=150.0,
                    hold="A printed sleeve at each turn holds a tight bend (R 15). Clips every 150 mm along a run.",
                    parts="Printed bend sleeves (PETG, clip on the cable and into the T-slot) + T-slot clips.",
                    good="Tight, exact turns. The route looks drawn. The bend radius is controlled, so the cable is not damaged.",
                    bad="1 printed part at each turn. More parts to print and fit."),
    "slot": dict(name="Slot · in the T-slot, covered", slack=0.0, radius=15.0, pitch=0.0,
                 hold="The cable lies in the T-slot along each profile, under a slot cover strip. A printed corner sleeve at each turn.",
                 parts="Slot cover strip, 30 series (cut to length) + printed corner sleeves.",
                 good="The cable is hidden in the frame. No sag. Very clean.",
                 bad="Only cables of Ø ≤ 6 fit a 30 series slot (8.2 opening). The cover must come off to change a cable."),
}
FLOOR_Z = -10.0             # the floor: under the base plates
DECK_PATCH_HOLE = (-25.0, 180.0, 20.0)

# The inset mount: the sheet stands inside the frame opening, in the plane of the frame face. Printed PETG clip bars
# go into the T-slots of the decks and the post; a 5.2 mm groove in each bar holds the edge of the sheet.
# The clip bar, printed in PETG. Section (u across the bar from the frame face, v from the profile face toward the sheet):
#   a base on the profile face, a tongue in the T-slot at u = 15, a fin with a groove that takes the sheet edge, and
#   ears on both lips at each bolt: an M3 bolt goes through the front ear, the sheet and the rear ear, with a nut.
#   M4 screws through the base into drop-in T-nuts fix the bar to the profile, between the ears.
CLIP = dict(gap=10.0, lip=3.0, groove=5.2, engage=6.0, base=4.0, base_w=30.0, tongue_w=8.0, tongue_d=3.0, slot_u=15.0,
            ear=16.0, ear_w=16.0, ear_hole=3.4, hole_at=10.0, pitch=90.0, end=20.0, fix_hole=4.5, fix_head=7.5, depth=30.0)
# Fasteners: the length comes from what they clamp. Thread in a T-nut 5 (M6), 4 (M4); slot depth under the face 9.
SLOT_DEPTH, TNUT_THREAD = 9.0, {"M4": 4.0, "M6": 5.0}
STD_LEN = {"M3": (8, 10, 12, 14, 16, 18, 20, 25, 30), "M4": (6, 8, 10, 12, 14, 16, 20, 25), "M6": (8, 10, 12, 14, 16, 20, 25, 30),
           "M8": (16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100)}
WASHER = {"M3": 0.5, "M4": 0.8, "M6": 1.6, "M8": 1.6}
NUT = {"M3": 2.4, "M4": 3.2, "M6": 5.2, "M8": 6.8}
FRAME_DIMS = dict(box_l=800.0, box_h=400.0, leg_h=400.0)       # Rev E   # x from the unit centre, y from the front face, Ø: the internal patch cables pass here

# ------------------------------------------------------------------------------------------ the brief: BOM and plan
# Tile BOMs (brief §4). status: basic / extended / digikey / verify. Each extended part adds a US$3.07 feeder fee per order.
BOM = {
    "core": [
        ("MCU", "ESP32-S3-WROOM-1-N16R8", "LCSC C2913202", "extended", "stock ~19k; check on order day"),
        ("ADC", "ADS1115IDGSR × 2 (16-bit, 4 ch): 5 CV in + ID ladder + 5 V monitor", "LCSC C37593", "extended", "stock ~26k"),
        ("DAC", "MCP4728-E/UN × 2 (12-bit, 4 ch): 5 CV out + 3 spare", "LCSC C108207", "extended", "stock not captured"),
        ("Op-amp", "Rail-to-rail quad op-amp, MCP6004 / TLV9004 class, at 5 V", "LCSC —", "verify", "part not chosen"),
        ("Bus", "SP3485EN-L/TR + 120 Ω termination jumper + failsafe bias", "LCSC C8963", "basic", ""),
        ("Jacks", "XKB PJ-301M-2-B mono, tip switch × 10, assembled (decided 3 Dec 2026)", "LCSC C381126", "verify", "check LCSC stock on order day"),
        ("Display", "NHD-2.7-12864WDW3 on a 1 × 20 header, raised on standoffs", "DigiKey NHD-2.7-12864WDW3-ND", "digikey", "2,036 in stock; 18-week lead time if it runs out"),
        ("3.3 V", "LDO 1 A class (AMS1117-3.3)", "LCSC —", "verify", "LCSC number not verified"),
        ("Protection", "BAT54S clamps, 5 V TVS at each jack (ESD9B class), PTC 0.5 A on 5V_LOG", "LCSC —", "verify", "numbers not verified"),
        ("RJ45", "RJ45 IN / THRU × 2", "LCSC —", "verify", "number not verified"),
        ("Ribbon", "2 × 13 shrouded keyed box header", "LCSC —", "verify", "number not verified"),
        ("microSD", "SDMMC 4-bit socket", "LCSC —", "verify", "number not verified"),
        ("USB", "USB-C, CC 5.1 kΩ, ESD", "LCSC —", "verify", ""),
        ("ID", "4-bit DIP switch (unit 1–5 + face), read as an analog ladder", "LCSC —", "verify", ""),
    ],
    "drive": [
        ("Power in / thru", "Amass XT30PW-M30.G.Y right-angle × 2 (15 A, 16–20 AWG)", "LCSC C431092", "extended", "~20k stock; verify the mating sex"),
        ("Buck", "TPS56637RPAR, 4.5–28 V in, 6 A (alternative SY8205FCC C111875, 5 A, different footprint)", "LCSC C841386", "extended", "stock 1,450 in one snapshot, 0 in another"),
        ("PWM", "PCA9685PW,118, 16 ch (same-footprint alternative PCA9685PW/Q900,118 C92206)", "LCSC C2678753", "extended", "one snapshot showed out of stock"),
        ("Switch", "AO3400A SOT-23 × 16 + 100 Ω gate + 100 kΩ pull-down", "LCSC C20917", "basic", ""),
        ("Flyback", "SS34 SMA 3 A Schottky × 16", "LCSC C8678", "basic", ""),
        ("LED level shift", "SN74AHCT1G125DBVR × 3 + 33 Ω series", "LCSC C7484", "extended", "~7.7k stock; avoid Nexperia C12495 (6 in stock)"),
        ("Audio", "MAX98357AETE+T × 4, I2S mono class-D", "LCSC C910544", "extended", "past stock-outs at JLCPCB: check on order day"),
        ("Monitor", "INA226-class 12 V current / voltage monitor + NTC", "LCSC —", "verify", "number not verified"),
        ("Knobs", "ADS1115 (0x49) reads LEVEL, RATE, MIX and the 2 toggles", "LCSC C37593", "extended", ""),
        ("Bulk", "1000 µF / 25 V on 12 V; 470 µF on each VACT bank; 220 µF on the strip output", "LCSC —", "verify", ""),
        ("Protection", "Reverse-polarity P-FET; 7.5 A fuse or eFuse; PTC 0.5 A log, 3 A strip, 2 A AUX", "LCSC —", "verify", ""),
        ("Terminals", "3.5 mm pluggable, KF2EDGR-3.5 / 15EDGRC-3.5 class, ≥ 6 A per pole", "LCSC —", "verify", "not verified on LCSC"),
        ("Watchdog", "Retriggerable monostable: releases OE if HEARTBEAT stops", "LCSC —", "verify", "part not selected"),
        ("Links", "2512 0 Ω: VACT 5 V / 12 V for each bank, series R per channel", "LCSC —", "basic", "hand-fitted at install"),
    ],
}
# JLCPCB (brief §8): economic PCBA setup + stencil, feeder fee for each unique extended part, THT labour.
JLCPCB = dict(setup=8.18, stencil=1.53, feeder=3.07, tht=3.58, joint=0.0164, tiles_each=12, express="DHL / FedEx express to Singapore")
# The calendar (brief §8).
CALENDAR = [
    ("3–6 Dec 2026", "Freeze the brief. DigiKey.sg order 1: actuator samples (2 of each family), 2 × NHD-2.7, Grove atomisers, 4699 pumps, speakers, the fallback kit. Order the jacks."),
    ("6–12 Dec", "Claude Code + KiCad 10: schematics, scripted placement from tiles.json, ERC / DRC, then a human pin-by-pin netlist review."),
    ("12–15 Dec", "Order rev A at full quantity (12 CORE + 12 DRIVE, assembled) + pixel carriers. Express shipping. Check the stock of every LCSC part on order day."),
    ("15–20 Dec", "DigiKey.sg order 2: full actuator quantities and the supplies."),
    ("22–30 Dec", "Boards arrive. Bring-up: power, thermal (U4 at 6 solenoids for 2 h; U3 for 2 h), bus across 10 tiles."),
    ("31 Dec – 8 Jan 2027", "Bodge fixes. If fatal, order rev B by 5 Jan with express (Chinese New Year 6 Feb: factories slow from late January)."),
    ("9–17 Jan", "Install in U1–U5, cable management, 2-day soak test at show hours."),
    ("18–20 Jan", "Final safety walk-through, spares kit (2 CORE, 2 DRIVE, fuses, actuators)."),
    ("21 Jan", "Opening."),
]
# Open decisions and risks (brief §10).
RISKS = [
    ("U4 solenoid", "12 V Adafruit 412 (recommended, no extra tile) or 5 V 2776 (second DRIVE on each U4 panel, or ≤ 4 at once). 4 Outputs → Solenoid type shows both."),
    ("3 × 3 field", "Decided 8 Dec 2026: 9 outputs on every panel. DRIVE keeps 16 channels (9 used); the speakers go 3 in series on 3 amplifiers; the mist panel has 9 tubes on CH01–09 and the pump on AUX, at most 4 misting at once."),
    ("U2 motion", "Coin ERMs are felt more than seen. Accept the buzz, add acrylic flags, or switch to gear motors."),
    ("Water in a public gallery", "Sealed reservoir behind the electronics, drip tray, distilled water, emptied daily. Test oils on a spare disc and an acrylic offcut. The 65 V-peak transducer wiring must be enclosed."),
    ("Thermal", "Solenoid coils, the buck and the MOSFETs behind acrylic with little airflow: 2-hour soak tests at the caps, log the NTC."),
    ("Acoustic", "Amp gain limited in firmware. The LRS-350 fan and 1.5 kHz PWM whine are audible: decide if that is part of the work."),
    ("Electrical safety", "All public-side voltages ≤ 12 V DC. Mains only inside listed supplies. Every output fused. Earth the frames if a class I supply is used."),
    ("Supply chain", "Adafruit 4776 (18 weeks) and CMS0281KLX (19 weeks) are out. Re-check LCSC stock on order day for C2913202, C2678753, C910544, C841386, C37593."),
    ("Tests before opening", "Every channel at its cap for 2 h; hot-patching of all jacks; ALL_OFF from any panel; watchdog release; supply loss of one container; 10-panel cold start; mist leak test overnight."),
]
# The fallback kit (brief §8, order 1): breakout boards that stand in for a failed tile.
FALLBACK = ["2 × ESP32-S3 dev board", "PCA9685 breakouts", "MOSFET boards", "MAX98357A breakouts"]

# ------------------------------------------------------------------------------------ system simulation
# The narrowest copper on each DRIVE power path (sim.py, IPC-2221). `routed` was measured on drive.kicad_pcb of 7 Dec 2026
# (dissolution_pcbs docs/audit_2026-12-07.md, B2–B7); `asked` is what tools/route_drive.py asks for. After a re-route,
# measure again and update `routed`, or the "As routed" board state shows the old boards. `cur` names the current it carries.
NECKS = [
    dict(id="N1", net="+12V_P", what="P-FET to shunt, through the INA226 pin", routed=0.20, asked=1.95, len=6.8, cur="i12"),
    dict(id="N2", net="BUCK_SW", what="buck switch node to the inductor", routed=0.20, asked=1.45, len=6.8, cur="i5"),
    dict(id="N3", net="+12V", what="buck VIN pad to C5 and both bank links", routed=0.20, asked=1.95, len=3.4, cur="v12"),
    dict(id="N4", net="+12V_F", what="fuse to P-FET", routed=0.45, asked=1.95, len=10.0, cur="i12"),
    dict(id="N5", net="+5V", what="5 V to the bank A link and the amplifiers", routed=0.20, asked=1.95, len=14.4, cur="bank5a"),
    dict(id="N6", net="SPK", what="amplifier to its AUDIO terminal (In2)", routed=0.20, asked=0.45, len=20.0, inner=True, cur="spk"),
]
