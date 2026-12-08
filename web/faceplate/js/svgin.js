/* svgin.js — SVG in: PCB art templates (dissolution_pcbs tools/art_template.py) and logos.
   Pure (no DOM): a small tokenizer, so the tests run it under Node.
   Shapes come out as polylines in millimetres, y up, origin the lower left corner of the drawing. */
import { r3 } from './geom.js';

/* ------------------------------------------------------------------------------------- tokenizer */
function attrs(s) {
  const o = {};
  for (const m of s.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) o[m[1]] = m[3] ?? m[4];
  return o;
}
/** every element with its attributes, its parent chain (ids, transforms, fill/stroke inherited) and its <title> */
export function elements(text) {
  const out = [], stack = [{ tag: 'root', a: {}, M: [1, 0, 0, 1, 0, 0], ids: [], style: {} }];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>|<(\/?)([\w:-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  let m, inTitle = null;
  while ((m = re.exec(text))) {
    if (m[5] != null) { if (inTitle) inTitle.title = (inTitle.title || '') + m[5].trim(); continue; }
    if (!m[2]) continue;
    const close = m[1] === '/', tag = m[2].replace(/^svg:/, ''), self = m[4] === '/';
    if (close) {
      if (tag === 'title') { inTitle = null; continue; }
      if (stack.length > 1 && stack[stack.length - 1].tag === tag) stack.pop();
      continue;
    }
    const a = attrs(m[3]), top = stack[stack.length - 1];
    if (tag === 'title') { if (!self) inTitle = top.tag === 'root' ? null : top; continue; }   // a title names the element it sits in
    const style = { ...top.style };
    for (const k of ['fill', 'stroke', 'fill-rule', 'display', 'visibility']) if (a[k] != null) style[k] = a[k];
    if (a.style) for (const d of a.style.split(';')) { const [k, v] = d.split(':').map(s => s && s.trim()); if (k && v != null && ['fill', 'stroke', 'fill-rule', 'display', 'visibility'].includes(k)) style[k] = v; }
    const node = { tag, a, M: mul(top.M, transform(a.transform)), ids: a.id ? [...top.ids, a.id] : top.ids, style };
    if (tag === 'svg' && top.tag === 'root') { node.M = [1, 0, 0, 1, 0, 0]; out.svg = node; }
    if (!['svg', 'g', 'defs', 'symbol', 'clipPath', 'mask', 'style', 'metadata'].includes(tag)) out.push(node);
    if (!self) stack.push(node);
  }
  return out;
}

/* ------------------------------------------------------------------------------------- transforms */
const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
function transform(t) {
  let M = [1, 0, 0, 1, 0, 0];
  if (!t) return M;
  for (const m of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = m[2].split(/[\s,]+/).filter(Boolean).map(Number);
    let T = [1, 0, 0, 1, 0, 0];
    if (m[1] === 'matrix') T = v.slice(0, 6);
    else if (m[1] === 'translate') T = [1, 0, 0, 1, v[0] || 0, v[1] || 0];
    else if (m[1] === 'scale') T = [v[0], 0, 0, v[1] ?? v[0], 0, 0];
    else if (m[1] === 'rotate') { const a = (v[0] || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); T = [c, s, -s, c, 0, 0]; if (v.length > 2) T = mul(mul([1, 0, 0, 1, v[1], v[2]], T), [1, 0, 0, 1, -v[1], -v[2]]); }
    else if (m[1] === 'skewX') T = [1, 0, Math.tan(v[0] * Math.PI / 180), 1, 0, 0];
    else if (m[1] === 'skewY') T = [1, Math.tan(v[0] * Math.PI / 180), 0, 1, 0, 0];
    M = mul(M, T);
  }
  return M;
}
const ap = (M, [x, y]) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];

/* ------------------------------------------------------------------------------------- shapes to polylines */
const num = v => parseFloat(v) || 0;
function ellipse(cx, cy, rx, ry, n = 0) { const k = n || Math.max(16, Math.ceil(2 * Math.PI * Math.max(rx, ry) / 0.3)); const p = []; for (let i = 0; i <= k; i++) { const t = 2 * Math.PI * i / k; p.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); } return p; }

/** an SVG path's d → list of { pts, closed }, curves flattened to about `tol` */
export function pathPolys(d, tol = 0.05) {
  const toks = d.match(/[a-df-zA-DF-Z]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
  const out = [];
  let i = 0, cmd = '', cur = [0, 0], start = [0, 0], run = null, lastC = null, lastQ = null;
  const isCmd = t => /^[a-zA-Z]$/.test(t), N = () => parseFloat(toks[i++]);
  const flush = (closed) => { if (run && run.length > 1) out.push({ pts: run, closed }); run = null; };
  const to = (p) => { if (!run) run = [cur.slice()]; run.push(p); cur = p; };
  const steps = (L) => Math.max(4, Math.min(64, Math.ceil(L / tol / 8)));
  while (i < toks.length) {
    if (isCmd(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), o = rel ? cur : [0, 0];
    if (C === 'Z') { if (run) { run.push(start.slice()); cur = start.slice(); flush(true); } lastC = lastQ = null; continue; }
    if (i >= toks.length || isCmd(toks[i])) { if (C !== 'Z') i++; continue; }
    if (C === 'M') { flush(false); cur = [o[0] + N(), o[1] + N()]; start = cur.slice(); run = [cur.slice()]; cmd = rel ? 'l' : 'L'; lastC = lastQ = null; continue; }
    if (C === 'L') { to([o[0] + N(), o[1] + N()]); lastC = lastQ = null; continue; }
    if (C === 'H') { to([(rel ? cur[0] : 0) + N(), cur[1]]); lastC = lastQ = null; continue; }
    if (C === 'V') { to([cur[0], (rel ? cur[1] : 0) + N()]); lastC = lastQ = null; continue; }
    if (C === 'C' || C === 'S') {
      const p0 = cur.slice();
      let p1;
      if (C === 'C') p1 = [o[0] + N(), o[1] + N()]; else p1 = lastC ? [2 * p0[0] - lastC[0], 2 * p0[1] - lastC[1]] : p0.slice();
      const p2 = [o[0] + N(), o[1] + N()], p3 = [o[0] + N(), o[1] + N()];
      const n = steps(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]));
      for (let k = 1; k <= n; k++) { const t = k / n, u = 1 - t; to([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]); }
      lastC = p2; lastQ = null; continue;
    }
    if (C === 'Q' || C === 'T') {
      const p0 = cur.slice();
      const p1 = C === 'Q' ? [o[0] + N(), o[1] + N()] : (lastQ ? [2 * p0[0] - lastQ[0], 2 * p0[1] - lastQ[1]] : p0.slice());
      const p2 = [o[0] + N(), o[1] + N()], n = steps(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
      for (let k = 1; k <= n; k++) { const t = k / n, u = 1 - t; to([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]); }
      lastQ = p1; lastC = null; continue;
    }
    if (C === 'A') {
      let rx = Math.abs(N()), ry = Math.abs(N()); const phi = N() * Math.PI / 180, fa = N(), fs = N(), p = [o[0] + N(), o[1] + N()];
      const [x1, y1] = cur, [x2, y2] = p;
      if (!rx || !ry) { to(p); continue; }
      const c = Math.cos(phi), s = Math.sin(phi), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = c * dx + s * dy, yp = -s * dx + c * dy;
      const lam = xp * xp / (rx * rx) + yp * yp / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
      const sg = fa === fs ? -1 : 1, q = Math.max(0, (rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp) / (rx * rx * yp * yp + ry * ry * xp * xp));
      const k = sg * Math.sqrt(q), cxp = k * rx * yp / ry, cyp = -k * ry * xp / rx, cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
      const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      const t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry); let dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
      if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
      const n = Math.max(4, Math.ceil(Math.abs(dt) * Math.max(rx, ry) / (tol * 8)));
      for (let j = 1; j <= n; j++) { const t = t1 + dt * j / n; to([cx + rx * Math.cos(t) * c - ry * Math.sin(t) * s, cy + rx * Math.cos(t) * s + ry * Math.sin(t) * c]); }
      lastC = lastQ = null; continue;
    }
    i++;   // a token we do not read
  }
  flush(false);
  return out;
}

/** one element → { pts (drawing units, y down, transformed), closed } list */
function shapeOf(n) {
  const a = n.a;
  let list = [];
  switch (n.tag) {
    case 'rect': { const x = num(a.x), y = num(a.y), w = num(a.width), h = num(a.height); if (w > 0 && h > 0) list = [{ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], closed: true }]; break; }
    case 'circle': list = [{ pts: ellipse(num(a.cx), num(a.cy), num(a.r), num(a.r)), closed: true }]; break;
    case 'ellipse': list = [{ pts: ellipse(num(a.cx), num(a.cy), num(a.rx), num(a.ry)), closed: true }]; break;
    case 'line': list = [{ pts: [[num(a.x1), num(a.y1)], [num(a.x2), num(a.y2)]], closed: false }]; break;
    case 'polyline': case 'polygon': { const v = (a.points || '').trim().split(/[\s,]+/).map(Number), p = []; for (let k = 0; k + 1 < v.length; k += 2) p.push([v[k], v[k + 1]]); if (n.tag === 'polygon' && p.length) p.push(p[0]); if (p.length > 1) list = [{ pts: p, closed: n.tag === 'polygon' }]; break; }
    case 'path': list = pathPolys(a.d || ''); break;
  }
  return list.map(s => ({ ...s, pts: s.pts.map(p => ap(n.M, p)) }));
}

/** the drawing's size in mm and the map from its units to mm */
function frame(svg) {
  const a = svg ? svg.a : {}, vb = (a.viewBox || '').split(/[\s,]+/).map(Number);
  const unit = v => { if (v == null) return null; const m = String(v).match(/^([\d.]+)\s*(mm|cm|in|pt|px)?$/); if (!m) return null; const k = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, px: 25.4 / 96 }[m[2] || 'px']; return parseFloat(m[1]) * k; };
  let W = unit(a.width), H = unit(a.height);
  const [vx, vy, vw, vh] = vb.length === 4 ? vb : [0, 0, null, null];
  if (vw && !W) W = vw * 25.4 / 96; if (vh && !H) H = vh * 25.4 / 96;
  const sx = vw && W ? W / vw : 1, sy = vh && H ? H / vh : 1;
  return { W: W || 100, H: H || 100, map: ([x, y]) => [(x - vx) * sx, (y - vy) * sy] };
}

/* ------------------------------------------------------------------------------------- PCB art templates */
/** A template from art_template.py → the board as seen from that side, in mm, y up.
    { name, title, side, w, h, outline, holes, pads, parts, other, keepout, module, names } */
export function parseBoard(text, name = 'board') {
  const els = elements(text), F = frame(els.svg), H = F.H;
  const up = ([x, y]) => { const [u, v] = F.map([x, y]); return [r3(u), r3(H - v)]; };
  const title = (els.svg && els.svg.title) || name;
  const B = { name, title, side: /rear|back|bottom/i.test(title + ' ' + name) ? 'rear' : 'front', w: r3(F.W), h: r3(F.H), outline: null, holes: [], pads: [], parts: [], other: [], keepout: [], module: [], names: [], art: [] };
  const box = pts => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0: r3(x0), y0: r3(y0), x1: r3(x1), y1: r3(y1) }; };
  for (const n of els) {
    const layer = n.ids.find(i => ['outline', 'holes', 'keepout', 'pads', 'parts', 'parts-other-side', 'module', 'names', 'ART'].includes(i));
    if (!layer) continue;
    if (n.tag === 'text') { const [x, y] = up(ap(n.M, [num(n.a.x), num(n.a.y)])); B.names.push({ x, y, text: '' }); continue; }
    const S = shapeOf(n).map(s => ({ ...s, pts: s.pts.map(up) }));
    if (!S.length) continue;
    const pts = S[0].pts, b = box(pts), t = n.title || '';
    if (layer === 'outline') { if (!B.outline) B.outline = pts; }
    else if (layer === 'holes' || layer === 'keepout') {
      const c = { cx: r3((b.x0 + b.x1) / 2), cy: r3((b.y0 + b.y1) / 2), r: r3((b.x1 - b.x0) / 2), title: t };
      (layer === 'holes' ? B.holes : B.keepout).push(c);
    }
    else if (layer === 'pads') B.pads.push(b);
    else if (layer === 'parts') B.parts.push({ ...b, title: t });
    else if (layer === 'parts-other-side') B.other.push({ ...b, title: t });
    else if (layer === 'module') B.module.push({ ...b, title: t });
    else if (layer === 'ART') B.art.push(...S.map(s => s.pts));
  }
  // names come in document order: pair them with their text
  let k = 0; for (const m of text.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) if (B.names[k]) B.names[k++].text = m[1];
  if (!B.outline) B.outline = [[0, 0], [B.w, 0], [B.w, B.h], [0, B.h], [0, 0]];
  return B;
}

/* ------------------------------------------------------------------------------------- logos */
/* Registry of loaded logos: name → { polys: [{pts, closed, filled}], w, h } in mm, y up, centred on 0, 0. */
export const LOGOS = new Map();
export function parseLogo(text) {
  const els = elements(text), F = frame(els.svg), polys = [];
  for (const n of els) {
    if (n.style.display === 'none' || n.style.visibility === 'hidden') continue;
    const fill = n.style.fill ?? 'black', stroke = n.style.stroke ?? 'none';
    const filled = fill !== 'none' && fill !== 'transparent', stroked = stroke !== 'none';
    if (!filled && !stroked) continue;
    for (const s of shapeOf(n)) polys.push({ pts: s.pts.map(p => { const [x, y] = F.map(p); return [x, -y]; }), closed: s.closed || filled, filled });
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (!polys.length) return { polys: [], w: 1, h: 1 };
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (const p of polys) { p.pts = p.pts.map(([x, y]) => [x - cx, y - cy]); if (p.closed && (p.pts[0][0] !== p.pts.at(-1)[0] || p.pts[0][1] !== p.pts.at(-1)[1])) p.pts.push(p.pts[0]); }
  return { polys, w: Math.max(1e-6, x1 - x0), h: Math.max(1e-6, y1 - y0) };
}
export function addLogo(name, text) { const L = parseLogo(text); LOGOS.set(name, L); return L; }

/** a logo set at width w (mm): { lines (open strokes), fills (closed shapes), outlines, box } around 0, 0 */
export function logoAt(name, w, mirror = false) {
  const L = LOGOS.get(name);
  if (!L || !L.polys.length) return null;
  const k = w / L.w, sx = mirror ? -k : k, T = p => p.map(([x, y]) => [r3(x * sx), r3(y * k)]);
  const fills = [], lines = [], outlines = [];
  for (const p of L.polys) { const q = T(p.pts); if (p.filled) fills.push(q); else lines.push(q); outlines.push(q); }
  return { fills, lines, outlines, box: { x0: -w / 2, y0: -L.h * k / 2, x1: w / 2, y1: L.h * k / 2 } };
}
