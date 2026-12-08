/* fonts.js — every face sets text the same way: setText(face, text, opts) returns
   { lines: [polyline] (scored), fills: [polyline] (closed, for raster engraving), w, h, box }.
   The built-in face "single line" is a stroke alphabet: one pass of the laser per stroke, no fill.
   Loaded faces (OTF, TTF, WOFF via opentype.js) give closed outlines: scored as outlines, or filled. */
import { flatten, r3 } from './geom.js';

/* Single-line letters on a 4 × 6 grid, baseline 0. Lowercase is set as small capitals (x-height 4). */
const O = [[[0, 0], [4, 0], [4, 6], [0, 6], [0, 0]]];
const P = [[[0, 0], [0, 6], [4, 6], [4, 3], [0, 3]]];
const S5 = [[[4, 6], [0, 6], [0, 3], [4, 3], [4, 0], [0, 0]]];
export const STROKE = {
  '0': [...O, [[1, 1], [3, 5]]], '1': [[[1, 5], [2, 6], [2, 0]], [[1, 0], [3, 0]]], '2': [[[0, 6], [4, 6], [4, 3], [0, 3], [0, 0], [4, 0]]],
  '3': [[[0, 6], [4, 6], [4, 0], [0, 0]], [[1, 3], [4, 3]]], '4': [[[0, 6], [0, 3], [4, 3]], [[4, 6], [4, 0]]], '5': S5,
  '6': [[[4, 6], [0, 6], [0, 0], [4, 0], [4, 3], [0, 3]]], '7': [[[0, 6], [4, 6], [1.5, 0]]], '8': [...O, [[0, 3], [4, 3]]],
  '9': [[[0, 0], [4, 0], [4, 6], [0, 6], [0, 3], [4, 3]]],
  A: [[[0, 0], [0, 4], [2, 6], [4, 4], [4, 0]], [[0, 2.5], [4, 2.5]]],
  B: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [0, 0]]],
  C: [[[4, 6], [0, 6], [0, 0], [4, 0]]], D: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 1], [3, 0], [0, 0]]],
  E: [[[4, 6], [0, 6], [0, 0], [4, 0]], [[0, 3], [3, 3]]], F: [[[4, 6], [0, 6], [0, 0]], [[0, 3], [3, 3]]],
  G: [[[4, 6], [0, 6], [0, 0], [4, 0], [4, 3], [2, 3]]], H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
  I: [[[2, 0], [2, 6]], [[1, 0], [3, 0]], [[1, 6], [3, 6]]], J: [[[4, 6], [4, 0], [0, 0], [0, 2]]],
  K: [[[0, 0], [0, 6]], [[4, 6], [0, 3], [4, 0]]], L: [[[0, 6], [0, 0], [4, 0]]], M: [[[0, 0], [0, 6], [2, 3], [4, 6], [4, 0]]],
  N: [[[0, 0], [0, 6], [4, 0], [4, 6]]], O, P, Q: [...O, [[2.5, 1.5], [4.4, -0.4]]], R: [...P, [[1.5, 3], [4, 0]]], S: S5,
  T: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]], U: [[[0, 6], [0, 0], [4, 0], [4, 6]]], V: [[[0, 6], [2, 0], [4, 6]]],
  W: [[[0, 6], [1, 0], [2, 3], [3, 0], [4, 6]]], X: [[[0, 0], [4, 6]], [[0, 6], [4, 0]]], Y: [[[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]],
  Z: [[[0, 6], [4, 6], [0, 0], [4, 0]]],
  '-': [[[1, 3], [3, 3]]], '+': [[[1, 3], [3, 3]], [[2, 2], [2, 4]]], '.': [[[2, 0], [2, 0.5]]], ',': [[[2, 0.5], [1.5, -1]]],
  ':': [[[2, 1], [2, 1.5]], [[2, 4], [2, 4.5]]], '/': [[[0, 0], [4, 6]]], '\\': [[[0, 6], [4, 0]]], '>': [[[1, 5], [3, 3], [1, 1]]],
  '<': [[[3, 5], [1, 3], [3, 1]]], '=': [[[1, 2], [3, 2]], [[1, 4], [3, 4]]], '_': [[[0, 0], [4, 0]]], "'": [[[2, 6], [2, 4.6]]],
  '"': [[[1.5, 6], [1.5, 4.6]], [[2.5, 6], [2.5, 4.6]]], '(': [[[3, 6], [2, 5], [2, 1], [3, 0]]], ')': [[[1, 6], [2, 5], [2, 1], [1, 0]]],
  '[': [[[3, 6], [2, 6], [2, 0], [3, 0]]], ']': [[[1, 6], [2, 6], [2, 0], [1, 0]]], '#': [[[1, 0], [1.5, 6]], [[2.5, 0], [3, 6]], [[0, 2], [4, 2]], [[0, 4], [4, 4]]],
  '%': [[[0, 0], [4, 6]], [[0.5, 5], [1, 5]], [[3, 1], [3.5, 1]]], '*': [[[2, 2], [2, 5]], [[0.8, 2.8], [3.2, 4.2]], [[0.8, 4.2], [3.2, 2.8]]],
  '!': [[[2, 6], [2, 2]], [[2, 0], [2, 0.5]]], '?': [[[0, 5], [1, 6], [4, 6], [4, 4], [2, 3], [2, 2]], [[2, 0], [2, 0.5]]],
  '·': [[[1.8, 3], [2.2, 3]]], '×': [[[1, 2], [3, 4]], [[1, 4], [3, 2]]], '°': [[[1.5, 6], [2.5, 6], [2.5, 5], [1.5, 5], [1.5, 6]]],
  '~': [[[0, 3], [1, 4], [3, 2], [4, 3]]], '&': [[[4, 0], [0, 5], [1, 6], [2, 5], [0, 2], [0, 0], [3, 0], [4, 2]]],
  '→': [[[0, 3], [4, 3]], [[2.5, 4.5], [4, 3], [2.5, 1.5]]], '←': [[[0, 3], [4, 3]], [[1.5, 4.5], [0, 3], [1.5, 1.5]]],
  '↑': [[[2, 0], [2, 6]], [[0.5, 4.5], [2, 6], [3.5, 4.5]]], '↓': [[[2, 0], [2, 6]], [[0.5, 1.5], [2, 0], [3.5, 1.5]]],
  ' ': [],
};
export const STROKE_NAME = 'single line';

/* Registry of loaded faces: name → opentype.Font. The built-in face needs no entry. */
export const FACES = new Map();
export function faceNames() { return [STROKE_NAME, ...FACES.keys()]; }
export function addFace(name, font) { FACES.set(name, font); return name; }

/* Primary and secondary faces. Texts and names ask for 'primary' / 'secondary'; the Style tab picks the face
   for each (P.ty_primary, P.ty_secondary), and 'default' there means the face named in fonts/fonts.json. */
export const ROLES = { primary: STROKE_NAME, secondary: STROKE_NAME };
export function setRoles(r = {}) { for (const k of ['primary', 'secondary']) if (r[k]) ROLES[k] = String(r[k]).replace(/\.(otf|ttf|woff2?)$/i, ''); }
/** the face a name stands for under settings P: primary / secondary → the chosen face → 'default' → fonts.json */
export function faceOf(name, P = {}) {
  const role = name || 'primary';
  if (role !== 'primary' && role !== 'secondary') return role;
  const pick = P['ty_' + role] || 'default';
  return pick === 'default' ? ROLES[role] : pick;
}

function caseOf(text, mode) {
  if (mode === 'upper') return text.toUpperCase();
  if (mode === 'lower') return text.toLowerCase();
  return text;
}

/**
 * Set a block of text. Units: mm. Origin of the block: its anchor point (see `anchor`).
 * opts: size (cap height), tracking (mm added between letters), leading (line pitch, mm; 0 = 1.6 × size),
 *       align (left | centre | right), anchor (tl tc tr ml mc mr bl bc br), case (as | upper | lower),
 *       wrap (mm, 0 = none), weight (single line only: passes offset to thicken, 1–3), slant (deg)
 */
export function setText(faceName, text, o) {
  const size = o.size, track = o.tracking || 0, lead = o.leading || size * 1.6;
  const raw = caseOf(String(text ?? ''), o.case);
  const font = FACES.get(faceName);
  const single = !font;
  const missing = new Set();
  // measure and set one line at the origin; returns {w, lines, fills}
  const setLine = (line) => {
    const lines = [], fills = [];
    let x = 0;
    if (single) {
      const u = size / 6;
      for (const ch0 of line) {
        let ch = ch0, sc = 1;
        if (!(ch in STROKE)) { const up = ch.toUpperCase(); if (up in STROKE) { ch = up; if (up !== ch0) sc = 4 / 6; } else { missing.add(ch0); ch = ' '; } }
        for (const s of STROKE[ch]) lines.push(s.map(([px, py]) => [x + px * u * sc, py * u * sc]));
        x += 4 * u * sc + size * 0.5 / 1.5 * (sc === 1 ? 1 : 0.8) + track;
      }
      x -= size / 3 + track;
      if (x < 0) x = 0;
    } else {
      const scale = size / capHeight(font);
      const glyphs = font.stringToGlyphs(line);
      for (let i = 0; i < glyphs.length; i++) {
        const g = glyphs[i];
        if (g.index === 0 && line[i] !== ' ') missing.add(line[i]);
        const path = g.getPath(x, 0, font.unitsPerEm * scale);
        const polys = flatten(path.commands, Math.max(0.02, size / 200));
        for (const p of polys) fills.push(p);
        x += g.advanceWidth * scale + track;
        if (i + 1 < glyphs.length && font.getKerningValue) x += font.getKerningValue(g, glyphs[i + 1]) * scale;
      }
      x -= track;
    }
    return { w: Math.max(0, x), lines, fills };
  };
  // wrap by words
  const paras = raw.split('\n'), rows = [];
  for (const para of paras) {
    if (!o.wrap) { rows.push(para); continue; }
    let cur = '';
    for (const word of para.split(' ')) {
      const t = cur ? cur + ' ' + word : word;
      if (cur && setLine(t).w > o.wrap) { rows.push(cur); cur = word; } else cur = t;
    }
    rows.push(cur);
  }
  const set = rows.map(setLine);
  const W = Math.max(0, ...set.map(s => s.w)), Hh = size + (rows.length - 1) * lead;
  const al = o.align || 'left', an = o.anchor || 'bl';
  const ax = an[1] === 'l' ? 0 : an[1] === 'c' ? W / 2 : W;
  const ay = an[0] === 'b' ? 0 : an[0] === 'm' ? Hh / 2 : Hh;            // from the last baseline up to the first cap line
  const lines = [], fills = [];
  const slant = Math.tan((o.slant || 0) * Math.PI / 180);
  set.forEach((s, i) => {
    const dx = (al === 'left' ? 0 : al === 'centre' ? (W - s.w) / 2 : W - s.w) - ax;
    const dy = (rows.length - 1 - i) * lead - ay;
    const mv = p => p.map(([x, y]) => [r3(x + dx + y * slant), r3(y + dy)]);
    s.lines.forEach(p => lines.push(mv(p)));
    s.fills.forEach(p => fills.push(mv(p)));
  });
  // thicken single-line strokes: extra passes offset by a hair, for a bolder scored line
  const passes = single ? Math.max(1, Math.min(3, o.weight || 1)) : 1;
  if (passes > 1) {
    const base = lines.slice(), d = 0.12;
    for (let k = 1; k < passes; k++) base.forEach(p => lines.push(p.map(([x, y]) => [r3(x + d * k), r3(y + d * k * 0.5)])));
  }
  const desc = single ? 0 : size * 0.25;
  return { lines, fills, w: W, h: Hh, single, missing: [...missing], box: { x0: -ax, y0: -ay - desc, x1: W - ax, y1: Hh - ay } };
}

function capHeight(font) {
  const os2 = font.tables && font.tables.os2;
  if (os2 && os2.sCapHeight) return os2.sCapHeight;
  const h = font.charToGlyph('H');
  const bb = h && h.getBoundingBox && h.getBoundingBox();
  return bb && bb.y2 > 0 ? bb.y2 : font.unitsPerEm * 0.7;
}
