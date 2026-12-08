"""Printable parts as solids (CadQuery). Not part of the engine: the engine stays standard library only, so this module
is imported only where CadQuery is installed (the export of the production pack).

The clip bar holds the edge of an inset acrylic sheet in the frame opening:
  - a base that lies on the profile face, with a tongue that goes into the 30-series T-slot (u = 15),
  - a fin with a groove (5.2) that takes the sheet edge, front lip flush with the frame face,
  - ears on both lips at each bolt: an M3 bolt goes through the front ear, the sheet and the rear ear, with a nut,
  - M4 holes through the base and tongue, between the ears, into drop-in T-nuts in the slot.
Print it lying on its side (the u-v section on the bed) so the lips and ears print without supports."""
import cadquery as cq

from . import catalog as C
from . import engine as E


def clip_bar(vg, length, ears, fixes):
    """One clip bar. Section in the XY plane (X = u across the bar, Y = v toward the sheet), length along Z."""
    c = C.CLIP
    body = cq.Workplane("XY").polyline(E.clip_section(vg)).close().extrude(length)
    u_back = 2 * c["lip"] + c["groove"]
    for s in ears:
        for u0, u1 in ((0.0, c["lip"]), (c["lip"] + c["groove"], u_back)):
            ear = cq.Workplane("XY").box(u1 - u0, c["ear"], c["ear_w"], centered=False).translate((u0, vg, s - c["ear_w"] / 2))
            body = body.union(ear)
        bolt = cq.Solid.makeCylinder(c["ear_hole"] / 2, u_back + 2.0, cq.Vector(-1.0, vg + c["hole_at"], s), cq.Vector(1, 0, 0))
        body = body.cut(cq.Workplane("XY").add(bolt))
    for s in fixes:
        screw = cq.Solid.makeCylinder(c["fix_hole"] / 2, c["base"] + c["tongue_d"] + 2.0, cq.Vector(c["slot_u"], -c["tongue_d"] - 1.0, s), cq.Vector(0, 1, 0))
        body = body.cut(cq.Workplane("XY").add(screw))
    return body


def clip_bars(b):
    """The distinct clip bars of an inset panel: the horizontal one (under and over are the same part) and the post one.
    Returns {name: (workplane, count for 1 panel, length)}."""
    st = b["state"]
    bars, _ = E.clip_layout(b["panel"]["w"], b["panel"]["h"], float(st["box_h"]) - 2 * C.PROFILE_T, st["side"])
    out = {}
    for bar in bars:
        name = "post" if bar["edge"] == "post" else "horizontal"
        if name in out:
            out[name] = (out[name][0], out[name][1] + 1, out[name][2])
            continue
        out[name] = (clip_bar(bar["vg"], bar["length"], bar["ears"], bar["fixes"]), 1, bar["length"])
    return out


def check(wp):
    """A printable part is one valid closed solid with a positive volume."""
    solids = wp.solids().vals()
    return len(solids) == 1 and solids[0].isValid() and solids[0].Volume() > 0, (solids[0].Volume() if solids else 0.0)
