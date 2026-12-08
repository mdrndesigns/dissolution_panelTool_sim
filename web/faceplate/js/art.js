/* art.js — engraved line work. Every function returns polylines in the element's own frame (or in the
   sheet frame where noted); build.js turns, places and clips them. */
import { circle, rect, r3 } from './geom.js';
import { feynman } from './feynman.js';

function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/* ------------------------------------------------------------------------------------- routes */
export function routePoints(path, a, b) {
  const [ax, ay] = a, [bx, by] = b;
  switch (path) {
    case 'hv': return [a, [bx, ay], b];
    case 'vh': return [a, [ax, by], b];
    case 'hvh': { const mx = (ax + bx) / 2; return [a, [mx, ay], [mx, by], b]; }
    case 'd45': {
      const dx = bx - ax, dy = by - ay, d = Math.min(Math.abs(dx), Math.abs(dy));
      return Math.abs(dx) >= Math.abs(dy) ? [a, [bx - Math.sign(dx) * d, ay], b] : [a, [ax, by - Math.sign(dy) * d], b];
    }
    default: return [a, b];
  }
}

function trim(pts, d0, d1) {
  // shorten a polyline by d0 at its start and d1 at its end
  const seg = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  let out = pts.map(p => [...p]);
  if (d0 > 0) { let d = d0; while (out.length > 1) { const L = seg(out[0], out[1]); if (L > d) { const t = d / L; out[0] = [out[0][0] + (out[1][0] - out[0][0]) * t, out[0][1] + (out[1][1] - out[0][1]) * t]; break; } d -= L; out.shift(); } }
  if (d1 > 0) { out.reverse(); out = trim(out, d1, 0).reverse(); }
  return out;
}

function along(pts, fn, every, offset = 0) {
  // call fn(x, y, angle) every `every` mm along a polyline
  let acc = -offset;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax);
    let t = (every - acc % every) % every;
    if (acc < 0) t = -acc;
    for (; t <= L; t += every) fn(ax + (bx - ax) * t / L, ay + (by - ay) * t / L, ang);
    acc += L;
  }
}

function end(kind, x, y, ang, s) {
  const c = Math.cos(ang), n = Math.sin(ang), P = (u, v) => [r3(x + u * c - v * n), r3(y + u * n + v * c)];
  switch (kind) {
    case 'arrow': return [[P(-s, s * 0.6), P(0, 0), P(-s, -s * 0.6), P(-s, s * 0.6)]];
    case 'chevron': return [[P(-s, s * 0.7), P(0, 0), P(-s, -s * 0.7)]];
    case 'dot': return [circle(x, y, s * 0.35, 14)];
    case 'tick': return [[P(0, s * 0.7), P(0, -s * 0.7)]];
    case 'bar': return [[P(0, s), P(0, -s)]];
    default: return [];
  }
}

function styled(pts, e) {
  if (e.style === 'plain') return [pts];
  if (e.style === 'double') {
    const off = (d) => pts.map((p, i) => {
      const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
      const a = Math.atan2(q[1] - o[1], q[0] - o[0]);
      return [r3(p[0] - Math.sin(a) * d), r3(p[1] + Math.cos(a) * d)];
    });
    return [off(e.amp / 2), off(-e.amp / 2)];
  }
  if (e.style === 'dash') {
    const out = [];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay);
      for (let t = 0; t < L; t += e.dash + e.gap) { const t1 = Math.min(L, t + e.dash); out.push([[r3(ax + (bx - ax) * t / L), r3(ay + (by - ay) * t / L)], [r3(ax + (bx - ax) * t1 / L), r3(ay + (by - ay) * t1 / L)]]); }
    }
    return out;
  }
  // zigzag / wave across each straight run
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay);
    if (L < 1e-6) continue;
    const ux = (bx - ax) / L, uy = (by - ay) / L, line = [];
    const n = Math.max(1, Math.round(L / e.wl));
    const steps = e.style === 'wave' ? n * 16 : n * 2;
    for (let k = 0; k <= steps; k++) {
      const t = L * k / steps;
      const v = e.style === 'wave' ? Math.sin(2 * Math.PI * k / 16) * e.amp : (k === 0 || k === steps ? 0 : (k % 2 ? e.amp : -e.amp));
      line.push([r3(ax + ux * t - uy * v), r3(ay + uy * t + ux * v)]);
    }
    out.push(line);
  }
  return out;
}

/** a, b in the sheet frame; returns polylines in the sheet frame */
export function route(e, a, b) {
  let pts = routePoints(e.path, a, b);
  pts = trim(pts, e.inset, e.inset);
  if (pts.length < 2) return [];
  const out = styled(pts, e);
  const L = pts.length;
  const a0 = Math.atan2(pts[0][1] - pts[1][1], pts[0][0] - pts[1][0]);
  const a1 = Math.atan2(pts[L - 1][1] - pts[L - 2][1], pts[L - 1][0] - pts[L - 2][0]);
  out.push(...end(e.start, pts[0][0], pts[0][1], a0, e.head), ...end(e.end, pts[L - 1][0], pts[L - 1][1], a1, e.head));
  if (e.chev > 0) along(pts, (x, y, ang) => out.push(...end('chevron', x, y, ang, e.head * 0.8)), e.chev, e.chev / 2);
  return out;
}

/* ------------------------------------------------------------------------------------- shapes */
export function shape(e) {
  const out = [];
  for (let k = 0; k < Math.max(1, e.n); k++) {
    const w = e.w / 2 - k * e.step, h = (e.shape === 'circle' || e.shape === 'polygon' ? e.w : e.h) / 2 - k * e.step;
    if (w <= 0 || h <= 0) break;
    if (e.shape === 'rect') out.push(rect(-w, -h, w, h));
    else if (e.shape === 'circle') out.push(circle(0, 0, w));
    else if (e.shape === 'polygon') { const p = []; for (let i = 0; i <= e.sides; i++) { const a = Math.PI / 2 + 2 * Math.PI * i / e.sides; p.push([r3(w * Math.cos(a)), r3(w * Math.sin(a))]); } out.push(p); }
    else if (e.shape === 'cross') { out.push([[-w, 0], [w, 0]], [[0, -h], [0, h]]); }
    else if (e.shape === 'corners') { const c = Math.min(e.corner, w, h); for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out.push([[sx * w, sy * (h - c)], [sx * w, sy * h], [sx * (w - c), sy * h]]); }
  }
  return out;
}

/* ------------------------------------------------------------------------------------- patterns
   Every pattern is drawn in its box (w × h, centre 0, 0); build.js clips it to the box and round the parts.
   Randomness, all seeded (the same seed gives the same plate):
     jitter  moves marks off the lattice / shifts phases and lines (0 … 1)
     vary    changes mark sizes / wave heights (0 … 1)
     drop    removes marks, or breaks lines into pieces and removes some (0 … 1)
     fade    a gradient of removal across the box, in the direction fade_dir: the plate dissolving (0 … 1) */
function diamond(x, y, s) { return [[r3(x), r3(y - s)], [r3(x + s), r3(y)], [r3(x), r3(y + s)], [r3(x - s), r3(y)], [r3(x), r3(y - s)]]; }
const turn = (pts, x, y, a) => { const c = Math.cos(a), n = Math.sin(a); return pts.map(([u, v]) => [r3(x + u * c - v * n), r3(y + u * n + v * c)]); };

export const MARKS = ['dots', 'tittles', 'crosses', 'squares', 'rings', 'dashes'];
export const WAVES = ['square', 'sine', 'saw', 'triangle'];

/** where the fade is strongest: 0 … 1 over the box */
function fader(dir, w, h) {
  switch (dir) {
    case 'rl': return (x) => (w - x) / (2 * w);
    case 'bt': return (x, y) => (y + h) / (2 * h);
    case 'tb': return (x, y) => (h - y) / (2 * h);
    case 'out': return (x, y) => Math.min(1, Math.hypot(x / w, y / h) / Math.SQRT2 * 1.15);
    case 'in': return (x, y) => 1 - Math.min(1, Math.hypot(x / w, y / h) / Math.SQRT2 * 1.15);
    default: return (x) => (x + w) / (2 * w);
  }
}

/** the Fourier series of each wave: harmonic numbers, coefficients and the factor that brings the ideal to ±1 */
export function series(wave, N) {
  const out = [];
  for (let n = 1; out.length < N; n++) {
    if (wave === 'square') { if (n % 2) out.push([n, 1 / n]); }
    else if (wave === 'triangle') { if (n % 2) out.push([n, ((n - 1) / 2 % 2 ? -1 : 1) / (n * n)]); }
    else if (wave === 'saw') out.push([n, (n % 2 ? 1 : -1) / n]);
    else out.push([n, 1]);
  }
  const norm = wave === 'square' ? 4 / Math.PI : wave === 'triangle' ? 8 / (Math.PI * Math.PI) : wave === 'saw' ? 2 / Math.PI : 1;
  return { terms: out, norm };
}

function harmonics(e, w, h, R) {
  const N = Math.max(1, Math.round(e.terms)), { terms, norm } = series(e.wave || 'square', N), out = [];
  const ph = terms.map(() => (e.jitter || 0) * Math.PI * (2 * R() - 1)), gain = terms.map(() => 1 + (e.vary || 0) * (2 * R() - 1));
  const nmax = terms[terms.length - 1][0], samples = Math.min(8000, Math.max(480, Math.ceil(nmax * e.cycles * 18)));
  const value = (u, upto) => {   // the partial sum of the first `upto` terms, scaled so the ideal wave is ±1
    let v = 0;
    for (let m = 0; m < upto; m++) { const [n, b] = terms[m]; v += b * gain[m] * Math.sin(n * 2 * Math.PI * e.cycles * u + ph[m]); }
    return v * ((e.wave || 'square') === 'sine' ? 1 / upto : norm);
  };
  const row = (y0, fn) => { const line = []; for (let i = 0; i <= samples; i++) { const u = i / samples; line.push([r3(-w + 2 * w * u), r3(y0 + e.amp * fn(u))]); } return line; };
  const m0 = e.amp * (e.layout === 'modes' || e.layout === 'terms' ? 1 : 1.2), ys = (k, n) => n === 1 ? 0 : h - m0 - (2 * h - 2 * m0) * k / (n - 1);   // room for the Gibbs overshoot
  switch (e.layout) {
    case 'terms': terms.forEach(([n, b], k) => out.push(row(ys(k, N), u => b * gain[k] / Math.abs(terms[0][1]) * Math.sin(n * 2 * Math.PI * e.cycles * u + ph[k])))); break;
    case 'overlay': for (let k = 1; k <= N; k++) out.push(row(0, u => value(u, k))); break;
    case 'spectrum': {
      // a stem plot of the coefficients: harmonic number across, |b| up; the missing even harmonics leave gaps
      const top = Math.max(...terms.map(([, b], m) => Math.abs(b * gain[m]))), x = n => -w + 2 * w * (n - 0.5) / nmax, hb = h - Math.max(0.6, e.size) - 0.5;
      out.push([[r3(-w), r3(-hb)], [r3(w), r3(-hb)]]);
      for (let n = 1; n <= nmax; n++) out.push([[r3(x(n)), r3(-hb)], [r3(x(n)), r3(-hb - Math.max(0.6, e.size))]]);   // a tick for every harmonic: the absent ones read as gaps
      terms.forEach(([n, b], m) => { const H = (2 * h - e.size * 2 - 1) * Math.abs(b * gain[m]) / top; out.push([[r3(x(n)), r3(-hb)], [r3(x(n)), r3(-hb + H)]], circle(r3(x(n)), r3(-hb + H), Math.max(0.2, e.size / 2), 12)); });
      break;
    }
    case 'modes': terms.forEach(([n], k) => {
      // standing waves on a string: the mode and its mirror, nodes on the ends
      for (const sg of [1, -1]) out.push(row(ys(k, N), u => sg * Math.sin(n * Math.PI * u) * gain[k]));
    }); break;
    default: for (let k = 1; k <= N; k++) out.push(row(ys(k - 1, N), u => value(u, k)));
  }
  return out;
}

function noise2(R) {
  // value noise on an integer lattice, smooth-stepped
  const T = new Float64Array(256), P = new Uint8Array(512);
  for (let i = 0; i < 256; i++) { T[i] = R(); P[i] = i; }
  for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
  for (let i = 0; i < 256; i++) P[256 + i] = P[i];
  const v = (x, y) => T[P[(P[x & 255] + y) & 255]], sm = t => t * t * (3 - 2 * t);
  return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), u = sm(x - xi), w = sm(y - yi);
    const a = v(xi, yi), b = v(xi + 1, yi), c = v(xi, yi + 1), d = v(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w; };
}

/** break lines into pieces about `piece` long and keep each with probability keep(x, y) */
function dissolve(polys, piece, keep, R) {
  const out = [];
  const fine = p => {   // long straight runs are split so they can come apart too
    const q = [p[0]];
    for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) / piece); for (let k = 1; k <= n; k++) q.push(k === n ? p[i] : [r3(ax + (bx - ax) * k / n), r3(ay + (by - ay) * k / n)]); }
    return q;
  };
  for (const p0 of polys) {
    const p = fine(p0);
    let run = [p[0]], acc = 0, on = R() < keep(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) {
      acc += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      run.push(p[i]);
      if (acc >= piece || i === p.length - 1) {
        if (on && run.length > 1) out.push(run);
        const m = p[i]; run = [m]; acc = 0; on = R() < keep(m[0], m[1]);
      }
    }
  }
  return out;
}

export function pattern(e) {
  const w = e.w / 2, h = e.h / 2, R = rng(e.seed), s = Math.max(0.3, e.spacing);
  const jit = e.jitter || 0, vary = e.vary || 0, drop = e.drop || 0, fade = e.fade || 0, F = fader(e.fade_dir, w, h);
  const keep = (x, y) => (1 - drop) * (1 - fade * F(x, y));
  const ang = (e.angle || 0) * Math.PI / 180;
  let out = [];
  if (MARKS.includes(e.kind)) {
    // a lattice of marks: square or staggered (hex), moved, sized, turned and thinned at random
    const dy = e.stagger ? s * Math.sqrt(3) / 2 : s;
    let row = 0;
    for (let y = -h + dy / 2; y <= h + 1e-6; y += dy, row++) for (let x = -w + s / 2 + (e.stagger && row % 2 ? s / 2 : 0); x <= w + 1e-6; x += s) {
      const jx = x + jit * s * (R() - 0.5), jy = y + jit * s * (R() - 0.5), sc = Math.max(0.15, 1 + vary * (2 * R() - 1)), ta = ang + jit * (R() - 0.5) * Math.PI / 2;
      if (R() >= keep(x, y)) continue;
      const z = e.size * sc;
      switch (e.kind) {
        case 'dots': out.push(circle(r3(jx), r3(jy), z / 2, 10)); break;
        case 'tittles': out.push(turn(diamond(0, 0, z), jx, jy, ta - ang)); break;
        case 'crosses': out.push(turn([[-z, 0], [z, 0]], jx, jy, ta), turn([[0, -z], [0, z]], jx, jy, ta)); break;
        case 'squares': out.push(turn(rect(-z / 2, -z / 2, z / 2, z / 2), jx, jy, ta)); break;
        case 'rings': out.push(circle(r3(jx), r3(jy), z, 20)); break;
        case 'dashes': out.push(turn([[-z, 0], [z, 0]], jx, jy, ta)); break;
      }
    }
    return out;
  }
  switch (e.kind) {
    case 'hatch': case 'crosshatch': {
      const D = Math.hypot(w, h);
      for (const a0 of e.kind === 'hatch' ? [ang] : [ang, ang + Math.PI / 2]) {
        for (let d = -D; d <= D; d += s * (1 + jit * (R() - 0.5))) {
          const a = a0 + jit * (R() - 0.5) * 0.03, c = Math.cos(a), n = Math.sin(a);
          out.push([[r3(d * -n - D * c), r3(d * c - D * n)], [r3(d * -n + D * c), r3(d * c + D * n)]]);
        }
      }
      break; // clipped to the box by build.js
    }
    case 'truchet': {
      // quarter circles on two opposite corners of each cell, the pair chosen at random: one unbroken maze
      const r = s / 2;
      for (let y = -h; y < h - 1e-6; y += s) for (let x = -w; x < w - 1e-6; x += s) {
        const flip = R() < 0.5;
        const arc = (cx, cy, a0) => { const p = []; for (let i = 0; i <= 10; i++) { const a = a0 + Math.PI / 2 * i / 10; p.push([r3(cx + r * Math.cos(a)), r3(cy + r * Math.sin(a))]); } return p; };
        if (flip) out.push(arc(x, y, 0), arc(x + s, y + s, Math.PI));
        else out.push(arc(x + s, y, Math.PI / 2), arc(x, y + s, -Math.PI / 2));
      }
      break;
    }
    case 'flow': {
      // streamlines through a smooth random field; cycles sets how much it turns, amp how long each stroke is
      const N2 = noise2(R), f = Math.max(0.2, e.cycles) / Math.max(w, h), st = 0.5;
      for (let y = -h + s / 2; y <= h; y += s) for (let x = -w + s / 2; x <= w; x += s) {
        let px = x + jit * s * (R() - 0.5), py = y + jit * s * (R() - 0.5);
        const line = [[r3(px), r3(py)]], L = e.amp * 4 * (1 + vary * (2 * R() - 1));
        for (let t = 0; t < L; t += st) {
          const a = ang + (N2(px * f + 50, py * f + 50) - 0.5) * Math.PI * 1.6;
          px += Math.cos(a) * st; py += Math.sin(a) * st;
          if (px < -w || px > w || py < -h || py > h) break;
          line.push([r3(px), r3(py)]);
        }
        if (line.length > 1) out.push(line);
      }
      break;
    }
    case 'waves': {
      const rows = Math.max(1, e.terms);
      for (let k = 0; k < rows; k++) {
        const y0 = rows === 1 ? 0 : -h + e.amp + (2 * h - 2 * e.amp) * k / (rows - 1), line = [], ph = R() * 6.283 * (e.seed % 2) + jit * Math.PI * (2 * R() - 1);
        const A = e.amp * Math.max(0.05, 1 + vary * (2 * R() - 1)), n = Math.max(240, Math.ceil(e.cycles * 24));
        for (let i = 0; i <= n; i++) { const u = i / n; line.push([r3(-w + 2 * w * u), r3(y0 + A * Math.sin(2 * Math.PI * e.cycles * u + ph))]); }
        out.push(line);
      }
      break;
    }
    case 'harmonics': out = harmonics(e, w, h, R); break;
    case 'lissajous': {
      const a = Math.max(1, e.cycles), b = Math.max(1, e.terms), n = Math.ceil(400 * Math.max(a, b)), line = [];
      for (let i = 0; i <= n; i++) { const t = 2 * Math.PI * i / n; line.push([r3(w * Math.sin(a * t + ang)), r3(h * Math.sin(b * t))]); }
      out.push(line);
      break;
    }
    case 'contours': {
      const ph = R() * 6.283, rows = Math.max(1, e.terms), wob = 1 + jit * 1.5;
      for (let k = 1; k <= rows; k++) {
        const r = Math.min(w, h) * k / rows, line = [], p2 = ph + vary * 6 * R();
        for (let i = 0; i <= 160; i++) { const t = 2 * Math.PI * i / 160; const rr = r * (1 + wob * (0.08 * Math.sin(3 * t + p2 + k) + 0.05 * Math.sin(5 * t - ph))); line.push([r3(rr * Math.cos(t) * w / Math.min(w, h)), r3(rr * Math.sin(t) * h / Math.min(w, h))]); }
        out.push(line);
      }
      break;
    }
    case 'rays': {
      const n = Math.max(3, Math.round(e.terms) * 4), D = Math.hypot(w, h), r0 = Math.max(0, e.size * 4);
      for (let i = 0; i < n; i++) { const a = ang + 2 * Math.PI * (i + jit * (R() - 0.5)) / n, L = D * (1 - vary * R() * 0.8); out.push([[r3(r0 * Math.cos(a)), r3(r0 * Math.sin(a))], [r3(L * Math.cos(a)), r3(L * Math.sin(a))]]); }
      break;
    }
    case 'spiral': {
      // Archimedean: one turn per spacing, wobbled by cycles × jitter
      const D = Math.hypot(w, h), line = [], turns = D / s, n = Math.ceil(turns * 120);
      for (let i = 0; i <= n; i++) { const t = 2 * Math.PI * turns * i / n, r = s * t / (2 * Math.PI) * (1 + jit * 0.15 * Math.sin(e.cycles * t)); line.push([r3(r * Math.cos(t + ang)), r3(r * Math.sin(t + ang))]); }
      out.push(line);
      break;
    }
    case 'stems': {
      // Isles stems: a walk on the lattice; each step a stroke that leaves with a flag and lands with a foot
      const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
      const cols = Math.floor(2 * w / s), rows = Math.floor(2 * h / s), walks = Math.max(1, e.terms);
      for (let k = 0; k < walks; k++) {
        let x = Math.floor(R() * (cols + 1)), y = Math.floor(R() * (rows + 1)), d = Math.floor(R() * 8);
        for (let st = 0; st < Math.max(4, e.cycles * 6); st++) {
          if (R() < 0.35) d = (d + (R() < 0.5 ? 1 : 7)) % 8;
          const nx = x + dirs[d][0], ny = y + dirs[d][1];
          if (nx < 0 || ny < 0 || nx > cols || ny > rows) { d = (d + 4) % 8; continue; }
          const ax = -w + x * s, ay = -h + y * s, bx = -w + nx * s, by = -h + ny * s, L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L;
          const p = [ax + ux * s * 0.18, ay + uy * s * 0.18], q = [bx - ux * s * 0.18, by - uy * s * 0.18], f = s * 0.11;
          out.push([[r3(p[0] - uy * f * 1.2 + ux * f * 0.6), r3(p[1] + ux * f * 1.2 + uy * f * 0.6)], [r3(p[0]), r3(p[1])], [r3(q[0]), r3(q[1])]],
                   [[r3(q[0] - uy * f), r3(q[1] + ux * f)], [r3(q[0] + uy * f), r3(q[1] - ux * f)]]);
          x = nx; y = ny;
        }
      }
      for (let y = -h + s / 2; y <= h + 1e-6; y += s) for (let x = -w + s / 2; x <= w + 1e-6; x += s) out.push(diamond(x, y, e.size * 0.6));
      break;
    }
    case 'feynman': out = feynman(e); break;
  }
  // drop and fade on line work: the lines come apart in pieces
  if ((drop > 0 || fade > 0) && out.length) { const R2 = rng(e.seed * 7 + 3); out = dissolve(out, Math.max(0.8, e.piece || s), keep, R2); }
  return out;
}

/* ------------------------------------------------------------------------------------- grid marks
   The grid itself, engraved: on its crossings (major or sub) or along its lines. Sheet frame. */
export function gridMarks(G, kind, on, size) {
  const out = [], xs = on === 'sub' ? [...G.x.major, ...G.x.minor] : G.x.major, ys = on === 'sub' ? [...G.y.major, ...G.y.minor] : G.y.major;
  const F = G.field;
  if (kind === 'lines') {
    for (const x of G.x.major) out.push([[x, F.y0], [x, F.y1]]);
    for (const y of G.y.major) out.push([[F.x0, y], [F.x1, y]]);
    return out;
  }
  if (kind === 'corners') {
    for (const c of G.cells) { const L = Math.min(size * 3, (c.x1 - c.x0) / 4, (c.y1 - c.y0) / 4);
      out.push([[c.x0, c.y0 + L], [c.x0, c.y0], [c.x0 + L, c.y0]], [[c.x1 - L, c.y0], [c.x1, c.y0], [c.x1, c.y0 + L]],
               [[c.x1, c.y1 - L], [c.x1, c.y1], [c.x1 - L, c.y1]], [[c.x0 + L, c.y1], [c.x0, c.y1], [c.x0, c.y1 - L]]); }
    return out;
  }
  for (const x of xs) for (const y of ys) {
    if (kind === 'crosses') out.push([[r3(x - size), y], [r3(x + size), y]], [[x, r3(y - size)], [x, r3(y + size)]]);
    else if (kind === 'dots') out.push(circle(x, y, size / 2, 10));
    else if (kind === 'tittles') out.push(diamond(x, y, size));
    else if (kind === 'ticks') out.push([[x, r3(y - size)], [x, r3(y + size)]]);
  }
  return out;
}
