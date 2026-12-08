/* islesInstitute_dissolution_panelTool — browser side.
   The Python engine owns every number and every sentence about the panel. This file asks it for a panel, draws
   what it returns (mm), plays the loop it computed and shows its words in windows that the person arranges.
   Panel frame: x right, y up, z out of the face. Scene: X = x, Z = y (up), Y = -z (the viewer stands at -Y). */
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

import { createSim } from './simwin.js';
const BLUE = 0x0000ff, BLACK = 0x000000, WHITE = 0xffffff, WASH = 0xdddddd;
const boot = await (await fetch('/defaults')).json();
const DISPLAY = new Set(boot.display), SCHEMA = boot.catalog.schema;
const UI_KEY = 'dispanel.ui.v1';
let ui = { hints: true };
try { ui = Object.assign(ui, JSON.parse(localStorage.getItem(UI_KEY) || '{}')); } catch (e) { /* defaults */ }
const saveUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch (e) { /* this visit only */ } };

const gui = new ControlGUI({
  mount: document.body, title: 'Dissolution Panels', tagline: 'isles.institute · panel planner',
  state: boot.defaults, debounce: 160, collapsible: true,
});
gui.fromSchema(SCHEMA);
/* picking a container sets its post side, its start layout and the field of its output type; every slider stays free */
const lay = () => gui.state.mount === 'inset' ? boot.catalog.layouts_compact : boot.catalog.layouts;
const arr = () => gui.state.mount === 'inset' ? boot.catalog.arrays_compact : boot.catalog.arrays;
gui.controller('unit').onChange(u => { gui.setAll({ ...lay()[gui.state['side_' + u]], ...arr()[gui.state['out_' + u]] }, { broadcast: false }); paintMap(); });
for (const u of boot.catalog.units) {
  gui.controller('out_' + u.id).onChange(f => { if (gui.state.unit === u.id) gui.setAll(arr()[f], { broadcast: false }); paintMap(); });
  gui.controller('side_' + u.id).onChange(sd => { if (gui.state.unit === u.id) gui.setAll(lay()[sd], { broadcast: false }); paintMap(); });
  for (const k of ['data_', 'sense_']) gui.controller(k + u.id).onChange(() => paintMap());
}
gui.addFoot({
  name: 'P-U1', label: 'Export production pack',
  hint: 'Writes a zip: the sheet for the laser (SVG: black = cut, blue = scored), the tile data for the circuit boards (JSON), the tables (CSV), the cables, jacks and checks of the installation (CSV) and these parameters (JSON).',
  onClick: () => { const q = gui.toQuery(); q.set('name', document.querySelector('.cg-foot input.name')?.value || 'panel'); location.href = '/export?' + q; },
});
window.DISPANEL = gui;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(text, title, fn) { const b = el('button', null, text); b.type = 'button'; if (title) b.title = title; b.addEventListener('click', fn); return b; }

/* ------------------------------------------------------------------------------------------ the control column:
   a line under each group and each control that says what it is, a jump strip, a search box */
for (const it of SCHEMA) if (it.hint) gui.controller(it.key).wrap.append(el('div', 'dp-hint', it.hint));
const groups = Object.values(gui.groups);
for (const g of groups) { const n = boot.catalog.groups[g.dataset.name]; if (n) g.querySelector('.cg-body').prepend(el('div', 'dp-gnote', n)); }
function setGroup(g, open) { g.classList.toggle('closed', !open); const i = g.querySelector('h2 i'); if (i) i.textContent = open ? '—' : '+'; }

const nav = el('div', 'dp-nav'), jump = el('div', 'dp-jump'), tools = el('div', 'dp-tools');
for (const g of groups) jump.append(btn(g.dataset.name, 'Go to this group of controls', () => { setGroup(g, true); g.scrollIntoView({ block: 'start', behavior: 'smooth' }); }));
const find = el('input', 'dp-find'); find.type = 'search'; find.placeholder = 'Find a control…'; find.spellcheck = false;
find.title = 'Type a word. The column shows only the controls that contain it.';
find.addEventListener('input', () => {
  const s = find.value.trim().toLowerCase();
  for (const it of SCHEMA) gui.controller(it.key).wrap.classList.toggle('dp-miss', !!s && !`${it.label} ${it.hint || ''} ${it.key}`.toLowerCase().includes(s));
  for (const g of groups) { const hit = !!g.querySelector('.cg-ctl:not(.dp-miss):not(.hidden)'); g.classList.toggle('dp-miss', !!s && !hit); if (s && hit) setGroup(g, true); }
});
const hintBtn = btn('', 'Show or hide the line of text below each control', () => { ui.hints = !ui.hints; saveUi(); paintHints(); });
function paintHints() { gui.panel.classList.toggle('dp-nohints', !ui.hints); hintBtn.textContent = ui.hints ? 'Hints: on' : 'Hints: off'; hintBtn.classList.toggle('on', ui.hints); }
tools.append(btn('Open all', 'Open all the groups', () => groups.forEach(g => setGroup(g, true))),
  btn('Close all', 'Close all the groups', () => groups.forEach(g => setGroup(g, false))), hintBtn);
nav.append(jump, find, tools); gui.brand.after(nav); paintHints();

/* 2 Sheet: two complete starting points. Each sets the mount, the sheet, the modules and a layout that fits it. */
const presetRow = el('div', 'dp-presets');
const presetOf = compact => {
  const u = gui.state.unit, sd = gui.state['side_' + u], f = gui.state['out_' + u];
  return compact ? { ...boot.catalog.compact, joint: 'anchor', ...boot.catalog.layouts_compact[sd], ...boot.catalog.arrays_compact[f] }
                 : { mount: 'face', pw: 400, ph: 400, margin: 30, grid: 100, tile: 96, tileset: 'brief', joint: 'bracket', ...boot.catalog.layouts[sd], ...boot.catalog.arrays[f] };
};
presetRow.append(el('span', null, 'Start from'),
  btn('Rev E · 400 on the face', 'A 400 × 400 sheet screwed to the frame face, 4 modules', () => gui.setAll(presetOf(false))),
  btn('Compact · 290 inset · R1', 'A 290 × 290 sheet in the frame opening on printed clip bars, CORE + DRIVE, end anchors. It fits the R1 bed whole.', () => gui.setAll(presetOf(true))));
gui.controller('mount').wrap.before(presetRow);

/* the map of the 5 containers, as the front elevation of Rev E: click a container to edit it. A = the panel on the
   front face (dark), B = the panel on the rear face, seen through the opening (outline). */
const mapEl = el('div', 'dp-map'), unitGroup = gui.controller('unit').wrap.closest('.cg-group');
unitGroup.querySelector('.dp-gnote').after(mapEl);
function paintMap() {
  const st = gui.state, NS = 'http://www.w3.org/2000/svg', sv = document.createElementNS(NS, 'svg');
  sv.setAttribute('viewBox', '-20 -60 3240 1300');
  const add = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; sv.append(e); return e; };
  for (const u of boot.catalog.units) {
    const x = u.x, top = u.level === 2 ? 0 : 400, on = st.unit === u.id, side = st['side_' + u.id], data = st['data_' + u.id].toLowerCase(), sense = st['sense_' + u.id].toLowerCase();
    const g = add('g', { class: 'u' + (on ? ' on' : ''), 'data-u': u.id });
    const r = document.createElementNS(NS, 'rect'); Object.entries({ x: x + 10, y: top + 10, width: 780, height: 380 }).forEach(([k, v]) => r.setAttribute(k, v)); g.append(r);
    const ax = side === 'left' ? x + 10 : x + 400, bx = side === 'left' ? x + 400 : x + 10;
    const a = document.createElementNS(NS, 'rect'); Object.entries({ x: ax + 20, y: top + 30, width: 370, height: 340, class: 'a' }).forEach(([k, v]) => a.setAttribute(k, v)); g.append(a);
    const b = document.createElementNS(NS, 'rect'); Object.entries({ x: bx + 20, y: top + 30, width: 370, height: 340, class: 'b' }).forEach(([k, v]) => b.setAttribute(k, v)); g.append(b);
    const tx = (txt, dy, cls) => { const e = document.createElementNS(NS, 'text'); e.setAttribute('x', bx + 205); e.setAttribute('y', top + dy); e.setAttribute('class', cls); e.textContent = txt; g.append(e); };
    tx(u.id, 150, 'id'); tx(u.tag, 225, 't'); tx(data, 285, 't'); tx(boot.catalog.families[st['out_' + u.id]].toLowerCase(), 350, 'f');
    g.addEventListener('click', () => gui.set('unit', u.id));
    const tip = document.createElementNS(NS, 'title'); tip.textContent = `${u.id} · ${u.where} · ${data} → ${sense}. Click to edit.`; g.append(tip);
  }
  for (const lx of [400, 1200, 2000, 2800]) { add('rect', { x: lx - 15, y: 800, width: 30, height: 380, class: 'leg' }); add('rect', { x: lx - 45, y: 1180, width: 90, height: 12, class: 'leg' }); }
  add('text', { x: 1600, y: -18, class: 'cap' }, 'front elevation · A = front panel (dark) · B = rear panel (outline)');
  mapEl.innerHTML = ''; mapEl.append(sv);
}

/* ------------------------------------------------------------------------------------------ stage */
const stage = gui.stage;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(WHITE);
renderer.domElement.className = 'dp-view';
stage.prepend(renderer.domElement);
const labelLayer = el('div', 'dp-labels'); stage.append(labelLayer);

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0xcccccc, 2.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(-0.4, -1, 0.9); scene.add(sun);
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -5000, 10000);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false; controls.zoomToCursor = true;
let labelsDirty = true;
controls.addEventListener('change', () => { labelsDirty = true; });

const M = {
  sheet: new THREE.MeshBasicMaterial({ color: WHITE, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
  tile: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 }),
  part: new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.8 }),
  metal: new THREE.MeshStandardMaterial({ color: 0xbfbfbf, roughness: 0.5, metalness: 0.2 }),
  frame: new THREE.MeshStandardMaterial({ color: WASH, roughness: 0.9, transparent: true, opacity: 0.6, depthWrite: false }),
  bracket: new THREE.MeshStandardMaterial({ color: 0x999999, roughness: 0.9, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }),
  edge: new THREE.LineBasicMaterial({ color: BLACK }),
  edgeLight: new THREE.LineBasicMaterial({ color: WHITE }),
  slot: new THREE.LineBasicMaterial({ color: BLACK, transparent: true, opacity: 0.35 }),
  score: new THREE.LineBasicMaterial({ color: BLACK, transparent: true, opacity: 0.55 }),
  dash: new THREE.LineDashedMaterial({ color: BLACK, dashSize: 6, gapSize: 4 }),
  power: new THREE.LineBasicMaterial({ color: BLACK }),
  data: new THREE.LineBasicMaterial({ color: BLUE }),
  ctrl: new THREE.LineDashedMaterial({ color: BLACK, dashSize: 4, gapSize: 3 }),
  ribbon: new THREE.LineBasicMaterial({ color: BLUE }),
  strip: new THREE.LineBasicMaterial({ color: BLACK }),
  hose: new THREE.LineDashedMaterial({ color: BLACK, dashSize: 10, gapSize: 3 }),
  cablePower: new THREE.MeshBasicMaterial({ color: BLACK }),
  cableStrip: new THREE.MeshBasicMaterial({ color: 0x777777 }),
  cableBus: new THREE.MeshBasicMaterial({ color: 0x3333ff }),
  clip: new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.6, side: THREE.DoubleSide }),
  cover: new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.8, transparent: true, opacity: 0.55, depthWrite: false }),
};
const LAYERS = { acts: -1, sheet: 0, face: 0, tiles: 1, wires: 1.6, frame: 2.4 };   // face: what window F adds to the sheet
const G = Object.fromEntries(Object.keys(LAYERS).map(k => { const g = new THREE.Group(); g.name = k; scene.add(g); return [k, g]; }));

let R = null;                 // the engine's last answer
let live = { acts: [], wires: [], outs: [], ins: [], cables: [], status: [] }, labels = [], frameNo = 0, lastView = null;

function edged(mesh, mat = M.edge) { mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), mat)); return mesh; }
function box(w, d, h, x, y, z, mat) {           // centre x, z; depth from y to y + d
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), mat); m.position.set(x, y + d / 2, z); return m;
}
function cyl(r, d, x, y, z, mat, seg = 24) {     // axis along Y, from y to y + d
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d, seg), mat); m.position.set(x, y + d / 2, z); return m;
}
function clear(group) {
  for (const o of [...group.children]) {
    o.traverse(c => { if (c.geometry && !c.geometry.userData.cached) c.geometry.dispose(); if (c.material && c.material.userData.own) c.material.dispose(); });
    group.remove(o);
  }
}
function own(mat) { const m = mat.clone(); m.userData.own = true; return m; }
function lines(arr, mat) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  return new THREE.LineSegments(g, mat);
}
/* a name on the drawing. set: which View toggle shows it (labels, label_parts, label_wires). pri: low numbers win a place first */
let detail = true;            // names made while this is true belong to the close view: the Installation scope hides them
function label(group, x, y, z, text, set = 'labels', pri = 1, cls = null) {
  const s = el('span', cls, text); labelLayer.append(s);
  labels.push({ s, group, v: new THREE.Vector3(x, y, z), set, pri, detail, w: s.offsetWidth || text.length * 6 + 8 });
}
const GI = { inst: new THREE.Group(), cables: new THREE.Group() };          // the other panels; the cables, supply and strips
Object.values(GI).forEach(g => scene.add(g));
let I = null;                 // the engine's installation: all panels, every cable, the checks

/* ---- the cross-section of a profile with its T-slots, extruded along its length (one geometry for each size) */
const geoCache = new Map();
function sectionShape(U, V, sec) {
  const pts = [], sl = sec.slot, dp = Math.min(sec.depth, Math.min(U, V) / 2 - 2);
  const edge = (ax, ay, bx, by, nx, ny, len) => {
    pts.push([ax, ay]);
    const ux = (bx - ax) / len, uy = (by - ay) / len;
    for (let c = sec.pitch / 2; c < len; c += sec.pitch) {
      const c0 = c - sl / 2, c1 = c + sl / 2;
      pts.push([ax + ux * c0, ay + uy * c0], [ax + ux * c0 + nx * dp, ay + uy * c0 + ny * dp], [ax + ux * c1 + nx * dp, ay + uy * c1 + ny * dp], [ax + ux * c1, ay + uy * c1]);
    }
  };
  edge(0, 0, U, 0, 0, 1, U); edge(U, 0, U, V, -1, 0, V); edge(U, V, 0, V, 0, -1, U); edge(0, V, 0, 0, 1, 0, V);
  const s = new THREE.Shape(); s.moveTo(...pts[0]); pts.slice(1).forEach(q => s.lineTo(...q)); s.closePath(); return s;
}
const AX = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
function profileMesh(m, sec, ox, oy, oz) {
  const d = [m.dx, m.dy, m.dz], a = d.indexOf(Math.max(...d)), [b, c] = a === 0 ? [1, 2] : a === 1 ? [2, 0] : [0, 1];
  const key = `${d[b]}x${d[c]}x${d[a]}`;
  if (!geoCache.has(key)) {
    const g = new THREE.ExtrudeGeometry(sectionShape(d[b], d[c], sec), { depth: d[a], bevelEnabled: false, curveSegments: 1 });
    const e = new THREE.EdgesGeometry(g, 30); g.userData.cached = e.userData.cached = true; geoCache.set(key, [g, e]);
  }
  const [g, e] = geoCache.get(key), mesh = new THREE.Mesh(g, M.frame);
  mesh.add(new THREE.LineSegments(e, M.slot));
  mesh.matrixAutoUpdate = false; mesh.matrix.makeBasis(AX[b], AX[c], AX[a]).setPosition(ox, oy, oz);
  return mesh;
}
function plainBox(dx, dy, dz, x, y, z, mat = M.frame) {   // a box from its lower corner, in scene axes
  const m = new THREE.Mesh(new THREE.BoxGeometry(dx, dy, dz), mat); m.position.set(x + dx / 2, y + dy / 2, z + dz / 2); return edged(m);
}

/* ---- one panel: sheet, holes, scored lines, screws, tiles, outputs, wires, pump. Panel-local scene axes:
   X = x - W/2, Y = -z (depth, 0 = front face), Z = y - H/2. g: { sheet, tiles, acts, wires }. sim: the loop of this face.
   cur: the panel being edited (its names, its wires move with the layer separation). */
function drawPanel(D, sim, g, cur, inPatched) {
  const p = D.panel, W = p.w, H = p.h, t = p.t, stand = D.stand ?? D.state.stand;
  const X = x => x - W / 2, Z = y => y - H / 2;
  const name = (...a) => { if (cur) label(...a); };
  g.sheet.add(edged(box(W, t, H, 0, 0, 0, M.sheet)));
  const ring = [];
  for (const h of D.holes) {
    const r = h.d / 2, n = 16;
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n, b = 2 * Math.PI * (i + 1) / n;
      ring.push(X(h.x + r * Math.cos(a)), -0.05, Z(h.y + r * Math.sin(a)), X(h.x + r * Math.cos(b)), -0.05, Z(h.y + r * Math.sin(b)));
    }
    if (h.kind === 'mount') g.sheet.add(cyl(5.5, 3, X(h.x), -3, Z(h.y), M.metal, 12));       // M6 button head on the face
  }
  for (const cu of D.cutouts || []) {                        // a jack window: a rounded rectangle cut through
    const r = cu.r, x0 = cu.x0, x1 = cu.x1, y0 = cu.y0, y1 = cu.y1, pts = [];
    for (const [cx, cy, a0] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]])
      for (let k = 0; k <= 6; k++) { const a = (a0 + 15 * k) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    pts.push(pts[0]);
    for (let i = 0; i + 1 < pts.length; i++) ring.push(X(pts[i][0]), -0.05, Z(pts[i][1]), X(pts[i + 1][0]), -0.05, Z(pts[i + 1][1]));
    name(g.sheet, X((x0 + x1) / 2), 0, Z(y1) + 9, `${cu.id} · jack window`, 'labels', 3);
  }
  g.sheet.add(lines(ring, M.edge));
  const sc = [];
  if (!(cur && faceFits(D))) for (const line of D.score) for (let i = 0; i + 1 < line.length; i++) sc.push(X(line[i][0]), -0.05, Z(line[i][1]), X(line[i + 1][0]), -0.05, Z(line[i + 1][1]));
  g.sheet.add(lines(sc, M.score));
  if (cur) {
    const [fx0, fy0, fx1, fy1] = p.field;
    const fl = new THREE.Line(new THREE.BufferGeometry().setFromPoints([[fx0, fy0], [fx1, fy0], [fx1, fy1], [fx0, fy1], [fx0, fy0]].map(q => new THREE.Vector3(X(q[0]), -0.05, Z(q[1])))), M.dash);
    fl.computeLineDistances(); g.sheet.add(fl);
    name(g.sheet, X(p.side === 'left' ? W : 0), 0, Z(H * 0.5), 'Free edge', 'labels', 3);
    name(g.sheet, X((fx0 + fx1) / 2), 0, Z(fy0), 'Clear field (dashes)', 'labels', 4);
  }
  for (const tl of D.tiles) {
    const y0 = -tl.z;                                         // the board's front face, behind the sheet
    g.tiles.add(edged(box(tl.size, 1.6, tl.size, X(tl.x), y0, Z(tl.y), M.tile), M.edgeLight));
    for (const pt of tl.parts) {
      const jack = pt.kind === 'jack_in' || pt.kind === 'jack_out', E = cur ? edged : (m => m);
      if (jack) {
        const m = own(M.part); (pt.kind === 'jack_out' ? live.outs : live.ins).push({ m, id: pt.id, sim, patched: pt.id.endsWith('.IN1') && inPatched });
        if (pt.rear) {                                        // on the rear face of the tile, open into the container
          g.tiles.add(E(box(9, 10, 10.5, X(pt.x), y0 + 1.6, Z(pt.y), m)));
          g.tiles.add(cyl(3, pt.rise - 10, X(pt.x), y0 + 11.6, Z(pt.y), M.metal, 12));
        } else {
          g.tiles.add(E(box(9, 10, 10.5, X(pt.x), y0 - 10, Z(pt.y), m)));
          g.tiles.add(cyl(3, pt.rise - 10, X(pt.x), y0 - pt.rise, Z(pt.y), M.metal, 12));
        }
      } else if (pt.kind === 'knob') {
        g.tiles.add(E(box(9.5, 6.5, 11, X(pt.x), y0 - 6.5, Z(pt.y), M.part)));
        g.tiles.add(cyl(3, pt.rise - 6.5, X(pt.x), y0 - pt.rise, Z(pt.y), M.metal, 12));
        g.tiles.add(E(cyl(pt.cap / 2, 11, X(pt.x), y0 - pt.rise - 1, Z(pt.y), M.tile, 24)));
      } else if (pt.kind === 'switch') {
        g.tiles.add(E(box(8, 8, 8, X(pt.x), y0 - 8, Z(pt.y), M.part)));
        g.tiles.add(cyl(2.4, pt.rise - 8, X(pt.x), y0 - pt.rise, Z(pt.y), M.metal, 12));
      } else if (pt.kind === 'toggle') {                    // a toggle: body on the board, bat through the sheet
        g.tiles.add(E(box(8, 9, 12, X(pt.x), y0 - 9, Z(pt.y), M.part)));
        g.tiles.add(cyl(2.5, pt.rise - 9, X(pt.x), y0 - pt.rise, Z(pt.y), M.metal, 10));
        const bat = cyl(1.5, 10, X(pt.x), y0 - pt.rise - 10, Z(pt.y), M.metal, 8); bat.rotation.x = 0.35; g.tiles.add(bat);
      } else if (pt.kind === 'oled') {                      // the display: seen through the clear sheet
        g.tiles.add(E(box(pt.w, 2.2, pt.h, X(pt.x), y0 - pt.rise, Z(pt.y), M.tile)));
        g.tiles.add(box(pt.w - 8, 0.6, pt.h - 10, X(pt.x), y0 - pt.rise - 0.3, Z(pt.y), M.part));
        g.tiles.add(box(pt.w - 2, pt.rise - 2.2, pt.h - 2, X(pt.x), y0 - pt.rise + 2.2, Z(pt.y), M.frame));
      } else if (pt.kind === 'pixel') {                     // the status pixel
        const m = own(M.part); live.status.push({ m, sim }); g.tiles.add(E(box(pt.w, pt.rise, pt.h, X(pt.x), y0 - pt.rise, Z(pt.y), m)));
      } else if (pt.rear) {                                 // rear side: terminals, XT30, RJ45, ribbon header, USB, ID switch
        const mat = pt.kind === 'term' ? M.part : pt.kind === 'xt30' ? M.metal : M.tile;
        g.tiles.add(E(box(pt.w, pt.rise, pt.h, X(pt.x), y0 + 1.6, Z(pt.y), mat)));
      } else {
        g.tiles.add(E(box(pt.w, pt.rise, pt.h, X(pt.x), y0 - pt.rise, Z(pt.y), M.part)));
      }
      const main = /^(XT30-IN|XT30-THRU|RJ45-IN|RJ45-THRU|STRIP|RIBBON|OLED)$/.test(pt.id.split('.')[1]);
      name(g.tiles, X(pt.x), pt.rear ? y0 + 1.6 + pt.rise : y0 - pt.rise, Z(pt.y), pt.id.split('.')[1], main ? 'labels' : 'label_parts', main ? 3 : 6);
    }
    name(g.tiles, X(tl.x), y0, Z(tl.y) - tl.size / 2 + 7, `${tl.id} ${tl.code} · ${tl.name}`, 'labels', 1);
  }
  for (const h of D.holes) if (h.kind === 'standoff') g.tiles.add(cyl(2.6, stand, X(h.x), t, Z(h.y), M.metal, 6));
  if (D.mist) {                                           // the sealed reservoir: 1 atomiser module for each tube, the pump at its end
    const u = D.mist; g.tiles.add(edged(box(u.w, u.d, u.h, X(u.x), -u.z, Z(u.y), M.part)));
    for (const [dx, dy] of u.discs || []) g.tiles.add(cyl(8, 3, X(u.x + dx), -u.z - 3, Z(u.y + dy), M.metal, 16));
    const [px, py] = u.pump || [40, -10];
    g.tiles.add(edged(box(22, 14, 14, X(u.x + px), -u.z - 14, Z(u.y + py), M.tile)));
    name(g.tiles, X(u.x), -u.z + u.d / 2, Z(u.y) - u.h / 2 - 6, `MIST · reservoir, ${(u.discs || []).length} atomisers, pump`, 'labels', 3);
  }
  if (D.strip && cur) {                                   // this panel's ambient strip, in its own frame (the installation draws the others)
    const st = D.strip; g.tiles.add(box(st.x1 - st.x0, 3, 10, X((st.x0 + st.x1) / 2), -st.z - 1.5, Z(st.y), M.part));
    name(g.tiles, X((st.x0 + st.x1) / 2), -st.z, Z(st.y) + 9, `${st.id} · strip · ${st.leds} LEDs ≤ 40 %`, 'labels', 3);
  }
  D.acts.forEach((a, i) => {
    const ag = new THREE.Group(); ag.position.set(X(a.x), 0, Z(a.y));
    const m = own(M.part);
    ag.add(edged(box(a.base, 1.5, 8, 0, -1.5, 0, M.part)));
    if (a.tube) {                                          // a scent tube: a printed collar on the face, the tube standing out of it and running on behind
      ag.add(edged(cyl(a.d / 2, 6, 0, -1.5 - 6, 0, M.part, 20)));
      ag.add(edged(cyl(a.tube / 2, a.h, 0, -1.5 - a.h, 0, m, 16)));
    } else ag.add(edged(cyl(a.d / 2, a.h, 0, -1.5 - a.h, 0, m, 20)));
    const e = { m, i, id: a.id, sim };
    if (D.family === 'sol') { e.plunger = cyl(2, 9, 0, -1.5 - a.h - 3, 0, M.metal, 10); e.y0 = e.plunger.position.y; ag.add(e.plunger); }
    if (D.family === 'motor') {
      e.reed = new THREE.Group(); e.reed.position.set(0, -1.5 - a.h - 0.4, 0);
      e.reed.add(edged(box(4, 0.5, 34, 0, 0, 17 + a.d / 2 - 3, m))); ag.add(e.reed);
    }
    g.acts.add(ag); live.acts.push(e);
    const ends = i === 0 || i === D.acts.length - 1;
    name(g.acts, X(a.x), -a.h - 4, Z(a.y) + (i === 0 ? 1 : -1) * (a.d / 2 + 8), ends ? `${a.id} · ${i === 0 ? 'first' : 'last'} output` : a.id, ends ? 'labels' : 'label_parts', ends ? 2 : 7);
  });
  let firstDrive = true;
  for (const w of D.wires) {
    if (w.ext && I) continue;                                // the 12 V in and the strip cable: the installation draws those
    const drive = w.kind === 'drive' || w.kind === 'hose';
    const mat = drive ? own(new THREE.LineBasicMaterial({ color: BLACK, transparent: true, opacity: 0.3 })) : M[w.kind] || M.power;
    const ln = new THREE.Line(new THREE.BufferGeometry(), mat);
    if (!cur) ln.geometry.setFromPoints(w.pts.map(q => new THREE.Vector3(q[0] - W / 2, -q[2], q[1] - H / 2)));
    g.wires.add(ln);
    live.wires.push({ ln, w, mat, drive, sim, cur, W, H });
    if (!cur) continue;
    const each = w.act != null;                              // one wire for each output: name only the first
    if (each && !firstDrive) continue;
    if (each) firstDrive = false;
    const [a, b, c] = w.pts, long1 = !c || Math.abs(b[0] - a[0]) >= Math.abs(c[1] - b[1]);
    const q = long1 ? [(a[0] + b[0]) / 2, a[1]] : [b[0], (b[1] + c[1]) / 2];
    label(g.wires, X(q[0]), -a[2], Z(q[1]), `${w.id} · ${w.name.split(',')[0]}`, 'label_wires', w.kind === 'power' || w.kind === 'ribbon' ? 3 : 4, w.kind === 'data' || w.kind === 'ribbon' || drive ? 'live' : null);
  }
}

/* ------------------------------------------------------------------------------------------ draw */
function draw() {
  const W = R.panel.w, H = R.panel.h, t = R.panel.t;
  const X = x => x - W / 2, Z = y => y - H / 2;
  Object.values(G).forEach(clear); Object.values(GI).forEach(clear);
  labelLayer.innerHTML = ''; labels = []; live = { acts: [], wires: [], outs: [], ins: [], cables: [], status: [] }; detail = true;
  const scope = gui.state.scope, S = R.structure, O = S.origin;
  const sx = x => X(x - O.x), sy = y => y - O.y0, sz = z => Z(z - O.z);
  const inPatched = id => !!(I && I.cables.some(c => c.b && c.b.ref === `${id}.IN1`));
  const cur = `${R.id} ${R.face}`;

  /* the panel being edited, and what window F adds to its sheet */
  drawPanel(R, R.sim, G, true, inPatched(cur));
  drawFace();
  detail = false; label(G.sheet, X(R.panel.side === 'left' ? W - 60 : 60), 0, Z(H) + 14, `${cur} · front · this panel`, 'labels', 0); detail = true;

  /* the other panels: B of this container (Container), all of them (Installation). B is panel A turned to face the rear */
  const shown = new Set([cur]);
  if (I && scope !== 'panel') for (const pl of I.panels) {
    if (pl.current || !(scope === 'all' || pl.unit === R.unit) || !I.geo[pl.unit]) continue;
    shown.add(pl.id);
    const pg = new THREE.Group(), sub = { sheet: new THREE.Group(), tiles: new THREE.Group(), acts: new THREE.Group(), wires: new THREE.Group() };
    Object.values(sub).forEach(x => pg.add(x));
    pg.position.set(pl.x0 - O.x - (pl.dir < 0 ? W : 0), pl.y0 - O.y0, pl.z0 - O.z); pg.rotation.z = pl.dir < 0 ? Math.PI : 0;
    drawPanel({ ...I.geo[pl.unit], wires: I.geo[pl.unit]['wires_' + pl.face] || I.geo[pl.unit].wires, strip: I.geo[pl.unit]['strip_' + pl.face] }, I.sims[pl.sim], sub, false, inPatched(pl.id));
    GI.inst.add(pg);
    sub.wires.visible = !!gui.state.show_wires;
    detail = false;
    label(GI.inst, sx(pl.x + W / 2), sy(pl.y0), sz(pl.z0 + H) + 14,
      `${pl.id} · ${pl.face === 'A' ? 'front' : 'rear'} · ${pl.stream.toLowerCase()} → ${I.geo[pl.unit].acts.length} × ${pl.family_name.toLowerCase()}${pl.ok ? '' : ' · check'}`, 'labels', 2);
    detail = true;
  }

  /* the frame: each profile with its T-slots, the hardware, in the scope that View asks for */
  const keepUnit = m => scope === 'all' || m.unit === R.unit;
  const named = new Set();
  for (const m of S.members) {
    if (!keepUnit(m) || (scope === 'panel' && (m.kind === 'leg' || m.kind === 'plate'))) continue;
    G.frame.add(m.kind === 'plate' ? plainBox(m.dx, m.dy, m.dz, sx(m.x), sy(m.y), sz(m.z), M.metal) : profileMesh(m, S.section, sx(m.x), sy(m.y), sz(m.z)));
    if (m.unit === R.unit && !named.has(m.role)) {
      named.add(m.role); detail = scope !== 'all';
      label(G.frame, sx(m.x + m.dx / 2), sy(m.y + m.dy / 2), sz(m.z + m.dz / 2), m.kind === 'plate' ? `${m.id} · ${m.profile}` : `${m.id} · ${m.role} · ${m.profile}`, 'labels', 5);
      detail = true;
    }
  }
  const hwNamed = new Set();
  for (const h of S.hardware) {
    if (h.kind === 'bracket') {
      if (!(scope === 'all' || h.unit === R.unit) || (scope === 'panel' && h.z <= O.z && h.sz < 0)) continue;
      const L = h.leg, k = 4, sh = new THREE.Shape();
      sh.moveTo(0, 0); sh.lineTo(h.sx * L, 0); sh.lineTo(h.sx * L, h.sz * k); sh.lineTo(h.sx * k, h.sz * k); sh.lineTo(h.sx * k, h.sz * L); sh.lineTo(0, h.sz * L); sh.closePath();
      const kk = `br${h.sx}${h.sz}${h.y1 - h.y0}`;
      if (!geoCache.has(kk)) { const g = new THREE.ExtrudeGeometry(sh, { depth: h.y1 - h.y0, bevelEnabled: false }), e = new THREE.EdgesGeometry(g, 30); g.userData.cached = e.userData.cached = true; geoCache.set(kk, [g, e]); }
      const [g, e] = geoCache.get(kk), mesh = new THREE.Mesh(g, M.bracket); mesh.add(new THREE.LineSegments(e, M.edge));
      mesh.matrixAutoUpdate = false; mesh.matrix.makeBasis(AX[0], AX[2], AX[1].clone().negate()).setPosition(sx(h.x), sy(h.y1), sz(h.z));
      G.frame.add(mesh);
      if (h.unit === R.unit && !hwNamed.has('bracket')) { hwNamed.add('bracket'); detail = scope !== 'all'; label(G.frame, sx(h.x + h.sx * 20), sy((h.y0 + h.y1) / 2), sz(h.z + h.sz * 20), `${h.id} · corner bracket + 4 × M6 T-nut`, 'labels', 5); detail = true; }
    } else if (h.kind === 'bolt' && scope === 'all') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, h.x1 - h.x0, 10), M.metal); m.rotation.z = Math.PI / 2;
      m.position.set(sx((h.x0 + h.x1) / 2), sy(h.y), sz(h.z)); G.frame.add(m);
      for (const xe of [h.x0, h.x1]) { const hd = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 5, 6), M.metal); hd.rotation.z = Math.PI / 2; hd.position.set(sx(xe), sy(h.y), sz(h.z)); G.frame.add(edged(hd)); }
      if (!hwNamed.has('bolt')) { hwNamed.add('bolt'); detail = false; label(G.frame, sx(h.x1), sy(h.y), sz(h.z), `${h.id} · M8 bolt through 2 posts`, 'labels', 5); detail = true; }
    } else if (h.kind === 'clipbar') {                       // printed bars in the T-slots that hold the inset sheet
      if (!(scope === 'all' || h.unit === R.unit)) continue;
      const c = S.clip, sh = new THREE.Shape(); sh.moveTo(...h.section[0]); h.section.slice(1).forEach(q => sh.lineTo(...q)); sh.closePath();
      const kk = `cb${h.section.flat().join(',')}|${h.length}`;
      if (!geoCache.has(kk)) { const g = new THREE.ExtrudeGeometry(sh, { depth: h.length, bevelEnabled: false }), e = new THREE.EdgesGeometry(g, 30); g.userData.cached = e.userData.cached = true; geoCache.set(kk, [g, e]); }
      const [g, e] = geoCache.get(kk), bar = new THREE.Mesh(g, M.clip); bar.add(new THREE.LineSegments(e, M.edge));
      const V = a => new THREE.Vector3(...a);
      bar.matrixAutoUpdate = false; bar.matrix.makeBasis(V(h.e_u), V(h.e_v), V(h.e_len)).setPosition(sx(h.origin[0]), sy(h.origin[1]), sz(h.origin[2]));
      const ub = 2 * c.lip + c.groove;
      for (const s of h.ears) {                              // the ears on both lips, the M3 bolt through them
        for (const [u0, u1] of [[0, c.lip], [c.lip + c.groove, ub]]) { const ear = new THREE.Mesh(new THREE.BoxGeometry(u1 - u0, c.ear, c.ear_w), M.clip); ear.position.set((u0 + u1) / 2, h.vg + c.ear / 2, s); bar.add(edged(ear)); }
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, ub + 8, 8), M.metal); bolt.rotation.z = Math.PI / 2; bolt.position.set(ub / 2, h.vg + c.hole_at, s); bar.add(bolt);
        const nut = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 2.4, 6), M.metal); nut.rotation.z = Math.PI / 2; nut.position.set(ub + 1.7, h.vg + c.hole_at, s); bar.add(nut);
      }
      for (const s of h.fixes) { const hd = new THREE.Mesh(new THREE.CylinderGeometry(c.fix_head / 2, c.fix_head / 2, 2.5, 12), M.metal); hd.position.set(c.slot_u, c.base + 1.25, s); bar.add(hd); }
      G.frame.add(bar);
      if (h.unit === R.unit && !hwNamed.has('clip')) { hwNamed.add('clip'); detail = scope !== 'all'; label(G.frame, sx(h.origin[0]), sy(h.origin[1]), sz(h.origin[2]), `${h.id} · clip bar · ${h.ears.length} × M3 ears, ${h.fixes.length} × M4 T-nut`, 'labels', 4); detail = true; }
    } else if (h.kind === 'tie' && (scope === 'all' || h.unit === R.unit || R.unit === 'U3')) {
      G.frame.add(plainBox(h.dx, h.dy, h.dz, sx(h.x), sy(h.y), sz(h.z), M.metal));
      if (!hwNamed.has('tie')) { hwNamed.add('tie'); detail = false; label(G.frame, sx(h.x + h.dx / 2), sy(h.y), sz(h.z + h.dz) + 8, `${h.id} · stack tie plate${S.clash.length ? ' · clash with the sheet' : ''}`, 'labels', 4); detail = true; }
    }
  }
  for (const b of R.brackets) {                              // the corner brackets in the panel's own view
    if (scope !== 'panel') break;
    detail = true;
    label(G.frame, X((b.pts[0][0] + b.pts[1][0] + b.pts[2][0]) / 3), t + 2 + b.depth / 2, Z((b.pts[0][1] + b.pts[1][1] + b.pts[2][1]) / 3), `${b.id} · corner bracket`, 'labels', 5);
  }
  detail = false;
  for (const u of S.units) if (scope === 'all' || (scope === 'unit' && u.id === R.unit))
    label(G.frame, sx(u.x + S.unit.l / 2), sy(S.unit.d / 2), sz(u.z + S.unit.h) + 18, `${u.id} · ${u.tag} · ${u.stream.toLowerCase()} → ${u.sense.toLowerCase()}`, 'labels', u.id === R.unit ? 0 : 1);
  detail = true;

  /* the supply, the strips and every cable: full when both ends are drawn, a short stub with the far end named when not */
  if (I) {
    const panelOf = ref => ref ? ref.split('.')[0] : '';
    const isShown = ref => {
      if (!ref) return false;
      if (ref.startsWith('PSU') || ref === 'MAINS') return scope === 'all';
      if (ref === 'STRIP') return true;
      if (ref.startsWith('S-')) return scope !== 'panel' && (scope === 'all' || ref.slice(2, 4) === R.unit);
      return shown.has(panelOf(ref));
    };
    if (scope === 'all') {                                 // the 12 V supplies under the boxes and the power strip behind the row
      for (const d of I.psus) {
        GI.cables.add(plainBox(d.size[0], d.size[1], d.size[2], sx(d.at[0]), sy(d.at[1]), sz(d.at[2]), M.tile));
        detail = false; label(GI.cables, sx(d.at[0] + d.size[0] / 2), sy(d.at[1]), sz(d.at[2] + d.size[2]) + 12, `${d.id} · ${d.name.split(',')[0]}`, 'labels', 1);
      }
      const mn = I.mains;
      GI.cables.add(plainBox(mn.size[0], mn.size[1], mn.size[2], sx(mn.at[0]), sy(mn.at[1]), sz(mn.at[2]), M.part));
      label(GI.cables, sx(mn.at[0] + mn.size[0] / 2), sy(mn.at[1] + mn.size[1]), sz(mn.at[2] + mn.size[2]) + 10, `MAINS · ${mn.name}`, 'labels', 2);
    }
    if (scope !== 'panel') for (const st of I.strips) {   // the strips: top under the roof deck, bottom on the floor deck
      if (!(scope === 'all' || st.unit === R.unit)) continue;
      if (R.strip && st.id === R.strip.id && scope !== 'all') continue;        // this panel draws its own
      GI.cables.add(plainBox(st.x1 - st.x0, st.w, 3, sx(st.x0), sy(st.y - st.w / 2), sz(st.z), M.part));
      if (st.id.endsWith('T')) label(GI.cables, sx((st.x0 + st.x1) / 2), sy(st.y), sz(st.z) - 8, `${st.id} · top strip · ${st.leds} LEDs`, 'labels', 5);
    }
    for (const c of I.cables) {
      if (!c.pts.length) continue;
      const aOn = isShown(c.a && c.a.ref), bOn = isShown(c.b && c.b.ref);
      let pts = c.pts, note = '';
      if (!aOn && !bOn) continue;
      const upTo = (arr, mm) => { const o = [arr[0]]; let d = 0; for (let i = 1; i < arr.length && d < mm; i++) { d += Math.hypot(arr[i][0] - arr[i - 1][0], arr[i][1] - arr[i - 1][1], arr[i][2] - arr[i - 1][2]); o.push(arr[i]); } return o; };
      if (!aOn && c.kind === 'psu') { pts = c.pts.slice(c.enter_real ?? c.enter); note = ` · from ${c.a.ref} (under the box)`; }
      else if (!aOn) { pts = upTo([...c.pts].reverse(), 160).reverse(); note = ` · from ${c.a ? c.a.ref : '—'}`; }
      else if (!bOn) { pts = upTo(c.pts, 160); note = ` · to ${c.b ? c.b.ref : '—'}`; }
      const cu = S.units.find(u => u.id === R.unit), here = q => scope === 'all' || (q[0] >= cu.x && q[0] <= cu.x + S.unit.l && q[2] >= cu.z - 40);
      for (const q of c.clips || []) {                       // a T-slot clip: a small printed block round the cable
        if (!here(q) || (scope === 'panel')) continue;
        GI.cables.add(plainBox(12, 10, 8, sx(q[0]) - 6, sy(q[1]) - 5, sz(q[2]) - 4, M.clip));
      }
      for (const q of c.sleeves || []) {                     // a printed bend sleeve at a held turn
        if (!here(q) || (scope === 'panel')) continue;
        const sv = new THREE.Mesh(new THREE.SphereGeometry(7, 10, 8), M.clip); sv.position.set(sx(q[0]), sy(q[1]), sz(q[2])); GI.cables.add(edged(sv));
      }
      const mat = c.kind === 'patch' ? own(new THREE.MeshBasicMaterial({ color: BLUE })) : c.kind === 'bus' ? M.cableBus
        : c.kind === 'psu' || c.kind === 'thru' || c.kind === 'mains' ? M.cablePower : M.cableStrip;
      const sp = pts.map(q => [sx(q[0]), sy(q[1]), sz(q[2])]);
      GI.cables.add(tube(sp, c.kind === 'patch' ? 2.2 : c.kind === 'mains' ? 4 : c.kind === 'bus' ? 2.6 : 3, mat));
      if (c.kind === 'bus') for (const p0 of [sp[0], sp[sp.length - 1]]) { const pl8 = new THREE.Mesh(new THREE.BoxGeometry(12, 20, 10), M.tile); pl8.position.set(...p0); GI.cables.add(edged(pl8)); }
      if (c.cover && aOn && bOn && I.mgmt === 'slot') GI.cables.add(tube(sp.slice(2, -2), 4.6, M.cover));
      if (c.kind === 'patch') {
        live.cables.push({ mat, src: c.src });
        for (const [p0, p1] of [[sp[0], sp[1]], [sp[sp.length - 1], sp[sp.length - 2]]]) if (aOn && p0 === sp[0] || bOn && p0 === sp[sp.length - 1]) GI.cables.add(tube([p0, [p0[0] + (p1[0] - p0[0]) * 0.8, p0[1] + (p1[1] - p0[1]) * 0.8, p0[2] + (p1[2] - p0[2]) * 0.8]], 4.2, M.power));
      }
      const mid = sp[Math.floor(sp.length / 2)], end = note ? (aOn ? sp[sp.length - 1] : sp[0]) : mid;
      detail = false;
      label(GI.cables, end[0], end[1], end[2], `${c.id} · ${c.kind === 'patch' ? `${c.a.ref.split(' ').slice(0, 2).join(' ').replace('.', ' ')} → ${c.b.ref.replace('.', ' ')}` : c.name.split(',')[0]}${note}`, 'label_wires', c.kind === 'patch' ? 4 : 3, c.kind === 'patch' ? 'live' : null);
      detail = true;
    }
  }
  labels.sort((a, b) => a.pri - b.pri);
  layout(); frustum();
  const fails = I ? I.summary.fail : 0;
  dockSum.innerHTML = `<b>${cur}</b> ${R.where} · ${R.stream.toLowerCase()} → ${R.sense.toLowerCase()} · ${R.acts.length} × ${R.family_name.toLowerCase()}` +
    (I ? ` · checks <b>${I.summary.ok}/${I.summary.total}</b>${fails ? ` · ${fails} fail` : ''}` : '');
  fill(); paintMap();
}
function tube(pts, r, mat) {
  const path = new THREE.CurvePath(); let prev = null;
  for (const q of pts) { const v = new THREE.Vector3(...q); if (prev && prev.distanceTo(v) > 0.01) path.add(new THREE.LineCurve3(prev, v)); prev = v; }
  if (!path.curves.length) return new THREE.Group();
  return new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(8, path.curves.length * 3), r, 6, false), mat);
}

/* the layers pulled apart along the depth; a wire that climbs to the face keeps its last point on the sheet */
/* the layers move apart in the Panel scope only: a container or the installation is shown assembled */
function spread() { return gui.state.scope === 'panel' ? Number(gui.state.explode) / 100 * 110 : 0; }
function layout() {
  if (!R) return;
  const e = spread(), W = R.panel.w, H = R.panel.h;
  for (const [k, g] of Object.entries(G)) g.position.y = k === 'wires' ? 0 : LAYERS[k] * e;
  G.frame.visible = !!gui.state.show_frame; G.wires.visible = GI.cables.visible = !!gui.state.show_wires;
  GI.inst.children.forEach(pg => { pg.children[3].visible = !!gui.state.show_wires; });
  for (const { ln, w, cur } of live.wires) {
    if (!cur) continue;
    const pts = w.pts.map(q => new THREE.Vector3(q[0] - W / 2, -q[2] + (q[2] === 0 ? LAYERS.sheet : LAYERS.wires) * e, q[1] - H / 2));
    ln.geometry.setFromPoints(pts); if (ln.material.isLineDashedMaterial) ln.computeLineDistances();
  }
  labels.forEach(l => { l.off = l.group === G.wires ? LAYERS.wires * e : 0; });
  labelsDirty = true;
}

const fitBox = new THREE.Box3(), fitC = new THREE.Vector3(), fitS = new THREE.Vector3();
function frustum() {
  if (!R) return;
  const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false);
  const e = spread(), asp = w / h, scope = gui.state.scope;
  let half = Math.max(R.panel.w, R.panel.h) * 1.0 + e * 1.1;
  controls.target.set(0, (LAYERS.frame * e + 60) / 2 - e / 2, 10);
  if (scope !== 'panel') {                                   // the container or the installation: fit what is drawn
    scene.updateMatrixWorld(true); fitBox.setFromObject(G.frame).expandByObject(G.sheet).expandByObject(GI.inst); fitBox.getCenter(fitC); fitBox.getSize(fitS);
    half = Math.max(fitS.x / asp * 0.62, fitS.z * 0.95, 300) + e * 0.6; controls.target.copy(fitC);
  }
  camera.left = -half * asp; camera.right = half * asp; camera.top = half; camera.bottom = -half; camera.updateProjectionMatrix();
  const key = gui.state.view + scope;
  if (key !== lastView) {
    lastView = key; camera.zoom = 1;
    const D = 6000, v = gui.state.view === 'front' ? [0, -D, 0] : gui.state.view === 'back' ? [0, D, 0] : [-D * 0.62, -D, D * 0.5];
    camera.position.set(controls.target.x + v[0], controls.target.y + v[1], controls.target.z + v[2]);
    camera.updateProjectionMatrix();
  }
  controls.update(); labelsDirty = true;
}
new ResizeObserver(frustum).observe(renderer.domElement);

/* ------------------------------------------------------------------------------------------ dock + windows */
const dock = el('div', 'dp-dock'), dockSum = el('div', 'sum'), dockWins = el('div', 'dp-dock2'), dockLay = el('div', 'lay');
const dockScope = el('div', 'lay');
dockScope.append(el('span', null, 'Show'));
/* the windows, grouped by what they are for. Each group is a labelled block on the second row */
const GROUPS = { play: 'Play', electric: 'Electrics', sheet: 'Sheet', plan: 'Plan', check: 'Check' };
const grp = Object.fromEntries(Object.entries(GROUPS).map(([k, name]) => { const g = el('div', 'grp'); g.dataset.g = k; g.append(el('span', null, name)); dockWins.append(g); return [k, g]; }));
const scopeBtns = [['panel', 'Panel', 'Close view of this panel (key Q)'], ['unit', 'Container', 'The full 800 mm container with both panels (key W)'], ['all', 'Installation', 'The 5 containers on their legs (key E)']]
  .map(([v, name, tip]) => { const b = btn(name, tip, () => gui.set('scope', v)); b.dataset.v = v; dockScope.append(b); return b; });
function paintScope() { scopeBtns.forEach(b => b.classList.toggle('on', b.dataset.v === gui.state.scope)); }
dock.append(dockScope, dockLay); stage.append(dock, dockWins);
const sumBar = el('div', 'dp-sumbar'); sumBar.append(dockSum); stage.append(sumBar);
const wm = new DPWindows({ stage, dock: dockWins, top: 80, store: 'dispanel.windows.v4' });
const win = {
  loop: wm.add({ id: 'loop', title: 'Loop · simulation', key: '1', dock: grp.play, tip: 'What this panel does in its 12 s loop: play, step, the values at this instant' }),
  sim: wm.add({ id: 'sim', title: 'Simulation · the 10 panels', key: 's', dock: grp.play, tip: 'The 10 panels playing together, the selected one in detail' }),
  flow: wm.add({ id: 'flow', title: 'Power + signal · how it works', key: '2', dock: grp.electric, tip: 'The path of the power and of the signal, with live values' }),
  wire: wm.add({ id: 'wire', title: 'Wiring · checks', key: '7', dock: grp.electric, tip: 'The checks of the installation and of this panel' }),
  route: wm.add({ id: 'route', title: 'Cabling · patch routes', key: '8', dock: grp.electric, tip: 'The 4 patch-cable routes side by side' }),
  face: wm.add({ id: 'face', title: 'Faceplate · cuts + engraving', key: 'l', dock: grp.sheet, tip: 'The faceplate tool: what is cut and engraved on this sheet' }),
  tab: wm.add({ id: 'tab', title: 'Tables', key: '4', dock: grp.sheet, tip: 'Power, channels, wires, frame, holes, parts, cables, the order list' }),
  brief: wm.add({ id: 'brief', title: 'Brief · build plan', key: '9', dock: grp.plan, tip: 'Decisions, budget, calendar, risks' }),
  fig: wm.add({ id: 'fig', title: 'Figures · calculated values', key: '3', dock: grp.plan, tip: 'Every calculated value with its meaning' }),
  warn: wm.add({ id: 'warn', title: 'Warnings', key: '5', dock: grp.check, tip: 'What to read before you cut or order' }),
  key: wm.add({ id: 'key', title: 'Key · what means what', key: '6', dock: grp.check, tip: 'Colours, IDs, words, mouse and keys' }),
};
/* named arrangements on the edges of the stage: left, right, top, bottom, and the view in the middle. A window not named
   closes. size: the width of a side edge or the height of the top or bottom edge, for the stage size at the click. */
const L = 'left', Rt = 'right', T = 'top', B = 'bottom';
const LAYOUTS = {
  Build: { tip: 'Loop on the left, power + signal on the right; figures, tables, warnings and key folded along the bottom', tab: 'power', f: () => ({
    loop: { dock: L, size: 320 }, flow: { dock: Rt, size: 350 }, fig: { dock: B, min: true }, tab: { dock: B, min: true }, warn: { dock: B, min: true }, key: { dock: B, min: true } }) },
  Power: { tip: 'Power + signal on the left, the loop on the right, the power table along the bottom', tab: 'power', f: (W, H) => ({
    flow: { dock: L, size: 380 }, loop: { dock: Rt, size: 330 }, tab: { dock: B, size: Math.max(200, H * 0.3) } }) },
  Sheet: { tip: 'The hole table on the left, the figures on the right, the warnings along the bottom: the laser work', tab: 'holes', f: (W, H) => ({
    tab: { dock: L, size: 400 }, fig: { dock: Rt, size: 340 }, warn: { dock: B, size: 120 } }) },
  Cabling: { tip: 'The 4 patch routes on the left, the installation in the middle, the cable table along the bottom', tab: 'cables', scope: 'all', f: (W, H) => ({
    route: { dock: L, size: 400 }, tab: { dock: B, size: Math.max(220, H * 0.32) } }) },
  Wiring: { tip: 'The wiring checks on the left, the cable table along the bottom, the installation in the middle', tab: 'cables', f: (W, H) => ({
    wire: { dock: L, size: 380 }, tab: { dock: B, size: Math.max(220, H * 0.32) } }) },
  Brief: { tip: 'The build plan on the left, the order list along the bottom, the installation in the middle', tab: 'order', scope: 'all', f: (W, H) => ({
    brief: { dock: L, size: 430 }, tab: { dock: B, size: Math.max(240, H * 0.36) } }) },
  Outputs: { tip: 'The whole installation from the front, every window closed: the 5 output types on their containers, 9 on each panel', scope: 'all', view: 'front', f: () => ({}) },
  Sim: { tip: 'The 10 panels playing along the bottom, the loop and the warnings on the right, this panel in the middle', tab: 'power', f: (W, H) => ({
    sim: { dock: B, size: Math.max(420, H * 0.55) }, loop: { dock: Rt, size: 340 }, warn: { dock: Rt } }) },
  Face: { tip: 'The faceplate tool over the whole view: what is cut through this sheet and what is engraved on it', f: () => ({ face: { max: true } }) },
  Clear: { tip: 'Close all the windows: the view alone', f: () => ({}) },
};
let tab = 'power';
function applyLayout(name) { const Ly = LAYOUTS[name]; if (Ly.tab) tab = Ly.tab; if (Ly.scope) gui.set('scope', Ly.scope); if (Ly.view) gui.set('view', Ly.view); wm.arrange(Ly.f(stage.clientWidth, stage.clientHeight)); if (R) tables(); }
dockLay.append(el('span', null, 'Layout'));
for (const [name, Ly] of Object.entries(LAYOUTS)) dockLay.append(btn(name, Ly.tip, () => applyLayout(name)));
dockLay.append(btn('Controls', 'Show or hide the control column (key C)', () => gui.togglePanel()));
if (!wm.hasSaved()) applyLayout('Build');

/* --- S Simulation: the 10 panels together (py/dispanel/sim.py), drawn by simwin.js */
win.sim.body.classList.add('flush');
const simView = createSim({ body: win.sim.body, onSelect: k => { if (gui.state.sim_sel !== k) { gui.set('sim_sel', k); gui.commit(); } } });
const allWarnings = () => (R ? R.warnings : []).concat(I && I.system ? I.system.warnings : []);

/* --- L Faceplate: the faceplate tool (web/faceplate, its own page) in a window. After every build this page posts the
   engine's answer to it; after every rebuild it posts back the face it made, and the 3D view draws that on this panel's
   sheet in place of the engine's own scored names. The engine stays the owner of the sheet, the screws, the tiles and the
   outputs; the faceplate tool owns the rest of the face and writes the laser file. */
win.face.body.classList.add('flush');
const faceFrame = el('iframe', 'dp-face'); faceFrame.title = 'Faceplate tool'; win.face.body.append(faceFrame);
let FACE = null, faceReady = false;
const loadFace = () => { if (!faceFrame.src && wm.isOpen('face')) faceFrame.src = 'faceplate/'; };
wm.onChange(loadFace); loadFace();
function postPanel() { if (faceReady && R && faceFrame.contentWindow) faceFrame.contentWindow.postMessage({ type: 'dp-panel', preview: R }, '*'); }
const faceFits = D => !!(FACE && D === R && FACE.sheet.w === D.panel.w && FACE.sheet.h === D.panel.h);
window.addEventListener('message', ev => {
  if (ev.source !== faceFrame.contentWindow) return;
  const d = ev.data || {};
  if (d.type === 'fp-ready') { faceReady = true; postPanel(); }
  if (d.type === 'fp-face' && d.face) {
    const first = !FACE || FACE.sheet.w !== d.face.sheet.w || FACE.sheet.h !== d.face.sheet.h;
    FACE = d.face;
    win.face.status.textContent = `${FACE.holes} holes · ${FACE.warnings} warning${FACE.warnings === 1 ? '' : 's'}`;
    win.face.status.classList.toggle('hot', FACE.warnings > 0);
    if (R) { if (first) draw(); else drawFace(); }
  }
});
/* the face on this panel's sheet: its cuts as edges, its scoring and fills as scored lines, a hair in front of the face */
function drawFace() {
  clear(G.face);
  if (!R || !faceFits(R)) return;
  const W = R.panel.w, H = R.panel.h, X = x => x - W / 2, Z = y => y - H / 2, cut = [], sc = [];
  const seg = (arr, p) => { for (let i = 0; i + 1 < p.length; i++) arr.push(X(p[i][0]), -0.06, Z(p[i][1]), X(p[i + 1][0]), -0.06, Z(p[i + 1][1])); };
  for (const p of FACE.cut) seg(cut, p);
  for (const p of FACE.score) seg(sc, p);
  for (const p of FACE.fill) seg(sc, p);
  if (cut.length) G.face.add(lines(cut, M.edge));
  if (sc.length) G.face.add(lines(sc, M.score));
}

/* --- 1 Loop: what the simulation does at this instant, and in the full loop */
win.loop.body.innerHTML = `
  <div class="dp-sec">What the loop shows</div>
  <p class="dp-p" id="l-rule"></p><p class="dp-p" id="l-formula"></p><p class="dp-p" id="l-passes"></p>
  <div class="dp-transport"><button id="l-play" title="Play or stop the loop (Space)"></button><button id="l-back" title="1 frame back (Left arrow)">− 1</button><button id="l-fwd" title="1 frame forward (Right arrow)">+ 1</button><span id="l-pos"></span></div>
  <div class="cg-ctl"><input type="range" id="l-scrub" min="0" max="119" step="1" title="Drag to select an instant of the loop"></div>
  <div class="dp-sec">At this instant</div><div id="l-rows"></div>
  <div class="dp-sec">Drive in the loop (0 to 1)</div><canvas id="l-pd" class="dp-plot"></canvas>
  <div class="dp-sec">5 V rail in the loop (A)</div><canvas id="l-pa" class="dp-plot"></canvas><p class="dp-p" id="l-plotnote"></p>
  <div class="dp-sec">Level of each output at this instant (%)</div><div id="l-grid"></div>`;
/* --- 2 Power + signal */
win.flow.body.innerHTML = `
  <div class="dp-sec">Power · from the supply to the outputs</div><div class="dp-chain" id="f-power"></div>
  <div class="dp-sec">Signal · from the reading to the outputs</div><div class="dp-chain" id="f-signal"></div>
  <div class="dp-sec">Not in the model</div><ul class="dp-list" id="f-missing"></ul>`;
/* --- 3 Figures, 4 Tables, 5 Warnings */
const figEl = el('div', 'dp-figs'); win.fig.body.append(figEl);
const tabsEl = el('div', 'dp-tabs'), tabNote = el('p', 'dp-p pad'), tableEl = el('div', 'dp-table');
win.tab.body.append(tabsEl, tabNote, tableEl); win.tab.body.classList.add('flush');
win.warn.body.append(el('p', 'dp-p', 'A warning does not stop the build. Read each line before you cut the sheet.'), gui.warnEl);
/* --- 7 Wiring: the checks of the installation and of this panel */
win.wire.body.innerHTML = `
  <p class="dp-p" id="w-sum"></p>
  <div class="dp-sec">Installation · 10 panels, 1 supply, every cable</div><div class="dp-checks" id="w-inst"></div>
  <div class="dp-sec">This panel · its wires</div><div class="dp-checks" id="w-panel"></div>
  <div class="dp-sec">How the cables go</div>
  <ol class="dp-list"><li><b>Power</b>: a 12 V supply under each box → up through a Ø16 deck hole → panel A DRIVE XT30 IN (16 AWG, 15 A).</li>
  <li>Panel A XT30 THRU → 1 cable along the floor deck → panel B XT30 IN. B's XT30 THRU is spare: the end of the chain.</li>
  <li><b>Strips</b>: each panel's DRIVE STRIP terminal feeds its own strip (A the top, B the bottom): 5 V, LED_D1 data, GND.</li>
  <li><b>Bus</b>: Cat5e from RJ45 THRU to the next RJ45 IN, CORE to CORE, U1-A → U1-B → U2-A … U5-B, terminated at both ends.</li>
  <li><b>Patch</b>: OUT1 of one panel → IN1 of the next, as the patch plan says. The cable has the live colour, brighter when its reading is high.</li></ol>
  <p class="dp-p">Spare = a jack with no cable. No cable is needed there. Tables → cables and jacks list each one.</p>`;
function checkRows(host, list) {
  host.innerHTML = '';
  for (const c of list) {
    const r = el('div', 'ck ' + (c.ok === true ? 'pass' : c.ok === false ? 'fail' : 'open'));
    r.append(el('b', null, c.ok === true ? 'pass' : c.ok === false ? 'FAIL' : 'open'), el('span', 'n', c.name), el('span', 'd', c.detail)); host.append(r);
  }
}
function fillWiring() {
  checkRows($('w-panel'), R.checks);
  if (!I) { $('w-sum').textContent = 'The installation did not answer.'; $('w-inst').innerHTML = ''; return; }
  const s = I.summary;
  $('w-sum').innerHTML = `<b>${s.ok} of ${s.total}</b> checks pass. ${s.fail} fail, ${s.open} open. ${I.cables.length} cables. Supply: ${s.peak_w} W peak, ${s.show_w} W in the show.`;
  checkRows($('w-inst'), I.checks);
  win.wire.status.textContent = s.fail ? `${s.fail} fail` : 'pass'; win.wire.status.classList.toggle('hot', s.fail > 0);
}

/* --- 8 Cabling: the 4 ways to run the patch cables, side by side. Click one to use it. */
win.route.body.innerHTML = `
  <p class="dp-p">A patch cable goes from OUT1 of one panel to IN1 of the next. Select how it reaches the jacks and where it runs.
  The sheet, the standoff, the cable lengths and the checks change with it. Move the jacks with 3 Tiles → IO tile position.</p>
  <div id="r-opts"></div>
  <div class="dp-sec">Cable management · how all the cables are held</div>
  <p class="dp-p">A cable has weight. Between 2 supports it sags. On a long free span it lies on the deck or on the floor.
  It bends in a curve: a turn is only as tight as the part that holds it.</p>
  <div id="r-hold"></div>
  <div class="dp-sec">This plan · the patch cables, as they hang</div><div id="r-list"></div>`;
function fillRouting() {
  const host = $('r-opts'); host.innerHTML = '';
  if (!I) return;
  for (const o of I.routing) {
    const card = el('div', 'dp-route' + (o.current ? ' on' : ''));
    const head = el('div', 'h'); head.append(el('b', null, o.name), el('span', null, o.current ? 'in use' : 'use this'));
    head.addEventListener('click', () => gui.set('patch_route', o.id));
    const dl = el('dl');
    for (const [k, v] of [['Sheet', o.sheet], ['Cable', o.runs], ['Visitor', o.visitor], ['Good', o.good], ['Bad', o.bad],
                          ['Figures', `${o.cables} cables · route ${o.total_m} m · buy ${o.buy_m} m · ${o.holes_delta > 0 ? '+' : ''}${o.holes_delta} cuts for each sheet`]])
      dl.append(el('dt', null, k), el('dd', null, v));
    card.append(head, dl);
    if (o.current && o.need && Number(gui.state.stand) < o.need)
      card.append(btn(`Set the standoff to ${o.need} mm`, 'The plugs need this room behind the sheet', () => gui.set('stand', o.need)));
    host.append(card);
  }
  const hold = $('r-hold'); hold.innerHTML = '';
  for (const o of I.holding) {
    const card = el('div', 'dp-route' + (o.current ? ' on' : ''));
    const head = el('div', 'h'); head.append(el('b', null, o.name), el('span', null, o.current ? 'in use' : 'use this'));
    head.addEventListener('click', () => gui.set('cable_mgmt', o.id));
    const dl = el('dl');
    for (const [k, v] of [['Held by', o.hold], ['Parts', o.parts], ['Good', o.good], ['Bad', o.bad],
                          ['Figures', `${o.length_m} m of cable · ${o.clips} clips · ${o.sleeves} sleeves · ${o.cover_m} m of cover · ${o.floor_m} m on the floor`]])
      dl.append(el('dt', null, k), el('dd', null, v));
    card.append(head, dl); hold.append(card);
  }
  const list = $('r-list'); list.innerHTML = '';
  const t = el('table'), hr = el('tr'); ['cable', 'from', 'to', 'route (mm)', 'buy (cm)'].forEach(h => hr.append(el('th', null, h))); t.append(hr);
  for (const c of I.cables.filter(c => c.kind === 'patch')) {
    const tr = el('tr'); [c.id, c.a ? c.a.ref : '—', c.b ? c.b.ref : '—', c.length, c.buy].forEach(v => tr.append(el('td', null, String(v)))); t.append(tr);
  }
  const wrap = el('div', 'dp-table'); wrap.append(t); list.append(wrap);
  win.route.status.textContent = [(I.routing.find(o => o.current) || {}).name, (I.holding.find(o => o.current) || {}).name].filter(Boolean).map(x => x.split(' · ')[0]).join(' · ');
}

/* --- 9 Brief: the decisions and the plan, from the engine's tables */
win.brief.body.innerHTML = `
  <div class="dp-sec">Decisions (PCB design brief, 2 Dec 2026)</div><dl class="dp-key ids" id="b-dec"></dl>
  <div class="dp-sec">Budget · each container, capped</div><div id="b-budget"></div>
  <div class="dp-sec">Calendar</div><div id="b-cal"></div>
  <div class="dp-sec">Open decisions and risks</div><div id="b-risk"></div>`;
function miniTable(host, T, cols) {
  host.innerHTML = '';
  const t = el('table'), hr = el('tr'); (cols || T.head.map((_, i) => i)).forEach(i => hr.append(el('th', null, T.head[i]))); t.append(hr);
  for (const r of T.rows) { const tr = el('tr'); (cols || r.map((_, i) => i)).forEach(i => tr.append(el('td', null, String(r[i])))); t.append(tr); }
  const wrap = el('div', 'dp-table'); wrap.append(t); host.append(wrap);
}
function fillBrief() {
  if (!I) return;
  const b = I.brief, dl = $('b-dec'); dl.innerHTML = '';
  for (const [k, v] of [['Tiles', b.tiles], ['Power', `${b.supply}. Each DRIVE bucks 12 V to 5 V (6 A). 12 V solenoids run from 12 V.`],
                        ['Bus', b.bus], ['Patch', `${b.cv}, tip-switch normalling.`], ['Peak', `${b.peak_w} W capped (${b.amps12} A at 12 V), ${b.show_w} W in the show.`],
                        ['Deadline', 'Prototype = production: rev A at full quantity 12–15 Dec 2026, express; a fallback kit from DigiKey.sg.']])
    dl.append(el('dt', null, k), el('dd', null, v));
  miniTable($('b-budget'), I.tables.budget, [0, 2, 4, 5, 6]);
  miniTable($('b-cal'), I.tables.calendar);
  miniTable($('b-risk'), I.tables.risks);
  win.brief.status.textContent = `${b.peak_w} W`;
}

/* --- 6 Key */
const swatch = (stroke, extra = '') => `<svg viewBox="0 0 40 6"><line x1="0" y1="3" x2="40" y2="3" stroke="${stroke}" stroke-width="2" ${extra}/></svg>`;
win.key.body.innerHTML = `
  <div class="dp-sec">Colours</div>
  <dl class="dp-key"><dt><i class="sw blue"></i></dt><dd><b>Blue</b> = on at this instant: an output that operates, a wire or a jack that carries a signal.</dd>
  <dt><i class="sw black"></i></dt><dd><b>Black</b> = a tile, a cut line, a power wire.</dd>
  <dt><i class="sw grey"></i></dt><dd><b>Grey</b> = the container frame: profiles, legs and corner brackets. The thin lines on a profile are its T-slots.</dd></dl>
  <div class="dp-sec">Wires</div>
  <dl class="dp-key"><dt>${swatch('#000')}</dt><dd><b>Power</b>: the 12 V in and the 5 V wires.</dd>
  <dt>${swatch('#00f')}</dt><dd><b>Ribbon</b>: the 26-pin ribbon between CORE and DRIVE (logic only).</dd>
  <dt>${swatch('#000', 'stroke-dasharray="5 3"')}</dt><dd><b>Control</b>: from the knobs and switches to the BR tile.</dd>
  <dt>${swatch('#000', 'stroke-opacity="0.35"')}</dt><dd><b>Drive</b>: to one output. It takes the live colour when the output is on.</dd>
  <dt>${swatch('#000', 'stroke-dasharray="10 3"')}</dt><dd><b>Tube</b>: scent from the reservoir to a tube in the sheet.</dd></dl>
  <div class="dp-sec">Cables between the panels (thick)</div>
  <dl class="dp-key"><dt>${swatch('#000', 'stroke-width="5"')}</dt><dd><b>12 V power</b>: the supply to panel A (XT30 IN), panel A (XT30 THRU) to panel B. Also mains.</dd>
  <dt>${swatch('#777', 'stroke-width="5"')}</dt><dd><b>Strip cables</b>: DRIVE STRIP to the top or bottom strip (5 V, DATA, GND).</dd>
  <dt>${swatch('#33f', 'stroke-width="4"')}</dt><dd><b>Bus</b>: Cat5e, RJ45 THRU to RJ45 IN, CORE to CORE. The black ends are the plugs.</dd>
  <dt>${swatch('#00f', 'stroke-width="4"')}</dt><dd><b>Patch</b>: OUT1 to IN1. The black end is the plug. Window 8 sets its route.</dd>
  <dt><i class="sw" style="background:#fff"></i></dt><dd><b>White block</b>: a T-slot cable clip. <b>White ball</b>: a printed bend sleeve at a turn. <b>Grey sleeve</b>: a slot cover strip.</dd></dl>
  <div class="dp-sec">Names (IDs)</div>
  <dl class="dp-key ids"><dt>P-U1</dt><dd>The panel of container U1.</dd><dt>T1…</dt><dd>A tile (circuit board): CORE (brain + patch) and DRIVE (power + actuators).</dd>
  <dt>A01…</dt><dd>An output on the front face.</dd><dt>H001…</dt><dd>A hole in the sheet.</dd><dt>W01…</dt><dd>A wire or a hose.</dd>
  <dt>BK1, BK2</dt><dd>The frame corner brackets.</dd><dt>U1-K1…</dt><dd>A corner bracket of the frame.</dd><dt>J1-1…</dt><dd>An M8 bolt through 2 adjacent posts.</dd><dt>ST1…</dt><dd>A stack-tie plate, U5 on U3.</dd><dt>C01…</dt><dd>A cable: C01–05 12 V supply to panel A, C06–10 A to B (XT30), C11–20 strips, C21–29 the RS-485 bus, C30… patch. M1–M5 mains.</dd><dt>PSU-U1</dt><dd>The 12 V supply of container U1, under its box.</dd><dt>S-U1T / B</dt><dd>The top / bottom strip of U1: fed by panel A / B.</dd><dt>MIST</dt><dd>The sealed reservoir of a scent panel: 1 atomiser for each of the 9 tubes, and the pump.</dd><dt>U1-F1…</dt><dd>A frame member: F floor deck, R roof deck, PL / PR left / right end post, L leg, B base plate.</dd><dt>A, B</dt><dd>The 2 panels of a container. A is on the front face, B is on the rear face.</dd><dt>IN, OUT</dt><dd>Data-in and data-out jacks on the IO tile.</dd></dl>
  <div class="dp-sec">Layers in the 3D view, front to rear</div>
  <ol class="dp-list"><li>Outputs, on the front face.</li><li>Sheet, with its holes and scored lines.</li><li>Tiles, on standoffs behind the sheet.</li><li>Wires, behind the tiles.</li><li>Frame, behind all.</li></ol>
  <div class="dp-sec">Words</div>
  <dl class="dp-key ids"><dt>Reading</dt><dd>The value a container measures, 0 to 1.</dd><dt>Drive</dt><dd>The reading after the knobs, 0 to 1. It moves the outputs.</dd>
  <dt>Loop</dt><dd>12 s of drive that repeats.</dd><dt>Rail</dt><dd>The 5 V supply of one panel.</dd><dt>12 V in</dt><dd>The supply cable of panel A; panel A passes 12 V on to panel B.</dd><dt>Buck</dt><dd>The DRIVE's 12 V to 5 V converter, 6 A.</dd>
  <dt>Peak</dt><dd>The worst instant.</dd><dt>Show</dt><dd>The mean in one loop.</dd></dl>
  <div class="dp-sec">Mouse and keys</div>
  <dl class="dp-key ids"><dt>Drag</dt><dd>Turn the view.</dd><dt>Wheel</dt><dd>Zoom.</dd><dt>Right drag</dt><dd>Move the view.</dd>
  <dt>1 to 9, S, L</dt><dd>Show or hide a window.</dd><dt>0</dt><dd>Hide all the windows. Press again to show them.</dd>
  <dt>Space</dt><dd>Play or stop the loop.</dd><dt>← →</dt><dd>1 frame back or forward.</dd><dt>F B D</dt><dd>Front, back and 3D view.</dd><dt>Q W E</dt><dd>Show the panel, the container, the installation.</dd>
  <dt>C</dt><dd>Show or hide the control column.</dd></dl>
  <div class="dp-sec">Windows</div>
  <dl class="dp-key ids"><dt>Second row</dt><dd>One button for each window, in 5 groups: Play, Electrics, Sheet, Plan, Check. A mark on the button says where the window is: ◧ left, ◨ right, ⬒ top, ⬓ bottom, ▢ maximized; underlined = minimized.</dd>
  <dt>Title bar</dt><dd>Drag to move a window. Drop it near an edge of the stage to dock it there. Drag a docked window away to float it. Double-click minimizes.</dd>
  <dt>▦</dt><dd>Floating, dock left, right, top or bottom, maximize, minimize, close.</dd><dt>▢</dt><dd>Maximize over the view. Press again to restore.</dd>
  <dt>—</dt><dd>Minimize: a docked window folds to its title bar; a floating one goes to the tray along the bottom. Click it to bring it back.</dd>
  <dt>×</dt><dd>Close. The button on the second row, or the key, opens it again.</dd>
  <dt>Edge</dt><dd>Drag the inner edge of a docked group to change its size. The drawing keeps the space in the middle.</dd>
  <dt>Corner</dt><dd>Drag the lower right corner of a floating window to change its size.</dd><dt>Layout</dt><dd>Build, Power, Sheet, Cabling, Wiring, Brief, Outputs, Sim, Face, Clear: arrangements on the edges for one kind of work. The page keeps what you change.</dd></dl>`;

const $ = id => document.getElementById(id);
let meter = [], chain = [], cells = [];

/* everything in the windows that changes when the engine answers */
function fill() {
  const s = R.sim;
  $('l-rule').textContent = s.notes.rule; $('l-formula').textContent = s.notes.formula; $('l-passes').textContent = s.notes.passes;
  $('l-plotnote').textContent = s.notes.plot; $('l-scrub').max = s.frames - 1;
  const rows = $('l-rows'); rows.innerHTML = ''; meter = [];
  for (const r of s.rows) {
    const row = el('div', 'dp-row'), bar = el('div', 'bar'), fillEl = el('i'), val = el('b');
    bar.append(fillEl); row.append(el('span', 'n', r.label), bar, val, el('span', 'd', r.note)); rows.append(row);
    meter.push({ r, fillEl, val });
  }
  chain = [];
  for (const part of ['power', 'signal']) {
    const host = $('f-' + part); host.innerHTML = '';
    R.flow[part].forEach((st, i) => {
      const d = el('div', 'step'), v = el('b', 'v', st.value || '');
      d.append(el('span', 'no', String(i + 1)), el('span', 'id', st.id), el('span', 'nm', st.name), v, el('span', 'd', st.note)); host.append(d);
      if (st.live) chain.push({ st, v });
    });
  }
  const miss = $('f-missing'); miss.innerHTML = ''; R.flow.missing.forEach(t => miss.append(el('li', null, t)));
  const grid = $('l-grid'); grid.innerHTML = ''; grid.style.gridTemplateColumns = `repeat(${s.cols}, 1fr)`; cells = [];
  R.acts.forEach(a => { const c = el('div', 'cell'), v = el('b'); c.append(el('span', null, a.id), v); grid.append(c); cells.push({ c, v }); });
  figEl.innerHTML = '';
  for (const [k, v, flag, note] of R.figures) { const d = el('div', 'fig'); d.append(el('span', 'n', k), el('b', flag || null, v), el('span', 'd', note)); figEl.append(d); }
  win.fig.status.textContent = R.figures.some(f => f[2] === 'warn') ? 'check' : '';
  const nw = allWarnings().length;
  win.warn.status.textContent = String(nw); win.warn.status.classList.toggle('hot', nw > 0);
  win.warn.btn.textContent = `5 Warnings (${nw})`;
  simView.update(I && I.system, I && I.geo);
  const sflags = I && I.system ? I.system.panels.reduce((a, p) => a + p.flags.length + (p.live ? 0 : 1), 0) : 0;
  win.sim.status.textContent = sflags ? `${sflags} fault${sflags > 1 ? 's' : ''}` : ''; win.sim.status.classList.toggle('hot', sflags > 0);
  tables(); fillWiring(); fillRouting(); fillBrief(); shown = -1;
}

/* everything that changes with the frame */
function plot(cv, series, top, marks) {
  const ctx = cv.getContext('2d'), dpr = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  const n = series.length, px = i => 6 + i * (w - 12) / (n - 1), py = v => h - 5 - v / top * (h - 10);
  const cs = getComputedStyle(document.documentElement), ink = cs.getPropertyValue('--cg-black').trim() || '#000', sig = cs.getPropertyValue('--cg-blue').trim() || '#00f';
  ctx.lineWidth = 0.5; ctx.strokeStyle = ink; ctx.setLineDash([3, 3]);
  for (const m of marks) { ctx.beginPath(); ctx.moveTo(6, py(m)); ctx.lineTo(w - 6, py(m)); ctx.stroke(); }
  ctx.setLineDash([]); ctx.lineWidth = 1; ctx.beginPath(); series.forEach((v, i) => i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v))); ctx.stroke();
  ctx.strokeStyle = sig; ctx.beginPath(); ctx.moveTo(px(frameNo), 2); ctx.lineTo(px(frameNo), h - 2); ctx.stroke();
}
function frame() {
  const s = R.sim, f = frameNo, row = s.acts[f];
  for (const { r, fillEl, val } of meter) {
    const v = s[r.key][f];
    fillEl.style.width = Math.min(100, v / r.max * 100).toFixed(0) + '%'; val.textContent = v.toFixed(2) + (r.unit ? ' ' + r.unit : '');
  }
  for (const { st, v } of chain) v.textContent = s[st.live][f].toFixed(2) + (st.unit ? ' ' + st.unit : '');
  cells.forEach(({ c, v }, i) => { const lv = row[i]; c.style.background = `color-mix(in srgb, var(--cg-blue) ${Math.round(lv)}%, transparent)`; c.classList.toggle('on', lv > 55); v.textContent = lv; });
  $('l-pos').textContent = `frame ${String(f + 1).padStart(3, '0')} of ${s.frames} · ${(f / s.fps).toFixed(1)} s`;
  $('l-scrub').value = f;
  plot($('l-pd'), s.drive, 1.05, [1]);
  plot($('l-pa'), s.amps, Math.max(s.peak, ...s.amps) * 1.12 || 1, [s.peak]);
}
function paintPlay() { const b = $('l-play'); b.textContent = gui.state.play ? 'Stop' : 'Play'; b.classList.toggle('on', !!gui.state.play); }

const cBlue = new THREE.Color(BLUE), cWhite = new THREE.Color(WHITE), cBlack = new THREE.Color(BLACK);
function apply(now) {
  const f = frameNo;
  for (const e of live.acts) {
    const v = e.sim.acts[f][e.i] / 100;
    e.m.color.copy(cWhite).lerp(cBlue, v);
    if (e.plunger) e.plunger.position.y = e.y0 - 4 * v;
    if (e.reed) e.reed.rotation.y = v * 0.22 * Math.sin(now * 0.045 + e.i);
  }
  for (const wv of live.wires) if (wv.drive) { const v = wv.sim.acts[f][wv.w.act] / 100; wv.mat.color.copy(cBlack).lerp(cBlue, v > 0 ? 1 : 0); wv.mat.opacity = 0.3 + 0.7 * v; }
  live.outs.forEach(o => o.m.color.copy(cWhite).lerp(cBlue, o.sim.own[f]));            // OUT carries the reading of its container
  live.status.forEach(o => o.m.color.copy(cWhite).lerp(cBlue, f % 10 < 5 ? 1 : 0.2));  // the status pixel blinks with the heartbeat
  live.ins.forEach(o => o.m.color.copy(cWhite).lerp(cBlue, o.patched ? 0.9 : 0));
  for (const c of live.cables) { const v = I && I.sims[c.src] ? I.sims[c.src].own[f] : 1; c.mat.color.lerpColors(cBlue, cWhite, 0.75 * (1 - v)); }
}
/* names: each one is shown only if its View toggle is on and no name with more priority is already there */
const pv = new THREE.Vector3();
function placeLabels() {
  const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight, placed = [];
  for (const l of labels) {
    let on = !!gui.state[l.set] && l.group.visible && !(l.detail && gui.state.scope === 'all');
    if (on) {
      pv.copy(l.v); pv.y += l.group.position.y + (l.off || 0); pv.project(camera);
      const x = (pv.x + 1) / 2 * w, y = (1 - pv.y) / 2 * h, rc = [x - l.w / 2 - 2, y - 8, x + l.w / 2 + 2, y + 8];
      if (rc[1] < 58 || placed.some(o => rc[0] < o[2] && o[0] < rc[2] && rc[1] < o[3] && o[1] < rc[3])) on = false;
      else { placed.push(rc); l.s.style.left = x.toFixed(1) + 'px'; l.s.style.top = y.toFixed(1) + 'px'; }
    }
    l.s.style.display = on ? '' : 'none';
  }
}
let t0 = performance.now(), shown = -1;
function tick(now) {
  if (R) {
    if (gui.state.play) frameNo = Math.floor((now - t0) / 1000 * R.sim.fps) % R.sim.frames;
    apply(now);
    if (frameNo !== shown) { shown = frameNo; frame(); }
    if (wm.isOpen('sim') && !win.sim.s.min) simView.frame(frameNo);
    renderer.render(scene, camera);
    if (labelsDirty) { labelsDirty = false; placeLabels(); }
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* the loop's own controls: play, one frame at a time, any instant */
function goto(f) {
  if (!R) return;
  if (gui.state.play) gui.set('play', false);
  frameNo = ((f % R.sim.frames) + R.sim.frames) % R.sim.frames; shown = -1;
}
function resume() { if (R) t0 = performance.now() - frameNo * 1000 / R.sim.fps; }
$('l-play').addEventListener('click', () => gui.set('play', !gui.state.play));
$('l-back').addEventListener('click', () => goto(frameNo - 1));
$('l-fwd').addEventListener('click', () => goto(frameNo + 1));
$('l-scrub').addEventListener('input', e => goto(Number(e.target.value)));
new ResizeObserver(() => { shown = -1; }).observe(win.loop.body);

/* ------------------------------------------------------------------------------------------ tables */
const TABS = [['power', 'power'], ['work', 'budget'], ['channels', 'channels'], ['wires', 'wires'], ['cables', 'cables'], ['cabling', 'cable parts'], ['jacks', 'connectors'],
  ['bom', 'tile BOM'], ['order', 'order list'], ['calendar', 'calendar'], ['risks', 'risks'], ['frame', 'frame'], ['holes', 'holes'], ['parts', 'parts']];
const tableOf = k => (R && R.tables[k]) || (I && I.tables[k]);
function tables() {
  tabsEl.innerHTML = '';
  for (const [k, name] of TABS) if (tableOf(k)) tabsEl.append(Object.assign(btn(name, tableOf(k).note, () => { tab = k; tables(); }), { className: k === tab ? 'on' : '' }));
  if (!tableOf(tab)) tab = 'power';
  const T = tableOf(tab), tb = el('table'), hr = el('tr');
  tabNote.textContent = `${T.note} ${T.rows.length} rows.`;
  T.head.forEach(hd => hr.append(el('th', null, hd))); tb.append(hr);
  for (const r of T.rows) { const tr = el('tr'); r.forEach(c => tr.append(el('td', null, String(c)))); tb.append(tr); }
  tableEl.innerHTML = ''; tableEl.append(tb);
}

/* ------------------------------------------------------------------------------------------ keys */
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
  const k = e.key.toLowerCase(), w = Object.values(win).find(x => x.key === k);
  if (w) wm.toggle(w.id);
  else if (k === '0') wm.hideAll();
  else if (k === ' ') gui.set('play', !gui.state.play);
  else if (k === 'arrowleft') goto(frameNo - 1);
  else if (k === 'arrowright') goto(frameNo + 1);
  else if (k === 'f') gui.set('view', 'front');
  else if (k === 'b') gui.set('view', 'back');
  else if (k === 'd') gui.set('view', 'iso');
  else if (k === 'c') gui.togglePanel();
  else if (k === 'q') gui.set('scope', 'panel');
  else if (k === 'w') gui.set('scope', 'unit');
  else if (k === 'e') gui.set('scope', 'all');
  else return;
  e.preventDefault();
});

/* ------------------------------------------------------------------------------------------ the engine */
let ask = null, lastQ = null;
function query() { const q = gui.toQuery(); DISPLAY.forEach(k => q.delete(k)); return q.toString(); }
async function rebuild() {
  const q = query();
  if (q === lastQ) { if (ask) ask.abort(); gui.error(''); gui.busy(false); return; }     // back to the panel that is drawn
  if (ask) ask.abort(); ask = new AbortController(); gui.busy(true);
  try {
    const [res, ri] = await Promise.all([fetch('/preview.json?' + q, { signal: ask.signal }), fetch('/installation.json?' + q, { signal: ask.signal })]);
    const j = await res.json(), ji = await ri.json();
    if (!res.ok) { gui.error('Not built: ' + j.errors.join(' · ') + ' The drawing shows the last good panel.'); return; }
    lastQ = q; R = j; I = ri.ok ? ji : null; window.DISPANEL_RESULT = j; window.DISPANEL_INSTALLATION = I; gui.error('');
    frameNo = Math.min(frameNo, R.sim.frames - 1); shown = -1;
    gui.warn(allWarnings()); draw(); postPanel();
    const nm = document.querySelector('.cg-foot input.name'); if (nm && /^P-U\d$|^panel$/.test(nm.value)) nm.value = R.id;
  } catch (e) { if (e.name !== 'AbortError') gui.error('The engine did not answer: ' + e.message); }
  finally { gui.busy(false); }
}
gui.on('change', key => {
  if (key === 'play') { paintPlay(); if (gui.state.play) resume(); }
  if (key === 'scope') { paintScope(); if (R) draw(); }
  if (key === 'unit' || key.startsWith('side_') || key.startsWith('data_') || key.startsWith('sense_') || key.startsWith('out_')) paintMap();
  else if (DISPLAY.has(key)) { layout(); frustum(); }
});
gui.on('commit', rebuild);
gui.fromQuery(location.search);
paintPlay(); paintScope(); paintMap();
gui.commit();
window.DISPANEL_WINDOWS = wm;
