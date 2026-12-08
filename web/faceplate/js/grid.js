/* grid.js — the matrix everything is placed on. Two ways to make it:
   pitch:  modules of a set pitch, counted from an origin, filling the field
   divide: the field divided into a set number of columns and rows, with gutters
   Each module may be split into `sub` equal parts for finer snapping. A baseline pitch serves text.
   All values mm, origin the sheet's lower left corner, y up. */
import { r3 } from './geom.js';

export function field(P) {
  return { x0: P.g_in_l, y0: P.g_in_b, x1: P.sh_w - P.g_in_r, y1: P.sh_h - P.g_in_t };
}

function axis(mode, a0, a1, pitch, origin, count, gutter, part) {
  // returns the module spans [[s, e], ...] along one axis
  const spans = [];
  if (mode === 'divide') {
    const n = Math.max(1, Math.round(count)), m = (a1 - a0 - (n - 1) * gutter) / n;
    if (m <= 0) return { spans, module: m };
    for (let i = 0; i < n; i++) { const s = a0 + i * (m + gutter); spans.push([r3(s), r3(s + m)]); }
    return { spans, module: m };
  }
  const p = Math.max(1, pitch);
  if (part) {
    // every module that touches the field, cut back to the field's edge
    let k = Math.floor((a0 - origin) / p + 1e-9);
    for (let s = origin + k * p; s < a1 - 1e-6; s += p) {
      const lo = Math.max(a0, s + gutter / 2), hi = Math.min(a1, s + p - gutter / 2);
      if (hi - lo > 0.5) spans.push([r3(lo), r3(hi)]);
    }
    return { spans, module: p - gutter };
  }
  let k = Math.ceil((a0 - origin) / p - 1e-9);
  for (let s = origin + k * p; s + p <= a1 + 1e-6; s += p) spans.push([r3(s + gutter / 2), r3(s + p - gutter / 2)]);
  return { spans, module: p - gutter };
}

export function grid(P) {
  const F = field(P);
  const X = axis(P.g_mode, F.x0, F.x1, P.g_px, P.g_ox, P.g_cols, P.g_gx, P.g_part);
  const Y = axis(P.g_mode, F.y0, F.y1, P.g_py, P.g_oy, P.g_rows, P.g_gy, P.g_part);
  const sub = Math.max(1, Math.round(P.g_sub));
  const lines = (spans) => {
    const major = new Set(), minor = new Set();
    for (const [s, e] of spans) {
      major.add(s); major.add(e);
      for (let k = 1; k < sub; k++) minor.add(r3(s + (e - s) * k / sub));
    }
    return { major: [...major].sort((a, b) => a - b), minor: [...minor].sort((a, b) => a - b) };
  };
  const LX = lines(X.spans), LY = lines(Y.spans);
  const cells = [];
  // row 1 at the top, column A at the left: how a sheet is read
  const ys = [...Y.spans].reverse();
  ys.forEach(([y0, y1], r) => X.spans.forEach(([x0, x1], c) => cells.push({
    c, r, name: colName(c) + (r + 1), x0, y0, x1, y1, cx: r3((x0 + x1) / 2), cy: r3((y0 + y1) / 2),
  })));
  const base = [];
  if (P.g_base > 0) for (let y = F.y1 - P.g_base; y >= F.y0 - 1e-6; y -= P.g_base) base.push(r3(y));
  const centresX = X.spans.map(([s, e]) => r3((s + e) / 2)), centresY = Y.spans.map(([s, e]) => r3((s + e) / 2));
  return {
    field: F, cols: X.spans.length, rows: Y.spans.length, moduleX: r3(X.module), moduleY: r3(Y.module),
    spansX: X.spans, spansY: Y.spans, x: LX, y: LY, cells, base, centresX, centresY,
  };
}

export function colName(i) { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

/** Snap a point. mode: module (edges + centres) | sub (also the module subdivisions) | baseline (y on the baseline grid) | off (0.5 mm). */
export function snap(G, mode, x, y) {
  if (mode === 'off') return [Math.round(x * 2) / 2, Math.round(y * 2) / 2];
  const near = (v, list) => list.length ? list.reduce((b, c) => Math.abs(c - v) < Math.abs(b - v) ? c : b) : v;
  const cx = [...G.x.major, ...G.centresX, ...(mode === 'sub' || mode === 'baseline' ? G.x.minor : [])];
  const cy = mode === 'baseline' && G.base.length ? G.base : [...G.y.major, ...G.centresY, ...(mode === 'sub' ? G.y.minor : [])];
  return [near(x, cx), near(y, cy)];
}

export function cellAt(G, x, y) {
  return G.cells.find(c => x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1) || null;
}
