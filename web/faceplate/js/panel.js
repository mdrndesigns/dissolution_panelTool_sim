/* panel.js — the link to the panel engine (py/dispanel, the page one level up).
   The engine owns where the sheet, the frame screws, the tiles and the outputs stand; this tool owns how the face looks.
   fromPanel(preview) makes a design from the engine's /preview.json answer (or a saved copy of it).
   mergePanel(design, preview) moves what the engine placed and keeps everything the designer added.
   tilesFromPreview(preview) registers the tiles' through-holes as the engine cuts them. Pure: runs under Node. */
import { TYPES, MOUNT_PRESETS, loadTiles, nextId } from './library.js';
import { defaults } from './settings.js';

const r2 = v => Math.round(v * 100) / 100;

/** The engine's tiles as a tile spec: each part with a hole, relative to its tile's centre. */
export function tilesFromPreview(R) {
  const types = {};
  for (const t of R.tiles || []) {
    if (types[t.key]) continue;
    types[t.key] = { code: t.code, name: t.name, parts: (t.parts || []).filter(p => p.hole).map(p => ({
      id: p.id.split('.').pop(), kind: p.kind, x: r2(p.x - t.x), y: r2(p.y - t.y), hole: p.hole, clear: p.clear, label: p.label })) };
  }
  if (Object.keys(types).length) loadTiles({ types });
  return types;
}

/** The frame screws the engine cut (holes of kind mount), each with the member it is on. */
export function screwsFromPanel(R) {
  const p = R.panel;
  return (R.holes || []).filter(h => h.kind === 'mount').map(h => ({
    x: h.x, y: h.y, d: h.d, side: /post/.test(h.of) ? (h.x < p.w / 2 ? 'left' : 'right') : (h.y < p.h / 2 ? 'bottom' : 'top') }));
}

/** The output mount of this panel's family: the screw pair at ±sx, the lead or tube hole, the body. */
export function mountFromPanel(R) {
  const o = R.output;
  if (o) return { preset: o.family in MOUNT_PRESETS ? o.family : 'custom', spacing: 2 * o.sx, screw_d: o.screw, centre_d: o.hole, body_w: o.body[0], body_h: o.body[1] };
  const fam = R.family in MOUNT_PRESETS ? R.family : 'led';
  return { preset: fam, ...MOUNT_PRESETS[fam] };
}

/** The settings the engine decides: sheet, frame, field, grid. Everything else stays as it is. */
export function settingsFromPanel(R, P) {
  const p = R.panel, st = R.state || {}, screws = screwsFromPanel(R), sides = new Set(screws.map(s => s.side));
  const prof = st.mount === 'inset' || !screws.length ? 'none' : st.frame === '3030' ? '3030' : '30120';
  const [fx0, fy0, fx1, fy1] = p.field || [p.margin, p.margin, p.w - p.margin, p.h - p.margin];
  return { ...P, sh_w: p.w, sh_h: p.h, sh_t: p.t, post: p.side,
    fr_prof: prof, fr_top: sides.has('top'), fr_bottom: sides.has('bottom'), fr_left: sides.has('left'), fr_right: sides.has('right'),
    fr_d: screws[0]?.d ?? P.fr_d, fr_line: screws.length ? Math.min(...screws.map(s => Math.min(s.x, s.y, p.w - s.x, p.h - s.y))) : P.fr_line,
    g_link: false, g_in_l: fx0, g_in_b: fy0, g_in_r: r2(p.w - fx1), g_in_t: r2(p.h - fy1),
    g_mode: 'pitch', g_px: p.grid, g_py: p.grid, g_ox: 0, g_oy: 0 };
}

const titleText = R => `${R.unit || ''}: ${(R.stream || '').toUpperCase()} > ${(R.sense || '').toUpperCase()}`;   // no middle dot: the house faces have none

export function fromPanel(R, P0 = defaults()) {
  tilesFromPreview(R);
  const P = settingsFromPanel(R, P0), p = R.panel, els = [];
  let n = 0;
  const id = () => 'E' + String(++n).padStart(2, '0');
  for (const t of R.tiles || []) els.push({ id: id(), type: 'tile', ...TYPES.tile.defaults, tile: t.key, size: t.size, x: t.x, y: t.y, from_panel: t.id });
  const m = mountFromPanel(R);
  for (const a of R.acts || []) els.push({ id: id(), type: 'mount', ...TYPES.mount.defaults, ...m, label: '', label_side: 'none', x: a.x, y: a.y, from_panel: a.id });
  els.push({ id: id(), type: 'text', ...TYPES.text.defaults, text: 'DISSOLUTION', size: 5, x: 40, y: p.h - 45, from_panel: 'TITLE' });
  if (R.unit) els.push({ id: id(), type: 'text', ...TYPES.text.defaults, text: titleText(R), size: 2.5, x: 40, y: p.h - 52, from_panel: 'UNIT' });
  return { P, elements: els, screws: screwsFromPanel(R), source: { tool: R.tool, version: R.version, id: R.id } };
}

/** Bring a design up to the engine's latest answer, in place. Returns what changed: { sheet, placed, text }. */
export function mergePanel(D, R) {
  tilesFromPreview(R);
  const before = JSON.stringify([D.P.sh_w, D.P.sh_h, D.P.sh_t, D.P.fr_prof]);
  D.P = settingsFromPanel(R, D.P);
  D.screws = screwsFromPanel(R);
  const seen = new Set(), m = mountFromPanel(R);
  let placed = 0, text = 0;
  const place = (key, mk, set) => {
    seen.add(key);
    const e = D.elements.find(x => x.from_panel === key);
    if (!e) { D.elements.push(mk({ id: nextId(D.elements), from_panel: key })); placed++; return; }
    const was = JSON.stringify(e); set(e); if (JSON.stringify(e) !== was) placed++;
  };
  for (const t of R.tiles || []) place(t.id, o => ({ ...o, type: 'tile', ...TYPES.tile.defaults, tile: t.key, size: t.size, x: t.x, y: t.y }),
                                        e => Object.assign(e, { tile: t.key, size: t.size, x: t.x, y: t.y }));
  for (const a of R.acts || []) place(a.id, o => ({ ...o, type: 'mount', ...TYPES.mount.defaults, ...m, label: '', label_side: 'none', x: a.x, y: a.y }),
                                       e => Object.assign(e, m, { x: a.x, y: a.y }));
  if (R.unit) { seen.add('UNIT'); const e = D.elements.find(x => x.from_panel === 'UNIT'); if (e && e.text !== titleText(R)) { e.text = titleText(R); text++; } }
  seen.add('TITLE');
  const n0 = D.elements.length;
  D.elements = D.elements.filter(e => !e.from_panel || seen.has(e.from_panel) || !/^(T\d+|A\d+)$/.test(e.from_panel));
  placed += n0 - D.elements.length;
  D.source = { tool: R.tool, version: R.version, id: R.id };
  return { sheet: JSON.stringify([D.P.sh_w, D.P.sh_h, D.P.sh_t, D.P.fr_prof]) !== before, placed, text };
}
