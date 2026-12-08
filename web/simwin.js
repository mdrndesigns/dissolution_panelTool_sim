/* islesInstitute_dissolution_panelTool — the Simulation window.
   Draws what /installation.json returns under `system` (py/dispanel/sim.py): the 10 panels of the installation playing
   their outputs, the patch cables, the 12 V trunk, and the selected panel's CORE jacks, DRIVE rails, channels and copper.
   It computes no number: every value drawn is a figure of the engine at the frame the page plays.
   Ported from islesInstitute_dissolution_simTool/web/view.js on 8 Dec 2026. */
// Colours and type come from the page's style tokens, read at every draw, so a stylesheet loaded after controlgui.css
// can re-dress this window (the internal site does, with its isles.css). Own tokens first, then controlGUI's.
let BLUE = '#0000FF', BLACK = '#000', WHITE = '#fff', FONT = 'Helvetica, Arial, sans-serif', CAPS = true;
function theme() {
  const cs = getComputedStyle(document.documentElement), v = (n, d) => cs.getPropertyValue(n).trim() || d;
  BLUE = v('--sim-signal', v('--cg-blue', '#0000FF')); BLACK = v('--sim-ink', v('--cg-black', '#000')); WHITE = v('--sim-ground', v('--cg-white', '#fff'));
  FONT = v('--sim-font', v('--cg-font', 'Helvetica, Arial, sans-serif')); CAPS = v('--sim-caps', '1') !== '0';
}
const cap = s => CAPS ? s.toUpperCase() : s.charAt(0).toUpperCase() + s.slice(1);
const OUTS = ['reading', 'drive', 'clock ramp', 'activity', 'gate'], INS = ['data to blend (MIX)', 'adds to LEVEL', 'adds to RATE', 'shifts the pattern', 'gate: rests outputs'];
const PLAN = { none: 'no cables', ring_a: 'ring, OUT1 → IN1 on the front panels', ring_ab: 'ring, OUT1 → IN1, front and rear', pairs: 'A ↔ B in each container' };

export function createSim({ body, onSelect }) {
  const cv = document.createElement('canvas'); cv.className = 'dp-simcv'; body.append(cv);
  const g = cv.getContext('2d');
  let S = null, GEO = null, W = 0, H = 0, hit = [], last = -1;
  const size = () => { const r = body.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2); W = Math.max(320, r.width); H = Math.max(240, r.height); cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); last = -1; };
  new ResizeObserver(() => { size(); if (S && last >= 0) draw(last); else if (S) draw(0); }).observe(body);
  cv.addEventListener('click', ev => { const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top; const h = hit.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h); if (h) onSelect(h.key); });

  const T = (s, x, y, o = {}) => { g.font = (o.b ? '700 ' : '') + (o.s || 10) + 'px ' + FONT; g.fillStyle = o.c || BLACK; g.textAlign = o.a || 'left'; g.textBaseline = o.base || 'alphabetic'; g.fillText(s, x, y); };
  const L = (x0, y0, x1, y1, c = BLACK, w = 1, dash) => { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]); };
  const R = (x, y, w, h, c = BLACK, lw = 1) => { g.strokeStyle = c; g.lineWidth = lw; g.strokeRect(x + .5, y + .5, w, h); };
  const F = (x, y, w, h, c = BLUE, a = 1) => { g.globalAlpha = a; g.fillStyle = c; g.fillRect(x, y, w, h); g.globalAlpha = 1; };
  const bar = (x, y, w, h, v, max, marks) => { R(x, y, w, h, BLACK, 0.5); F(x + 1, y + 1, Math.max(0, Math.min(1, v / max)) * (w - 1), h - 1); (marks || []).forEach(m => L(x + m / max * w, y - 2, x + m / max * w, y + h + 3, BLACK, 1)); };
  const H1 = (s, x, y, w) => { T(cap(s), x, y, { s: 8, b: true }); L(x, y + 5, x + w, y + 5, BLACK, 0.5); };
  const sel = () => S.panels.find(p => p.sel) || S.panels[0];
  const key = p => p.unit + p.face;

  /* the channel picture of a panel at frame f, from its output levels: CH01–16, the pixel chain, AUDIO1–4, AUX, strip */
  function picture(p, f) {
    const row = p.acts[f], ch = new Array(16).fill(0), pix = [], amp = [0, 0, 0, 0];
    if (p.family === 'led') row.forEach(v => pix.push(v / 100));
    else if (p.family === 'spk') row.forEach((v, i) => { const j = Math.floor(i / 3); if (j < 4) amp[j] = Math.max(amp[j], v / 100); });
    else row.forEach((v, i) => { if (i < 16) ch[i] = v / 100; });
    return { ch, pix, amp, aux: p.aux_a[f] > 0, strip: p.strip_lv[f] };
  }

  /* one panel's face: the sheet, its tiles and its outputs at their true places, scaled to a square of side a */
  function face(p, x, y, a, f) {
    const geo = GEO && GEO[p.unit]; if (!geo) return;
    const pw = geo.panel.w, ph = geo.panel.h, s = a / Math.max(pw, ph), mirror = p.face === 'B';
    const X = mx => x + (mirror ? pw - mx : mx) * s, Y = my => y + (ph - my) * s, row = p.acts[f], pic = picture(p, f);
    for (const tl of geo.tiles) { const hs = tl.size * s / 2; R(X(tl.x) - hs, Y(tl.y) - hs, 2 * hs, 2 * hs, BLACK, 0.5); if (a > 110) T(tl.code, X(tl.x) - hs + 2, Y(tl.y) - hs + 8, { s: 6 }); }
    geo.acts.forEach((o, k) => {
      const px = X(o.x), py = Y(o.y), rad = Math.max(2.5, o.d * s / 2), lv = (row[k] || 0) / 100;
      g.lineWidth = 0.75; g.strokeStyle = BLACK;
      if (p.family === 'led') { g.beginPath(); g.arc(px, py, rad, 0, 7); g.globalAlpha = lv; g.fillStyle = BLUE; g.fill(); g.globalAlpha = 1; g.stroke(); }
      else if (p.family === 'motor') { g.beginPath(); g.arc(px, py, rad, 0, 7); g.stroke(); const ang = f * lv * 1.6 + k; g.beginPath(); g.moveTo(px, py); g.arc(px, py, rad, ang, ang + 0.4 + lv * 4); g.closePath(); g.globalAlpha = Math.min(1, lv + 0.05); g.fillStyle = BLUE; g.fill(); g.globalAlpha = 1; }
      else if (p.family === 'air') { g.beginPath(); g.arc(px, py, Math.max(2, (o.tube || 8) * s / 2), 0, 7); g.stroke(); if (lv) for (let q = 0; q < 3; q++) { const ph_ = (f * 0.25 + q / 3) % 1, rr = rad * (1 + ph_ * 2.2); g.strokeStyle = BLUE; g.globalAlpha = 1 - ph_; g.beginPath(); g.arc(px, py, rr, 0, 7); g.stroke(); g.globalAlpha = 1; g.strokeStyle = BLACK; } }
      else if (p.family === 'sol') { if (lv) F(px - rad, py - rad, rad * 2, rad * 2); R(px - rad, py - rad, rad * 2 - 1, rad * 2 - 1, BLACK, 0.75); }
      else if (p.family === 'spk') { const am = pic.amp[Math.floor(k / 3)] || 0; g.beginPath(); g.arc(px, py, rad, 0, 7); g.stroke(); if (am) { g.beginPath(); g.arc(px, py, rad * Math.min(1, 0.25 + am * 1.2) * (0.8 + 0.2 * Math.sin(f * 2 + k)), 0, 7); g.fillStyle = BLUE; g.fill(); } }
    });
  }

  function installation(y0, h, f) {
    const a = Math.min((W - 60) / 8.9, (h - 90) / 2.05), u = 2 * a, gap = a * 0.22, x0 = (W - (4 * u + 3 * gap)) / 2, yb = y0 + h - 46 - a;
    const cur = sel(), fc = cur.face, units = ['U1', 'U2', 'U3', 'U4', 'U5'];
    hit = [];
    const pos = { U1: [x0, yb], U2: [x0 + u + gap, yb], U3: [x0 + 2 * (u + gap), yb], U4: [x0 + 3 * (u + gap), yb], U5: [x0 + 2 * (u + gap), yb - a - 6] };
    units.forEach(un => {
      const [x, y] = pos[un], p = S.panels.find(q => q.unit === un && q.face === fc), geo = GEO && GEO[un];
      let left = geo ? geo.panel.side === 'left' : true; if (fc === 'B') left = !left;
      R(x, y, u, a, BLACK, 1);
      if (un !== 'U5') { L(x + a * 0.25, y + a, x + a * 0.25, y + a + 12); L(x + u - a * 0.25, y + a, x + u - a * 0.25, y + a + 12); }
      const px = left ? x : x + a; R(px, y, a, a, BLACK, 0.5);
      const lv = Math.min(1, p.strip_lv[f] / 0.4);
      [y + 4, y + a - 5].forEach(sy => { F(x + 6, sy - 1.5, u - 12, 3, BLUE, 0.08 + 0.92 * lv); const dx = x + 6 + (u - 12) * (f / S.frames); F(dx - 3, sy - 3, 6, 6, BLUE, p.live ? 1 : 0.2); });
      face(p, px, y, a, f);
      if (!p.live) { L(px, y, px + a, y + a, BLACK, 0.5); T(p.why, px + 4, y + a - 6, { s: 8 }); }
      if (p.sel) R(px - 2, y - 2, a + 3, a + 3, BLUE, 2);
      hit.push({ x: px, y, w: a, h: a, key: key(p) });
      const tx = left ? x + a + 8 : x + 8, fam = geo ? geo.family_name : p.family;
      T(p.id, tx, y + 22, { s: 11, b: true }); T(p.n + ' × ' + fam.toLowerCase(), tx, y + 35, { s: 9 });
      T('drive ' + p.drive[f].toFixed(2), tx, y + a - 26, { s: 9, c: BLUE, b: true }); T(p.i12[f].toFixed(2) + ' A at 12 V', tx, y + a - 14, { s: 9, c: BLUE, b: true });
      pos[un].c = [px + a / 2, y];
    });
    g.strokeStyle = BLUE; g.lineWidth = 1;
    for (const [src, dst, o, j] of S.cables) {
      if (src[2] !== fc || dst[2] !== fc) continue;
      const A = pos[src.slice(0, 2)].c, B = pos[dst.slice(0, 2)].c, top = Math.min(A[1], B[1]) - 14 - (o === 4 ? 8 : 0);
      g.setLineDash(o === 4 ? [3, 3] : []); g.beginPath(); g.moveTo(A[0] + 6, A[1]); g.bezierCurveTo(A[0] + 6, top, B[0] - 6, top, B[0] - 6, B[1]); g.stroke(); g.setLineDash([]);
    }
    T(cap('face ' + fc + (fc === 'B' ? ' (rear)' : ' (front)') + ' · ' + S.board_name.toLowerCase() + ' · patch: ') + (PLAN[S.patch] || S.patch) + ' · ' + S.notes.click, x0, y0 + 12, { s: 8, b: true });
    const sy = yb + a + 22, sx = W / 2; L(pos.U1[0] + a, sy, pos.U4[0] + a, sy, BLACK, 1.5); R(sx - 50, sy - 7, 100, 14, BLACK, 1); F(sx - 49, sy - 6, 99, 13, WHITE); T(S.supply.name.split(',')[0].replace('Mean Well ', ''), sx, sy + 3.5, { s: 8, a: 'center', b: true });
    ['U1', 'U2', 'U3', 'U4'].forEach(k => L(pos[k][0] + a, sy, pos[k][0] + a, sy - 8, BLACK, 1.5));
    T('12 V trunk: ' + S.i12[f].toFixed(1) + ' A of ' + S.supply.a_max + ' A · units ' + units.map(un => S.chain[un][f].toFixed(1)).join(' / ') + ' A' + (S.supply.ok ? '' : ' · OVER 80 % OF THE SUPPLY'), pos.U1[0], sy + 18, { s: 9, c: S.supply.ok ? BLACK : BLUE, b: !S.supply.ok });
  }

  function detail(y0, h, f) {
    const p = sel(), pad = 14, cw = (W - pad * 5) / 4, X = k => pad + k * (cw + pad), routed = S.board === 'routed', t = f / S.frames, LIM = S.limits, pic = picture(p, f);
    let y = y0 + 10;
    // --- column 1: CORE
    H1('Core ' + p.id + ' · ' + (GEO && GEO[p.unit] ? GEO[p.unit].family_name : p.family), X(0), y, cw);
    const gy = y + 12, gh = 36; R(X(0), gy, cw, gh, BLACK, 0.5);
    g.beginPath(); p.own.forEach((v, q) => g[q ? 'lineTo' : 'moveTo'](X(0) + q / (S.frames - 1) * cw, gy + gh - 2 - v * (gh - 4))); g.strokeStyle = BLACK; g.lineWidth = 0.75; g.stroke();
    L(X(0) + t * cw, gy, X(0) + t * cw, gy + gh, BLUE, 1); F(X(0) + t * cw - 2.5, gy + gh - 2 - p.drive[f] * (gh - 4) - 2.5, 5, 5);
    T('reading (line) and drive (point), ' + p.passes[f] + ' pass' + (p.passes[f] > 1 ? 'es' : '') + ' a loop', X(0), gy + gh + 10, { s: 8 });
    let ry = gy + gh + 24; T('OUT', X(0), ry, { s: 8, b: true }); T('DAC', X(0) + cw * 0.46, ry, { s: 8, b: true }); T('at the jack', X(0) + cw - 2, ry, { s: 8, b: true, a: 'right' }); ry += 4;
    const out = p.cv_out[f];
    for (let k = 0; k < 5; k++) { const yy = ry + k * 12; T((k + 1) + ' ' + OUTS[k], X(0), yy + 9, { s: 9 }); bar(X(0) + cw * 0.46, yy + 2, cw * 0.26, 8, out[k], LIM.cv_max); T(out[k].toFixed(2) + ' V', X(0) + cw - 2, yy + 9, { s: 9, b: true, c: BLUE, a: 'right' }); }
    ry += 5 * 12 + 12; T('IN', X(0), ry, { s: 8, b: true }); T('the probe finds', X(0) + cw * 0.46, ry, { s: 8, b: true }); T('ADC reads', X(0) + cw - 2, ry, { s: 8, b: true, a: 'right' }); ry += 4;
    const inp = p.cv_in[f];
    for (let k = 0; k < 5; k++) { const yy = ry + k * 12, v = inp[k]; T((k + 1) + ' ' + INS[k], X(0), yy + 9, { s: 9 }); T(v === null ? 'empty' : routed ? 'held by the tips' : 'a cable', X(0) + cw * 0.46, yy + 9, { s: 9 }); T(v === null ? '–' : v.toFixed(2) + ' V', X(0) + cw - 2, yy + 9, { s: 9, b: true, c: BLUE, a: 'right' }); }
    ry += 5 * 12 + 12;
    if (routed) T('All 10 tips are one net: ' + (p.tip_group * 5) + ' outputs meet at ' + (inp[0] === null ? 0 : inp[0]).toFixed(2) + ' V.', X(0), ry, { s: 8, b: true, c: BLUE });
    else T(S.notes.jacks, X(0), ry, { s: 7 });
    // --- column 2: power
    H1('Drive · power', X(1), y, cw);
    const rows = [['12 V in (fuse ' + LIM.fuse + ' A)', p.i12[f], LIM.fuse], ['12 V to the banks', p.a12[f], LIM.bank], ['Buck 5 V out (' + LIM.buck + ' A)', p.i5[f], LIM.buck],
      ['· 5V_LOG to CORE (PTC)', p.idle, LIM.ptc.log * 0.8], ['· STRIP + PIXEL (PTC)', p.strip_a[f] + p.pix_a[f], LIM.ptc.strip * 0.8], ['· AUX pump (PTC)', p.aux_a[f], LIM.ptc.aux * 0.8],
      ['· outputs at 5 V', p.a5[f] - p.aux_a[f] - p.amp_a[f] - p.pix_a[f], 4], ['· amplifiers', p.amp_a[f], 2]];
    rows.forEach((r, k) => { const yy = y + 10 + k * 14; T(r[0], X(1), yy + 9, { s: 9 }); bar(X(1) + cw * 0.52, yy + 2, cw * 0.28, 8, r[1], r[2]); T(r[1].toFixed(2) + ' A', X(1) + cw - 2, yy + 9, { s: 9, b: true, c: r[1] > r[2] ? BLUE : BLACK, a: 'right' }); });
    let py = y + 10 + rows.length * 14 + 12;
    T('Bank A ' + p.bank_a[f].toFixed(2) + ' A · bank B ' + p.bank_b[f].toFixed(2) + ' A · link limit ' + LIM.bank + ' A', X(1), py, { s: 9 }); py += 12;
    T('Input power ' + (p.i12[f] * 12).toFixed(1) + ' W · peak in the loop ' + p.peak.i12.toFixed(2) + ' A', X(1), py, { s: 9 }); py += 12;
    p.flags.forEach(fl => { T('! ' + fl, X(1), py, { s: 8, b: true, c: BLUE }); py += 11; });
    // --- column 3: outputs
    H1('Drive · outputs', X(2), y, cw);
    T('PCA9685 OE ' + (p.live ? 'low: outputs enabled' : 'high: outputs off'), X(2), y + 19, { s: 9, b: !p.live, c: p.live ? BLACK : BLUE });
    if (!p.live) T(p.why, X(2), y + 29, { s: 8, b: true, c: BLUE });
    const cs = Math.min(20, (cw - 7 * 3) / 8); let oy = y + (p.live ? 26 : 36);
    T('CH01–16' + (p.family === 'motor' ? ' (PWM duty)' : p.family === 'led' ? ' (not used: pixels)' : p.family === 'spk' ? ' (not used: amplifiers)' : ''), X(2), oy + 9, { s: 8, b: true }); oy += 12;
    for (let k = 0; k < 16; k++) { const xx = X(2) + (k % 8) * (cs + 3), yy = oy + Math.floor(k / 8) * (cs + 3); R(xx, yy, cs, cs, BLACK, 0.5); if (pic.ch[k]) F(xx + 1, yy + 1 + (cs - 1) * (1 - Math.min(1, pic.ch[k])), cs - 1, (cs - 1) * Math.min(1, pic.ch[k])); }
    oy += 2 * (cs + 3) + 5; T('PIXEL chain (' + (p.family === 'led' ? p.n : 0) + ')', X(2), oy + 9, { s: 8, b: true }); oy += 12;
    for (let k = 0; k < 16; k++) { const xx = X(2) + (k % 8) * (cs + 3), yy = oy + Math.floor(k / 8) * (cs * 0.5 + 3); if (k < pic.pix.length) { R(xx, yy, cs, cs * 0.5, BLACK, 0.5); F(xx + 1, yy + 1, cs - 1, cs * 0.5 - 1, BLUE, Math.min(1, pic.pix[k])); } }
    oy += 2 * (cs * 0.5 + 3) + 5; T('AUDIO1–4 · AUX · STRIP', X(2), oy + 9, { s: 8, b: true }); oy += 12;
    for (let k = 0; k < 4; k++) { const xx = X(2) + k * (cs + 3); R(xx, oy, cs, cs, BLACK, 0.5); F(xx + 1, oy + 1 + (cs - 1) * (1 - Math.min(1, pic.amp[k])), cs - 1, (cs - 1) * Math.min(1, pic.amp[k])); }
    R(X(2) + 5 * (cs + 3), oy, cs, cs, BLACK, 0.5); if (pic.aux) F(X(2) + 5 * (cs + 3) + 1, oy + 1, cs - 1, cs - 1);
    R(X(2) + 6 * (cs + 3) + 3, oy, 2 * cs, cs, BLACK, 0.5); F(X(2) + 6 * (cs + 3) + 4, oy + 1, 2 * cs - 1, cs - 1, BLUE, Math.min(1, pic.strip / 0.4));
    oy += cs + 14; const gated = inp[4] !== null && inp[4] > 1.25;
    T('OUT5 gate ' + (out[4] > 1 ? 'high' : 'low') + (gated ? ' · IN5 above 1.25 V: outputs rest' : ''), X(2), oy, { s: 9, b: gated, c: gated ? BLUE : BLACK });
    // --- column 4: copper
    H1('Drive · copper necks on the power paths', X(3), y, cw);
    const nk = p.necks[f];
    S.necks.forEach((n, k) => { const yy = y + 10 + k * 25; T(n.net + ' · ' + n.w.toFixed(2) + ' mm × ' + n.len + ' mm', X(3), yy + 9, { s: 9, b: true }); T(n.what, X(3), yy + 19, { s: 7 });
      bar(X(3) + cw * 0.6, yy + 3, cw * 0.22, 8, nk[k], 150, [40, 100]); T((nk[k] >= 0.5 ? '+' + nk[k].toFixed(0) : '0') + ' K', X(3) + cw - 2, yy + 10, { s: 9, b: true, c: nk[k] > 40 ? BLUE : BLACK, a: 'right' }); });
    T(S.notes.copper, X(3), y + 10 + S.necks.length * 25 + 8, { s: 7 });
  }

  function draw(f) {
    theme();
    if (!S || !W) return; last = f;
    g.clearRect(0, 0, W, H); F(0, 0, W, H, WHITE);
    const top = Math.max(230, Math.min(H * 0.48, 360));
    installation(6, top - 6, f); L(0, top + 4, W, top + 4, BLACK, 1); detail(top + 10, H - top - 10, f);
    T('frame ' + String(f + 1).padStart(3, '0') + ' of ' + S.frames + ' · ' + S.notes.board, W - 8, H - 6, { s: 7, a: 'right' });
  }
  size();
  return {
    update(system, geo) { S = system; GEO = geo; last = -1; if (S) draw(0); },
    frame(f) { if (S && f !== last) draw(f); },
    get ready() { return !!S; },
  };
}
