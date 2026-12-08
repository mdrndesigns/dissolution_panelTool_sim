/* build.js — a design in, a faceplate out. Pure: no DOM, so the tests run it under Node.
   design = { P: settings, elements: [...] }
   scene  = { sheet, frame, grid, cut: [...], score: [...], fill: [...], holes, labels, ids, dims, warnings, figures } */
import { circle, rect, place, rot, clip, bboxOf, length, boxesOverlap, touches, r3 } from './geom.js';
import { grid as makeGrid, colName } from './grid.js';
import { setText, faceOf, FACES, STROKE_NAME } from './fonts.js';
import { TYPES, TILES, cutGeometry } from './library.js';
import { route, shape, pattern, gridMarks } from './art.js';
import { logoAt } from './svgin.js';

export const TOOL = 'islesInstitute_dissolution_panelTool/faceplate', VERSION = '0.2.0';

function frameMembers(P) {
  if (P.fr_prof === 'none') return [];
  const W = P.sh_w, H = P.sh_h, f = 30, out = [];
  if (P.fr_bottom) out.push({ side: 'bottom', x0: 0, y0: 0, x1: W, y1: f });
  if (P.fr_top) out.push({ side: 'top', x0: 0, y0: H - f, x1: W, y1: H });
  if (P.fr_left) out.push({ side: 'left', x0: 0, y0: P.fr_bottom ? f : 0, x1: f, y1: P.fr_top ? H - f : H });
  if (P.fr_right) out.push({ side: 'right', x0: W - f, y0: P.fr_bottom ? f : 0, x1: W, y1: P.fr_top ? H - f : H });
  return out;
}

function frameScrews(P) {
  if (P.fr_prof === 'none') return [];
  const W = P.sh_w, H = P.sh_h, L = P.fr_line, out = [];
  const spread = (a, b) => {
    const s = a + P.fr_start, e = b - P.fr_start;
    if (e < s - 1e-6) return [(a + b) / 2];
    if (P.fr_mode === 'count') { const n = Math.max(2, P.fr_n); return Array.from({ length: n }, (_, i) => s + (e - s) * i / (n - 1)); }
    const v = []; for (let t = s; t <= e + 1e-6; t += P.fr_pitch) v.push(t); return v;
  };
  if (P.fr_bottom) for (const x of spread(0, W)) out.push([x, L, 'bottom']);
  if (P.fr_top) for (const x of spread(0, W)) out.push([x, H - L, 'top']);
  // posts: keep clear of the deck screws at the corners
  const y0 = P.fr_bottom ? 30 : 0, y1 = P.fr_top ? H - 30 : H;
  if (P.fr_left) for (const y of spread(y0 - P.fr_start + Math.max(P.fr_start, 20), y1 + P.fr_start - Math.max(P.fr_start, 20))) out.push([L, y, 'left']);
  if (P.fr_right) for (const y of spread(y0 - P.fr_start + Math.max(P.fr_start, 20), y1 + P.fr_start - Math.max(P.fr_start, 20))) out.push([W - L, y, 'right']);
  return out.map(([x, y, side]) => ({ x: r3(x), y: r3(y), side }));
}

/** Resolve the field insets: linked to the frame (30 on a side with a member) or set by hand. */
export function resolve(P0) {
  const P = { ...P0 };
  if (P.g_link) {
    const f = P.fr_prof === 'none' ? 0 : 30;
    P.g_in_l = P.fr_left ? f : 0; P.g_in_r = P.fr_right ? f : 0; P.g_in_t = P.fr_top ? f : 0; P.g_in_b = P.fr_bottom ? f : 0;
  }
  return P;
}

function copies(e) {
  const out = [];
  const nx = Math.max(1, Math.round(e.rep_nx || 1)), ny = Math.max(1, Math.round(e.rep_ny || 1));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push({ k: j * nx + i, x: e.x + i * (e.rep_dx || 0), y: e.y - j * (e.rep_dy || 0) });
  return out;
}

function turnBox(b, x, y, deg) {
  const pts = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([px, py]) => { const [qx, qy] = rot(px, py, deg); return [x + qx, y + qy]; });
  return bboxOf([pts]);
}
function turnKeep(k, x, y, deg, pad) {
  if ('r' in k) { const [qx, qy] = rot(k.cx, k.cy, deg); return { cx: r3(x + qx), cy: r3(y + qy), r: k.r + pad }; }
  const b = turnBox(k, x, y, deg); return { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
}

/* PCB faces: design.board is a template from svgin.parseBoard. The board stands in for the sheet; its holes, pads
   and keep-outs are what the art keeps clear of; there is no frame and nothing is cut. */
function boardGrid(P, B) {
  return makeGrid({ ...P, sh_w: B.w, sh_h: B.h, g_mode: 'pitch', g_px: P.pc_grid, g_py: P.pc_grid, g_ox: 0, g_oy: 0, g_gx: 0, g_gy: 0,
    g_sub: P.pc_sub, g_part: true, g_in_l: 0, g_in_r: 0, g_in_t: 0, g_in_b: 0, g_base: 0 });
}

export function build(design) {
  const B = design.board || null;
  const P = resolve(design.P), W = B ? B.w : P.sh_w, H = B ? B.h : P.sh_h;
  const warnings = [], ids = [], labels = [], textBoxes = [];
  const cut = [], score = [], fill = [], holes = [], snaps = [];
  const G = B ? boardGrid(P, B) : makeGrid(P);
  if (!G.cols || !G.rows) warnings.push('The grid has no whole module inside the field: shorten the pitch or widen the field.');

  // ---- sheet outline and frame
  const outline = B ? B.outline : P.sh_r > 0 ? roundedRect(W, H, P.sh_r) : rect(0, 0, W, H);
  // the frame screws: the engine's (design.screws, from the panel tool) when the design carries them, else spaced by the settings
  const members = B ? [] : frameMembers(P), screws = B || P.fr_prof === 'none' ? [] : design.screws && design.screws.length ? design.screws.map(s => ({ x: s.x, y: s.y, side: s.side })) : frameScrews(P);
  const keeps = [];
  if (B) {
    // the board's own: holes and pads (bare metal, no ink), screw heads, and by choice the parts and the display
    const c = P.pc_clear;
    for (const h of B.holes) { const id = `H${String(holes.length + 1).padStart(3, '0')}`; holes.push({ id, x: h.cx, y: h.cy, d: r3(h.r * 2), of: h.title || 'hole', el: 'BOARD' }); keeps.push({ cx: h.cx, cy: h.cy, r: h.r + c, of: id }); }
    for (const p of B.pads) keeps.push({ x0: p.x0 - c, y0: p.y0 - c, x1: p.x1 + c, y1: p.y1 + c, of: 'pad' });
    for (const k of B.keepout) keeps.push({ cx: k.cx, cy: k.cy, r: k.r, of: k.title || 'keep-out' });
    if (P.pc_parts) for (const p of B.parts) keeps.push({ x0: p.x0 - c, y0: p.y0 - c, x1: p.x1 + c, y1: p.y1 + c, of: (p.title || 'part').split(' ')[0] });
    if (P.pc_module) for (const m of B.module) keeps.push({ x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1, of: 'display' });
    for (const p of B.parts) snaps.push({ x: r3((p.x0 + p.x1) / 2), y: r3((p.y0 + p.y1) / 2), r: Math.min(p.x1 - p.x0, p.y1 - p.y0) / 2, name: (p.title || 'part').split(' ')[0] });
    for (const p of B.other) snaps.push({ x: r3((p.x0 + p.x1) / 2), y: r3((p.y0 + p.y1) / 2), r: 0, name: (p.title || 'part').split(':')[0] + ' (other side)' });
  }
  screws.forEach(s => {
    const id = `H${String(holes.length + 1).padStart(3, '0')}`;
    holes.push({ id, x: s.x, y: s.y, d: P.fr_d, of: `frame screw M6 · ${s.side}`, el: 'FRAME' });
    cut.push({ id, el: 'FRAME', poly: circleK(s.x, s.y, P.fr_d, P) });
    keeps.push({ cx: s.x, cy: s.y, r: P.fr_head / 2 + P.cl_cut, of: id });
  });

  // ---- cuts from every mounting element
  const bodies = [];
  const els = design.elements.filter(e => !e.hidden);
  const byId = new Map(els.map(e => [e.id, e]));
  for (const e of els) {
    const T0 = TYPES[e.type]; if (!T0 || T0.group !== 'cut' || B) continue;
    const g = cutGeometry(e), deg = Number(e.rot) || 0;
    for (const c of copies(e)) {
      const sid = e.rep_nx * e.rep_ny > 1 ? `${e.id}.${c.k + 1}` : e.id;
      for (const cc of g.cuts) {
        const poly = place([cc.poly], c.x, c.y, deg)[0];
        const [qx, qy] = rot(cc.x, cc.y, deg), hx = r3(c.x + qx), hy = r3(c.y + qy);
        const id = `H${String(holes.length + 1).padStart(3, '0')}`;
        const isRound = cc.d && !cc.w;
        holes.push({ id, x: hx, y: hy, d: cc.d ?? null, w: cc.w ?? null, h: cc.h ?? null, len: cc.len ?? null, of: [sid, cc.id, cc.of].filter(Boolean).join(' · '), el: e.id, grille: cc.of === 'grille' || cc.of === 'grille slot' });
        cut.push({ id, el: e.id, poly: isRound ? circleK(hx, hy, cc.d, P) : poly });
      }
      for (const k of g.keeps) keeps.push({ ...turnKeep(k, c.x, c.y, deg, P.cl_cut), of: sid });
      if (g.body) bodies.push({ el: e.id, sid, behind: !!g.body.behind, ...turnBox(g.body, c.x, c.y, deg) });
      for (const m of g.marks) score.push({ el: e.id, polys: place([m], c.x, c.y, deg), raw: true });
      for (const p of g.ports) {
        const [qx, qy] = rot(p.x, p.y, deg);
        labels.push({ el: e.id, sid, x: c.x + qx, y: c.y + qy, r: p.r, name: p.name, side: p.side });
      }
      ids.push({ id: sid, x: c.x, y: c.y, type: e.type, el: e.id });
    }
  }

  // ---- text (registered first, so lines can stop short of it)
  const texts = [];
  const absent = new Set();
  const face = (name, el) => {
    const f = faceOf(name, P);
    if (f !== STROKE_NAME && !FACES.has(f) && !absent.has(f)) { absent.add(f); warnings.push(`${el}: the font "${f}" is not loaded (put it in the fonts folder or File › Load a font); set in the single-line face.`); }
    return f;
  };
  const doText = (el, text, x, y, o, mode, deg = 0, auto = false) => {
    const t = setText(face(o.font, el), text, o);
    if (t.missing.length) warnings.push(`${el}: the font has no ${t.missing.map(c => `"${c}"`).join(' ')}; set as a space.`);
    const polysL = place(t.lines, x, y, deg);
    const polysF = place(t.fills, x, y, deg);
    const box = turnBox(t.box, x, y, deg);
    texts.push({ el, mode: t.single ? 'line' : mode === 'line' ? 'outline' : mode,   // an outline face has no single line: score its outline
      lines: polysL, fills: polysF, box, auto });
    return box;
  };
  for (const e of els.filter(e => e.type === 'logo')) {
    for (const c of copies(e)) {
      const L = logoAt(e.src, e.w, !!e.mirror);
      if (!L) { warnings.push(`${e.id}: no logo "${e.src}" is loaded (put the SVG in the logos folder or File › Load a logo).`); break; }
      const deg = Number(e.rot) || 0;
      const mode = e.mode === 'fill' ? 'fill' : 'outline';
      texts.push({ el: e.id, mode, lines: place(mode === 'fill' ? L.lines : L.outlines, c.x, c.y, deg), fills: place(L.fills, c.x, c.y, deg), box: turnBox(L.box, c.x, c.y, deg), auto: false, logo: true });
    }
    ids.push({ id: e.id, x: e.x, y: e.y, type: 'logo', el: e.id });
  }
  for (const e of els.filter(e => e.type === 'text')) {
    for (const c of copies(e)) doText(e.id, e.text.replace(/\\n/g, '\n'), c.x, c.y, e, e.mode, Number(e.rot) || 0);
    ids.push({ id: e.id, x: e.x, y: e.y, type: 'text', el: e.id });
  }
  // names on parts: tried on their side, then the others, kept where clear of holes, bodies and other text
  const lo = { font: face(P.lb_font, 'Names'), size: P.lb_size, tracking: P.lb_track, case: P.lb_case, align: 'left', anchor: 'bl' };
  const lost = [];
  for (const L of labels) {
    if (!L.name || L.side === 'none') continue;
    const probe = setText(lo.font, L.name, lo), w = probe.w, h = P.lb_size, gap = P.lb_gap;
    const spot = {
      above: [L.x - w / 2, L.y + L.r + gap], below: [L.x - w / 2, L.y - L.r - gap - h],
      left: [L.x - L.r - gap - w, L.y - h / 2], right: [L.x + L.r + gap, L.y - h / 2],
    };
    const order = [L.side, ...['above', 'below', 'right', 'left'].filter(s => s !== L.side)];
    let done = false;
    for (const s of order) {
      const [x, y] = spot[s], b = { x0: x - 0.3, y0: y - 0.3 - (probe.single ? 0 : h * 0.25), x1: x + w + 0.3, y1: y + h + 0.3 };
      const clash = b.x0 < 0 || b.y0 < 0 || b.x1 > W || b.y1 > H || keeps.some(k => boxHitsKeep(b, k)) || texts.some(t => boxesOverlap(b, t.box, 0.3)) || bodies.some(bd => !bd.behind && boxesOverlap(b, bd, 0));
      if (!clash) { doText(L.sid, L.name, x, y, lo, P.lb_mode, 0, true); done = true; break; }
    }
    if (!done) lost.push(`${L.sid} ${L.name}`);
  }
  if (lost.length) warnings.push(`No clear place for ${lost.length} part names (${lost.slice(0, 3).join(', ')}${lost.length > 3 ? ' …' : ''}): left off the sheet.`);
  for (const t of texts) {
    if (t.mode === 'line') score.push({ el: t.el, polys: t.lines, text: true });
    else if (t.mode === 'outline') score.push({ el: t.el, polys: t.logo ? t.lines : t.fills, text: true });
    else {
      if (t.logo && t.lines.length) score.push({ el: t.el, polys: t.lines, text: true });
      fill.push({ el: t.el, polys: t.fills });
      const k = touches(t.fills, keeps, 0);
      if (k) warnings.push(`${t.el}: filled text runs onto the clearance of ${k.of}. Fills are not trimmed: move it or score it.`);
    }
  }
  if (P.cl_knock) for (const t of texts) keeps.push({ x0: t.box.x0 - P.cl_text, y0: t.box.y0 - P.cl_text, x1: t.box.x1 + P.cl_text, y1: t.box.y1 + P.cl_text, of: t.el, text: true });

  // ---- line work: grid marks, routes, shapes, patterns. All trimmed round cuts and text.
  const E = B ? P.pc_edge : P.cl_edge, sheetIn = { x0: E, y0: E, x1: W - E, y1: H - E };
  const trimmed = (polys, bounds = sheetIn) => { const out = []; for (const p of polys) out.push(...clip(p, keeps, bounds)); return out; };
  // part marks (scales, tile corners) are trimmed against text and against other elements' keep-outs only
  for (const s of score) if (s.raw) { s.polys = s.polys.flatMap(p => clip(p, keeps.filter(k => k.of !== s.el && !String(k.of).startsWith(s.el + '.')), sheetIn)); delete s.raw; }
  if (P.g_art !== 'none' && !B) {
    const F = G.field, b = P.g_art_in === 'field' ? { x0: Math.max(F.x0, E), y0: Math.max(F.y0, E), x1: Math.min(F.x1, W - E), y1: Math.min(F.y1, H - E) } : sheetIn;
    score.push({ el: 'GRID', polys: trimmed(gridMarks(G, P.g_art, P.g_art_on, P.g_art_size), b) });
  }
  if (P.g_names && !B) {
    const h = Math.max(2, P.lb_size), F = G.field;
    G.spansX.forEach(([s, e], i) => { const tt = setText('single line', colName(i), { size: h }); const x = (s + e) / 2 - tt.w / 2, y = F.y1 + 2; if (y + h < H - E) score.push({ el: 'GRID', polys: trimmed(place(tt.lines, x, y)) }); });
    [...G.spansY].reverse().forEach(([s, e], j) => { const tt = setText('single line', String(j + 1), { size: h }); const x = F.x0 - 2 - tt.w, y = (s + e) / 2 - h / 2; if (x > E) score.push({ el: 'GRID', polys: trimmed(place(tt.lines, x, y)) }); });
  }
  for (const e of els) {
    const deg = Number(e.rot) || 0;
    if (e.type === 'route') {
      const A = e.from && byId.get(e.from), B2 = e.to && byId.get(e.to);
      const a = A ? [A.x, A.y] : [e.x, e.y], b = B2 ? [B2.x, B2.y] : [e.x2, e.y2];
      const own = keeps.filter(k => [e.from, e.to].includes(k.of) || [e.from, e.to].some(id => id && String(k.of).startsWith(id + '.')));
      const L0 = route(e, a, b);
      // a line that starts or ends on a part begins at the edge of that part's clearance
      score.push({ el: e.id, polys: L0.flatMap(p => clip(p, keeps, sheetIn)), route: true, own: own.length });
      ids.push({ id: e.id, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, type: 'route', el: e.id });
    } else if (e.type === 'shape' || e.type === 'pattern') {
      for (const c of copies(e)) {
        let local = e.type === 'shape' ? shape(e) : pattern(e);
        let polys = place(local, c.x, c.y, deg);
        if (e.type === 'pattern') { const bb = turnBox({ x0: -e.w / 2, y0: -e.h / 2, x1: e.w / 2, y1: e.h / 2 }, c.x, c.y, deg); polys = polys.flatMap(p => clip(p, [], bb, 0.4)); }
        score.push({ el: e.id, polys: trimmed(polys) });
      }
      ids.push({ id: e.id, x: e.x, y: e.y, type: e.type, el: e.id });
    }
  }

  if (B) return boardScene();

  // ---- checks
  const round = holes.filter(h => h.d && !h.grille);
  for (let i = 0; i < round.length; i++) for (let j = i + 1; j < round.length; j++) {
    const a = round[i], b = round[j];
    if (a.el === b.el && (a.of.includes('grille') || b.of.includes('grille'))) continue;
    const web = Math.hypot(a.x - b.x, a.y - b.y) - (a.d + b.d) / 2;
    if (web < P.cl_web - 1e-6) warnings.push(`${a.id} (${a.of}) and ${b.id} (${b.of}) leave ${Math.max(0, web).toFixed(1)} of sheet between them: under ${P.cl_web}.`);
  }
  for (const h of round) {
    const edge = Math.min(h.x, h.y, W - h.x, H - h.y) - h.d / 2;
    if (edge < P.cl_web - 1e-6) warnings.push(`${h.id} (${h.of}) is ${Math.max(0, edge).toFixed(1)} from the sheet's edge.`);
  }
  const memberHit = (b) => members.find(m => boxesOverlap(b, m, -0.01));
  for (const bd of bodies) {
    if (bd.x0 < 0 || bd.y0 < 0 || bd.x1 > W || bd.y1 > H) warnings.push(`${bd.sid} reaches off the sheet.`);
    const m = memberHit(bd);
    if (m) warnings.push(`${bd.sid} stands over the ${m.side} frame member: ${bd.behind ? 'a board cannot sit there' : 'its fixings meet aluminium'}.`);
  }
  for (const bd of bodies) for (const s of screws) {
    if (s.x > bd.x0 - P.fr_head / 2 && s.x < bd.x1 + P.fr_head / 2 && s.y > bd.y0 - P.fr_head / 2 && s.y < bd.y1 + P.fr_head / 2) warnings.push(`${bd.sid} is under the head of the frame screw at ${s.x}, ${s.y}.`);
  }
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
    const a = bodies[i], b = bodies[j];
    if (a.behind !== b.behind) continue;
    if (boxesOverlap(a, b, -0.01)) warnings.push(`${a.sid} and ${b.sid} overlap${a.behind ? ' behind the sheet' : ''}.`);
  }
  const own = texts.filter(t => !t.auto);
  for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) if (own[i].el !== own[j].el && boxesOverlap(own[i].box, own[j].box, 0)) warnings.push(`${own[i].el} and ${own[j].el}: the two texts overlap.`);
  for (const t of texts) if (!t.auto && (t.box.x0 < 0 || t.box.y0 < 0 || t.box.x1 > W || t.box.y1 > H)) warnings.push(`${t.el}: text runs off the sheet.`);
  for (const e of els.filter(e => e.type === 'route')) { if (e.from && !byId.has(e.from)) warnings.push(`${e.id}: no element ${e.from} to start from.`); if (e.to && !byId.has(e.to)) warnings.push(`${e.id}: no element ${e.to} to end on.`); }
  const fitsFlat = (W <= P.lz_bed_w && H <= P.lz_bed_h) || (H <= P.lz_bed_w && W <= P.lz_bed_h);
  if (!fitsFlat) {
    if (P.lz_conv && Math.min(W, H) <= P.lz_bed_w) warnings.push(`${W} × ${H} is past the ${P.lz_bed_w} × ${P.lz_bed_h} bed: it goes through on the conveyor. Cut a test sheet and measure the hole pitch first.`);
    else warnings.push(`${W} × ${H} does not fit the ${P.lz_bed_w} × ${P.lz_bed_h} bed.`);
  }

  const scoreLen = score.reduce((s, x) => s + length(x.polys), 0);
  const cutLen = cut.reduce((s, x) => s + length([x.poly]), 0) + length([outline]);
  const figures = [
    ['sheet', `${W} × ${H} × ${P.sh_t}`],
    ['field', `${r3(G.field.x1 - G.field.x0)} × ${r3(G.field.y1 - G.field.y0)}`],
    ['grid', `${G.cols} × ${G.rows} · module ${G.moduleX} × ${G.moduleY}`, 'hot'],
    ['holes', `${holes.length} (${screws.length} to the frame)`],
    ['cut length', `${(cutLen / 1000).toFixed(2)} m`],
    ['scored length', `${(scoreLen / 1000).toFixed(2)} m`],
    ['filled areas', `${fill.reduce((s, f) => s + f.polys.length, 0)}`],
    ['mass', `${(W * H * P.sh_t * 1.19e-6).toFixed(2)} kg`],
  ];
  function boardScene() {
    // silkscreen checks: JLCPCB prints lines from 0.15 mm and text from 1 mm high (0.8 mm at the least)
    if (P.pc_line < 0.15) warnings.push(`Silkscreen line ${P.pc_line} mm: JLCPCB prints from 0.15 mm.`);
    for (const e of els) {
      if (e.type === 'text' && e.size < 1) warnings.push(`${e.id}: text ${e.size} mm high: silkscreen text reads from 1 mm (0.8 mm at the least).`);
      if (e.type === 'pattern' && ['dots', 'tittles', 'crosses', 'squares', 'rings', 'dashes'].includes(e.kind) && e.size < P.pc_line * 2) warnings.push(`${e.id}: marks of ${e.size} mm at a ${P.pc_line} mm silkscreen line print as blots.`);
    }
    for (const t of texts) if (!t.auto && (t.box.x0 < 0 || t.box.y0 < 0 || t.box.x1 > W || t.box.y1 > H)) warnings.push(`${t.el}: runs off the board.`);
    const own = texts.filter(t => !t.auto);
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) if (own[i].el !== own[j].el && boxesOverlap(own[i].box, own[j].box, 0)) warnings.push(`${own[i].el} and ${own[j].el} overlap.`);
    const silkLen = score.reduce((s, x) => s + length(x.polys), 0);
    const figures = [
      ['board', `${B.name} · ${W} × ${H}`, 'hot'],
      ['seen from', B.side === 'rear' ? 'the rear (mirrored as you hold it)' : 'the front'],
      ['holes · pads', `${B.holes.length} · ${B.pads.length}`],
      ['parts this side', `${B.parts.length}`],
      ['silk lines', `${(silkLen / 1000).toFixed(2)} m at ${P.pc_line} mm`],
      ['silk fills', `${fill.reduce((s, f) => s + f.polys.length, 0)}`],
    ];
    return { tool: TOOL, version: VERSION, P, board: B, sheet: { w: W, h: H, t: 1.6, outline }, frame: { members: [], screws: [] },
      grid: G, cut: [], score, fill, holes, snaps, texts: texts.map(t => ({ el: t.el, box: t.box, auto: t.auto })), keeps, bodies: [], ids, warnings: [...new Set(warnings)], figures };
  }

  return {
    tool: TOOL, version: VERSION, P, sheet: { w: W, h: H, t: P.sh_t, outline }, frame: { members, screws },
    grid: G, cut, score, fill, holes, texts: texts.map(t => ({ el: t.el, box: t.box, auto: t.auto })), keeps, bodies, ids, warnings: [...new Set(warnings)], figures,
  };
}

function circleK(x, y, d, P) { return circle(x, y, Math.max(0.1, (d - (P.lz_comp ? P.lz_kerf : 0)) / 2)); }
function boxHitsKeep(b, k) {
  if ('r' in k) { const nx = Math.min(Math.max(k.cx, b.x0), b.x1), ny = Math.min(Math.max(k.cy, b.y0), b.y1); return (nx - k.cx) ** 2 + (ny - k.cy) ** 2 < k.r * k.r; }
  return boxesOverlap(b, k);
}
function roundedRect(W, H, r) {
  const p = [];
  for (const [cx, cy, a0] of [[W - r, r, 270], [W - r, H - r, 0], [r, H - r, 90], [r, r, 180]]) for (let k = 0; k <= 8; k++) { const a = (a0 + 90 * k / 8) * Math.PI / 180; p.push([r3(cx + r * Math.cos(a)), r3(cy + r * Math.sin(a))]); }
  p.push(p[0]); return p;
}
