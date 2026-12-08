/* library.js — what can be mounted through the sheet and what can be engraved on it.
   Each type lists its parameters (the inspector is built from them) and makes its geometry in its own frame:
   centre 0, 0, x right, y up, before the element's turn is applied.
     cuts   closed polylines cut through the sheet (black)
     keeps  keep-outs engraving must clear: what stands on the face round each hole (nut, cap, plug, mount)
     body   the box the part takes on the face, for overlap checks
     ports  named points that get a label (one name each)
   Sizes marked NOMINAL are starting values: measure the part in hand and set them. */
import { circle, slot as slotPoly, rect } from './geom.js';

/* ---------------------------------------------------------------------------------------- tiles
   The engine's tiles (catalog.TILES, tileset brief: CORE + DRIVE, 8 Dec 2026) as a fallback. The page replaces them with
   what the engine cuts (panel.js tilesFromPreview) or with a tiles.json (File › Tile spec). */
export const TILES = {
  core: { code: 'CORE', name: 'Brain + patch', parts: [
    ...[1, 2, 3, 4, 5].map((i, k) => ({ id: 'IN' + i, kind: 'jack', x: -32 + 16 * k, y: 36, hole: 6.4, clear: 5, label: 'IN' + i })),
    ...[1, 2, 3, 4, 5].map((i, k) => ({ id: 'OUT' + i, kind: 'jack', x: -32 + 16 * k, y: 20, hole: 6.4, clear: 5, label: 'OUT' + i })) ] },
  drive: { code: 'DRIVE', name: 'Power + actuators', parts: [
    ...['LEVEL', 'RATE', 'MIX'].map((n, k) => ({ id: n, kind: 'knob', x: -28 + 28 * k, y: 22, hole: 7.5, clear: 8, label: n })),
    ...['ACT', 'MODE'].map((n, k) => ({ id: n, kind: 'switch', x: -16 + 32 * k, y: -14, hole: 6.2, clear: 6, label: n })) ] },
};
export const tileOptions = () => Object.entries(TILES).map(([k, t]) => [k, `${t.code} · ${t.name}`]);
export function loadTiles(spec) {
  for (const [key, t] of Object.entries(spec.types || {})) {
    TILES[key] = { code: t.code, name: t.name, outline: t.outline, parts: (t.parts || []).filter(p => p.hole).map(p => ({
      id: p.id, kind: p.kind.startsWith('jack') ? 'jack' : p.kind === 'toggle' ? 'switch' : p.kind, x: p.x, y: p.y, hole: p.hole,
      clear: p.clear ?? (p.kind === 'knob' ? 8 : p.kind === 'switch' || p.kind === 'toggle' ? 4.5 : 5), label: p.label })) };
  }
  if (TYPES.tile) TYPES.tile.params.tile.options = tileOptions();
  return Object.keys(TILES);
}

/* ---------------------------------------------------------------------------------------- params
   key: [label, kind, ...]. kind: n (number: min, max, step) | s (choice: options) | t (text) | b (toggle) */
const N = (label, min, max, step) => ({ label, kind: 'n', min, max, step });
const S = (label, options) => ({ label, kind: 's', options });
const T = (label) => ({ label, kind: 't' });
const B = (label) => ({ label, kind: 'b' });
const SIDES = [['above', 'Above'], ['below', 'Below'], ['left', 'Left'], ['right', 'Right'], ['none', 'None']];
const ROT = [['0', '0°'], ['90', '90°'], ['180', '180°'], ['270', '270°']];
const ANCH = [['tl', 'top left'], ['tc', 'top centre'], ['tr', 'top right'], ['ml', 'middle left'], ['mc', 'middle'], ['mr', 'middle right'], ['bl', 'base left'], ['bc', 'base centre'], ['br', 'base right']];
const ENDS = [['none', 'None'], ['arrow', 'Arrow'], ['chevron', 'Chevron'], ['dot', 'Dot'], ['tick', 'Tick'], ['bar', 'Bar']];

export const COMMON = {
  x: N('x (from the left edge)', -50, 1000, 0.5), y: N('y (from the bottom edge)', -50, 1000, 0.5), rot: S('Turn', ROT),
  rep_nx: N('Repeat across', 1, 16, 1), rep_ny: N('Repeat down', 1, 16, 1), rep_dx: N('Repeat pitch across', 2, 400, 0.5), rep_dy: N('Repeat pitch down', 2, 400, 0.5),
  label: T('Name'), label_side: S('Name side', SIDES),
};

/* pattern presets: a starting point each; every value stays editable. Box size, place and seed are kept
   unless the preset names a seed. */
const MARK_KINDS = ['dots', 'tittles', 'crosses', 'squares', 'rings', 'dashes'];
const ORDERED = ['ladder', 'rainbow', 'dyson', 'g2', 'chords', 'loop', 'random'];   // diagrams whose size is set by an order
const FY = { kind: 'feynman', amp: 1.1, wl: 2.6, size: 0.9, spacing: 6, arrows: true, boson: 'as', jitter: 0, vary: 0 };
export const PATTERN_PRESETS = {
  dotfield: ['Marks · dot field', { kind: 'dots', spacing: 5, size: 0.6 }],
  dissolve: ['Marks · dots dissolving to the right', { kind: 'dots', spacing: 4, size: 0.8, stagger: true, jitter: 0.25, vary: 0.3, fade: 1, fade_dir: 'lr' }],
  hextittles: ['Marks · hex tittles (Isles)', { kind: 'tittles', spacing: 6, size: 0.9, stagger: true }],
  scatter: ['Marks · scattered crosses', { kind: 'crosses', spacing: 7, size: 1.2, angle: 0, jitter: 0.6, vary: 0.4, drop: 0.25 }],
  rain: ['Marks · rain', { kind: 'dashes', spacing: 4, size: 1.6, angle: 70, stagger: true, jitter: 0.35, vary: 0.6, drop: 0.2 }],
  confetti: ['Marks · confetti squares', { kind: 'squares', spacing: 6, size: 1.4, angle: 0, jitter: 0.9, vary: 0.5, drop: 0.35 }],
  bubbles: ['Marks · bubbles rising', { kind: 'rings', spacing: 5, size: 1.4, stagger: true, jitter: 0.5, vary: 0.7, fade: 0.9, fade_dir: 'bt' }],
  hatch: ['Lines · fine hatch', { kind: 'hatch', spacing: 2, angle: 45 }],
  loosehatch: ['Lines · loose hand hatch', { kind: 'hatch', spacing: 3, angle: 30, jitter: 0.6, drop: 0.15, piece: 6 }],
  crosshatch: ['Lines · crosshatch, coming apart', { kind: 'crosshatch', spacing: 4, angle: 45, fade: 0.9, fade_dir: 'out', piece: 3 }],
  maze: ['Lines · truchet maze', { kind: 'truchet', spacing: 6 }],
  flow: ['Lines · flow field', { kind: 'flow', spacing: 4, amp: 4, cycles: 2, angle: 0, jitter: 0.8, vary: 0.4 }],
  square: ['Waves · square wave build-up (Gibbs)', { kind: 'harmonics', wave: 'square', layout: 'sums', terms: 8, cycles: 2, amp: 3 }],
  squareover: ['Waves · square, sums overlaid', { kind: 'harmonics', wave: 'square', layout: 'overlay', terms: 12, cycles: 1.5, amp: 18 }],
  saw: ['Waves · sawtooth build-up', { kind: 'harmonics', wave: 'saw', layout: 'sums', terms: 8, cycles: 2, amp: 3 }],
  triangle: ['Waves · triangle build-up', { kind: 'harmonics', wave: 'triangle', layout: 'sums', terms: 6, cycles: 2, amp: 3 }],
  overtones: ['Waves · sine overtones', { kind: 'harmonics', wave: 'sine', layout: 'terms', terms: 8, cycles: 1, amp: 3 }],
  modes: ['Waves · string modes', { kind: 'harmonics', wave: 'sine', layout: 'modes', terms: 6, amp: 3 }],
  spectrum: ['Waves · square-wave spectrum', { kind: 'harmonics', wave: 'square', layout: 'spectrum', terms: 12, size: 1.2 }],
  sawspectrum: ['Waves · sawtooth spectrum', { kind: 'harmonics', wave: 'saw', layout: 'spectrum', terms: 16, size: 1.2 }],
  decohere: ['Waves · square wave decohering', { kind: 'harmonics', wave: 'square', layout: 'sums', terms: 10, cycles: 2, amp: 3, jitter: 0.5, vary: 0.3 }],
  sines: ['Waves · drifting sine rows', { kind: 'waves', terms: 12, cycles: 3, amp: 1.5, jitter: 0.6, vary: 0.5 }],
  lissajous: ['Waves · Lissajous 3 : 4', { kind: 'lissajous', cycles: 3, terms: 4, angle: 30 }],
  contours: ['Radial · wobbling contours', { kind: 'contours', terms: 10, jitter: 0.5, vary: 0.4 }],
  rays: ['Radial · rays', { kind: 'rays', terms: 12, size: 2, jitter: 0.3, vary: 0.5 }],
  spiral: ['Radial · spiral', { kind: 'spiral', spacing: 3, cycles: 9, jitter: 0 }],
  moller: ['Feynman · Møller scattering', { ...FY, diagram: 'moller', arrange: 'single' }],
  bhabha: ['Feynman · Bhabha annihilation', { ...FY, diagram: 'bhabha', arrange: 'single' }],
  compton: ['Feynman · Compton scattering', { ...FY, diagram: 'compton', arrange: 'single' }],
  penguin: ['Feynman · penguin', { ...FY, diagram: 'penguin', arrange: 'single' }],
  higgs: ['Feynman · gluon fusion → Higgs', { ...FY, diagram: 'ggh', arrange: 'single' }],
  catalogue: ['Feynman · the catalogue, a matrix', { ...FY, diagram: 'mix', arrange: 'matrix', count: 13, terms: 2 }],
  g2: ['Feynman · Tufte g-2 matrix (32)', { ...FY, diagram: 'g2', arrange: 'matrix', terms: 2, count: 32, size: 0.7, spacing: 5 }],
  g2big: ['Feynman · Tufte g-2, 3 photons (105)', { ...FY, diagram: 'g2', arrange: 'matrix', terms: 3, count: 105, amp: 0.7, wl: 1.6, size: 0.5, spacing: 3, arrows: false }],
  chords: ['Feynman · Tufte all photon chords (15)', { ...FY, diagram: 'chords', arrange: 'matrix', terms: 3, count: 15 }],
  loops: ['Feynman · Tufte six-photon loops (24)', { ...FY, diagram: 'loop', arrange: 'matrix', terms: 6, count: 24, amp: 0.6, wl: 1.4, size: 0.5, spacing: 4, arrows: false }],
  lbl: ['Feynman · light-by-light, every order (6)', { ...FY, diagram: 'loop', arrange: 'matrix', terms: 4, count: 6, spacing: 8 }],
  ladder: ['Feynman · ladder series', { ...FY, diagram: 'ladder', arrange: 'series', terms: 4 }],
  rainbow: ['Feynman · rainbow series', { ...FY, diagram: 'rainbow', arrange: 'series', terms: 4 }],
  dyson: ['Feynman · Dyson bubble chain', { ...FY, diagram: 'dyson', arrange: 'single', terms: 3 }],
  garden: ['Feynman · sculpture garden', { ...FY, diagram: 'mix', arrange: 'field', count: 12, jitter: 0.35, vary: 0.4, spacing: 8 }],
  randomqed: ['Feynman · random QED field', { ...FY, diagram: 'random', arrange: 'field', terms: 4, count: 9, jitter: 0.2, vary: 0.3 }],
  gluons: ['Feynman · the catalogue as gluons', { ...FY, diagram: 'mix', arrange: 'matrix', count: 13, boson: 'g' }],
  dissolving: ['Feynman · g-2 matrix dissolving', { ...FY, diagram: 'g2', arrange: 'matrix', terms: 2, count: 32, size: 0.7, spacing: 5, fade: 1, fade_dir: 'lr', piece: 2 }],
};
const PATTERN_PRESET_OPTIONS = [['custom', '— custom (edited) —'], ...Object.entries(PATTERN_PRESETS).map(([k, [label]]) => [k, label])];

/* family presets for the output mounts: the screw pair and the lead / hose hole of each output (NOMINAL) */
export const MOUNT_PRESETS = {
  led: { spacing: 18, screw_d: 2.2, centre_d: 4.0, body_w: 24, body_h: 8, label: 'LIGHT' },
  motor: { spacing: 18, screw_d: 2.2, centre_d: 2.5, body_w: 24, body_h: 12, label: 'MOTOR' },
  air: { spacing: 20, screw_d: 2.2, centre_d: 5.0, body_w: 26, body_h: 12, label: 'AIR' },
  sol: { spacing: 20, screw_d: 2.2, centre_d: 2.5, body_w: 26, body_h: 16, label: 'SOLENOID' },
  spk: { spacing: 32, screw_d: 2.2, centre_d: 2.5, body_w: 38, body_h: 30, label: 'SOUND' },
};

export const TYPES = {
  /* ---------------- cut: mounting */
  tile: { group: 'cut', name: 'Circuit tile', params: {
      tile: S('Tile', tileOptions()),
      size: N('Tile size', 40, 150, 1), inset: N('Fixing hole inset', 2, 15, 0.5), fix_d: N('Fixing hole Ø', 2, 5, 0.1),
      through: B('Holes for its jacks, knobs, switches'), part_labels: B('Name its jacks, knobs, switches'),
      window: S('Window onto the board', [['none', 'None'], ['rect', 'Rectangle']]), win_w: N('Window width', 5, 140, 0.5), win_h: N('Window height', 5, 140, 0.5),
      win_x: N('Window offset x', -70, 70, 0.5), win_y: N('Window offset y', -70, 70, 0.5),
      outline: S('Mark its outline', [['none', 'None'], ['corners', 'Corners'], ['box', 'Box']]) },
    defaults: { tile: 'core', size: 96, inset: 4, fix_d: 3.2, through: true, part_labels: true, window: 'none', win_w: 40, win_h: 30, win_x: 0, win_y: 0, outline: 'corners', label: '', label_side: 'none' } },
  jack: { group: 'cut', name: 'Jack 3.5 mm', params: { d: N('Hole Ø', 4, 10, 0.1), clear: N('Plug clearance radius', 3, 10, 0.5) },
    defaults: { d: 6.2, clear: 5, label: 'IN', label_side: 'above' } },
  pot: { group: 'cut', name: 'Knob (pot / encoder)', params: { d: N('Hole Ø', 5, 12, 0.1), cap: N('Knob cap Ø', 6, 40, 0.5),
      tab: B('Anti-turn tab hole'), tab_r: N('Tab distance', 4, 12, 0.1), tab_w: N('Tab width', 0.8, 4, 0.1), tab_h: N('Tab height', 0.8, 4, 0.1),
      scale: S('Scale marks', [['none', 'None'], ['ticks', 'Ticks'], ['dots', 'Dots'], ['arc', 'Arc']]), scale_n: N('Marks', 2, 21, 1), scale_sweep: N('Sweep', 90, 330, 5) },
    defaults: { d: 7.2, cap: 14, tab: false, tab_r: 7.0, tab_w: 2.2, tab_h: 1.4, scale: 'ticks', scale_n: 11, scale_sweep: 270, label: 'LEVEL', label_side: 'above' } },
  toggle: { group: 'cut', name: 'Toggle switch', params: { d: N('Hole Ø', 4, 14, 0.1), clear: N('Nut clearance radius', 3, 10, 0.5) },
    defaults: { d: 6.2, clear: 4.5, label: 'SW', label_side: 'below' } },
  button: { group: 'cut', name: 'Push button', params: { d: N('Hole Ø', 3, 30, 0.1), clear: N('Bezel clearance radius', 1.5, 20, 0.5) },
    defaults: { d: 12, clear: 7.5, label: 'PUSH', label_side: 'below' } },
  led: { group: 'cut', name: 'Indicator LED', params: { d: N('Hole Ø', 1.5, 10, 0.1), clear: N('Bezel clearance radius', 1, 8, 0.5) },
    defaults: { d: 3.1, clear: 2.5, label: '', label_side: 'none' } },
  speaker: { group: 'cut', name: 'Speaker grille', params: { D: N('Grille Ø', 8, 120, 0.5), hole: N('Hole Ø', 0.8, 6, 0.1), pitch: N('Hole pitch', 1.5, 10, 0.1),
      pattern: S('Pattern', [['hex', 'Hex'], ['rings', 'Rings'], ['slots', 'Slots']]), screws: S('Screws', [['0', 'None'], ['2', '2'], ['4', '4']]),
      screw_r: N('Screw circle radius', 5, 80, 0.5), screw_d: N('Screw hole Ø', 1.5, 5, 0.1) },
    defaults: { D: 28, hole: 1.8, pitch: 3.2, pattern: 'hex', screws: '2', screw_r: 19, screw_d: 2.2, label: 'SOUND', label_side: 'below' } },
  mount: { group: 'cut', name: 'Output mount (screw pair)', params: { preset: S('Output', [['led', 'Light'], ['motor', 'Motor'], ['air', 'Air'], ['sol', 'Solenoid'], ['spk', 'Sound'], ['custom', 'Custom']]),
      spacing: N('Screw spacing', 4, 80, 0.5), screw_d: N('Screw hole Ø', 1.5, 5, 0.1), centre_d: N('Lead / hose hole Ø (0 = none)', 0, 12, 0.1),
      body_w: N('Mount body width', 4, 80, 0.5), body_h: N('Mount body height', 4, 80, 0.5) },
    defaults: { preset: 'led', ...MOUNT_PRESETS.led, label: '', label_side: 'none' } },
  hole: { group: 'cut', name: 'Hole', params: { d: N('Hole Ø', 0.5, 60, 0.1), clear: N('Clearance radius (0 = hole)', 0, 30, 0.5) },
    defaults: { d: 3.2, clear: 0, label: '', label_side: 'none' } },
  slot: { group: 'cut', name: 'Slot', params: { len: N('Length', 2, 300, 0.5), w: N('Width', 0.5, 40, 0.1) },
    defaults: { len: 20, w: 4, label: '', label_side: 'none' } },
  window: { group: 'cut', name: 'Window (rectangle)', params: { w: N('Width', 2, 400, 0.5), h: N('Height', 2, 400, 0.5), r: N('Corner radius', 0, 30, 0.5) },
    defaults: { w: 40, h: 20, r: 0, label: '', label_side: 'none' } },

  /* ---------------- engrave */
  text: { group: 'engrave', name: 'Text', params: { text: T('Text (\\n for a new line)'), font: S('Font', []), mode: S('Engrave as', [['line', 'Scored line'], ['outline', 'Scored outline'], ['fill', 'Filled']]),
      size: N('Cap height', 1, 120, 0.1), tracking: N('Tracking', -5, 30, 0.1), leading: N('Line pitch (0 = auto)', 0, 200, 0.1),
      align: S('Align', [['left', 'Left'], ['centre', 'Centre'], ['right', 'Right']]), anchor: S('Anchor', ANCH), case: S('Case', [['as', 'As typed'], ['upper', 'UPPER'], ['lower', 'lower']]),
      wrap: N('Wrap width (0 = none)', 0, 400, 1), slant: N('Slant', -30, 30, 1), weight: N('Passes (single line)', 1, 3, 1) },
    defaults: { text: 'DISSOLUTION', font: 'primary', mode: 'line', size: 6, tracking: 0, leading: 0, align: 'left', anchor: 'bl', case: 'as', wrap: 0, slant: 0, weight: 1 } },
  logo: { group: 'engrave', name: 'Logo', params: { src: S('Logo', []), w: N('Width', 1, 400, 0.1),
      mode: S('Engrave as', [['fill', 'Filled'], ['outline', 'Outline']]), mirror: B('Mirror') },
    defaults: { src: '', w: 20, mode: 'fill', mirror: false } },
  route: { group: 'engrave', name: 'Signal line', params: { x2: N('End x', -50, 1000, 0.5), y2: N('End y', -50, 1000, 0.5),
      from: T('From element (id)'), to: T('To element (id)'), path: S('Route', [['straight', 'Straight'], ['hv', 'Across, then up'], ['vh', 'Up, then across'], ['hvh', 'Across, up, across'], ['d45', '45° corner']]),
      style: S('Line', [['plain', 'Plain'], ['dash', 'Dashed'], ['zigzag', 'Zigzag'], ['wave', 'Wave'], ['double', 'Double']]), amp: N('Zigzag / wave height', 0.5, 10, 0.1), wl: N('Zigzag / wave length', 1, 40, 0.5),
      dash: N('Dash', 0.5, 20, 0.5), gap: N('Gap', 0.5, 20, 0.5), start: S('Start', ENDS), end: S('End', ENDS), head: N('End size', 1, 10, 0.1),
      chev: N('Chevrons every (0 = none)', 0, 100, 1), inset: N('Stop short of each end', 0, 30, 0.5) },
    defaults: { x2: 100, y2: 100, from: '', to: '', path: 'hv', style: 'plain', amp: 1.5, wl: 4, dash: 3, gap: 2, start: 'none', end: 'chevron', head: 2.2, chev: 0, inset: 0 } },
  shape: { group: 'engrave', name: 'Shape', params: { shape: S('Shape', [['rect', 'Rectangle'], ['circle', 'Circle'], ['corners', 'Corner marks'], ['cross', 'Cross'], ['polygon', 'Polygon']]),
      w: N('Width / Ø', 1, 400, 0.5), h: N('Height', 1, 400, 0.5), n: N('Copies inward', 1, 20, 1), step: N('Copy step', 0.3, 20, 0.1),
      sides: N('Polygon sides', 3, 12, 1), corner: N('Corner mark length', 1, 60, 0.5) },
    defaults: { shape: 'rect', w: 60, h: 40, n: 1, step: 2, sides: 6, corner: 8 } },
  pattern: { group: 'engrave', name: 'Pattern', params: {
      preset: S('Preset', PATTERN_PRESET_OPTIONS),
      kind: S('Pattern', [['dots', 'Marks · dots'], ['tittles', 'Marks · tittles (Isles)'], ['crosses', 'Marks · crosses'], ['squares', 'Marks · squares'], ['rings', 'Marks · rings'], ['dashes', 'Marks · dashes'],
        ['hatch', 'Lines · hatch'], ['crosshatch', 'Lines · crosshatch'], ['truchet', 'Lines · truchet maze'], ['flow', 'Lines · flow field'], ['stems', 'Lines · stems (Isles)'],
        ['waves', 'Waves · sine rows'], ['harmonics', 'Waves · Fourier harmonics'], ['lissajous', 'Waves · Lissajous'],
        ['contours', 'Radial · contours'], ['rays', 'Radial · rays'], ['spiral', 'Radial · spiral'],
        ['feynman', 'Feynman diagrams (Tufte)']]),
      w: N('Width', 2, 400, 0.5), h: N('Height', 2, 400, 0.5),
      wave: { ...S('Wave', [['square', 'Square'], ['sine', 'Sine'], ['saw', 'Sawtooth'], ['triangle', 'Triangle']]), for: ['harmonics'] },
      layout: { ...S('Show', [['sums', 'Build-up: partial sums, one per row'], ['terms', 'Each harmonic on its own row'], ['overlay', 'Partial sums overlaid (Gibbs)'], ['spectrum', 'Spectrum (stem plot)'], ['modes', 'Standing-wave modes']]), for: ['harmonics'] },
      diagram: { ...S('Diagram', [['moller', 'Møller: e⁻e⁻ scattering'], ['bhabha', 'Bhabha: e⁺e⁻ annihilation'], ['compton', 'Compton scattering'], ['pair', 'Pair annihilation → γγ'], ['brems', 'Bremsstrahlung (field ×)'],
        ['self', 'Self-energy'], ['vacpol', 'Vacuum polarisation'], ['vertex', 'Vertex correction'], ['box', 'Box'], ['penguin', 'Penguin (b → s)'], ['ggh', 'Gluon fusion → Higgs'], ['threejet', 'Three jets: qq̄g'], ['muon', 'Muon decay (W)'],
        ['ladder', 'Ladder (order = rungs)'], ['rainbow', 'Rainbow (order = arcs)'], ['dyson', 'Dyson bubble chain'],
        ['g2', 'Tufte g-2: lepton line, photon arcs, field'], ['chords', 'Tufte: all photon chords'], ['loop', 'Tufte: n-photon loop'], ['random', 'Random QED (vertex rule kept)'], ['mix', 'Mix of the catalogue']]), for: ['feynman'] },
      arrange: { ...S('Arrange', [['single', 'One'], ['matrix', 'Matrix'], ['series', 'Series +'], ['field', 'Field']]), for: ['feynman'] },
      boson: { ...S('Bosons drawn as', [['as', 'As in the diagram'], ['p', 'Photon (wave)'], ['g', 'Gluon (coil)'], ['w', 'W / Z (zigzag)'], ['h', 'Higgs (dashed)'], ['s', 'Ghost (dotted)'], ['G', 'Graviton (double)']]), for: ['feynman'] },
      spacing: { ...N('Spacing', 0.5, 50, 0.1), for: [...MARK_KINDS, 'hatch', 'crosshatch', 'truchet', 'flow', 'stems', 'spiral', 'feynman'] },
      size: { ...N('Mark size', 0, 20, 0.1), for: [...MARK_KINDS, 'stems', 'rays', 'feynman', 'harmonics'], vis: v => v('kind') !== 'harmonics' || v('layout') === 'spectrum' },
      angle: { ...N('Angle', -90, 90, 1), for: [...MARK_KINDS, 'hatch', 'crosshatch', 'flow', 'rays', 'spiral', 'lissajous'] },
      stagger: { ...B('Staggered rows (hex)'), for: MARK_KINDS },
      amp: { ...N('Height of wave', 0.2, 40, 0.1), for: ['waves', 'harmonics', 'flow', 'feynman'] },
      wl: { ...N('Photon wavelength', 0.6, 20, 0.1), for: ['feynman'] },
      cycles: { ...N('Cycles', 0.5, 40, 0.5), for: ['waves', 'harmonics', 'lissajous', 'flow', 'stems', 'spiral'] },
      terms: { ...N('Rows', 1, 64, 1), for: ['waves', 'harmonics', 'lissajous', 'contours', 'rays', 'stems', 'feynman'], vis: v => v('kind') !== 'feynman' || ORDERED.includes(v('diagram')) || v('arrange') === 'series' },
      count: { ...N('Diagrams', 1, 120, 1), for: ['feynman'], vis: v => ['matrix', 'field'].includes(v('arrange')) },
      arrows: { ...B('Arrows on fermion lines'), for: ['feynman'] },
      jitter: { ...N('Jitter', 0, 1, 0.01), sub: 'Randomness' }, vary: { ...N('Size / height', 0, 1, 0.01), sub: 'Randomness' },
      drop: { ...N('Drop out', 0, 1, 0.01), sub: 'Randomness' }, fade: { ...N('Dissolve (fade out)', 0, 1, 0.01), sub: 'Randomness' },
      fade_dir: { ...S('Dissolve towards', [['lr', 'the right'], ['rl', 'the left'], ['bt', 'the top'], ['tb', 'the bottom'], ['out', 'the edges'], ['in', 'the middle']]), sub: 'Randomness', vis: v => v('fade') > 0 },
      piece: { ...N('Piece length (lines coming apart)', 0.5, 40, 0.1), sub: 'Randomness', vis: v => !MARK_KINDS.includes(v('kind')) && (v('drop') > 0 || v('fade') > 0) },
      seed: { ...N('Seed', 1, 999, 1), sub: 'Randomness' } },
    labels: {   // a parameter's name where a kind gives it another meaning
      spacing: { feynman: 'Gap between diagrams', spiral: 'Pitch', truchet: 'Cell', stems: 'Lattice' },
      size: { feynman: 'Vertex dot Ø (0 = none)', rays: 'Hole in the middle', harmonics: 'Stem dot Ø', dashes: 'Dash half-length', rings: 'Ring radius' },
      amp: { feynman: 'Wave / coil height', flow: 'Stroke length (÷ 4)' },
      cycles: { lissajous: 'Ratio a', flow: 'Turbulence', stems: 'Steps (× 6)', spiral: 'Wobble frequency' },
      terms: { harmonics: 'Harmonics', lissajous: 'Ratio b', contours: 'Rings', rays: 'Rays (× 4)', stems: 'Walks', feynman: 'Order (rungs · arcs · photons)' },
      angle: { lissajous: 'Phase' },
      jitter: { harmonics: 'Phases', waves: 'Phases', feynman: 'Placement / order', contours: 'Wobble', rays: 'Angles', spiral: 'Wobble', hatch: 'Line spacing + angle', crosshatch: 'Line spacing + angle' },
      vary: { harmonics: 'Harmonic heights', waves: 'Wave heights', feynman: 'Size (field)', rays: 'Length', flow: 'Stroke length', contours: 'Irregularity' },
    },
    defaults: { preset: 'custom', kind: 'dots', w: 80, h: 60, spacing: 5, size: 0.6, angle: 45, stagger: false, amp: 3, wl: 3, cycles: 2, terms: 8, count: 32, seed: 7,
      wave: 'square', layout: 'sums', diagram: 'moller', arrange: 'single', boson: 'as', arrows: true, jitter: 0, vary: 0, drop: 0, fade: 0, fade_dir: 'lr', piece: 3 } },
};

for (const T0 of Object.values(TYPES)) {
  for (const [k, v] of Object.entries(COMMON)) if (!(k in T0.params) && (T0.group === 'cut' || ['x', 'y', 'rot', 'rep_nx', 'rep_ny', 'rep_dx', 'rep_dy'].includes(k))) T0.params[k] = v;
  T0.defaults = { rot: '0', rep_nx: 1, rep_ny: 1, rep_dx: 20, rep_dy: 20, ...T0.defaults };
}

/* ---------------------------------------------------------------------------------------- geometry */
const pt = (x, y) => [x, y];
export function cutGeometry(e) {
  const cuts = [], keeps = [], ports = [], marks = [];
  let body;
  const hole = (x, y, d, clear = 0, id = '', of = '') => { cuts.push({ poly: circle(x, y, d / 2), x, y, d, id, of }); keeps.push({ cx: x, cy: y, r: Math.max(d / 2, clear) }); };
  switch (e.type) {
    case 'tile': {
      const T0 = TILES[e.tile] || Object.values(TILES)[0], s = e.size, i = s / 2 - e.inset;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) hole(sx * i, sy * i, e.fix_d, e.fix_d / 2 + 1.2, '', 'tile fixing M3');
      if (e.through) for (const p of T0.parts) {
        hole(p.x, p.y, p.hole, p.clear, p.id, p.kind);
        if (e.part_labels && p.label) ports.push({ x: p.x, y: p.y, r: p.clear, name: p.label, side: p.kind === 'switch' ? 'below' : (p.id.startsWith('OUT') ? 'below' : 'above') });
      }
      if (e.window === 'rect') { const x0 = e.win_x - e.win_w / 2, y0 = e.win_y - e.win_h / 2; cuts.push({ poly: rect(x0, y0, x0 + e.win_w, y0 + e.win_h), x: e.win_x, y: e.win_y, w: e.win_w, h: e.win_h, of: 'window' }); keeps.push({ x0: x0 - 0.8, y0: y0 - 0.8, x1: x0 + e.win_w + 0.8, y1: y0 + e.win_h + 0.8 }); }
      const h = s / 2;
      if (e.outline === 'box') marks.push([pt(-h, -h), pt(h, -h), pt(h, h), pt(-h, h), pt(-h, -h)]);
      if (e.outline === 'corners') { const L = Math.min(8, s / 6); for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) marks.push([pt(sx * h, sy * (h - L)), pt(sx * h, sy * h), pt(sx * (h - L), sy * h)]); }
      body = { x0: -h, y0: -h, x1: h, y1: h, behind: true };
      break;
    }
    case 'jack': case 'toggle': case 'button': case 'led':
      hole(0, 0, e.d, e.clear); body = { x0: -e.clear, y0: -e.clear, x1: e.clear, y1: e.clear };
      if (e.label && e.label_side !== 'none') ports.push({ x: 0, y: 0, r: e.clear, name: e.label, side: e.label_side });
      break;
    case 'pot': {
      hole(0, 0, e.d, e.cap / 2);
      if (e.tab) { const x0 = -e.tab_w / 2, y0 = e.tab_r - e.tab_h / 2; cuts.push({ poly: rect(x0, y0, x0 + e.tab_w, y0 + e.tab_h), x: 0, y: e.tab_r, of: 'anti-turn tab' }); }
      const R = e.cap / 2;
      if (e.scale !== 'none') {
        const n = Math.max(2, e.scale_n), sw = e.scale_sweep * Math.PI / 180, a0 = Math.PI / 2 + sw / 2;
        if (e.scale === 'arc') { const arc = []; for (let k = 0; k <= 48; k++) { const a = a0 - sw * k / 48; arc.push(pt((R + 2) * Math.cos(a), (R + 2) * Math.sin(a))); } marks.push(arc); }
        for (let k = 0; k < n; k++) {
          const a = a0 - sw * k / (n - 1), c = Math.cos(a), s2 = Math.sin(a);
          if (e.scale === 'dots') marks.push(circle((R + 2.2) * c, (R + 2.2) * s2, 0.25, 8));
          else marks.push([pt((R + 1.4) * c, (R + 1.4) * s2), pt((R + (k % 5 === 0 ? 3.6 : 2.6)) * c, (R + (k % 5 === 0 ? 3.6 : 2.6)) * s2)]);
        }
        keeps.push({ cx: 0, cy: 0, r: R + 4.2 });
      }
      body = { x0: -R, y0: -R, x1: R, y1: R };
      if (e.label && e.label_side !== 'none') ports.push({ x: 0, y: 0, r: R + (e.scale !== 'none' ? 4.2 : 0), name: e.label, side: e.label_side });
      break;
    }
    case 'speaker': {
      const R = e.D / 2;
      if (e.pattern === 'hex') {
        const p = e.pitch, rows = Math.ceil(R / (p * 0.866)) + 1;
        for (let j = -rows; j <= rows; j++) for (let i = -rows - 1; i <= rows + 1; i++) {
          const x = (i + (j % 2 ? 0.5 : 0)) * p, y = j * p * 0.866;
          if (Math.hypot(x, y) + e.hole / 2 <= R) cuts.push({ poly: circle(x, y, e.hole / 2, 12), x, y, d: e.hole, of: 'grille' });
        }
      } else if (e.pattern === 'rings') {
        cuts.push({ poly: circle(0, 0, e.hole / 2, 12), x: 0, y: 0, d: e.hole, of: 'grille' });
        for (let r = e.pitch; r + e.hole / 2 <= R; r += e.pitch) { const n = Math.max(6, Math.floor(2 * Math.PI * r / e.pitch)); for (let k = 0; k < n; k++) { const a = 2 * Math.PI * k / n; cuts.push({ poly: circle(r * Math.cos(a), r * Math.sin(a), e.hole / 2, 12), x: r * Math.cos(a), y: r * Math.sin(a), d: e.hole, of: 'grille' }); } }
      } else {
        for (let y = -R + e.pitch / 2; y <= R - e.pitch / 2 + 1e-6; y += e.pitch) { const half = Math.sqrt(Math.max(0, R * R - y * y)) - e.hole; if (half > e.hole) cuts.push({ poly: slotPoly(0, y, 2 * half, e.hole), x: 0, y, w: e.hole, of: 'grille slot' }); }
      }
      keeps.push({ cx: 0, cy: 0, r: R + 0.8 });
      const n = Number(e.screws);
      for (let k = 0; k < n; k++) { const a = (n === 2 ? 0 : Math.PI / 4) + 2 * Math.PI * k / n; hole(e.screw_r * Math.cos(a), e.screw_r * Math.sin(a), e.screw_d, e.screw_d / 2 + 1.5, '', 'speaker screw'); }
      const B0 = Math.max(R, n ? e.screw_r + 3 : 0);
      body = { x0: -B0, y0: -B0, x1: B0, y1: B0 };
      if (e.label && e.label_side !== 'none') ports.push({ x: 0, y: 0, r: B0, name: e.label, side: e.label_side });
      break;
    }
    case 'mount':
      hole(-e.spacing / 2, 0, e.screw_d, 0, '', 'mount screw M2'); hole(e.spacing / 2, 0, e.screw_d, 0, '', 'mount screw M2');
      if (e.centre_d > 0) hole(0, 0, e.centre_d, 0, '', e.preset === 'air' ? 'hose' : 'leads');
      body = { x0: -e.body_w / 2, y0: -e.body_h / 2, x1: e.body_w / 2, y1: e.body_h / 2 };
      keeps.push({ x0: body.x0 - 0.8, y0: body.y0 - 0.8, x1: body.x1 + 0.8, y1: body.y1 + 0.8 });
      if (e.label && e.label_side !== 'none') ports.push({ x: 0, y: 0, r: Math.max(e.body_w, e.body_h) / 2, name: e.label, side: e.label_side });
      break;
    case 'hole':
      hole(0, 0, e.d, e.clear); body = { x0: -e.d / 2, y0: -e.d / 2, x1: e.d / 2, y1: e.d / 2 };
      if (e.label && e.label_side !== 'none') ports.push({ x: 0, y: 0, r: Math.max(e.d / 2, e.clear), name: e.label, side: e.label_side });
      break;
    case 'slot':
      cuts.push({ poly: slotPoly(0, 0, e.len, e.w), x: 0, y: 0, w: e.w, len: e.len, of: 'slot' });
      keeps.push({ x0: -e.len / 2 - 0.8, y0: -e.w / 2 - 0.8, x1: e.len / 2 + 0.8, y1: e.w / 2 + 0.8 });
      body = { x0: -e.len / 2, y0: -e.w / 2, x1: e.len / 2, y1: e.w / 2 };
      if (e.label && e.label_side !== 'none') ports.push({ x: 0, y: 0, r: Math.max(e.len, e.w) / 2, name: e.label, side: e.label_side });
      break;
    case 'window': {
      const w = e.w / 2, h = e.h / 2, r = Math.min(e.r, w, h);
      let poly;
      if (r <= 0) poly = rect(-w, -h, w, h);
      else { poly = []; const cs = [[w - r, h - r, 0], [-w + r, h - r, 90], [-w + r, -h + r, 180], [w - r, -h + r, 270]]; for (const [cx, cy, a0] of cs) for (let k = 0; k <= 6; k++) { const a = (a0 + 90 * k / 6) * Math.PI / 180; poly.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } poly.push(poly[0]); }
      cuts.push({ poly, x: 0, y: 0, w: e.w, h: e.h, of: 'window' });
      keeps.push({ x0: -w - 0.8, y0: -h - 0.8, x1: w + 0.8, y1: h + 0.8 });
      body = { x0: -w, y0: -h, x1: w, y1: h };
      if (e.label && e.label_side !== 'none') ports.push({ x: 0, y: 0, r: Math.max(w, h), name: e.label, side: e.label_side });
      break;
    }
  }
  return { cuts, keeps, ports, marks, body };
}

/* the next free id for a type: E01, E02 … */
export function nextId(elements) {
  let n = 0; for (const e of elements) { const m = /^E(\d+)$/.exec(e.id); if (m) n = Math.max(n, Number(m[1])); }
  return 'E' + String(n + 1).padStart(2, '0');
}

export function make(type, at = {}, elements = []) {
  const T0 = TYPES[type];
  return { id: nextId(elements), type, ...structuredCloneSafe(T0.defaults), ...at };
}
function structuredCloneSafe(o) { return JSON.parse(JSON.stringify(o)); }
