/* pcb.js — the silkscreen of a PCB face, out to KiCad. Pure: runs under Node for the tests.
   The design is drawn as the side is seen (the rear mirrored, as you hold the board: art_template.py). KiCad
   works in board coordinates seen from the front, y down; so the rear is mirrored back on the way out.
     footprint  ART_<board>.kicad_mod: place it with its origin on the board's centre, on the front. Front art
                lands on F.Silkscreen, rear art on B.Silkscreen, already mirrored. No flip.
     svg / dxf  the same, in board coordinates from the board's top left corner, for File › Import › Graphics.
     template   the art template with its ART layer filled, as the side is seen (for Inkscape / the records). */
import { r3 } from './geom.js';

const f = v => String(r3(v));

/* ------------------------------------------------------------------------------------- holes into outlines */
const area = p => { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % n]; a += x0 * y1 - x1 * y0; } return a / 2; };
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const open = p => (p.length > 1 && p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1]) ? p.slice(0, -1) : p.slice();

/** closed contours (outlines and their holes, any winding) → simple polygons, each hole joined to the outline
    round it by a zero-width bridge (as earcut and KiCad's own fracture do). Closed rings out. */
export function fracture(polys) {
  const rings = polys.map(open).filter(p => p.length >= 3 && Math.abs(area(p)) > 1e-6);
  // depth: how many other rings hold this one. Even = an outline, odd = a hole in the ring just outside it.
  const depth = rings.map((r, i) => rings.reduce((n, o, j) => n + (j !== i && Math.abs(area(o)) > Math.abs(area(r)) && inside(r[0], o) ? 1 : 0), 0));
  const out = [];
  rings.forEach((r, i) => {
    if (depth[i] % 2) return;
    let outer = area(r) < 0 ? [...r].reverse() : r.slice();                 // outline counter-clockwise
    const holes = rings.filter((h, j) => depth[j] === depth[i] + 1 && inside(h[0], r)).map(h => area(h) > 0 ? [...h].reverse() : h.slice());
    holes.sort((a, b) => Math.max(...b.map(p => p[0])) - Math.max(...a.map(p => p[0])));   // rightmost first
    for (const h of holes) outer = bridge(outer, h);
    out.push([...outer, outer[0]]);
  });
  return out;
}

/* join hole h into ring o: from the hole's rightmost point M, a ray to the right meets the ring at its nearest
   crossing; take the visible vertex of that edge (or of the ring inside the triangle) and cut in there */
function bridge(o, h) {
  let mi = 0; h.forEach((p, i) => { if (p[0] > h[mi][0]) mi = i; });
  const M = h[mi];
  let best = null;
  for (let i = 0; i < o.length; i++) {
    const a = o[i], b = o[(i + 1) % o.length];
    if (a[1] === b[1] || (a[1] - M[1]) * (b[1] - M[1]) > 0) continue;     // the edge does not cross y = M.y
    const t = (M[1] - a[1]) / (b[1] - a[1]);
    const x = a[0] + (b[0] - a[0]) * t;
    if (x >= M[0] - 1e-9 && (!best || x < best.x)) best = { x, i: a[0] > b[0] ? i : (i + 1) % o.length };
  }
  if (!best) return o;
  let pi = best.i;
  // a ring vertex inside the triangle M, crossing, P would make the cut cross the ring: take the one nearest the ray
  const P = o[pi], I = [best.x, M[1]];
  const inTri = (p) => { const s = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]); const d1 = s(M, I, p), d2 = s(I, P, p), d3 = s(P, M, p); return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)); };
  let bestAng = Infinity;
  o.forEach((p, k) => { if (k === pi || p[0] < M[0]) return; if (inTri(p)) { const ang = Math.abs(Math.atan2(p[1] - M[1], p[0] - M[0])); if (ang < bestAng) { bestAng = ang; pi = k; } } });
  const ring = [...h.slice(mi), ...h.slice(0, mi), h[mi]];
  return [...o.slice(0, pi + 1), ...ring, o[pi], ...o.slice(pi + 1)];
}

/* ------------------------------------------------------------------------------------- what goes out */
/** the silkscreen of a built PCB face: strokes and filled polygons, in the frame of the side as seen */
function silk(S) {
  const lines = [], fills = [];
  for (const s of S.score) for (const p of s.polys) if (p.length > 1) lines.push(p);
  for (const F of S.fill) fills.push(...fracture(F.polys));
  return { lines, fills };
}
/** seen-from-the-side mm (y up) → KiCad board frame from the top left corner (y down), mirrored for the rear */
const toBoard = (S) => { const W = S.sheet.w, H = S.sheet.h, rear = S.board && S.board.side === 'rear'; return ([x, y]) => [rear ? W - x : x, H - y]; };

export function kicadFootprint(S, name) {
  const W = S.sheet.w, H = S.sheet.h, T = toBoard(S), layer = S.board && S.board.side === 'rear' ? 'B.SilkS' : 'F.SilkS', w = S.P.pc_line;
  const C = p => { const [x, y] = T(p); return [r3(x - W / 2), r3(y - H / 2)]; };       // origin: the board's centre
  const { lines, fills } = silk(S), o = [];
  const fp = 'ART_' + name.replace(/[^\w.-]+/g, '_');
  o.push(`(footprint "${fp}"`, '\t(version 20240108)', '\t(generator "dissolution_faceplateTool")', '\t(layer "F.Cu")',
    `\t(descr "Silkscreen art for ${esc(name)}, ${W} x ${H} mm. Place the origin on the board's centre, on the front side; do not flip.")`,
    '\t(attr board_only exclude_from_pos_files exclude_from_bom)',
    `\t(property "Reference" "ART" (at 0 0 0) (layer "F.Fab") (hide yes) (effects (font (size 1 1) (thickness 0.15))))`,
    `\t(property "Value" "${fp}" (at 0 0 0) (layer "F.Fab") (hide yes) (effects (font (size 1 1) (thickness 0.15))))`);
  for (const p of lines) for (let i = 1; i < p.length; i++) {
    const a = C(p[i - 1]), b = C(p[i]); if (a[0] === b[0] && a[1] === b[1]) continue;
    o.push(`\t(fp_line (start ${f(a[0])} ${f(a[1])}) (end ${f(b[0])} ${f(b[1])}) (stroke (width ${w}) (type solid)) (layer "${layer}"))`);
  }
  for (const p of fills) o.push(`\t(fp_poly (pts ${p.slice(0, -1).map(q => { const [x, y] = C(q); return `(xy ${f(x)} ${f(y)})`; }).join(' ')}) (stroke (width 0) (type solid)) (fill solid) (layer "${layer}"))`);
  o.push(')');
  return o.join('\n');
}

export function silkSVG(S, name) {
  const W = S.sheet.w, H = S.sheet.h, T = toBoard(S), rear = S.board && S.board.side === 'rear', { lines, fills } = silk(S), w = S.P.pc_line;
  const pts = p => p.map(q => { const [x, y] = T(q); return `${f(x)},${f(y)}`; }).join(' ');
  return [`<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}mm" height="${f(H)}mm" viewBox="0 0 ${f(W)} ${f(H)}">`,
    `<title>${esc(name)} silkscreen, ${rear ? 'B' : 'F'}.Silkscreen, board coordinates seen from the front, from the top left corner</title>`,
    `<g id="${rear ? 'B' : 'F'}.Silkscreen" fill="#000" stroke="none">`, ...fills.map(p => `<path d="M${pts(p.slice(0, -1)).replace(/ /g, ' L')}Z"/>`), '</g>',
    `<g fill="none" stroke="#000" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">`, ...lines.map(p => `<polyline points="${pts(p)}"/>`), '</g>', '</svg>'].join('\n');
}

export function silkDXF(S) {
  const T = toBoard(S), H = S.sheet.h, layer = S.board && S.board.side === 'rear' ? 'B.SilkS' : 'F.SilkS', { lines, fills } = silk(S);
  const o = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '1',
    '0', 'LAYER', '2', layer, '70', '0', '62', '7', '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  const poly = (p, closed) => { o.push('0', 'POLYLINE', '8', layer, '66', '1', '70', closed ? '1' : '0'); for (const q of (closed ? p.slice(0, -1) : p)) { const [x, y] = T(q); o.push('0', 'VERTEX', '8', layer, '10', f(x), '20', f(H - y), '30', '0'); } o.push('0', 'SEQEND', '8', layer); };
  for (const p of lines) poly(p, false);
  for (const p of fills) poly(p, true);
  o.push('0', 'ENDSEC', '0', 'EOF');
  return o.join('\n');
}

/** the art template as it came, with the art in its ART layer (as the side is seen) */
export function filledTemplate(S, templateText) {
  const H = S.sheet.h, { lines, fills } = silk(S), w = S.P.pc_line;
  const pts = p => p.map(([x, y]) => `${f(x)},${f(H - y)}`).join(' ');
  const art = [`<g fill="#000" stroke="none">`, ...fills.map(p => `<path d="M${pts(p.slice(0, -1)).replace(/ /g, ' L')}Z"/>`), '</g>',
    `<g fill="none" stroke="#000" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">`, ...lines.map(p => `<polyline points="${pts(p)}"/>`), '</g>'].join('\n');
  const m = templateText.match(/<g id="ART"[^>]*>/);
  if (!m) return templateText.replace('</svg>', `<g id="ART">${art}</g>\n</svg>`);
  const at = m.index + m[0].length, end = templateText.indexOf('</g>', at);
  return templateText.slice(0, at) + '\n' + art + '\n' + templateText.slice(end);
}

function esc(s) { return String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])); }
