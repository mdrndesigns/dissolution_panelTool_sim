/* feynman.js — Feynman diagrams as engraved line work, after Feynman (1949) and Edward Tufte's steel sculptures
   and small multiples ("All Possible Photons", Fermilab 2014): a diagram enumerates one sequence of events, a
   complete set of them is the picture.

   A diagram is drawn in unit space (about -1…1) as edges between points:
     f  fermion, arrow a → b        p  photon (wave)          g  gluon (coil)
     w  W / Z (zigzag)              h  Higgs / scalar (dash)  s  ghost (dots)
     G  graviton (double wave)      n  plain line, no arrow
   bend gives an edge a circular arc: the sagitta as a fraction of half the chord, + to the left of a → b
   (1 is a half circle). x marks the far end with a cross: an external field (Tufte: "lepton lines propagating
   in a weak magnetic field").
   Then it is fitted into a box in millimetres and dressed: waves, coils, arrows and vertex dots are sized in
   millimetres, so a field of small multiples keeps one line language. Pure: runs under Node for the tests. */
import { circle, r3 } from './geom.js';

export function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const BOSONS = ['p', 'g', 'w', 'h', 's', 'G'];

/* ------------------------------------------------------------------------------------- unit diagrams */
const dg = () => ({ e: [], v: [], marks: [] });
const E = (d, k, a, b, bend = 0, x = false, via = null) => { d.e.push({ k, a, b, bend, x, via }); return d; };
const V = (d, ...p) => { d.v.push(...p); return d; };
const chain = (d, k, pts) => { for (let i = 1; i < pts.length; i++) E(d, k, pts[i - 1], pts[i]); return d; };

/** a lepton line with `pairs` photon arcs and optional external legs: the g-2 self-energy family.
    order: vertex indices along the line, each pair [i, j] an arc; legs: vertex indices with a leg to the field */
function chordDiagram(nv, pairs, legs = [], side = []) {
  const d = dg(), xs = [...Array(nv)].map((_, i) => nv === 1 ? 0 : -0.8 + 1.6 * i / (nv - 1)), P = xs.map(x => [x, 0]);
  chain(d, 'f', [[-1, 0], ...P, [1, 0]]);
  pairs.forEach(([i, j], k) => E(d, 'p', P[Math.min(i, j)], P[Math.max(i, j)], side[k] === -1 ? -1 : 1));
  for (const i of legs) E(d, 'p', P[i], [P[i][0], -0.62], 0, true);
  V(d, ...P);
  return d;
}

/** a fermion loop with n photon legs, attached round it in the order `perm` (six-photon scattering) */
function loopDiagram(perm) {
  const n = perm.length, d = dg(), P = [];
  for (let i = 0; i < n; i++) { const a = Math.PI / 2 + 2 * Math.PI * i / n; P.push([0.36 * Math.cos(a), 0.36 * Math.sin(a)]); }
  for (let i = 0; i < n; i++) E(d, 'f', P[i], P[(i + 1) % n], 0.18);
  // legs leave in fixed directions (photon k always exits at angle k); the loop order decides who meets whom
  // each leg leaves the loop radially, then turns to its fixed exit: the crossings happen outside the loop
  perm.forEach((k, i) => { const a = Math.PI / 2 + 2 * Math.PI * k / n, ai = Math.PI / 2 + 2 * Math.PI * i / n; E(d, 'p', P[i], [Math.cos(a), Math.sin(a)], 0, false, [[0.66 * Math.cos(ai), 0.66 * Math.sin(ai)]]); });
  V(d, ...P);
  return d;
}

/** all perfect matchings of 0…2n-1 (Tufte: every way the photons can be laid on the line) */
export function matchings(m) {
  if (m === 0) return [[]];
  const out = [];
  const go = (rest, acc) => {
    if (!rest.length) { out.push(acc); return; }
    const [a, ...tail] = rest;
    for (let i = 0; i < tail.length; i++) go(tail.filter((_, j) => j !== i), [...acc, [a, tail[i]]]);
  };
  go([...Array(m)].map((_, i) => i), []);
  return out;
}
export function permutations(n) {
  const out = [], a = [...Array(n)].map((_, i) => i);
  const go = k => { if (k === n) { out.push([...a]); return; } for (let i = k; i < n; i++) { [a[k], a[i]] = [a[i], a[k]]; go(k + 1); [a[k], a[i]] = [a[i], a[k]]; } };
  go(0); return out;
}

/** a QED diagram grown at random: every vertex meets two fermion lines and one boson, as the vertex rule says */
function randomDiagram(R, order) {
  const d = dg(), nl = 1 + (R() < 0.55 ? 1 : 0) + (order > 6 && R() < 0.3 ? 1 : 0);
  const ys = nl === 1 ? [0] : nl === 2 ? [0.55, -0.55] : [0.75, 0, -0.75];
  const verts = [];
  const per = Math.max(2, Math.round(order / nl));
  ys.forEach((y, li) => {
    const n = Math.max(1, per + Math.floor(R() * 2) - (li ? 1 : 0)), xs = [];
    for (let i = 0; i < n; i++) xs.push(-0.8 + 1.6 * (i + 0.5 + (R() - 0.5) * 0.6) / n);
    xs.sort((a, b) => a - b);
    const P = xs.map(x => [x, y]), dir = R() < 0.75 ? 1 : -1;
    const line = [[-1, y], ...P, [1, y]];
    chain(d, 'f', dir > 0 ? line : line.reverse());
    P.forEach(p => verts.push({ p, li, y }));
    V(d, ...P);
  });
  const left = [...verts];
  for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
  while (left.length) {
    const a = left.pop();
    const other = left.length && R() < 0.85 ? left.splice(Math.floor(R() * left.length), 1)[0] : null;
    const out = nl === 1 ? (R() < 0.5 ? 1 : -1) : (a.y >= 0 ? 1 : -1);      // away from the other lines
    if (!other) { E(d, 'p', a.p, [a.p[0] + (R() - 0.5) * 0.5, a.y + out * 0.55], 0, R() < 0.5); continue; }
    if (other.li === a.li) { const [p, q] = a.p[0] < other.p[0] ? [a.p, other.p] : [other.p, a.p]; E(d, 'p', p, q, out > 0 ? 1 : -1); continue; }
    if (R() < 0.25) {             // a vacuum polarisation bubble on the exchanged photon
      const m1 = [a.p[0] + (other.p[0] - a.p[0]) * 0.36, a.p[1] + (other.p[1] - a.p[1]) * 0.36], m2 = [a.p[0] + (other.p[0] - a.p[0]) * 0.64, a.p[1] + (other.p[1] - a.p[1]) * 0.64];
      E(d, 'p', a.p, m1); E(d, 'f', m1, m2, 1); E(d, 'f', m2, m1, 1); E(d, 'p', m2, other.p); V(d, m1, m2);
    } else E(d, 'p', a.p, other.p);
  }
  return d;
}

/* the catalogue: name → (order, R) → unit diagram */
export const DIAGRAMS = {
  moller: () => { const d = dg(); chain(d, 'f', [[-1, 0.9], [0, 0.45], [1, 0.9]]); chain(d, 'f', [[-1, -0.9], [0, -0.45], [1, -0.9]]); E(d, 'p', [0, 0.45], [0, -0.45]); return V(d, [0, 0.45], [0, -0.45]); },
  bhabha: () => { const d = dg(); E(d, 'f', [-1, 0.75], [-0.45, 0]); E(d, 'f', [-0.45, 0], [-1, -0.75]); E(d, 'p', [-0.45, 0], [0.45, 0]); E(d, 'f', [0.45, 0], [1, 0.75]); E(d, 'f', [1, -0.75], [0.45, 0]); return V(d, [-0.45, 0], [0.45, 0]); },
  compton: () => { const d = dg(); chain(d, 'f', [[-1, -0.35], [-0.4, -0.35], [0.4, -0.35], [1, -0.35]]); E(d, 'p', [-1, 0.55], [-0.4, -0.35]); E(d, 'p', [0.4, -0.35], [1, 0.55]); return V(d, [-0.4, -0.35], [0.4, -0.35]); },
  pair: () => { const d = dg(); E(d, 'f', [-1, 0.8], [-0.15, 0.45]); E(d, 'f', [-0.15, 0.45], [-0.15, -0.45]); E(d, 'f', [-0.15, -0.45], [-1, -0.8]); E(d, 'p', [-0.15, 0.45], [1, 0.8]); E(d, 'p', [-0.15, -0.45], [1, -0.8]); return V(d, [-0.15, 0.45], [-0.15, -0.45]); },
  brems: () => { const d = dg(); chain(d, 'f', [[-1, 0.1], [-0.3, 0.1], [0.3, 0.1], [1, 0.45]]); E(d, 'p', [-0.3, 0.1], [-0.3, -0.75], 0, true); E(d, 'p', [0.3, 0.1], [1, -0.35]); return V(d, [-0.3, 0.1], [0.3, 0.1]); },
  self: () => { const d = dg(); chain(d, 'f', [[-1, 0], [-0.5, 0], [0.5, 0], [1, 0]]); E(d, 'p', [-0.5, 0], [0.5, 0], 1); return V(d, [-0.5, 0], [0.5, 0]); },
  vacpol: () => { const d = dg(); E(d, 'p', [-1, 0], [-0.38, 0]); E(d, 'f', [-0.38, 0], [0.38, 0], 1); E(d, 'f', [0.38, 0], [-0.38, 0], 1); E(d, 'p', [0.38, 0], [1, 0]); return V(d, [-0.38, 0], [0.38, 0]); },
  vertex: () => { const d = dg(); E(d, 'p', [0, 1], [0, 0.35]); chain(d, 'f', [[-1, -0.9], [-0.5, -0.32], [0, 0.35], [0.5, -0.32], [1, -0.9]]); E(d, 'p', [-0.5, -0.32], [0.5, -0.32]); return V(d, [0, 0.35], [-0.5, -0.32], [0.5, -0.32]); },
  box: () => { const d = dg(); chain(d, 'f', [[-1, 0.6], [-0.4, 0.6], [0.4, 0.6], [1, 0.6]]); chain(d, 'f', [[-1, -0.6], [-0.4, -0.6], [0.4, -0.6], [1, -0.6]]); E(d, 'p', [-0.4, 0.6], [-0.4, -0.6]); E(d, 'p', [0.4, 0.6], [0.4, -0.6]); return V(d, [-0.4, 0.6], [0.4, 0.6], [-0.4, -0.6], [0.4, -0.6]); },
  penguin: () => { const d = dg(); const a = [-0.5, -0.7], b = [0.5, -0.7], t = [0, 0.05], u = [0, 0.6];
    E(d, 'f', [-1, -0.7], a); E(d, 'w', a, b, -0.55); E(d, 'f', a, t, 0.3); E(d, 'f', t, b, 0.3); E(d, 'f', b, [1, -0.7]); E(d, 'g', t, u); E(d, 'f', u, [0.6, 1]); E(d, 'f', [-0.6, 1], u);
    return V(d, a, b, t, u); },
  ggh: () => { const d = dg(); const a = [-0.3, 0.45], b = [-0.3, -0.45], c = [0.3, 0];
    E(d, 'g', [-1, 0.85], a); E(d, 'g', [-1, -0.85], b); chain(d, 'f', [a, b, c, a]); E(d, 'h', c, [1, 0]); return V(d, a, b, c); },
  threejet: () => { const d = dg(); E(d, 'f', [-1, 0.7], [-0.5, 0]); E(d, 'f', [-0.5, 0], [-1, -0.7]); E(d, 'p', [-0.5, 0], [0.1, 0]); chain(d, 'f', [[0.1, 0], [0.5, 0.36], [1, 0.75]]); E(d, 'f', [1, -0.7], [0.1, 0]); E(d, 'g', [0.5, 0.36], [1, 0.05]); return V(d, [-0.5, 0], [0.1, 0], [0.5, 0.36]); },
  muon: () => { const d = dg(); const a = [-0.25, 0.2], b = [0.4, -0.4]; E(d, 'f', [-1, 0.2], a); E(d, 'f', a, [1, 0.75]); E(d, 'w', a, b); E(d, 'f', b, [1, -0.05]); E(d, 'f', [1, -0.85], b); return V(d, a, b); },
  ladder: (n) => { const d = dg(), k = Math.max(1, n), P = [...Array(k)].map((_, i) => k === 1 ? 0 : -0.6 + 1.2 * i / (k - 1));
    chain(d, 'f', [[-1, 0.5], ...P.map(x => [x, 0.5]), [1, 0.5]]); chain(d, 'f', [[-1, -0.5], ...P.map(x => [x, -0.5]), [1, -0.5]]);
    P.forEach(x => { E(d, 'p', [x, 0.5], [x, -0.5]); V(d, [x, 0.5], [x, -0.5]); }); return d; },
  rainbow: (n) => { const k = Math.max(1, n); return chordDiagram(2 * k, [...Array(k)].map((_, i) => [i, 2 * k - 1 - i])); },
  dyson: (n) => { const d = dg(), k = Math.max(1, n), L = 2 / (k * 2 + 1);
    for (let i = 0; i <= k; i++) { const x0 = -1 + 2 * i * L; E(d, 'p', [x0, 0], [x0 + L, 0]); if (i < k) { const a = [x0 + L, 0], b = [x0 + 2 * L, 0]; E(d, 'f', a, b, 1); E(d, 'f', b, a, 1); V(d, a, b); } }
    return d; },
  g2: (n, R) => { const k = Math.max(1, n), nv = 2 * k + 1, leg = Math.floor(R() * nv), rest = [...Array(nv).keys()].filter(i => i !== leg);
    const M = matchings(2 * k), m = M[Math.floor(R() * M.length)]; return chordDiagram(nv, m.map(([a, b]) => [rest[a], rest[b]]), [leg]); },
  chords: (n, R) => { const k = Math.max(1, n), M = matchings(2 * k); return chordDiagram(2 * k, M[Math.floor(R() * M.length)]); },
  loop: (n, R) => { const k = Math.max(3, Math.min(8, n)), p = [...Array(k).keys()]; for (let i = k - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return loopDiagram(p); },
  random: (n, R) => randomDiagram(R, Math.max(2, n)),
};
export const CATALOGUE = ['moller', 'bhabha', 'compton', 'pair', 'brems', 'self', 'vacpol', 'vertex', 'box', 'penguin', 'ggh', 'threejet', 'muon'];
const SERIES = ['ladder', 'rainbow', 'dyson'];

/** the set of diagrams the matrix arrangement shows: every arrangement for the enumerable families */
export function family(name, order, R, cap) {
  const k = Math.max(1, order);
  if (name === 'chords') return matchings(2 * Math.min(k, 5)).slice(0, cap).map(m => chordDiagram(2 * Math.min(k, 5), m));
  if (name === 'g2') {
    const kk = Math.min(k, 4), nv = 2 * kk + 1, out = [];
    for (const m of matchings(2 * kk)) for (let leg = 0; leg < nv; leg++) {
      const rest = [...Array(nv).keys()].filter(i => i !== leg);
      out.push(chordDiagram(nv, m.map(([a, b]) => [rest[a], rest[b]]), [leg]));
      if (out.length >= cap) return out;
    }
    return out;
  }
  if (name === 'loop') { const n = Math.max(3, Math.min(6, k)); return permutations(n).filter(p => p[0] === 0).slice(0, cap).map(loopDiagram); }
  if (SERIES.includes(name)) return [...Array(Math.min(k, cap))].map((_, i) => DIAGRAMS[name](i + 1, R));
  if (name === 'random') return [...Array(cap)].map(() => randomDiagram(R, k));
  return CATALOGUE.slice(0, cap).map(c => DIAGRAMS[c](k, R));
}

/* ------------------------------------------------------------------------------------- geometry */
function arc(a, b, bend, n = 40) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  if (!bend || L < 1e-9) return [a, b];
  const h = bend * L / 2, nx = -dy / L, ny = dx / L, R = (L * L / 4 + h * h) / (2 * Math.abs(h));
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s = Math.sign(h), c = [m[0] - nx * s * (R - Math.abs(h)), m[1] - ny * s * (R - Math.abs(h))];
  const t0 = Math.atan2(a[1] - c[1], a[0] - c[0]), sweep = -s * 4 * Math.atan(2 * Math.abs(h) / L), out = [];
  for (let i = 0; i <= n; i++) { const t = t0 + sweep * i / n; out.push([c[0] + R * Math.cos(t), c[1] + R * Math.sin(t)]); }
  out[0] = a; out[n] = b;
  return out;
}

/** the edges of a diagram as base polylines in unit space, turned by deg */
function skeleton(d, deg = 0) {
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), T = ([x, y]) => [x * c - y * s, x * s + y * c];
  return { edges: d.e.map(e => ({ k: e.k, x: e.x, pts: (e.via ? [e.a, ...e.via, e.b] : arc(e.a, e.b, e.bend)).map(T) })), verts: d.v.map(T) };
}
function bounds(sk) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of sk.edges) for (const [x, y] of e.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: Math.max(1e-6, x1 - x0), h: Math.max(1e-6, y1 - y0) };
}

/** a polyline walked by arc length: at(s) gives the point and the unit tangent */
function walker(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[cum.length - 1];
  let j = 1;
  const at = (s) => {
    s = Math.max(0, Math.min(L, s));
    if (s < cum[j - 1]) j = 1;
    while (j < pts.length - 1 && cum[j] < s) j++;
    const a = pts[j - 1], b = pts[j], l = cum[j] - cum[j - 1] || 1e-9, t = (s - cum[j - 1]) / l;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  return { L, at };
}

/** dress one edge (mm polyline) in its line style; returns polylines in mm */
export function dress(k, pts, o) {
  const W = walker(pts), L = W.L, out = [];
  if (L < 1e-6) return out;
  const A = Math.min(o.amp, L / 3), wl = Math.max(0.6, o.wl);
  const offset = (fn, steps) => { const line = []; for (let i = 0; i <= steps; i++) { const s = L * i / steps, [x, y, tx, ty] = W.at(s), [u, v] = fn(s / L, i); line.push([r3(x + tx * u - ty * v), r3(y + ty * u + tx * v)]); } return line; };
  const waves = () => Math.max(1, Math.round(L / wl));
  switch (k) {
    case 'p': { const n = waves(); out.push(offset(t => [0, A * Math.sin(2 * Math.PI * n * t)], n * 20)); break; }
    case 'G': { const n = waves(), g = Math.max(0.35, A * 0.3); for (const sg of [1, -1]) out.push(offset(t => [0, A * Math.sin(2 * Math.PI * n * t) + sg * g * Math.min(1, t * L / g, (1 - t) * L / g)], n * 20)); break; }
    case 'w': { const n = waves() * 2; out.push(offset((t, i) => [0, i === 0 || i === n ? 0 : (i % 2 ? A : -A)], n)); break; }
    case 'g': {
      // a coil: loops taller than wide, each overlapping the last, centred on the line
      const m = Math.max(2, Math.round(L / (1.05 * A))), steps = m * 28, th = 2 * Math.PI * m;
      out.push(offset(t => { const q = th * t, r = Math.min(1, q / Math.PI, (th - q) / Math.PI); return [-0.6 * A * Math.sin(q) * r, A * (0.5 - Math.cos(q)) * r]; }, steps));
      break;
    }
    case 'h': case 's': {
      const dash = k === 'h' ? wl * 0.5 : Math.max(0.3, wl * 0.1), gap = k === 'h' ? wl * 0.35 : wl * 0.2;
      for (let s = 0; s < L; s += dash + gap) { const s1 = Math.min(L, s + dash), seg = []; const n = Math.max(1, Math.ceil((s1 - s) / 0.8)); for (let i = 0; i <= n; i++) { const [x, y] = W.at(s + (s1 - s) * i / n); seg.push([r3(x), r3(y)]); } out.push(seg); }
      break;
    }
    default: {
      out.push(pts.map(([x, y]) => [r3(x), r3(y)]));
      if (k === 'f' && o.arrows) {
        const sz = Math.min(o.head, L / 3), [x, y, tx, ty] = W.at(L / 2 + sz / 2), P = (u, v) => [r3(x + tx * u - ty * v), r3(y + ty * u + tx * v)];
        out.push([P(-sz, sz * 0.6), P(0, 0), P(-sz, -sz * 0.6)]);
      }
    }
  }
  return out;
}

/** fit a diagram into box b (mm, centre and half sizes) and dress it */
export function render(d, box, o, deg = 0) {
  const sk = skeleton(d, deg), B = bounds(sk);
  const sc = Math.min(2 * box.hw / B.w, 2 * box.hh / B.h), cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2;
  const M = ([x, y]) => [box.x + (x - cx) * sc, box.y + (y - cy) * sc];
  const out = [];
  for (const e of sk.edges) {
    const pts = e.pts.map(M), k = BOSONS.includes(e.k) && o.boson && o.boson !== 'as' ? o.boson : e.k;
    out.push(...dress(k, pts, o));
    if (e.x) { const [x, y] = pts[pts.length - 1], s = Math.max(0.8, o.head * 0.7); out.push([[r3(x - s), r3(y - s)], [r3(x + s), r3(y + s)]], [[r3(x - s), r3(y + s)], [r3(x + s), r3(y - s)]]); }
  }
  if (o.dot > 0) for (const v of sk.verts) { const [x, y] = M(v); out.push(circle(r3(x), r3(y), o.dot / 2, 12)); }
  return out;
}
/** the unit size a diagram takes, for laying out small multiples */
export function aspect(d, deg = 0) { const B = bounds(skeleton(d, deg)); return B.w / B.h; }

/* ------------------------------------------------------------------------------------- arrangements */
/** the whole pattern: e is the pattern element (w, h, diagram, arrange, terms, spacing, amp, wl, size, arrows,
    boson, jitter, vary, seed). Returns polylines in the element's frame. */
export function feynman(e) {
  const R = rng(e.seed), w = e.w / 2, h = e.h / 2, out = [];
  const o = { amp: e.amp, wl: e.wl, dot: e.size, arrows: e.arrows !== false, head: Math.max(1, e.amp * 0.9), boson: e.boson };
  const name = e.diagram in DIAGRAMS ? e.diagram : 'mix';
  const pick = (r) => name === 'mix' ? DIAGRAMS[CATALOGUE[Math.floor(r() * CATALOGUE.length)]](e.terms, r) : DIAGRAMS[name](e.terms, r);
  const pad = Math.max(0, e.spacing), rim = o.amp + Math.max(o.dot / 2, o.head * 0.6);
  if (e.arrange === 'single' || !e.arrange) {
    out.push(...render(pick(R), { x: 0, y: 0, hw: Math.max(0.5, w - rim), hh: Math.max(0.5, h - rim) }, o));
    return out;
  }
  if (e.arrange === 'series') {
    // order 1, 2, … n of the diagram, joined by + (a perturbation series, read left to right)
    const n = Math.max(1, Math.min(8, e.terms)), list = SERIES.includes(name) || ['g2', 'chords', 'loop', 'random'].includes(name)
      ? [...Array(n)].map((_, i) => DIAGRAMS[name === 'mix' ? 'rainbow' : name](i + (name === 'loop' ? 3 : 1), R)) : [...Array(n)].map(() => pick(R));
    const plus = Math.max(3, pad * 1.2), cw = (2 * w - (n - 1) * (plus + 2 * pad)) / n;
    list.forEach((d, i) => {
      const x = -w + cw / 2 + i * (cw + plus + 2 * pad);
      out.push(...render(d, { x, y: 0, hw: Math.max(0.5, cw / 2 - rim), hh: Math.max(0.5, h - rim) }, o));
      if (i < n - 1) { const px = x + cw / 2 + pad + plus / 2, s = plus * 0.3; out.push([[r3(px - s), 0], [r3(px + s), 0]], [[r3(px), r3(-s)], [r3(px), r3(s)]]); }
    });
    return out;
  }
  if (e.arrange === 'matrix') {
    // Tufte's small multiples: the complete set of arrangements, one cell each
    const cap = Math.max(1, Math.round(e.count || 32));
    let set = family(name === 'mix' ? 'catalogue' : name, e.terms, R, cap);
    if (e.jitter > 0) for (let i = set.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [set[i], set[j]] = [set[j], set[i]]; }
    const N = set.length, ar = set.reduce((s, d) => s + aspect(d), 0) / N;
    let best = null;
    for (let cols = 1; cols <= N; cols++) {
      const rows = Math.ceil(N / cols), cw = (2 * w - (cols - 1) * pad) / cols, ch = (2 * h - (rows - 1) * pad) / rows;
      if (cw <= 0 || ch <= 0) continue;
      const sc = Math.min(cw / ar, ch);
      if (!best || sc > best.sc) best = { cols, rows, cw, ch, sc };
    }
    if (!best) return out;
    const { cols, rows, cw, ch } = best, oy = (rows * ch + (rows - 1) * pad) / 2;
    set.forEach((d, i) => {
      const c = i % cols, r = Math.floor(i / cols), x = -w + cw / 2 + c * (cw + pad), y = oy - ch / 2 - r * (ch + pad);
      out.push(...render(d, { x, y, hw: Math.max(0.5, cw / 2 - rim), hh: Math.max(0.5, ch / 2 - rim) }, o));
    });
    return out;
  }
  // field: Tufte's sculpture garden. Diagrams stand in a loose grid, turned and sized at random.
  const n = Math.max(1, Math.round(e.count || 12));
  const cols = Math.max(1, Math.round(Math.sqrt(n * w / h))), rows = Math.ceil(n / cols), cw = 2 * w / cols, ch = 2 * h / rows;
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols), d = pick(R);
    const deg = Math.floor(R() * 4) * 90 + (R() - 0.5) * 2 * 90 * e.jitter;
    const sc = 1 - e.vary * R() * 0.6, jx = (R() - 0.5) * cw * e.jitter * 0.5, jy = (R() - 0.5) * ch * e.jitter * 0.5;
    const hw = Math.max(0.5, (cw - pad) / 2 * sc), hh = Math.max(0.5, (ch - pad) / 2 * sc);
    out.push(...render(d, { x: -w + cw * (c + 0.5) + jx, y: h - ch * (r + 0.5) + jy, hw, hh }, o, deg));
  }
  return out;
}
