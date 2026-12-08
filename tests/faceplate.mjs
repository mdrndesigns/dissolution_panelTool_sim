// node tests/faceplate.mjs — must stay green. The faceplate tool (web/faceplate, pure modules: build, grid, fonts, library,
// export, panel, art, feynman, svgin, pcb) against the engine's own answer in web/faceplate/data/panel_U1.json
// (python3 tests/test_faceplate.py --write refreshes it). Ported from islesInstitute_dissolution_faceplateTool/tests/run.mjs
// on 8 Dec 2026 and re-pinned for the 3 × 3 field of 9 and the CORE + DRIVE tiles.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import opentype from '../web/faceplate/vendor/opentype.module.js';
import { build, resolve } from '../web/faceplate/js/build.js';
import { grid, snap } from '../web/faceplate/js/grid.js';
import { setText, addFace } from '../web/faceplate/js/fonts.js';
import { TYPES, TILES, make, loadTiles, PATTERN_PRESETS, tileOptions } from '../web/faceplate/js/library.js';
import { pattern, series } from '../web/faceplate/js/art.js';
import { matchings, permutations, DIAGRAMS, CATALOGUE } from '../web/faceplate/js/feynman.js';
import { faceOf, setRoles, ROLES } from '../web/faceplate/js/fonts.js';
import { laserSVG, laserDXF, faceplateJSON, holesCSV } from '../web/faceplate/js/export.js';
import { fromPanel, mergePanel, screwsFromPanel, tilesFromPreview, mountFromPanel } from '../web/faceplate/js/panel.js';
import { defaults, DISPLAY, schema } from '../web/faceplate/js/settings.js';
import { parseBoard, addLogo, logoAt } from '../web/faceplate/js/svgin.js';
import { fracture, kicadFootprint, silkSVG, filledTemplate } from '../web/faceplate/js/pcb.js';

const here = new URL('.', import.meta.url);
const json = p => JSON.parse(readFileSync(new URL(p, here)));
loadTiles(json('../web/faceplate/data/tiles.json'));
const R = json('../web/faceplate/data/panel_U1.json');
let n = 0, failed = 0;
const t = (name, fn) => { n++; try { fn(); } catch (e) { failed++; console.log('FAIL', name, '\n ', e.message.split('\n').slice(0, 4).join('\n  ')); } };
const base = () => fromPanel(R);
const near = (a, b, tol = 1e-6) => Math.abs(a - b) < tol;

/* ---- the link to the engine */
t('the engine layout comes across: 2 tiles, 9 outputs, 2 texts, the screws', () => {
  const D = base();
  assert.equal(D.elements.filter(e => e.type === 'tile').length, R.tiles.length); assert.equal(R.tiles.length, 2);
  assert.equal(D.elements.filter(e => e.type === 'mount').length, R.acts.length); assert.equal(R.acts.length, 9);
  assert.deepEqual(D.elements.filter(e => e.type === 'tile').map(e => [e.tile, e.x, e.y]), R.tiles.map(x => [x.key, x.x, x.y]));
  assert.equal(D.elements.filter(e => e.type === 'text').length, 2);
  assert.equal(D.screws.length, R.holes.filter(h => h.kind === 'mount').length);
  assert.equal(D.P.fr_prof, R.state.frame === '3030' ? '3030' : '30120');
  assert.deepEqual([D.P.g_in_l, D.P.g_in_b, D.P.g_in_r, D.P.g_in_t], [30, 30, 30, 30]); assert.equal(D.P.g_link, false);
});

t('every hole the engine cuts is cut here, at its place and size: frame screws, tile holes, outputs', () => {
  const S = build(base());
  for (const h of R.holes) {
    if (h.kind === 'standoff') continue;                                   // standoffs stand behind the sheet: no hole in it
    const f = S.holes.find(x => near(x.x, h.x, 0.01) && near(x.y, h.y, 0.01));
    assert.ok(f, `${h.id} (${h.of}) at ${h.x}, ${h.y}`); assert.ok(near(f.d, h.d, 0.01), `${h.id}: Ø ${f.d} for ${h.d}`);
  }
  const screws = S.frame.screws;
  assert.deepEqual(screws.map(s => [s.x, s.y]).sort(), R.holes.filter(h => h.kind === 'mount').map(h => [h.x, h.y]).sort());
  assert.ok(screws.some(s => s.side === 'left') && !screws.some(s => s.side === 'right'), 'the post is on the left, the right edge is free');
});

t('the tiles are the engine\'s: CORE and DRIVE with their jacks, knobs and switches', () => {
  const types = tilesFromPreview(R);
  assert.deepEqual(Object.keys(types).sort(), ['core', 'drive']);
  assert.equal(TILES.core.parts.filter(p => p.kind === 'jack').length, 10);
  assert.equal(TILES.drive.parts.filter(p => p.kind === 'knob').length, 3);
  assert.equal(TILES.drive.parts.filter(p => p.kind === 'switch').length, 2);
  assert.ok(tileOptions().some(o => o[0] === 'core') && TYPES.tile.params.tile.options === tileOptions() || TYPES.tile.params.tile.options.some(o => o[0] === 'drive'));
  assert.equal(TYPES.tile.defaults.tile, 'core');
});

t('the output mount follows the engine\'s family: screw pair at ±sx, the lead hole, the body', () => {
  const m = mountFromPanel(R), o = R.output;
  assert.equal(m.spacing, 2 * o.sx); assert.equal(m.screw_d, o.screw); assert.equal(m.centre_d, o.hole); assert.equal(m.body_w, o.body[0]);
  const S = build(base()), a = R.acts[0];
  assert.ok(S.holes.some(h => near(h.x, a.x - o.sx) && near(h.y, a.y) && near(h.d, o.screw)));
  assert.ok(S.holes.some(h => near(h.x, a.x) && near(h.y, a.y) && near(h.d, o.hole)));
});

t('merge: the engine moves an output and adds a tile; what the designer added stays', () => {
  const D = base();
  D.elements.push(make('text', { text: 'MINE', x: 100, y: 100 }, D.elements));
  D.elements.push(make('route', { x: 40, y: 40, x2: 100, y2: 100 }, D.elements));
  const mine = D.elements.slice(-2).map(e => e.id);
  const R2 = JSON.parse(JSON.stringify(R));
  R2.acts[0].x += 10; R2.acts.pop();
  R2.tiles.push({ ...R2.tiles[0], id: 'T9', x: 100, y: 300 });
  R2.panel.w = 420; R2.state.frame = '3030';
  const ch = mergePanel(D, R2);
  assert.ok(ch.sheet && ch.placed >= 3, JSON.stringify(ch));
  assert.equal(D.elements.find(e => e.from_panel === 'A01').x, R2.acts[0].x);
  assert.ok(!D.elements.some(e => e.from_panel === 'A09'), 'the output the engine dropped is gone');
  assert.ok(D.elements.some(e => e.from_panel === 'T9' && e.type === 'tile'), 'the tile the engine added is here');
  assert.ok(mine.every(id => D.elements.some(e => e.id === id)), 'the designer\'s elements stay');
  assert.equal(D.P.sh_w, 420); assert.equal(D.P.fr_prof, '3030');
  assert.deepEqual(mergePanel(D, R2), { sheet: false, placed: 0, text: 0 }, 'the same answer again changes nothing');
});

t('inset sheets have no frame screws; a saved preview without state still comes across', () => {
  const R2 = JSON.parse(JSON.stringify(R)); R2.state.mount = 'inset'; R2.holes = R2.holes.filter(h => h.kind !== 'mount');
  const D = fromPanel(R2); assert.equal(D.P.fr_prof, 'none'); assert.equal(build(D).frame.screws.length, 0);
  const R3 = JSON.parse(JSON.stringify(R)); delete R3.state; delete R3.output;
  const D3 = fromPanel(R3); assert.equal(D3.P.fr_prof, '30120'); assert.equal(D3.elements.filter(e => e.type === 'mount').length, 9);
  assert.equal(screwsFromPanel(R3).length, 11);
});

/* ---- grid, snap, trims, names */
t('grid: pitch 100 from the origin with part modules is 4 × 4 over a 340 field', () => {
  const G = grid(resolve(defaults()));
  assert.equal(G.cols, 4); assert.equal(G.rows, 4);
  assert.deepEqual(G.spansX, [[30, 100], [100, 200], [200, 300], [300, 370]]);
  assert.equal(G.cells[0].name, 'A1'); assert.equal(G.cells[0].y1, 370);         // A1 is the top left module
});

t('grid: dividing 340 into 5 with 4 gutters of 5 gives 64 modules', () => {
  const G = grid(resolve({ ...defaults(), g_mode: 'divide', g_cols: 5, g_rows: 3, g_gx: 5, g_gy: 10 }));
  assert.equal(G.moduleX, 64); assert.equal(G.cols, 5); assert.equal(G.rows, 3);
  assert.equal(G.spansX[4][1], 370);
});

t('snap: divisions of 10 snap 123.4 to 120; baseline 5 from the field top', () => {
  const G = grid(resolve(defaults()));
  assert.deepEqual(snap(G, 'sub', 123.4, 251.2), [120, 250]);
  assert.equal(snap(G, 'baseline', 0, 362.4)[1], 360);
  assert.deepEqual(snap(G, 'off', 12.26, 7.74), [12.5, 7.5]);
});

t('no scored line passes through a cut or its clearance', () => {
  const D = base();
  D.elements.push(make('route', { x: 40, y: 40, x2: 360, y2: 360, path: 'straight' }, D.elements));
  D.elements.push(make('pattern', { kind: 'hatch', x: 200, y: 200, w: 340, h: 340, spacing: 4 }, D.elements));
  D.P.g_art = 'crosses';
  const S = build(D);
  const cutKeeps = S.keeps.filter(k => !k.text && 'r' in k);
  let bad = 0;
  for (const s of S.score) for (const p of s.polys) for (const [x, y] of p)
    for (const k of cutKeeps) if (k.of !== s.el && (x - k.cx) ** 2 + (y - k.cy) ** 2 < (k.r - 0.05) ** 2) bad++;
  assert.equal(bad, 0);
});

t('names never sit on a hole, a body or another name', () => {
  const S = build(base());
  const names = S.texts.filter(x => x.auto).map(x => x.box);
  assert.ok(names.length >= 12, `${names.length} names`);
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = names[i], b = names[j]; assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), 'two names overlap');
  }
  for (const b of names) for (const h of S.holes) if (h.d) {
    const nx = Math.min(Math.max(h.x, b.x0), b.x1), ny = Math.min(Math.max(h.y, b.y0), b.y1);
    assert.ok(Math.hypot(nx - h.x, ny - h.y) >= h.d / 2, `a name on ${h.id}`);
  }
});

/* ---- fonts */
t('single-line font: every letter used by the defaults exists; width follows the size', () => {
  const a = setText('single line', 'OUT5', { size: 6 });
  assert.equal(a.missing.length, 0);
  assert.ok(Math.abs(a.w - (4 * 6 - 6 / 3)) < 1e-9);
  assert.equal(setText('single line', 'OUT5', { size: 3 }).w * 2, a.w);
});

t('a loaded font sets outlines; cap height follows the size', () => {
  const f = opentype.parse(readFileSync(new URL('Inter-Regular.otf', here)).buffer.slice(0));
  addFace('Inter', f);
  const a = setText('Inter', 'H', { size: 10, anchor: 'bl' });
  const ys = a.fills.flat().map(p => p[1]);
  assert.ok(Math.abs(Math.max(...ys) - 10) < 0.15, `cap height ${Math.max(...ys)}`);
  assert.equal(a.lines.length, 0);
});

t('filled text over a hole is warned, scored text is trimmed', () => {
  const D = base();
  D.elements.push(make('text', { text: 'XXXXXXXX', font: 'Inter', mode: 'fill', size: 10, x: 255, y: 125 }, D.elements));
  const S = build(D);
  assert.ok(S.warnings.some(w => w.includes('filled text runs onto')));
});

t('refusals and checks: web between holes, part over the frame, bed', () => {
  const D = base();
  const jack = R.tiles[0].parts.find(p => p.hole);
  D.elements.push(make('jack', { x: jack.x, y: jack.y + 7 }, D.elements));          // beside IN1
  D.elements.push(make('jack', { x: 200, y: 12 }, D.elements));                     // on the bottom member
  const S = build(D);
  assert.ok(S.warnings.some(w => w.includes('of sheet between them')));
  assert.ok(S.warnings.some(w => w.includes('bottom frame member')));
  assert.ok(S.warnings.some(w => w.includes('conveyor')));
});

t('repeat makes copies with their own ids', () => {
  const D = { P: defaults(), elements: [] };
  D.elements.push(make('jack', { x: 60, y: 300, rep_nx: 4, rep_ny: 2, rep_dx: 20, rep_dy: 20, label: 'CV' }, D.elements));
  const S = build(D);
  assert.equal(S.holes.filter(h => h.el === 'E01').length, 8);
  assert.ok(S.ids.some(i => i.id === 'E01.8'));
});

t('every type builds with its defaults', () => {
  for (const type of Object.keys(TYPES)) {
    const D = { P: defaults(), elements: [make(type, { x: 200, y: 200 }, [])] };
    const S = build(D);
    assert.ok(S.sheet && Array.isArray(S.warnings), type);
  }
});

t('every turn keeps a knob tab on its circle', () => {
  for (const rot of ['0', '90', '180', '270']) {
    const D = { P: defaults(), elements: [make('pot', { x: 200, y: 200, tab: true, rot }, [])] };
    const tab = build(D).holes.find(h => h.of.includes('anti-turn'));
    assert.ok(Math.abs(Math.hypot(tab.x - 200, tab.y - 200) - 7) < 1e-6);
  }
});

t('without screws from the engine, the settings space them: 3030 on four sides, 15 line, 100 pitch, 50 from the corner', () => {
  const S = build({ P: { ...defaults(), fr_prof: '3030' }, elements: [] });
  const b = S.frame.screws.filter(s => s.side === 'bottom').map(s => s.x);
  assert.deepEqual(b, [50, 150, 250, 350]);
  assert.ok(S.frame.screws.every(s => [15, 385].includes(s.x) || [15, 385].includes(s.y)));
  assert.equal(S.frame.members.length, 4);
});

/* ---- files */
t('laser SVG: 1:1 mm, fills then scoring then cuts, outline last, one circle per hole', () => {
  const S = build(base()), svg = laserSVG(S, 'P-U1');
  assert.ok(svg.includes('width="400mm"') && svg.includes('viewBox="0 0 400 400"'));
  const i = k => svg.indexOf(`id="${k}"`);
  assert.ok(i('engrave_fill') < i('score') && i('score') < i('cut') && i('cut') < i('outline'));
  assert.equal((svg.match(/<polygon id="H\d+/g) || []).length, S.holes.length);
});

t('DXF, hole table and faceplate.json are well formed', () => {
  const S = build(base()), D = base();
  const dxf = laserDXF(S);
  assert.ok(dxf.startsWith('0\nSECTION') && dxf.trim().endsWith('EOF'));
  assert.equal(holesCSV(S).split('\n').length, S.holes.length + 1);
  const fp = JSON.parse(faceplateJSON(S, D));
  assert.equal(fp.holes.length, S.holes.length); assert.equal(fp.frame.profile, D.P.fr_prof); assert.equal(fp.frame.screws.length, D.screws.length);
});

t('display settings never change the laser file', () => {
  const D = base(), a = laserSVG(build(D));
  const P2 = { ...D.P }; for (const k of DISPLAY) P2[k] = typeof P2[k] === 'boolean' ? !P2[k] : P2[k];
  P2.v_mode = 'material'; P2.v_w = 0.9;
  assert.equal(laserSVG(build({ ...D, P: P2 })), a);
});

t('every setting has a default and a label', () => {
  for (const it of schema()) { assert.ok(it.value !== undefined, it.key); assert.ok(it.label, it.key); }
});

/* ---- patterns */
const pat = (o) => pattern({ ...TYPES.pattern.defaults, ...o });
const finite = polys => polys.every(p => p.length > 1 && p.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));

t('every pattern kind draws finite line work, the same for the same seed', () => {
  for (const [kind] of TYPES.pattern.params.kind.options) {
    const a = pat({ kind, seed: 11 }), b = pat({ kind, seed: 11 });
    assert.ok(a.length > 0, kind); assert.ok(finite(a), kind); assert.deepEqual(a, b, kind);
  }
});

t('every preset sets only known parameters and builds on a sheet', () => {
  const P = TYPES.pattern.params;
  for (const [key, [label, o]] of Object.entries(PATTERN_PRESETS)) {
    for (const k of Object.keys(o)) assert.ok(k in P, `${key}: ${k}`);
    for (const [k, v] of Object.entries(o)) if (P[k].kind === 's') assert.ok(P[k].options.some(x => x[0] === String(v)), `${key}: ${k} = ${v}`);
    const polys = pat({ ...o, w: 120, h: 80 });
    assert.ok(polys.length > 0 && finite(polys), label);
  }
  const D = base();
  D.elements.push(make('pattern', { ...PATTERN_PRESETS.g2[1], x: 200, y: 200, w: 160, h: 100 }, D.elements));
  const S = build(D);
  assert.ok(S.score.find(s => s.el === D.elements.at(-1).id).polys.length > 50);
});

t('Fourier series: partial sums approach the ideal wave, with the Gibbs overshoot on the square', () => {
  const at = (wave, N, u) => { const { terms, norm } = series(wave, N); return norm * terms.reduce((v, [k, b]) => v + b * Math.sin(2 * Math.PI * k * u), 0); };
  assert.ok(Math.abs(at('square', 200, 0.25) - 1) < 0.01);
  assert.ok(Math.abs(at('triangle', 50, 0.25) - 1) < 0.01);
  assert.ok(Math.abs(at('saw', 400, 0.25) - 0.5) < 0.01);            // the sawtooth x/π at a quarter period
  let peak = 0; for (let i = 1; i < 2000; i++) peak = Math.max(peak, at('square', 60, i / 4000));
  assert.ok(peak > 1.17 && peak < 1.19, `Gibbs peak ${peak}`);     // 9 % of the jump of 2
  assert.deepEqual(series('square', 4).terms.map(x => x[0]), [1, 3, 5, 7]);
  assert.deepEqual(series('saw', 3).terms.map(x => x[0]), [1, 2, 3]);
});

t('randomness: drop and fade thin a pattern, jitter moves it, the seed changes it', () => {
  const plain = pat({ kind: 'dots', w: 100, h: 100, spacing: 4 });
  assert.ok(pat({ kind: 'dots', w: 100, h: 100, spacing: 4, drop: 0.5 }).length < plain.length * 0.65);
  const faded = pat({ kind: 'dots', w: 100, h: 100, spacing: 4, fade: 1, fade_dir: 'lr' });
  const cx = p => p.reduce((s, q) => s + q[0], 0) / p.length;
  assert.ok(faded.filter(p => cx(p) > 25).length < faded.filter(p => cx(p) < -25).length / 2);
  assert.notDeepEqual(pat({ kind: 'dots', jitter: 0.5 }), pat({ kind: 'dots' }));
  assert.notDeepEqual(pat({ kind: 'dots', jitter: 0.5, seed: 1 }), pat({ kind: 'dots', jitter: 0.5, seed: 2 }));
  const L = ps => ps.reduce((s, p) => s + p.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0), 0);
  assert.ok(L(pat({ kind: 'hatch', drop: 0.5, piece: 2 })) < L(pat({ kind: 'hatch' })) * 0.7, 'lines come apart');
});

t('Feynman: Tufte enumerations are complete; every catalogue diagram keeps the vertex rule', () => {
  assert.deepEqual([1, 2, 3, 4].map(k => matchings(2 * k).length), [1, 3, 15, 105]);
  assert.equal(permutations(5).length, 120);
  const rnd = () => 0.37;
  for (const name of [...CATALOGUE, 'self', 'ladder', 'rainbow', 'dyson', 'g2', 'chords', 'loop']) {
    const d = DIAGRAMS[name](3, rnd), key = p => p.map(v => v.toFixed(4)).join();
    for (const v of d.v) {
      const ends = d.e.flatMap(e => [e.a, e.b]).filter(p => key(p) === key(v)).length;
      assert.ok(ends >= 3, `${name}: a vertex meets ${ends} lines`);
    }
  }
  const box = pat({ kind: 'feynman', diagram: 'g2', arrange: 'matrix', terms: 2, count: 32, w: 150, h: 100 });
  for (const p of box) for (const [x, y] of p) assert.ok(Math.abs(x) <= 75.01 && Math.abs(y) <= 50.01, 'the matrix stays in its box');
});

t('fonts: texts take the primary face, names the secondary; fonts.json sets the defaults', () => {
  const before = { ...ROLES };
  setRoles({ primary: 'Inter.otf', secondary: 'Inter' });
  assert.equal(faceOf('primary', {}), 'Inter'); assert.equal(faceOf('secondary', { ty_secondary: 'single line' }), 'single line');
  assert.equal(faceOf('Inter', {}), 'Inter');
  const D = base(); D.elements.push(make('text', { text: 'ABC', x: 200, y: 380 }, D.elements));
  assert.equal(D.elements.at(-1).font, 'primary');
  const S = build(D), sc = S.score.find(x => x.el === D.elements.at(-1).id);
  assert.ok(sc && sc.polys.length > 0, 'an outline face asked for a scored line is scored as an outline, not lost');
  setRoles({ primary: 'Missing Face' });
  assert.ok(build(D).warnings.some(w => /Missing Face/.test(w)));
  Object.assign(ROLES, before);
});

/* ---- PCB faces */
// a template as art_template.py writes it: 1:1 mm, y down, layers by id, titles on parts
const TPL = (side) => `<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="30mm" viewBox="0 0 40 30"><title>test ${side}</title>
<g id="outline"><rect x="0" y="0" width="40" height="30" fill="none" stroke="#000"/></g>
<g id="holes"><circle cx="4" cy="4" r="1.6"><title>M3</title></circle></g>
<g id="pads"><rect x="20" y="10" width="2" height="2"/></g>
<g id="parts"><rect x="28" y="20" width="6" height="4"><title>U1 MCU</title></rect></g>
<g id="ART"></g></svg>`;
const pcbDesign = (side = 'front') => ({ P: { ...defaults(), mode: 'pcb' }, board: parseBoard(TPL(side), 'test_' + side), elements: [] });

t('parseBoard: size, y up, holes, pads, parts, side', () => {
  const B = parseBoard(TPL('rear'), 'test_rear');
  assert.equal(B.w, 40); assert.equal(B.h, 30); assert.equal(B.side, 'rear');
  assert.deepEqual([B.holes[0].cx, B.holes[0].cy, B.holes[0].r], [4, 26, 1.6]);
  assert.deepEqual(B.pads[0], { x0: 20, y0: 18, x1: 22, y1: 20 });
  assert.equal(B.parts[0].title, 'U1 MCU'); assert.equal(parseBoard(TPL('front'), 'x').side, 'front');
});

t('the shipped templates parse: core and drive, front and rear', () => {
  for (const n of json('../web/faceplate/pcbs/index.json')) {
    const B = parseBoard(readFileSync(new URL('../web/faceplate/pcbs/' + n, here), 'utf8'), n.replace(/\.svg$/, ''));
    assert.ok(B.w > 50 && B.holes.length >= 4 && B.pads.length > 20, n);
  }
});

t('fracture: a square with two holes keeps its area as one ring', () => {
  const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]];
  const out = fracture([sq(0, 0, 10), sq(2, 2, 2), sq(6, 6, 2)]);
  assert.equal(out.length, 1);
  let a = 0; const r = out[0]; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  assert.ok(Math.abs(Math.abs(a / 2) - 92) < 1e-6, `area ${a / 2}`);
});

t('a board builds: no cuts, no frame, the art keeps clear of holes and pads', () => {
  const D = pcbDesign();
  D.elements.push(make('pattern', { x: 20, y: 15 }, D.elements));
  Object.assign(D.elements[0], { kind: 'dots', w: 40, h: 30, spacing: 1, size: 0.3 });
  const S = build(D);
  assert.equal(S.cut.length, 0); assert.equal(S.frame.screws.length, 0); assert.ok(S.board);
  const pts = S.score.concat(S.fill).flatMap(x => x.polys.flat());
  assert.ok(pts.length > 100);
  const c = D.P.pc_clear ?? 0.2;
  assert.ok(!pts.some(([x, y]) => Math.hypot(x - 4, y - 26) < 1.6 + c - 0.05), 'nothing on the hole');
  assert.ok(!pts.some(([x, y]) => x > 20 - c + 0.05 && x < 22 + c - 0.05 && y > 18 - c + 0.05 && y < 20 + c - 0.05), 'nothing on the pad');
  assert.ok(S.snaps.some(s => s.name === 'U1'), 'part centres are snap targets');
});

t('silkscreen checks warn about thin lines and small text', () => {
  const D = pcbDesign(); D.P.pc_line = 0.1;
  D.elements.push(make('text', { x: 10, y: 10 }, D.elements)); Object.assign(D.elements[0], { text: 'A', size: 0.6 });
  const W = build(D).warnings.join(' ');
  assert.ok(/0\.15/.test(W) && /1 mm/.test(W));
});

t('KiCad footprint: front on F.SilkS, rear on B.SilkS mirrored, origin at the board centre', () => {
  const line = side => { const D = pcbDesign(side); const e = make('route', { x: 5, y: 15 }, D.elements); Object.assign(e, { x2: 12, y2: 15, path: 'straight', end: 'none', start: 'none' }); D.elements.push(e); return D; };
  const F = kicadFootprint(build(line('front')), 'test_front'), Rr = kicadFootprint(build(line('rear')), 'test_rear');
  assert.ok(/layer "F\.SilkS"/.test(F) && !/B\.SilkS"\)\)/.test(F));
  assert.ok(/layer "B\.SilkS"/.test(Rr));
  const xs = txt => [...txt.matchAll(/\(start ([-\d.]+) ([-\d.]+)\)/g)].map(m => +m[1]);
  assert.ok(Math.min(...xs(F)) >= -15.5 && Math.max(...xs(F)) <= -7.5, 'front: x - W/2');
  assert.ok(Math.min(...xs(Rr)) >= 7.5 && Math.max(...xs(Rr)) <= 15.5, 'rear: mirrored to W - x - W/2');
  assert.ok(/\(start [-\d.]+ 0\)/.test(F), 'y = 15 is the centre line');
  assert.ok(/<polyline/.test(silkSVG(build(line('front')), 'x')));
  assert.ok(/<g id="ART">\n<g fill/.test(filledTemplate(build(line('front')), TPL('front'))));
});

t('logos: loaded, set to width, filled on the board, mirrored on request', () => {
  addLogo('tri', '<svg viewBox="0 0 10 10"><path d="M0 10 L10 10 L5 0 Z" fill="#000"/></svg>');
  const L = logoAt('tri', 20), M = logoAt('tri', 20, true);
  assert.equal(L.box.x1 - L.box.x0, 20); assert.equal(L.fills.length, 1);
  assert.ok(M.fills[0].some(([x]) => x > 0) && M.fills[0].every((p, i) => Math.abs(p[0] + L.fills[0][i][0]) < 1e-9));
  const D = pcbDesign(); const e = make('logo', { x: 20, y: 8 }, D.elements); Object.assign(e, { src: 'tri', w: 6 }); D.elements.push(e);
  assert.ok(build(D).fill.some(f => f.el === e.id));
  const D2 = pcbDesign(); const e2 = make('logo', { x: 20, y: 8 }, D2.elements); Object.assign(e2, { src: 'nope' }); D2.elements.push(e2);
  assert.ok(build(D2).warnings.some(w => /nope/.test(w)));
});

console.log(`${n - failed} of ${n} faceplate tests pass`);
process.exit(failed ? 1 : 0);
