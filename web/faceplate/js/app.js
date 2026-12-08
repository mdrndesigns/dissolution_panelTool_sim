/* app.js — the page: controls, the element list, the inspector, files. build.js owns every number;
   this file keeps the design, asks build.js for the faceplate and hands it to the view. */
import opentype from '../vendor/opentype.module.js';
import { schema, defaults, TABS, DISPLAY } from './settings.js';
import { TYPES, MOUNT_PRESETS, PATTERN_PRESETS, make, loadTiles, tileOptions } from './library.js';
import { build, resolve, TOOL, VERSION } from './build.js';
import { grid as makeGrid, snap, cellAt } from './grid.js';
import { faceNames, addFace, STROKE_NAME, ROLES, setRoles, faceOf, FACES, setText } from './fonts.js';
import { laserSVG, laserDXF, faceplateJSON, holesCSV } from './export.js';
import { fromPanel, mergePanel } from './panel.js';
import { View } from './view.js';
import { parseBoard, addLogo, LOGOS } from './svgin.js';
import { kicadFootprint, silkSVG, silkDXF, filledTemplate } from './pcb.js';

const KEY = 'fp.design.v1', PCB_KEY = 'fp.pcb.v1';
/* In the panel tool this page is window F, in an iframe: the page round it posts the engine's answer (dp-panel) after
   every build, and this page posts the face it made (fp-face) after every rebuild, so the 3D view shows the real sheet. */
const embedded = window.parent !== window;
let panelPreview = null;                       // the engine's latest answer, posted by the page round this one
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const download = (name, text, type = 'text/plain') => { const a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1500); };

/* ------------------------------------------------------------------------------------------ the design */
let D = { P: defaults(), elements: [] };
let S = null, selected = null;
const P = () => D.P;
/* PCB faces: one design per board and side, kept apart from the faceplate. `cur` says which list D.elements is. */
let pcbStore = {}; try { pcbStore = JSON.parse(localStorage.getItem(PCB_KEY)) || {}; } catch { /* none yet */ }
let faceEls = [], cur = { mode: 'faceplate', board: '' };
let board = null, boardText = '', boardHref = '';
const userTemplates = new Map();          // name → SVG text, opened by hand this session
const isPCB = () => gui.state.mode === 'pcb';

/* ------------------------------------------------------------------------------------------ controls */
const gui = new ControlGUI({
  mount: document.body, title: 'Faceplate', tagline: 'dissolution · cut + engrave · laser', state: { ...defaults() },
  debounce: 120, collapsible: true, hud: '<b>Faceplate</b> · drag a part: snaps to cutout centres (Alt: free) · C: centre on nearest cutout · wheel: zoom · F: fit',
});
window.FACEPLATE = gui;
TABS.forEach(t => gui._group('·', t).classList.add('force-hidden'));      // fixes the tab order
gui.fromSchema(schema());

// element tab: add, the inspector, actions
const ADD = [['tile', 'Tile'], ['jack', 'Jack'], ['pot', 'Knob'], ['toggle', 'Switch'], ['button', 'Button'], ['led', 'LED'], ['speaker', 'Speaker'], ['mount', 'Output'], ['hole', 'Hole'], ['slot', 'Slot'], ['window', 'Window'], ['text', 'Text'], ['logo', 'Logo'], ['route', 'Line'], ['shape', 'Shape'], ['pattern', 'Pattern']];
const ADD_PCB = [['text', 'Text'], ['logo', 'Logo'], ['pattern', 'Pattern'], ['shape', 'Shape'], ['route', 'Line']];
gui.addSelect('add_type', { label: 'New', options: ADD, value: 'text', group: 'Add', tab: 'Element', when: s => s.mode !== 'pcb' });
gui.addSelect('add_type_pcb', { label: 'New (silkscreen)', options: ADD_PCB, value: 'text', group: 'Add', tab: 'Element', when: s => s.mode === 'pcb' });
gui.addButton('add_go', { label: 'Add at the middle of the field', primary: true, group: 'Add', tab: 'Element', onClick: () => addElement(isPCB() ? gui.state.add_type_pcb : gui.state.add_type) });
gui.addNote('e_info', { html: 'Click a part on the sheet, or add one.', group: 'Selected', tab: 'Element' });
const inspectorKeys = new Map();          // control key → [type, param]
for (const [type, T] of Object.entries(TYPES)) {
  for (const [k, p] of Object.entries(T.params)) {
    const key = `e_${type}_${k}`, group = p.sub ? `${T.name} · ${p.sub}` : T.name;
    // shown for its type, for the kinds it serves (p.for) and when its rule holds (p.vis)
    const when = s => s.e_type === type && (!p.for || p.for.includes(s[`e_${type}_kind`])) && (!p.vis || p.vis(q => s[`e_${type}_${q}`]));
    inspectorKeys.set(key, [type, k]);
    const o = { label: p.label, group, tab: 'Element', when };
    if (type === 'logo' && k === 'src') { gui.addSelect(key, { ...o, options: logoOptions(), value: '' }); continue; }
    if (k === 'font') {
      o.options = fontOptions(); o.value = 'primary'; gui.addSelect(key, o);
      gui.addNote('e_text_faces', { html: '', group, tab: 'Element', when });
      gui.controller('e_text_faces').wrap.addEventListener('click', ev => { const b = ev.target.closest('[data-face]'); if (b) setFont(b.dataset.face); });
      gui.addNote('e_text_faces_hint', { html: 'Click a face to use it · <b>[</b> and <b>]</b> step through the faces', group, tab: 'Element', when });
      continue;
    }
    if (p.kind === 'n') gui.addSlider(key, { ...o, min: p.min, max: p.max, step: p.step, value: T.defaults[k] ?? p.min });
    else if (p.kind === 's') (p.options.length <= 4 ? gui.addSeg(key, { ...o, options: p.options, value: String(T.defaults[k] ?? p.options[0][0]) }) : gui.addSelect(key, { ...o, options: p.options, value: String(T.defaults[k] ?? p.options[0][0]) }));
    else if (p.kind === 'b') gui.addToggle(key, { ...o, value: !!T.defaults[k] });
    else gui.addText(key, { ...o, value: T.defaults[k] ?? '' });
    if (type === 'pattern' && k === 'preset') {      // step through the presets right under the list
      gui.addButton('e_preset_prev', { label: '‹ Previous preset', group, tab: 'Element', when, onClick: () => stepPreset(-1) });
      gui.addButton('e_preset_next', { label: 'Next preset ›', group, tab: 'Element', when, onClick: () => stepPreset(1) });
    }
  }
}
gui.addNote('fr_panel', { html: 'The screws are where the panel tool put them (<b>1 Container › Frame profile</b>, <b>2 Sheet › Sheet mount</b>). The spacing controls stand aside.', group: 'Frame behind the sheet', tab: 'Sheet', when: s => s.mode !== 'pcb' && !!(D.screws && D.screws.length) });
function paintFrame() { const on = !!(D.screws && D.screws.length); for (const k of ['fr_mode', 'fr_pitch', 'fr_start', 'fr_n']) { const c = gui.controller(k); if (c) c.wrap.classList.toggle('force-hidden', on); } }
gui.addButton('ty_all_primary', { label: 'Set every text in the primary', group: 'Typefaces', tab: 'Style', onClick: () => { D.elements.forEach(e => { if (e.type === 'text') e.font = 'primary'; }); inspect(); rebuild(); } });
gui.addNote('ty_note', { html: 'Texts in <b>Primary</b> or <b>Secondary</b> follow these two. Names on parts use the name font below.', group: 'Typefaces', tab: 'Style' });
gui.addButton('e_seed', { label: 'New seed (another random draw)', group: `${TYPES.pattern.name} · Randomness`, tab: 'Element', when: s => s.e_type === 'pattern', onClick: () => reseed() });
gui.addButton('e_centre', { label: 'Centre on the nearest cutout', group: 'Selected', tab: 'Element', when: s => !!s.e_type, onClick: () => centreOnNearest() });
gui.addButton('e_dup', { label: 'Duplicate', group: 'Selected', tab: 'Element', when: s => !!s.e_type, onClick: () => duplicate() });
gui.addButton('e_del', { label: 'Delete', group: 'Selected', tab: 'Element', when: s => !!s.e_type, onClick: () => remove() });
gui.addToggle('e_hide', { label: 'Hidden (not cut, not engraved)', group: 'Selected', tab: 'Element', when: s => !!s.e_type, value: false });

// file tab
gui.addFile('f_design', { label: 'Open a design (.json)', accept: '.json,application/json', read: 'text', group: 'Design', tab: 'File' });
gui.addButton('b_save', { label: 'Save the design (.json)', group: 'Design', tab: 'File', onClick: () => download(`${name()}_design.json`, JSON.stringify(cur.mode === 'pcb' ? { ...D, board: cur.board } : D, null, 1), 'application/json') });
gui.addButton('b_new', { label: 'Start from the panel tool layout', group: 'Design', tab: 'File', onClick: () => starter(true) });
gui.addButton('b_blank', { label: 'Start blank', group: 'Design', tab: 'File', onClick: () => { if (isPCB()) { D.elements.length = 0; select(null); rebuild(); } else setDesign({ P: { ...D.P }, elements: [] }); } });
gui.addToggle('pull_follow', { label: 'Follow the panel tool: its tiles, outputs and screws move with it', group: 'Panel tool', tab: 'File', value: true, when: () => embedded });
gui.addSelect('pull_unit', { label: 'Container', options: ['U1', 'U2', 'U3', 'U4', 'U5'].map(u => [u, u]), value: 'U1', group: 'Panel tool', tab: 'File', when: () => !embedded });
gui.addButton('b_pull', { label: embedded ? 'Start again from the panel tool layout' : 'Pull its layout from the panel tool (running)', group: 'Panel tool', tab: 'File', onClick: () => pull() });
gui.addNote('n_pull', { html: embedded ? 'The panel tool owns where the sheet, the frame screws, the tiles and the outputs are. Add your cuts and engraving here; the drawing shows them on the sheet.' : 'Run the panel tool, or open a saved preview below.', group: 'Panel tool', tab: 'File' });
gui.addFile('f_panel', { label: 'Or open a saved panel tool preview (.json)', accept: '.json', read: 'text', group: 'Panel tool', tab: 'File' });
gui.addFile('f_tiles', { label: 'Tile spec (dissolution_pcbs/spec/tiles.json)', accept: '.json', read: 'text', group: 'Panel tool', tab: 'File' });
gui.addFile('f_font', { label: 'Load a font (OTF, TTF, WOFF)', accept: '.otf,.ttf,.woff,font/*', group: 'Fonts', tab: 'File' });
gui.addNote('n_fonts', { html: 'Fonts in the tool\'s <b>fonts</b> folder load by themselves. <b>fonts/fonts.json</b> names the primary and secondary: <code>{"primary": "File.otf", "secondary": "File.otf"}</code>. Pick others in Style › Typefaces.', group: 'Fonts', tab: 'File' });
gui.addFile('f_pcb', { label: 'Open a PCB art template (SVG)', accept: '.svg,image/svg+xml', group: 'PCB faces', tab: 'File' });
gui.addFile('f_logo', { label: 'Load a logo (SVG)', accept: '.svg,image/svg+xml', group: 'PCB faces', tab: 'File' });
gui.addNote('n_pcb', { html: 'Templates in the tool\'s <b>pcbs</b> folder and in <b>dissolution_pcbs/tiles/*/art</b> load by themselves; pick one in Sheet › Board. Logos in the <b>logos</b> folder do too.', group: 'PCB faces', tab: 'File' });
const PCBX = { group: 'PCB silkscreen', tab: 'File', when: s => s.mode === 'pcb' };
gui.addButton('b_kicad', { ...PCBX, label: 'KiCad footprint (.kicad_mod)', primary: true, onClick: () => pcbOut('kicad') });
gui.addButton('b_silksvg', { ...PCBX, label: 'Silkscreen SVG (board coordinates)', onClick: () => pcbOut('svg') });
gui.addButton('b_silkdxf', { ...PCBX, label: 'Silkscreen DXF (board coordinates)', onClick: () => pcbOut('dxf') });
gui.addButton('b_template', { ...PCBX, label: 'The art template with its ART layer filled', onClick: () => pcbOut('template') });
gui.addNote('n_kicad', { ...PCBX, html: 'In KiCad: Footprint Editor › Import, or add it to a library, then place it with its origin on the board\'s centre, on the front. Rear art is already on B.Silkscreen and mirrored: do not flip it.' });
const FPX = { when: s => s.mode !== 'pcb' };
gui.addButton('b_dxf', { ...FPX, label: 'Laser file as DXF', group: 'Other exports', tab: 'File', onClick: () => download(`${name()}_laser.dxf`, laserDXF(S), 'application/dxf') });
gui.addButton('b_proof', { label: 'Proof drawing with ids and dimensions (SVG)', group: 'Other exports', tab: 'File', onClick: () => download(`${name()}_proof.svg`, view.snapshot(), 'image/svg+xml') });
gui.addButton('b_holes', { ...FPX, label: 'Hole table (CSV)', group: 'Other exports', tab: 'File', onClick: () => download(`${name()}_holes.csv`, holesCSV(S), 'text/csv') });
gui.addButton('b_fp', { ...FPX, label: 'For the panel tool (faceplate.json)', group: 'Other exports', tab: 'File', onClick: () => download(`${name()}_faceplate.json`, faceplateJSON(S, D), 'application/json') });
gui.addFoot({ name: 'P-U1_faceplate', label: 'Export for the laser (SVG)', hint: 'Black is cut through, blue is scored, red is filled. 1 : 1 in millimetres.', onClick: () => isPCB() ? pcbOut('kicad') : download(`${name()}_laser.svg`, laserSVG(S, name()), 'image/svg+xml') });
gui.tab('Sheet');
const name = () => (gui.state.name || 'faceplate').replace(/[^\w.-]+/g, '_');
function pcbOut(kind) {
  if (!S || !S.board) { gui.error('No board is open.'); return; }
  const n = S.board.name;
  if (kind === 'kicad') download(`ART_${n}.kicad_mod`, kicadFootprint(S, n));
  if (kind === 'svg') download(`${n}_silkscreen.svg`, silkSVG(S, n), 'image/svg+xml');
  if (kind === 'dxf') download(`${n}_silkscreen.dxf`, silkDXF(S), 'application/dxf');
  if (kind === 'template') download(`${n}_art.svg`, filledTemplate(S, boardText), 'image/svg+xml');
}
function logoOptions() { return [['', LOGOS.size ? '— pick a logo —' : '— none loaded —'], ...[...LOGOS.keys()].map(n => [n, n])]; }
function refreshLogos() { const c = gui.controller('e_logo_src'); if (!c) return; const v = gui.state.e_logo_src, o = logoOptions(); c.setOptions(o); gui.state.e_logo_src = o.some(x => x[0] === v) ? v : ''; c.sel.value = gui.state.e_logo_src; }
function boardOptions(list) {
  const o = list.map(b => [b.name, `${b.name}${b.from === 'pcbs' ? '' : ' · ' + b.from.split('/').slice(-3, -1).join('/')}`]);
  for (const n of userTemplates.keys()) if (!o.some(x => x[0] === n)) o.push([n, `${n} · opened by hand`]);
  return o.length ? o : [['', '— none found —']];
}
let boardList = [];
function refreshBoards() { const c = gui.controller('pc_board'), v = gui.state.pc_board, o = boardOptions(boardList); c.setOptions(o); gui.state.pc_board = o.some(x => x[0] === v) ? v : o[0][0]; c.sel.value = gui.state.pc_board; }

/* ------------------------------------------------------------------------------------------ the stage */
const view = new View(gui.stage);
const list = el('div', 'fp-list'); gui.stage.append(list);
const coord = el('div', 'fp-coord', 'move over the sheet'); gui.stage.append(coord);

// a text or a name asks for the primary or secondary face (set in Style › Typefaces), or names a face outright
function fontOptions() { const P0 = gui ? gui.state : {}; return [['primary', `Primary · ${faceOf('primary', P0)}`], ['secondary', `Secondary · ${faceOf('secondary', P0)}`], ...faceNames().map(n => [n, n === STROKE_NAME ? 'Built-in single line' : n])]; }
function roleOptions(role) { return [['default', `default · ${ROLES[role]}`], ...faceNames().map(n => [n, n === STROKE_NAME ? 'Built-in single line' : n])]; }
function refreshFonts(roles = true) {
  const keys = [['e_text_font', 'Font', TYPES.text.name, 'Element', s => s.e_type === 'text', fontOptions], ['lb_font', 'Name font', 'Names on parts', 'Style', null, fontOptions]];
  if (roles) keys.unshift(['ty_primary', 'Primary (texts)', 'Typefaces', 'Style', null, () => roleOptions('primary')], ['ty_secondary', 'Secondary (names on parts)', 'Typefaces', 'Style', null, () => roleOptions('secondary')]);
  for (const [key, , , , , opts] of keys) {          // new lists in place: the controls keep their spot in the panel
    const c = gui.controller(key); if (!c) continue;
    const v = gui.state[key], options = opts();
    c.setOptions(options); gui.state[key] = options.some(o => o[0] === v) ? v : options[0][0]; c.sel.value = gui.state[key];
  }
  swatches();
}

/* the font picker: the selected text set in every face, click one to use it */
const FONT_CHOICES = () => [['primary', 'Primary'], ['secondary', 'Secondary'], [STROKE_NAME, 'Built-in single line'], ...[...FACES.keys()].map(n => [n, n])];
function swatchSVG(face, text) {
  const t = setText(face, text, { size: 10, case: 'as', align: 'left', anchor: 'bl' });
  const w = Math.max(10, t.w), d = (polys) => polys.map(p => 'M' + p.map(([x, y]) => `${x.toFixed(2)} ${(-y).toFixed(2)}`).join('L')).join('');
  const body = t.single ? `<path d="${d(t.lines)}" fill="none" stroke="currentColor" stroke-width="0.7" stroke-linecap="round" stroke-linejoin="round"/>` : `<path d="${d(t.fills)}" fill="currentColor" fill-rule="nonzero"/>`;
  return `<svg viewBox="-1 -12.5 ${(w + 2).toFixed(1)} 16" preserveAspectRatio="xMinYMid meet">${body}</svg>`;
}
function swatches() {
  const c = gui.controller('e_text_faces'), e = find(selected);
  if (!c || !e || e.type !== 'text') return;
  const sample = String(e.text || 'Aa').replace(/\\n/g, ' ').slice(0, 24) || 'Aa', P0 = gui.state;
  const outline = FACES.has(faceOf(e.font, P0));
  gui.controller('e_text_faces_hint')?.setHTML('Click a face to use it · <b>[</b> and <b>]</b> step through the faces' +
    (outline && e.mode === 'line' ? '<br>This is an outline font: <b>Scored line</b> scores its outline. Single strokes come only from the built-in face.' : ''));
  c.setHTML(FONT_CHOICES().map(([v, label]) => {
    const face = faceOf(v, P0), sub = v === 'primary' || v === 'secondary' ? ` · ${face}` : '';
    return `<button type="button" class="fp-face${e.font === v ? ' on' : ''}" data-face="${v.replace(/"/g, '&quot;')}"><span>${label}${sub}</span>${swatchSVG(face, sample)}</button>`;
  }).join(''));
}
function setFont(v) { const e = find(selected); if (!e || e.type !== 'text') return; e.font = v; inspect(); soon(); }
function cycleFont(d) { const e = find(selected); if (!e || e.type !== 'text') return; const L = FONT_CHOICES().map(x => x[0]), i = L.indexOf(e.font); setFont(L[(Math.max(0, i) + d + L.length) % L.length]); }

/* ------------------------------------------------------------------------------------------ rebuild */
function settingsFromGui() { const o = {}; for (const k of Object.keys(defaults())) o[k] = gui.state[k]; return o; }
function rebuild() {
  D.P = settingsFromGui();
  const want = isPCB();
  if (want && !(cur.mode === 'pcb' && board && board.name === cur.board)) return;      // a board is on its way
  if (!want && cur.mode !== 'faceplate') return;
  try {
    S = build(want ? { ...D, board } : D);
    gui.error('');
  } catch (e) { console.error(e); gui.error('The faceplate did not build: ' + e.message); return; }
  view.draw(S, gui.state); view.select(selected);
  gui.readout(S.figures);
  gui.warn(S.warnings);
  drawList();
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...D, elements: cur.mode === 'pcb' ? faceEls : D.elements }));
    if (cur.mode === 'pcb') localStorage.setItem(PCB_KEY, JSON.stringify(pcbStore));
  } catch { /* storage is a convenience */ }
  window.FACEPLATE_SCENE = S;
  if (embedded && cur.mode === 'faceplate') window.parent.postMessage({ type: 'fp-face', face: faceSummary(S) }, '*');
}
/* what the 3D view needs: the cuts this tool adds (not the engine's own), every scored and filled line, and the counts */
function faceSummary(S) {
  const own = new Set(D.elements.filter(e => e.from_panel && e.type !== 'text').map(e => e.id));
  const el = id => String(id || '').split('.')[0];
  return { sheet: { w: S.sheet.w, h: S.sheet.h, t: S.sheet.t }, holes: S.holes.length, warnings: S.warnings.length, elements: D.elements.length,
    cut: S.cut.filter(c => c.el !== 'FRAME' && !own.has(el(c.el))).map(c => c.poly),
    score: S.score.flatMap(s => s.polys.filter(p => p.length > 1)), fill: S.fill.flatMap(f => f.polys) };
}
function refreshTiles() { const c = gui.controller('e_tile_tile'); if (c) { const v = gui.state.e_tile_tile, o = tileOptions(); c.setOptions(o); if (!o.some(x => x[0] === v)) gui.state.e_tile_tile = o[0][0]; } }
let raf = 0;
const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; rebuild(); }); };

gui.on('change', (key, value) => {
  if (inspectorKeys.has(key)) {
    const [type, k] = inspectorKeys.get(key), e = find(selected);
    if (!e || e.type !== type) return;
    e[k] = TYPES[type].params[k].kind === 'n' ? Number(value) : value;
    if (type === 'mount' && k === 'preset' && MOUNT_PRESETS[value]) { Object.assign(e, MOUNT_PRESETS[value], { label: e.label }); inspect(); }
    if (type === 'pattern' && k === 'preset' && PATTERN_PRESETS[value]) { applyPreset(e, value); inspect(); }
    else if (type === 'pattern' && !['preset', 'seed', 'x', 'y', 'w', 'h', 'rot', 'rep_nx', 'rep_ny', 'rep_dx', 'rep_dy'].includes(k) && e.preset !== 'custom') { e.preset = 'custom'; gui.setAll({ e_pattern_preset: 'custom' }, { broadcast: false }); }
    if (k === 'kind') relabel(e);
    if (type === 'text' && ['text', 'font', 'mode'].includes(k)) swatches();
    soon(); return;
  }
  if (key === 'e_hide') { const e = find(selected); if (e) { e.hidden = !!value; soon(); } return; }
  if (DISPLAY.includes(key)) { if (S) { view.draw(S, gui.state); view.select(selected); } return; }
  if (key === 'f_design') { try { setDesign(JSON.parse(value)); } catch (err) { gui.error('That file is not a faceplate design: ' + err.message); } return; }
  if (key === 'f_panel') { try { setDesign(fromPanel(JSON.parse(value), settingsFromGui()), 'faceplate'); } catch (err) { gui.error('That file is not a panel tool preview: ' + err.message); } return; }
  if (key === 'f_tiles') { try { loadTiles(JSON.parse(value)); refreshTiles(); soon(); } catch (err) { gui.error('That file is not a tile spec: ' + err.message); } return; }
  if (key === 'f_font') { loadFontFile(value); return; }
  if (key === 'f_pcb') { openTemplate(value); return; }
  if (key === 'f_logo') { openLogo(value); return; }
  if (key === 'mode' || key === 'pc_board') { applyMode(); return; }
  if (key === 'ty_primary' || key === 'ty_secondary') { refreshFonts(false); inspect(); }
});
gui.on('commit', () => rebuild());

/* ------------------------------------------------------------------------------------------ elements */
const find = id => D.elements.find(e => e.id === (id || '').split('.')[0]);
function G() { return makeGrid(resolve(D.P)); }
function addElement(type) {
  const g = isPCB() && S && S.board ? S.grid : G(), F = g.field;
  const [x, y] = snap(g, gui.state.g_snap, (F.x0 + F.x1) / 2, (F.y0 + F.y1) / 2);
  const e = make(type, { x, y }, D.elements);
  if (type === 'route') { const L = isPCB() ? 15 : 40; e.x = x - L; e.y = y; e.x2 = x + L; e.y2 = y + L * 0.75; }
  if (isPCB()) {            // silkscreen sizes: a board is a tenth of the sheet
    if (type === 'text') Object.assign(e, { mode: 'fill', size: 2.5 });
    if (type === 'pattern') Object.assign(e, { w: 40, h: 30, spacing: 2, size: 0.4 });
    if (type === 'shape') Object.assign(e, { w: 20, h: 12 });
    if (type === 'logo') Object.assign(e, { w: 12 });
  }
  if (type === 'logo' && !e.src && LOGOS.size) e.src = [...LOGOS.keys()][0];
  D.elements.push(e); select(e.id); gui.tab('Element'); rebuild();
}
/* patterns: presets, a new seed, the names of parameters that mean something else for some kinds */
const PRESET_KEYS = Object.keys(PATTERN_PRESETS);
function applyPreset(e, key) {
  const keepK = ['id', 'type', 'x', 'y', 'w', 'h', 'rot', 'rep_nx', 'rep_ny', 'rep_dx', 'rep_dy', 'seed', 'hidden'];
  const kept = Object.fromEntries(keepK.filter(k => k in e).map(k => [k, e[k]]));
  for (const k of Object.keys(e)) delete e[k];
  Object.assign(e, TYPES.pattern.defaults, PATTERN_PRESETS[key][1], kept, { preset: key });
  relabel(e);
}
function stepPreset(d) {
  const e = find(selected); if (!e || e.type !== 'pattern') return;
  const i = PRESET_KEYS.indexOf(e.preset), n = PRESET_KEYS.length;
  applyPreset(e, PRESET_KEYS[((i < 0 ? (d > 0 ? -1 : 0) : i) + d + n) % n]); inspect(); soon();
}
function reseed() { const e = find(selected); if (!e || !('seed' in TYPES[e.type].params)) return; e.seed = 1 + Math.floor(Math.random() * 999); inspect(); soon(); }
function relabel(e) {
  const T = TYPES[e.type]; if (!T || !T.labels) return;
  for (const [k, by] of Object.entries(T.labels)) { const c = gui.controller(`e_${e.type}_${k}`); if (c) c.setLabel(by[e.kind] || T.params[k].label); }
}
function duplicate() { const e = find(selected); if (!e) return; const c = { ...JSON.parse(JSON.stringify(e)), id: make(e.type, {}, D.elements).id, x: e.x + 10, y: e.y - 10 }; D.elements.push(c); select(c.id); rebuild(); }
function remove() { const i = D.elements.findIndex(e => e.id === (selected || '').split('.')[0]); if (i < 0) return; D.elements.splice(i, 1); select(null); rebuild(); }
function select(id) { selected = id; inspect(); view.select(id); drawList(); }
function inspect() {
  const e = find(selected);
  gui.state.e_type = e ? e.type : '';
  if (e) {
    const T = TYPES[e.type], vals = {};
    for (const k of Object.keys(T.params)) { const v = e[k] ?? T.defaults[k]; vals[`e_${e.type}_${k}`] = T.params[k].kind === 's' ? String(v) : v; }
    vals.e_hide = !!e.hidden;
    relabel(e);
    queueMicrotask(swatches);
    gui.setAll(vals, { broadcast: false });
    gui.controller('e_info').setHTML(`<b>${e.id}</b> · ${T.name}${e.from_panel ? ` · placed by the panel tool (${e.from_panel})` : ''}`);
  } else {
    gui.controller('e_info').setHTML('Click a part on the sheet, or add one.');
  }
  gui.refresh();
}
function drawList() {
  list.innerHTML = '';
  const h = el('div', 'head'); h.append(el('span', null, 'Elements  ' + (list.classList.contains('shut') ? '+' : '—')), el('b', null, String(D.elements.length))); list.append(h);
  h.addEventListener('click', () => { list.classList.toggle('shut'); drawList(); });
  const body = el('div', 'rows');
  for (const e of D.elements) {
    const r = el('div', 'row' + (selected && selected.split('.')[0] === e.id ? ' on' : '') + (e.hidden ? ' off' : ''));
    const what = e.type === 'text' ? `“${String(e.text).slice(0, 18)}”` : e.type === 'tile' ? `tile ${TYPES.tile.params.tile.options.find(o => o[0] === e.tile)?.[1].split(' ')[0] || e.tile}` : e.type === 'mount' ? `output · ${e.preset}` : TYPES[e.type].name.toLowerCase();
    r.append(el('b', null, e.id), el('span', null, what), el('i', null, TYPES[e.type].group));
    r.addEventListener('click', () => { select(e.id); gui.tab('Element'); });
    body.append(r);
  }
  list.append(body);
}

/* pointer: drag a part to move it (snapped), drag the ground to pan */
let drag = null;
view.svg.addEventListener('pointerdown', ev => {
  const hit = ev.target.closest && ev.target.closest('.hit');
  const [mx, my] = view.toMM(ev);
  if (hit && ev.button === 0) {
    const e = find(hit.dataset.el); select(hit.dataset.el); gui.tab('Element');
    if (e) drag = { kind: 'move', e, sx: mx, sy: my, ex: e.x, ey: e.y, ex2: e.x2, ey2: e.y2 };
  } else { drag = { kind: 'pan', px: ev.clientX, py: ev.clientY }; if (!ev.shiftKey) select(null); }
  view.svg.setPointerCapture(ev.pointerId);
});
view.svg.addEventListener('pointermove', ev => {
  if (!S) return;
  const [mx, my] = view.toMM(ev), g = S.grid, [sx, sy] = snap(g, gui.state.g_snap, mx, my), c = cellAt(g, mx, my);
  coord.innerHTML = `<b>${mx.toFixed(1)}</b>, <b>${my.toFixed(1)}</b> · snap ${sx}, ${sy}${c ? ' · module ' + c.name : ''}`;
  if (!drag) return;
  if (drag.kind === 'pan') { view.pan(ev.clientX - drag.px, ev.clientY - drag.py); drag.px = ev.clientX; drag.py = ev.clientY; view.overlay(); return; }
  const rx = drag.ex + mx - drag.sx, ry = drag.ey + my - drag.sy;
  let [nx, ny] = snap(g, gui.state.g_snap, rx, ry);
  const hit = gui.state.g_osnap && !ev.altKey ? objectSnap(drag.e, rx, ry) : null;
  if (hit) { if (hit.x != null) nx = hit.x; if (hit.y != null) ny = hit.y; hit.at = [nx, ny]; }
  const key = hit ? (hit.point?.name || '') + (hit.tx?.name || '') + '|' + (hit.ty?.name || '') : '';
  if (hit) { hit.pulse = key !== drag.snapKey; }
  drag.snapKey = key; drag.hit = hit;
  view.snapMark(hit);
  if (hit) coord.innerHTML += ` · <b>snapped</b> to ${hit.point ? 'the centre of ' + hit.point.name : [hit.tx && 'x of ' + hit.tx.name, hit.ty && 'y of ' + hit.ty.name].filter(Boolean).join(', ')}`;
  if (nx === drag.e.x && ny === drag.e.y) return;
  const dx = nx - drag.ex, dy = ny - drag.ey;
  drag.e.x = nx; drag.e.y = ny;
  if (drag.e.type === 'route') { drag.e.x2 = drag.ex2 + dx; drag.e.y2 = drag.ey2 + dy; }
  inspect(); soon();
});
view.svg.addEventListener('pointerup', () => { const had = drag && drag.hit; drag = null; if (had) setTimeout(() => { if (!drag) view.snapMark(null); }, 900); else view.snapMark(null); });

/* object snap: the centres of cutouts (holes, windows, slots) and of other parts. Inside 10 screen pixels of a
   centre both axes take it; otherwise each axis can line up with a centre on its own. */
function snapTargets(e) {
  const own = id => id === e.id || String(id).startsWith(e.id + '.');
  const out = [];
  for (const h of S.holes) if (!h.grille && !own(h.el)) out.push({ x: h.x, y: h.y, r: (h.d || Math.max(h.w || 0, h.h || 0) || 4) / 2, name: `${h.id}${h.of ? ' (' + h.of.split(' · ').slice(-1)[0] + ')' : ''}` });
  for (const i of S.ids) if (!own(i.el) && i.type !== 'route') out.push({ x: i.x, y: i.y, r: 0, name: i.id });
  for (const t of S.snaps || []) out.push(t);
  return out;
}
function objectSnap(e, x, y, tolPx = 10) {
  const tol = tolPx * view.px(), T = snapTargets(e);
  let best = null;
  for (const t of T) { const d = Math.hypot(t.x - x, t.y - y); if (d <= tol && (!best || d < best.d)) best = { d, t }; }
  if (best) return { x: best.t.x, y: best.t.y, point: best.t };
  let bx = null, by = null;
  for (const t of T) {
    const dx = Math.abs(t.x - x), dy = Math.abs(t.y - y);
    if (dx <= tol && (!bx || dx < bx.d || (dx === bx.d && Math.abs(t.y - y) < Math.abs(bx.t.y - y)))) bx = { d: dx, t };
    if (dy <= tol && (!by || dy < by.d || (dy === by.d && Math.abs(t.x - x) < Math.abs(by.t.x - x)))) by = { d: dy, t };
  }
  if (!bx && !by) return null;
  return { x: bx ? bx.t.x : null, y: by ? by.t.y : null, tx: bx && bx.t, ty: by && by.t };
}
function centreOnNearest() {
  const e = find(selected); if (!e || !S) return;
  const T = snapTargets(e).filter(t => t.r > 0);
  if (!T.length) return;
  const t = T.reduce((b, c) => Math.hypot(c.x - e.x, c.y - e.y) < Math.hypot(b.x - e.x, b.y - e.y) ? c : b);
  const dx = t.x - e.x, dy = t.y - e.y;
  e.x = t.x; e.y = t.y; if (e.type === 'route') { e.x2 += dx; e.y2 += dy; }
  inspect(); rebuild(); view.snapMark({ point: { ...t }, pulse: true }); setTimeout(() => view.snapMark(null), 1200);
}
window.addEventListener('keydown', ev => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  const e = find(selected);
  if (ev.key === 'f' || ev.key === 'F') { view.fit(true); return; }
  if ((ev.key === 'c' || ev.key === 'C') && !ev.metaKey && !ev.ctrlKey) { centreOnNearest(); return; }
  if (ev.key === 'Escape') { select(null); return; }
  if (!e) return;
  if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); remove(); return; }
  if ((ev.key === '[' || ev.key === ']') && e.type === 'text') { ev.preventDefault(); cycleFont(ev.key === ']' ? 1 : -1); return; }
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'd') { ev.preventDefault(); duplicate(); return; }
  const g = S.grid, step = (g.moduleX / Math.max(1, gui.state.g_sub)) * (ev.shiftKey ? 10 : 1) || 1;
  const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[ev.key];
  if (mv) { ev.preventDefault(); e.x = Math.round((e.x + mv[0]) * 100) / 100; e.y = Math.round((e.y + mv[1]) * 100) / 100; if (e.type === 'route') { e.x2 += mv[0]; e.y2 += mv[1]; } inspect(); soon(); }
});

/* ------------------------------------------------------------------------------------------ files */
function setDesign(d, mode) {
  const base = defaults();
  const els = (d.elements || []).map(e => ({ ...(TYPES[e.type]?.defaults || {}), ...e }));
  D = { P: { ...base, ...(d.P || {}) }, elements: els, source: d.source, screws: d.screws || [] };
  if (mode) D.P.mode = mode;
  if (d.board) { D.P.mode = 'pcb'; D.P.pc_board = d.board; pcbStore[d.board] = els; cur = { mode: 'pcb', board: d.board }; }
  else { faceEls = els; cur = { mode: 'faceplate', board: '' }; }
  if (!boardOptions(boardList).some(o => o[0] === D.P.pc_board)) D.P.pc_board = gui.state.pc_board;
  gui.setAll(D.P, { broadcast: false });
  paintFrame();
  select(null); rebuild(); view.fit(true);
  applyMode();
}
/* mode and board: D.elements is the faceplate's list or one board's list; swap them, loading the board if need be */
function switchTo(mode, boardName) {
  if (cur.mode === 'pcb') { if (cur.board) pcbStore[cur.board] = D.elements; } else faceEls = D.elements;
  D.elements = mode === 'pcb' ? (pcbStore[boardName] ||= []) : faceEls;
  cur = { mode, board: boardName };
  select(null);
}
async function loadBoard(n) {
  let text = userTemplates.get(n), href;
  if (text == null) { const r = await fetch('pcbs/' + encodeURIComponent(n) + '.svg'); if (!r.ok) throw new Error(`no template ${n}`); text = await r.text(); href = 'pcbs/' + encodeURIComponent(n) + '.svg'; }
  else href = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  board = parseBoard(text, n); boardText = text; boardHref = href; view.underlay = href;
}
let modeJob = 0;
function footFor(pcb) {
  if (!gui.footButton) return;
  gui.footButton.textContent = pcb ? 'Export the KiCad footprint (.kicad_mod)' : 'Export for the laser (SVG)';
  const h = gui.footButton.nextElementSibling; if (h && h.classList.contains('hint')) h.textContent = pcb ? 'Silkscreen art, F or B by the side. Place its origin on the board centre, on the front; do not flip.' : 'Black is cut through, blue is scored, red is filled. 1 : 1 in millimetres.';
}
async function applyMode() {
  const job = ++modeJob;
  footFor(isPCB());
  if (!isPCB()) { if (cur.mode !== 'faceplate') { switchTo('faceplate', ''); rebuild(); view.fit(true); } return; }
  const n = gui.state.pc_board;
  if (!n) { gui.error('No PCB art templates found. Put the SVGs in the pcbs folder of this tool (or File › Open a PCB art template).'); return; }
  if (!(board && board.name === n)) {
    gui.busy(true);
    try { await loadBoard(n); } catch (e) { gui.error('That template did not load: ' + e.message); return; } finally { gui.busy(false); }
    if (job !== modeJob) return;
  }
  if (!(cur.mode === 'pcb' && cur.board === n)) switchTo('pcb', n);
  gui.state.name = `${n}_art`; if (gui.nameInput) gui.nameInput.value = gui.state.name;
  rebuild(); view.fit(true);
}
async function openTemplate(file) {
  if (!file) return;
  const n = file.name.replace(/\.svg$/i, '').replace(/[^\w.-]+/g, '_');
  userTemplates.set(n, await file.text()); if (board && board.name === n) board = null;
  refreshBoards(); gui.setAll({ mode: 'pcb', pc_board: n }, { broadcast: false }); applyMode();
}
async function openLogo(file) {
  if (!file) return;
  try { const n = file.name.replace(/\.svg$/i, ''); const L = addLogo(n, await file.text()); if (!L.polys.length) throw new Error('nothing drawn in it'); refreshLogos(); const e = find(selected); if (e && e.type === 'logo') { e.src = n; inspect(); } soon(); }
  catch (e) { gui.error('That logo did not load: ' + e.message); }
}
async function serverPCB() {
  // pcbs/index.json and logos/index.json list the files beside this page (tests/test_faceplate.py keeps them true)
  try { boardList = (await (await fetch('pcbs/index.json')).json()).map(n => ({ name: n.replace(/\.svg$/i, ''), from: 'pcbs' })); } catch { boardList = []; }
  refreshBoards();
  try {
    for (const n of await (await fetch('logos/index.json')).json()) { try { addLogo(n.replace(/\.svg$/i, ''), await (await fetch('logos/' + encodeURIComponent(n))).text()); } catch { /* skip a bad file */ } }
  } catch { /* no list */ }
  refreshLogos();
}
async function starter(force = false) {
  if (!force) { try { const s = localStorage.getItem(KEY); if (s) { setDesign(JSON.parse(s)); return; } } catch { /* fall through */ } }
  if (embedded && panelPreview) { applyPanel(panelPreview, true); return; }
  if (embedded && !force) return;                                     // the page round this one posts the engine's answer
  const R = await (await fetch('data/panel_U1.json')).json();        // a saved answer of the engine, for this page on its own
  applyPanel(R, true, force ? 'faceplate' : undefined);
}
/* the engine's answer: a new design from it, or the design brought up to it (what the designer added stays) */
function applyPanel(R, fresh, mode = 'faceplate') {
  if (fresh || !D.elements.some(e => e.from_panel)) setDesign(fromPanel(R, settingsFromGui()), mode);
  else {
    const ch = mergePanel(D, R);
    if (ch.sheet || ch.placed || ch.text) { gui.setAll(D.P, { broadcast: false }); paintFrame(); refreshTiles(); inspect(); rebuild(); if (ch.sheet) view.fit(true); }
  }
  refreshTiles();
  if (R.id && (!gui.state.name || /_faceplate$/.test(gui.state.name))) { gui.state.name = `${R.id}_faceplate`; if (gui.nameInput) gui.nameInput.value = gui.state.name; }
}
window.addEventListener('message', ev => {
  const d = ev.data || {};
  if (d.type !== 'dp-panel' || !d.preview || !embedded) return;
  panelPreview = d.preview;
  if (cur.mode !== 'faceplate') return;
  if (gui.state.pull_follow || !D.elements.some(e => e.from_panel)) applyPanel(panelPreview, !D.elements.length);
});
async function pull() {
  if (embedded && panelPreview) { applyPanel(panelPreview, true); return; }
  gui.busy(true);
  try {
    // the panel tool's page applies a container's preset (output, post side, layout) when the container is picked;
    // ask the engine one level up for the same thing
    const dj = await (await fetch('../defaults')).json();
    const q = new URLSearchParams({ unit: gui.state.pull_unit, ...((dj.catalog && dj.catalog.presets && dj.catalog.presets[gui.state.pull_unit]) || {}) });
    const res = await fetch('../preview.json?' + q);
    const j = await res.json();
    if (!res.ok) throw new Error((j.errors || [res.statusText]).join(' · '));
    applyPanel(j, true);
  } catch (e) { gui.error('The panel engine did not answer: ' + e.message); }
  finally { gui.busy(false); }
}
async function loadFontFile(file) {
  if (!file) return;
  try { const f = opentype.parse(await file.arrayBuffer()); addFace(file.name.replace(/\.(otf|ttf|woff2?)$/i, ''), f); refreshFonts(); soon(); }
  catch (e) { gui.error('That font did not load: ' + e.message); }
}
async function serverFonts() {
  try {
    try { const r = await (await fetch('fonts/fonts.json')).json(); setRoles(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v).replace(/\.(otf|ttf|woff2?)$/i, '')]))); } catch { /* no roles: single line */ }
    const names = await (await fetch('fonts/index.json')).json();
    for (const n of names) { try { const buf = await (await fetch('fonts/' + encodeURIComponent(n))).arrayBuffer(); addFace(n.replace(/\.(otf|ttf|woff2?)$/i, ''), opentype.parse(buf)); } catch { /* skip a bad file */ } }
    refreshFonts();
  } catch { /* no list: fonts load by hand */ }
}
try { loadTiles(await (await fetch('data/tiles.json')).json()); refreshTiles(); } catch { /* the built-in copy stands */ }
await serverFonts();
await serverPCB();
if (embedded) window.parent.postMessage({ type: 'fp-ready' }, '*');   // asks the page round this one for the engine's answer
await starter();
console.log(`${TOOL} ${VERSION}`);
