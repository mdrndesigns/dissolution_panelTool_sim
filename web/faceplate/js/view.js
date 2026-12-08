/* view.js — draws a built faceplate into an SVG on the stage, and turns pointer moves into millimetres.
   Drawing: white ground, black cuts, blue scoring, frame and boards behind in grey.
   Material: the clear sheet on its frame, scoring frosted white.
   Ids, dimensions and help keep a constant size on screen whatever the zoom. */
import { bboxOf } from './geom.js';

const NS = 'http://www.w3.org/2000/svg';
const mk = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; };
const fx = v => (Math.round(v * 100) / 100).toString();

export class View {
  constructor(host) {
    this.host = host;
    this.svg = mk('svg', { class: 'fp-view' });
    host.prepend(this.svg);
    this.layers = {};
    for (const n of ['ground', 'sheet', 'behind', 'grid', 'keeps', 'fill', 'score', 'cut', 'hits', 'sel', 'ids', 'dims', 'snap']) this.layers[n] = mk('g', { class: 'fp-' + n }, this.svg);
    this.vb = null; this.S = null; this.sel = null; this.opts = {};
    new ResizeObserver(() => this.fit(false)).observe(host);
    this.svg.addEventListener('wheel', e => this.wheel(e), { passive: false });
  }

  /* ---------------------------------------------------------------------- coordinates */
  Y(y) { return this.S.sheet.h - y; }
  toMM(ev) {
    const pt = this.svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
    const p = pt.matrixTransform(this.svg.getScreenCTM().inverse());
    return [p.x, this.S.sheet.h - p.y];
  }
  px() { return this.vb ? this.vb.w / Math.max(1, this.svg.clientWidth) : 1; }        // mm per screen pixel
  setVB() { const v = this.vb; this.svg.setAttribute('viewBox', `${fx(v.x)} ${fx(v.y)} ${fx(v.w)} ${fx(v.h)}`); }
  fit(force = true) {
    if (!this.S) return;
    const w = this.svg.clientWidth || 800, h = this.svg.clientHeight || 600, W = this.S.sheet.w, H = this.S.sheet.h;
    if (this.vb && !force) { this.vb.h = this.vb.w * h / w; this.setVB(); this.overlay(); return; }
    // fit the sheet between the element list (left), the figures (right) and the warnings (below)
    const L = w > 1100 ? 290 : 20, R = w > 1100 ? 350 : 20, T = 40, B = 90, pad = Math.min(40, Math.max(6, 0.1 * Math.max(W, H)));
    const s = Math.max((W + 2 * pad) / Math.max(200, w - L - R), (H + 2 * pad) / Math.max(200, h - T - B));
    this.vb = { w: w * s, h: h * s };
    this.vb.x = W / 2 - (L + (w - L - R) / 2) * s; this.vb.y = H / 2 - (T + (h - T - B) / 2) * s;
    this.setVB(); this.overlay();
  }
  wheel(e) {
    e.preventDefault();
    const k = Math.exp(e.deltaY * 0.0015), r = this.svg.getBoundingClientRect();
    const mx = this.vb.x + (e.clientX - r.left) / r.width * this.vb.w, my = this.vb.y + (e.clientY - r.top) / r.height * this.vb.h;
    this.vb.w *= k; this.vb.h *= k; this.vb.x = mx - (mx - this.vb.x) * k; this.vb.y = my - (my - this.vb.y) * k;
    this.setVB(); this.overlay();
  }
  pan(dxPx, dyPx) { const s = this.px(); this.vb.x -= dxPx * s; this.vb.y -= dyPx * s; this.setVB(); }

  /* ---------------------------------------------------------------------- drawing */
  poly(p) { return p.map(([x, y]) => `${fx(x)},${fx(this.Y(y))}`).join(' '); }
  draw(S, opts) {
    const first = !this.S || this.S.sheet.w !== S.sheet.w || this.S.sheet.h !== S.sheet.h;
    this.S = S; this.opts = opts;
    for (const n of ['ground', 'sheet', 'behind', 'grid', 'keeps', 'fill', 'score', 'cut', 'hits']) this.layers[n].innerHTML = '';
    const mat = opts.v_mode === 'material', W = S.sheet.w, H = S.sheet.h, L = this.layers;
    this.svg.classList.toggle('material', mat);
    const B = S.board, lw = B ? S.P.pc_line : opts.v_w;          // a board shows its true silkscreen width
    this.svg.classList.toggle('pcb', !!B);
    // what stands behind the sheet
    if (mat) mk('polygon', { points: this.poly(S.sheet.outline), fill: B ? (opts.pc_mask || '#111') : '#0d0d0d' }, L.ground);
    if (B && !mat && this.underlay && opts.pc_under > 0) mk('image', { href: this.underlay, x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'none', opacity: opts.pc_under, class: 'under' }, L.behind);
    if (B && mat) {               // bare copper where there is no mask, and the holes through the board
      for (const p of B.pads) mk('rect', { x: p.x0, y: this.Y(p.y1), width: p.x1 - p.x0, height: p.y1 - p.y0, class: 'pad' }, L.behind);
      for (const h of B.holes) mk('circle', { cx: h.cx, cy: this.Y(h.cy), r: h.r, class: 'drill' }, L.behind);
    }
    if (opts.v_frame) for (const m of S.frame.members) mk('rect', { x: m.x0, y: this.Y(m.y1), width: m.x1 - m.x0, height: m.y1 - m.y0, class: 'member' }, L.behind);
    if (opts.v_frame) for (const m of S.frame.members) {
      const v = m.side === 'left' || m.side === 'right', c = v ? (m.x0 + m.x1) / 2 : (m.y0 + m.y1) / 2;
      mk('line', v ? { x1: c, y1: this.Y(m.y0), x2: c, y2: this.Y(m.y1), class: 'slot' } : { x1: m.x0, y1: this.Y(c), x2: m.x1, y2: this.Y(c), class: 'slot' }, L.behind);
    }
    for (const b of S.bodies) if (b.behind) mk('rect', { x: b.x0, y: this.Y(b.y1), width: b.x1 - b.x0, height: b.y1 - b.y0, class: 'board' }, L.behind);
    // the sheet
    mk('polygon', { points: this.poly(S.sheet.outline), class: 'sheet' }, L.sheet);
    // grid guides
    const G = S.grid, F = G.field;
    if (opts.v_grid) {
      mk('rect', { x: F.x0, y: this.Y(F.y1), width: F.x1 - F.x0, height: F.y1 - F.y0, class: 'field' }, L.grid);
      if (opts.v_sub) { for (const x of G.x.minor) mk('line', { x1: x, y1: this.Y(F.y0), x2: x, y2: this.Y(F.y1), class: 'sub' }, L.grid); for (const y of G.y.minor) mk('line', { x1: F.x0, y1: this.Y(y), x2: F.x1, y2: this.Y(y), class: 'sub' }, L.grid); }
      for (const c of G.cells) mk('rect', { x: c.x0, y: this.Y(c.y1), width: c.x1 - c.x0, height: c.y1 - c.y0, class: 'cell' }, L.grid);
      if (opts.v_base) for (const y of G.base) mk('line', { x1: F.x0, y1: this.Y(y), x2: F.x1, y2: this.Y(y), class: 'base' }, L.grid);
    }
    if (opts.v_keeps) for (const k of S.keeps) {
      if ('r' in k) mk('circle', { cx: k.cx, cy: this.Y(k.cy), r: k.r, class: 'keep' }, L.keeps);
      else mk('rect', { x: k.x0, y: this.Y(k.y1), width: k.x1 - k.x0, height: k.y1 - k.y0, class: 'keep' }, L.keeps);
    }
    // engraving and cuts
    for (const f of S.fill) mk('path', { d: f.polys.map(p => 'M' + this.poly(p).replace(/ /g, ' L') + 'Z').join(' '), class: 'fill', 'data-el': f.el }, L.fill);
    for (const s of S.score) { const g = mk('g', { 'data-el': s.el }, L.score); for (const p of s.polys) if (p.length > 1) mk('polyline', { points: this.poly(p), class: 'score' }, g); }
    for (const c of S.cut) mk('polygon', { points: this.poly(c.poly), class: 'cut', 'data-el': c.el, 'data-id': c.id }, L.cut);
    mk('polygon', { points: this.poly(S.sheet.outline), class: 'cut outline' }, L.cut);
    this.svg.style.setProperty('--lw', lw);
    this.svg.style.setProperty('--grid-op', opts.v_grid_op ?? 0.35);
    // hit boxes, one per element
    this.boxes = new Map();
    const grow = (id, b) => { if (!b) return; const o = this.boxes.get(id); this.boxes.set(id, o ? { x0: Math.min(o.x0, b.x0), y0: Math.min(o.y0, b.y0), x1: Math.max(o.x1, b.x1), y1: Math.max(o.y1, b.y1) } : { ...b }); };
    for (const b of S.bodies) grow(b.el, b);
    for (const t of S.texts) if (!t.auto) grow(t.el, t.box);
    for (const s of S.score) if (/^E\d+$/.test(s.el) && !s.text) { const b = bboxOf(s.polys); if (b) grow(s.el, { x0: b.x0 - 1.5, y0: b.y0 - 1.5, x1: b.x1 + 1.5, y1: b.y1 + 1.5 }); }
    for (const [id, b] of this.boxes) mk('rect', { x: b.x0, y: this.Y(b.y1), width: Math.max(2, b.x1 - b.x0), height: Math.max(2, b.y1 - b.y0), class: 'hit', 'data-el': id }, L.hits);
    if (first || !this.vb) this.fit(true); else this.overlay();
  }

  select(id) { this.sel = id; this.overlay(); }

  /** snap feedback: a ring and cross on the centre caught, or a guide along the axis it lines up on.
      hit = { x, y, at: [x, y] (the element's point), tx, ty (targets), pulse } or null to clear */
  snapMark(hit) {
    const L = this.layers.snap; L.innerHTML = '';
    if (!hit || !this.S) return;
    const s = this.px(), Y = v => this.Y(v);
    const ring = (t, cls) => {
      const r = (t.r || 0) + 5 * s, c = 9 * s + r;
      mk('circle', { cx: t.x, cy: Y(t.y), r, class: 'snapring' + (cls ? ' ' + cls : '') }, L);
      mk('line', { x1: t.x - c, y1: Y(t.y), x2: t.x + c, y2: Y(t.y), class: 'snapcross' }, L);
      mk('line', { x1: t.x, y1: Y(t.y) - c, x2: t.x, y2: Y(t.y) + c, class: 'snapcross' }, L);
    };
    const label = (x, y, text, down = 0) => {
      const fs = 9 * s; y -= down * 20 * s; const t = mk('text', { x: fx(x + 8 * s), y: fx(Y(y) - 10 * s), class: 'snaptext', 'font-size': fx(fs), 'dominant-baseline': 'middle' }, L);
      t.textContent = text;
      const w = text.length * fs * 0.62 + 6 * s, r = mk('rect', { x: fx(x + 5 * s), y: fx(Y(y) - 10 * s - fs * 0.7), width: fx(w), height: fx(fs * 1.4), class: 'snapbox' }, L);
      L.insertBefore(r, t);
    };
    if (hit.point) { ring(hit.point, hit.pulse ? 'pulse' : ''); mk('circle', { cx: hit.point.x, cy: Y(hit.point.y), r: 1.6 * s, class: 'snapdot' }, L); label(hit.point.x, hit.point.y, `centre · ${hit.point.name}`); return; }
    const [ax, ay] = hit.at;
    if (hit.tx) { mk('line', { x1: hit.tx.x, y1: Y(Math.min(ay, hit.tx.y) - 12 * s), x2: hit.tx.x, y2: Y(Math.max(ay, hit.tx.y) + 12 * s), class: 'snapguide' }, L); ring(hit.tx, hit.pulse ? 'pulse' : ''); label(hit.tx.x, hit.tx.y, `x · ${hit.tx.name}`); }
    if (hit.ty) { mk('line', { x1: Math.min(ax, hit.ty.x) - 12 * s, y1: Y(hit.ty.y), x2: Math.max(ax, hit.ty.x) + 12 * s, y2: Y(hit.ty.y), class: 'snapguide' }, L); ring(hit.ty, hit.pulse ? 'pulse' : ''); label(hit.ty.x, hit.ty.y, `y · ${hit.ty.name}`, hit.tx ? 1 : 0); }
    mk('circle', { cx: ax, cy: Y(ay), r: 1.6 * s, class: 'snapdot' }, L);
  }

  /* ---------------------------------------------------------------------- ids, dimensions, help */
  overlay() {
    if (!this.S || !this.vb) return;
    const S = this.S, o = this.opts, L = this.layers, s = this.px(), W = S.sheet.w, H = S.sheet.h;
    L.sel.innerHTML = ''; L.ids.innerHTML = ''; L.dims.innerHTML = '';
    const fs = 9 * s, pad = 3 * s;
    const tag = (x, y, text, cls = '', anchor = 'start') => {
      const t = mk('text', { x: fx(x), y: fx(y), class: 'tag ' + cls, 'font-size': fx(fs), 'text-anchor': anchor, 'dominant-baseline': 'middle' }, L.ids);
      t.textContent = text;
      const w = text.length * fs * 0.62 + 2 * pad, x0 = anchor === 'start' ? x - pad : anchor === 'end' ? x - w + pad : x - w / 2;
      const r = mk('rect', { x: fx(x0), y: fx(y - fs * 0.62 - pad * 0.4), width: fx(w), height: fx(fs * 1.24 + pad * 0.8), class: 'tagbox ' + cls }, L.ids);
      L.ids.insertBefore(r, t);
    };
    // selection
    if (this.sel && this.boxes && this.boxes.get(this.sel)) {
      const b = this.boxes.get(this.sel), g = 3 * s;
      mk('rect', { x: b.x0 - g, y: this.Y(b.y1) - g, width: b.x1 - b.x0 + 2 * g, height: b.y1 - b.y0 + 2 * g, class: 'selbox' }, L.sel);
    }
    // module names
    if (o.v_grid && o.v_cells && S.grid.cells.length <= 400) for (const c of S.grid.cells) {
      const t = mk('text', { x: fx(c.x0 + 2.5 * s), y: fx(this.Y(c.y1) + 9 * s), class: 'cellname', 'font-size': fx(7.5 * s) }, L.ids); t.textContent = c.name;
    }
    // element ids
    if (o.v_ids && this.boxes) for (const [id, b] of this.boxes) tag(b.x1 + 2 * s, this.Y(b.y1) - 2 * s, id, id === this.sel ? 'on' : '');
    if (o.v_holes) for (const h of S.holes) if (!h.grille) tag(h.x + (h.d || 4) / 2 + 2 * s, this.Y(h.y) - (h.d || 4) / 2 - 2 * s, h.id, 'hole');
    if (!o.v_dims) return;
    // dimensions: sheet, field, frame screws, grid pitch, the selected part
    const D = L.dims;
    const dim = (x1, y1, x2, y2, off, text, side = 1) => {
      // a dimension between two sheet points, offset `off` mm on screen-normal side
      const X1 = x1, Y1 = this.Y(y1), X2 = x2, Y2 = this.Y(y2), dx = X2 - X1, dy = Y2 - Y1, Lh = Math.hypot(dx, dy) || 1;
      const nx = -dy / Lh * side, ny = dx / Lh * side, ox = nx * off, oy = ny * off;
      mk('line', { x1: fx(X1), y1: fx(Y1), x2: fx(X1 + ox + nx * 2 * s), y2: fx(Y1 + oy + ny * 2 * s), class: 'ext' }, D);
      mk('line', { x1: fx(X2), y1: fx(Y2), x2: fx(X2 + ox + nx * 2 * s), y2: fx(Y2 + oy + ny * 2 * s), class: 'ext' }, D);
      mk('line', { x1: fx(X1 + ox), y1: fx(Y1 + oy), x2: fx(X2 + ox), y2: fx(Y2 + oy), class: 'dim' }, D);
      for (const [px, py, sg] of [[X1 + ox, Y1 + oy, 1], [X2 + ox, Y2 + oy, -1]]) {
        const ux = dx / Lh * sg, uy = dy / Lh * sg, a = 4 * s, w = 1.6 * s;
        mk('polygon', { points: `${fx(px)},${fx(py)} ${fx(px + ux * a - uy * w)},${fx(py + uy * a + ux * w)} ${fx(px + ux * a + uy * w)},${fx(py + uy * a - ux * w)}`, class: 'arrowhead' }, D);
      }
      const mx = (X1 + X2) / 2 + ox + nx * 7 * s, my = (Y1 + Y2) / 2 + oy + ny * 7 * s;
      const ang = Math.atan2(dy, dx) * 180 / Math.PI, up = ang > 90 || ang < -90 ? ang + 180 : ang;
      const t = mk('text', { x: fx(mx), y: fx(my), class: 'dimtext', 'font-size': fx(fs), 'text-anchor': 'middle', 'dominant-baseline': 'middle', transform: `rotate(${fx(up)} ${fx(mx)} ${fx(my)})` }, D);
      t.textContent = text;
    };
    const F = S.grid.field;
    dim(0, 0, W, 0, -22 * s, `${W}`, -1);                         // width under the sheet
    dim(0, 0, 0, H, -22 * s, `${H}`, 1);                          // height left of the sheet
    if (F.x0 > 0) dim(0, H, F.x0, H, -12 * s, `${F.x0}`, 1);
    if (F.y1 < H) dim(W, H, W, F.y1, -12 * s, `${H - F.y1}`, 1);
    const xs = S.grid.x.major; if (xs.length > 2) dim(xs[1], H, xs[2], H, -26 * s, `${Math.round((xs[2] - xs[1]) * 100) / 100}`, 1);
    const sc = S.frame.screws.filter(q => q.side === 'bottom');
    if (sc.length > 1) { dim(0, 0, sc[0].x, 0, -12 * s, `${fx(sc[0].x)}`, -1); dim(sc[0].x, 0, sc[1].x, 0, -12 * s, `${fx(sc[1].x - sc[0].x)}`, -1); }
    // the selected element: from the left and bottom edges, and its holes
    const ids = new Set();
    if (this.sel) {
      const id0 = this.sel.split('.')[0];
      const at = S.ids.find(i => i.id === this.sel) || S.ids.find(i => i.el === id0);
      if (at) {
        dim(0, at.y, at.x, at.y, 0, `${fx(at.x)}`, 1);
        dim(at.x, 0, at.x, at.y, 0, `${fx(at.y)}`, -1);
        mk('circle', { cx: at.x, cy: this.Y(at.y), r: 1.2 * s, class: 'origin' }, D);
      }
      S.holes.filter(h => h.el === id0 && h.d && !h.grille).forEach(h => ids.add(h.id));
    }
    const seen = new Set();
    for (const h of S.holes) {
      if (!h.d || h.grille) continue;
      if (!(ids.has(h.id) || (o.v_dim_all && !seen.has(h.d + h.of.split(' · ').pop())))) continue;
      seen.add(h.d + h.of.split(' · ').pop());
      const x = h.x + h.d / 2 * 0.707, y = this.Y(h.y) - h.d / 2 * 0.707, x2 = x + 8 * s, y2 = y - 8 * s;
      mk('polyline', { points: `${fx(x)},${fx(y)} ${fx(x2)},${fx(y2)} ${fx(x2 + 4 * s)},${fx(y2)}`, class: 'leader' }, D);
      const t = mk('text', { x: fx(x2 + 5.5 * s), y: fx(y2), class: 'dimtext', 'font-size': fx(fs), 'dominant-baseline': 'middle' }, D);
      t.textContent = `Ø${h.d}`;
    }
  }
  /** The drawing as it stands, as a stand-alone SVG (for a proof sheet). */
  snapshot() {
    const c = this.svg.cloneNode(true);
    c.setAttribute('xmlns', NS);
    c.querySelector('.fp-hits')?.remove();
    const css = [...document.styleSheets].flatMap(sh => { try { return [...sh.cssRules].map(r => r.cssText).filter(t => t.includes('.fp-')); } catch { return []; } }).join('\n');
    const st = document.createElementNS(NS, 'style'); st.textContent = css + `\nsvg{--lw:${this.opts.v_w}}`; c.prepend(st);
    return new XMLSerializer().serializeToString(c);
  }
}
