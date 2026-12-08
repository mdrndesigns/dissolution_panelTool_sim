/* export.js — files for the laser and for the panel tool. Pure: runs under Node for the tests.
   Laser SVG: 1:1 in mm, y turned for the page. Three operations, one colour each (set in Sheet › Laser):
   filled engraving first, scored lines next, inside cuts after, the outline last. */
import { r3 } from './geom.js';

const f = v => String(r3(v));
const pts = (poly, H) => poly.map(([x, y]) => `${f(x)},${f(H - y)}`).join(' ');

export function laserSVG(S, name = 'faceplate') {
  const { w: W, h: H } = S.sheet, P = S.P;
  const o = [`<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}mm" height="${f(H)}mm" viewBox="0 0 ${f(W)} ${f(H)}">`,
    `<title>${esc(name)} · ${S.tool} ${S.version}</title>`];
  o.push(`<g id="engrave_fill" fill="${P.lz_c_fill}" stroke="none">`);
  for (const F of S.fill) o.push(`<path data-el="${F.el}" fill-rule="nonzero" d="${F.polys.map(p => 'M' + pts(p, H).replace(/ /g, ' L') + 'Z').join(' ')}"/>`);
  o.push('</g>');
  o.push(`<g id="score" fill="none" stroke="${P.lz_c_score}" stroke-width="0.1">`);
  for (const s of S.score) for (const p of s.polys) if (p.length > 1) o.push(`<polyline data-el="${s.el}" points="${pts(p, H)}"/>`);
  o.push('</g>');
  o.push(`<g id="cut" fill="none" stroke="${P.lz_c_cut}" stroke-width="0.1">`);
  for (const c of S.cut) o.push(`<polygon id="${c.id}" data-el="${c.el}" points="${pts(c.poly.slice(0, -1), H)}"/>`);
  o.push(`<polygon id="outline" points="${pts(S.sheet.outline.slice(0, -1), H)}"/>`);
  o.push('</g></svg>');
  return o.join('\n');
}

/** DXF R12: layers CUT, SCORE, FILL (fills as their outlines). Millimetres, y up. */
export function laserDXF(S) {
  const o = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '3'];
  for (const [n, c] of [['CUT', 7], ['SCORE', 5], ['FILL', 1]]) o.push('0', 'LAYER', '2', n, '70', '0', '62', String(c), '6', 'CONTINUOUS');
  o.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
  const poly = (layer, p, closed) => {
    o.push('0', 'POLYLINE', '8', layer, '66', '1', '70', closed ? '1' : '0');
    for (const [x, y] of (closed ? p.slice(0, -1) : p)) o.push('0', 'VERTEX', '8', layer, '10', f(x), '20', f(y), '30', '0');
    o.push('0', 'SEQEND', '8', layer);
  };
  for (const F of S.fill) for (const p of F.polys) poly('FILL', p, true);
  for (const s of S.score) for (const p of s.polys) if (p.length > 1) poly('SCORE', p, false);
  for (const c of S.cut) poly('CUT', c.poly, true);
  poly('CUT', S.sheet.outline, true);
  o.push('0', 'ENDSEC', '0', 'EOF');
  return o.join('\n');
}

/** What the panel tool reads back: the sheet, every hole, and the engraving as line counts. */
export function faceplateJSON(S, design) {
  return JSON.stringify({
    tool: S.tool, version: S.version, sheet: { w: S.sheet.w, h: S.sheet.h, t: S.sheet.t },
    frame: { profile: S.P.fr_prof, screws: S.frame.screws },
    grid: { cols: S.grid.cols, rows: S.grid.rows, module: [S.grid.moduleX, S.grid.moduleY], field: S.grid.field },
    holes: S.holes, elements: design.elements,
    engraving: { scored_m: r3(S.score.reduce((a, s) => a + s.polys.reduce((b, p) => b + p.slice(1).reduce((c, q, i) => c + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0), 0), 0) / 1000), filled: S.fill.length },
  }, null, 1);
}

export function holesCSV(S) {
  const rows = [['hole', 'x', 'y', 'diameter', 'width', 'height', 'for']];
  for (const h of S.holes) rows.push([h.id, h.x, h.y, h.d ?? '', h.w ?? '', h.h ?? h.len ?? '', h.of]);
  return rows.map(r => r.map(v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(',')).join('\n');
}

function esc(s) { return String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])); }
