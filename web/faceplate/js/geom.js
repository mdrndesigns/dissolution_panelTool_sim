/* geom.js — plane geometry in millimetres, y up, origin at the sheet's lower left corner.
   A polyline is [[x, y], ...]. A keep-out is a circle {cx, cy, r} or a box {x0, y0, x1, y1}.
   Pure functions: this file runs in the browser and under Node for the tests. */

export const r3 = v => Math.round(v * 1000) / 1000;

export function rot(x, y, deg) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

/** Move and turn a polyline set from a local frame (origin 0, 0) into the sheet. */
export function place(polys, x, y, deg = 0) {
  return polys.map(p => p.map(([px, py]) => { const [qx, qy] = rot(px, py, deg); return [r3(x + qx), r3(y + qy)]; }));
}

export function circle(cx, cy, r, n = 0) {
  const k = n || Math.max(24, Math.ceil(2 * Math.PI * r / 0.8));
  const out = [];
  for (let i = 0; i <= k; i++) { const a = 2 * Math.PI * i / k; out.push([r3(cx + r * Math.cos(a)), r3(cy + r * Math.sin(a))]); }
  return out;
}

export function rect(x0, y0, x1, y1) { return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]; }

/** A slot (stadium) of length L and width w along angle deg, centred on cx, cy. */
export function slot(cx, cy, L, w, deg = 0, n = 12) {
  const r = w / 2, h = Math.max(0, L / 2 - r), pts = [];
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; pts.push([h + r * Math.cos(a), r * Math.sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + Math.PI * i / n; pts.push([-h + r * Math.cos(a), r * Math.sin(a)]); }
  pts.push(pts[0]);
  return place([pts], cx, cy, deg)[0];
}

export function bboxOf(polys) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

export function length(polys) {
  let L = 0;
  for (const p of polys) for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return L;
}

export function inside(k, x, y) {
  if ('r' in k) return (x - k.cx) ** 2 + (y - k.cy) ** 2 < k.r * k.r;
  return x > k.x0 && x < k.x1 && y > k.y0 && y < k.y1;
}

/** Break a polyline wherever it enters a keep-out or leaves the box `bounds`. Sampling step in mm. */
export function clip(poly, keeps, bounds, step = 0.3) {
  const out = []; let run = [];
  if (keeps.length > 8) {   // only the keep-outs near this line can break it
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of poly) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    keeps = keeps.filter(k => 'r' in k ? k.cx + k.r > x0 && k.cx - k.r < x1 && k.cy + k.r > y0 && k.cy - k.r < y1 : k.x1 > x0 && k.x0 < x1 && k.y1 > y0 && k.y0 < y1);
  }
  const ok = (x, y) => (!bounds || (x >= bounds.x0 && x <= bounds.x1 && y >= bounds.y0 && y <= bounds.y1)) && !keeps.some(k => inside(k, x, y));
  const flush = () => { if (run.length > 1) out.push(simplify(run)); run = []; };
  for (let i = 1; i < poly.length; i++) {
    const [ax, ay] = poly[i - 1], [bx, by] = poly[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let j = (i === 1 ? 0 : 1); j <= n; j++) {
      const t = j / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      if (ok(x, y)) run.push([r3(x), r3(y)]); else flush();
    }
  }
  flush();
  return out;
}

/** Drop points that lie on the straight run between their neighbours. */
export function simplify(run) {
  const out = [run[0]];
  for (let i = 1; i < run.length; i++) {
    const p = run[i];
    if (out.length >= 2) {
      const [x0, y0] = out[out.length - 2], [x1, y1] = out[out.length - 1];
      const cross = (x1 - x0) * (p[1] - y0) - (y1 - y0) * (p[0] - x0);
      const dot = (x1 - x0) * (p[0] - x1) + (y1 - y0) * (p[1] - y1);
      if (Math.abs(cross) < 1e-4 && dot >= 0) { out[out.length - 1] = p; continue; }
    }
    out.push(p);
  }
  return out;
}

/** Does a polyline set come within d of a keep-out? (for fills, which cannot be clipped) */
export function touches(polys, keeps, d = 0) {
  for (const p of polys) for (const [x, y] of p) for (const k of keeps) {
    if ('r' in k) { if ((x - k.cx) ** 2 + (y - k.cy) ** 2 < (k.r + d) ** 2) return k; }
    else if (x > k.x0 - d && x < k.x1 + d && y > k.y0 - d && y < k.y1 + d) return k;
  }
  return null;
}

export function boxesOverlap(a, b, gap = 0) {
  return a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;
}

/** Flatten SVG-like path commands (opentype.js style: M L Q C Z, y down) into closed polylines, y flipped. */
export function flatten(commands, tol = 0.08) {
  const out = []; let cur = [], x = 0, y = 0, sx = 0, sy = 0;
  const push = (px, py) => cur.push([px, -py]);
  for (const c of commands) {
    if (c.type === 'M') { if (cur.length > 1) out.push(cur); cur = []; x = sx = c.x; y = sy = c.y; push(x, y); }
    else if (c.type === 'L') { x = c.x; y = c.y; push(x, y); }
    else if (c.type === 'Q') {
      const n = Math.max(2, Math.ceil(Math.hypot(c.x - x, c.y - y) / tol / 6));
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; push(u * u * x + 2 * u * t * c.x1 + t * t * c.x, u * u * y + 2 * u * t * c.y1 + t * t * c.y); }
      x = c.x; y = c.y;
    } else if (c.type === 'C') {
      const n = Math.max(3, Math.ceil(Math.hypot(c.x - x, c.y - y) / tol / 6));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        push(u * u * u * x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x, u * u * u * y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y);
      }
      x = c.x; y = c.y;
    } else if (c.type === 'Z') { push(sx, sy); if (cur.length > 1) out.push(cur); cur = []; x = sx; y = sy; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
