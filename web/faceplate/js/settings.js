/* settings.js — the tool-wide controls (sheet, frame, grid, style, laser, view). Element controls are built
   from library.js. Each item is a controlGUI schema item; `hint` is the one-line help under the control. */
const sl = (key, label, min, max, step, value, group, tab, extra = {}) => ({ key, type: 'slider', label, min, max, step, value, group, tab, ...extra });
const nu = (key, label, min, max, step, value, group, tab, extra = {}) => ({ key, type: 'number', label, min, max, step, value, group, tab, ...extra });
const sg = (key, label, options, value, group, tab, extra = {}) => ({ key, type: 'seg', label, options, value, group, tab, ...extra });
const tg = (key, label, value, group, tab, extra = {}) => ({ key, type: 'toggle', label, value, group, tab, ...extra });
const se = (key, label, options, value, group, tab, extra = {}) => ({ key, type: 'select', label, options, value, group, tab, ...extra });
const tx = (key, label, value, group, tab, extra = {}) => ({ key, type: 'text', label, value, group, tab, ...extra });

export const TABS = ['Sheet', 'Grid', 'Style', 'Element', 'File'];

export function schema() {
  const S = 'Sheet', Gt = 'Grid', St = 'Style';
  const items = [
    sg('mode', 'Designing', [['faceplate', 'Acrylic faceplate'], ['pcb', 'PCB faces']], 'faceplate', 'Make', S),
    // PCB faces: the board from its art template (dissolution_pcbs tools/art_template.py), silkscreen on it
    se('pc_board', 'Board and side', [['', '— none found —']], '', 'Board', S, { show: { key: 'mode', eq: 'pcb' } }),
    sl('pc_under', 'Template underneath', 0, 1, 0.05, 0.55, 'Board', S, { show: { key: 'mode', eq: 'pcb' } }),
    se('pc_mask', 'Solder mask (Show as › Material)', [['#111111', 'Black'], ['#1d5a32', 'Green'], ['#1f3f8a', 'Blue'], ['#7a1a1a', 'Red'], ['#f4f4f0', 'White'], ['#5b2a86', 'Purple']], '#111111', 'Board', S, { show: { key: 'mode', eq: 'pcb' } }),
    sl('pc_line', 'Silkscreen line', 0.1, 0.5, 0.01, 0.15, 'Silkscreen', S, { show: { key: 'mode', eq: 'pcb' } }),
    sl('pc_clear', 'Clear of pads and holes by', 0, 1, 0.05, 0.2, 'Silkscreen', S, { show: { key: 'mode', eq: 'pcb' } }),
    sl('pc_edge', 'Clear of the board edge by', 0, 3, 0.05, 0.3, 'Silkscreen', S, { show: { key: 'mode', eq: 'pcb' } }),
    tg('pc_parts', 'Keep clear of the parts on this side', true, 'Silkscreen', S, { show: { key: 'mode', eq: 'pcb' } }),
    tg('pc_module', 'Keep clear under the display module', false, 'Silkscreen', S, { show: { key: 'mode', eq: 'pcb' } }),
    sl('pc_grid', 'Board grid pitch', 1, 48, 0.5, 8, 'Board grid', Gt, { show: { key: 'mode', eq: 'pcb' } }),
    sl('pc_sub', 'Divisions', 1, 16, 1, 8, 'Board grid', Gt, { show: { key: 'mode', eq: 'pcb' } }),
    sl('sh_w', 'Sheet width', 100, 600, 1, 400, 'Sheet', S),
    sl('sh_h', 'Sheet height', 100, 600, 1, 400, 'Sheet', S),
    sl('sh_t', 'Thickness', 2, 10, 0.5, 5, 'Sheet', S),
    sg('sh_mat', 'Acrylic', [['cast', 'Cast'], ['extruded', 'Extruded']], 'cast', 'Sheet', S),
    sl('sh_r', 'Corner radius', 0, 20, 0.5, 0, 'Sheet', S),

    sg('fr_prof', 'Frame profile', [['3030', '30 × 30'], ['30120', '30 × 120'], ['none', 'None']], '3030', 'Frame behind the sheet', S),
    tg('fr_top', 'Member along the top', true, 'Frame behind the sheet', S, { show: { key: 'fr_prof', not: ['none'] } }),
    tg('fr_bottom', 'Member along the bottom', true, 'Frame behind the sheet', S, { show: { key: 'fr_prof', not: ['none'] } }),
    tg('fr_left', 'Member up the left (end post)', true, 'Frame behind the sheet', S, { show: { key: 'fr_prof', not: ['none'] } }),
    tg('fr_right', 'Member up the right', true, 'Frame behind the sheet', S, { show: { key: 'fr_prof', not: ['none'] } }),
    sl('fr_line', 'Screw line from the edge', 5, 60, 0.5, 15, 'Frame behind the sheet', S, { show: { key: 'fr_prof', not: ['none'] } }),
    sl('fr_d', 'Screw hole Ø', 3, 10, 0.1, 6.6, 'Frame behind the sheet', S, { show: { key: 'fr_prof', not: ['none'] } }),
    sl('fr_head', 'Screw head + washer Ø', 5, 20, 0.5, 12, 'Frame behind the sheet', S, { show: { key: 'fr_prof', not: ['none'] } }),
    sg('fr_mode', 'Spacing', [['pitch', 'By pitch'], ['count', 'By count']], 'pitch', 'Frame behind the sheet', S, { show: { key: 'fr_prof', not: ['none'] } }),
    sl('fr_pitch', 'Screw pitch', 20, 300, 1, 100, 'Frame behind the sheet', S, { show: [{ key: 'fr_prof', not: ['none'] }, { key: 'fr_mode', eq: 'pitch' }] }),
    sl('fr_start', 'First screw from the corner', 10, 200, 1, 50, 'Frame behind the sheet', S, { show: { key: 'fr_prof', not: ['none'] } }),
    sl('fr_n', 'Screws on each member', 2, 12, 1, 4, 'Frame behind the sheet', S, { show: [{ key: 'fr_prof', not: ['none'] }, { key: 'fr_mode', eq: 'count' }] }),

    nu('lz_bed_w', 'Bed width', 100, 2000, 1, 600, 'Laser', S),
    nu('lz_bed_h', 'Bed depth', 100, 3000, 1, 300, 'Laser', S),
    tg('lz_conv', 'Conveyor fitted', true, 'Laser', S),
    sl('lz_kerf', 'Kerf', 0, 0.5, 0.01, 0.1, 'Laser', S),
    tg('lz_comp', 'Take the kerf off round holes', false, 'Laser', S),
    tx('lz_c_cut', 'Cut colour', '#000000', 'Laser', S),
    tx('lz_c_score', 'Score colour', '#0000FF', 'Laser', S),
    tx('lz_c_fill', 'Fill-engrave colour', '#FF0000', 'Laser', S),

    sg('g_mode', 'Grid made by', [['pitch', 'Pitch'], ['divide', 'Dividing the field']], 'pitch', 'Matrix', Gt),
    sl('g_px', 'Pitch across', 5, 400, 0.5, 100, 'Matrix', Gt, { show: { key: 'g_mode', eq: 'pitch' } }),
    sl('g_py', 'Pitch up', 5, 400, 0.5, 100, 'Matrix', Gt, { show: { key: 'g_mode', eq: 'pitch' } }),
    sl('g_ox', 'Origin x', -200, 400, 0.5, 0, 'Matrix', Gt, { show: { key: 'g_mode', eq: 'pitch' } }),
    sl('g_oy', 'Origin y', -200, 400, 0.5, 0, 'Matrix', Gt, { show: { key: 'g_mode', eq: 'pitch' } }),
    tg('g_part', 'Keep part modules at the field edge', true, 'Matrix', Gt, { show: { key: 'g_mode', eq: 'pitch' } }),
    sl('g_cols', 'Columns', 1, 40, 1, 4, 'Matrix', Gt, { show: { key: 'g_mode', eq: 'divide' } }),
    sl('g_rows', 'Rows', 1, 40, 1, 4, 'Matrix', Gt, { show: { key: 'g_mode', eq: 'divide' } }),
    sl('g_gx', 'Gutter across', 0, 60, 0.5, 0, 'Matrix', Gt),
    sl('g_gy', 'Gutter up', 0, 60, 0.5, 0, 'Matrix', Gt),
    sl('g_sub', 'Divisions in a module', 1, 40, 1, 10, 'Matrix', Gt),
    sl('g_base', 'Baseline pitch (0 = none)', 0, 40, 0.5, 5, 'Matrix', Gt),
    sg('g_snap', 'Snap to', [['module', 'Module'], ['sub', 'Divisions'], ['baseline', 'Baseline'], ['off', 'Free 0.5']], 'sub', 'Matrix', Gt, { wrap: 2 }),
    tg('g_osnap', 'Snap to the centres of cutouts and parts (hold Alt to drag free)', true, 'Matrix', Gt),

    tg('g_link', 'Field = sheet less the frame', true, 'Field', Gt),
    sl('g_in_l', 'Field inset left', 0, 200, 0.5, 30, 'Field', Gt, { show: { key: 'g_link', truthy: false } }),
    sl('g_in_r', 'Field inset right', 0, 200, 0.5, 30, 'Field', Gt, { show: { key: 'g_link', truthy: false } }),
    sl('g_in_t', 'Field inset top', 0, 200, 0.5, 30, 'Field', Gt, { show: { key: 'g_link', truthy: false } }),
    sl('g_in_b', 'Field inset bottom', 0, 200, 0.5, 30, 'Field', Gt, { show: { key: 'g_link', truthy: false } }),

    se('g_art', 'Engrave the grid as', [['none', 'nothing'], ['crosses', 'crosses'], ['dots', 'dots'], ['tittles', 'tittles (Isles)'], ['ticks', 'ticks'], ['corners', 'module corners'], ['lines', 'lines']], 'crosses', 'Grid engraved', Gt),
    sg('g_art_on', 'On', [['major', 'Module lines'], ['sub', 'Divisions']], 'major', 'Grid engraved', Gt, { show: { key: 'g_art', in: ['crosses', 'dots', 'tittles', 'ticks'] } }),
    sl('g_art_size', 'Mark size', 0.2, 10, 0.1, 2, 'Grid engraved', Gt, { show: { key: 'g_art', not: ['none', 'lines'] } }),
    sg('g_art_in', 'Where', [['field', 'In the field'], ['all', 'Field and margin']], 'field', 'Grid engraved', Gt, { show: { key: 'g_art', not: ['none'] } }),
    tg('g_names', 'Engrave column and row names', false, 'Grid engraved', Gt),

    tg('v_grid', 'Show the grid', true, 'Guides', Gt),
    sl('v_grid_op', 'Grid strength', 0, 1, 0.05, 0.35, 'Guides', Gt, { show: { key: 'v_grid', truthy: true } }),
    tg('v_sub', 'Show the divisions', true, 'Guides', Gt),
    tg('v_base', 'Show the baseline', false, 'Guides', Gt),
    tg('v_cells', 'Show module names', true, 'Guides', Gt),

    se('ty_primary', 'Primary (texts)', [['default', 'default · fonts/fonts.json']], 'default', 'Typefaces', St),
    se('ty_secondary', 'Secondary (names on parts)', [['default', 'default · fonts/fonts.json']], 'default', 'Typefaces', St),
    se('lb_font', 'Name font', [['secondary', 'Secondary']], 'secondary', 'Names on parts', St),
    sg('lb_mode', 'Engrave as', [['line', 'Scored line'], ['outline', 'Scored outline'], ['fill', 'Filled']], 'line', 'Names on parts', St),
    sl('lb_size', 'Cap height', 1, 12, 0.1, 2.2, 'Names on parts', St),
    sl('lb_track', 'Tracking', -2, 10, 0.1, 0, 'Names on parts', St),
    sl('lb_gap', 'Gap from the part', 0, 10, 0.1, 1.4, 'Names on parts', St),
    sg('lb_case', 'Case', [['as', 'As typed'], ['upper', 'UPPER'], ['lower', 'lower']], 'upper', 'Names on parts', St),

    sl('cl_cut', 'Engraving clear of cuts by', 0, 5, 0.1, 0.8, 'Clearances', St),
    tg('cl_knock', 'Lines stop short of text', true, 'Clearances', St),
    sl('cl_text', 'Text clearance', 0, 5, 0.1, 0.8, 'Clearances', St, { show: { key: 'cl_knock', truthy: true } }),
    sl('cl_edge', 'No engraving nearer the edge than', 0, 30, 0.5, 2, 'Clearances', St),
    sl('cl_web', 'Least sheet between holes', 0.5, 10, 0.1, 3, 'Clearances', St),

    sg('v_mode', 'Show as', [['drawing', 'Drawing'], ['material', 'Clear sheet on its frame']], 'drawing', 'View', St),
    tg('v_ids', 'Element ids', true, 'View', St),
    tg('v_holes', 'Hole ids', false, 'View', St),
    tg('v_dims', 'Dimensions', true, 'View', St),
    tg('v_dim_all', 'Ø on every hole', false, 'View', St, { show: { key: 'v_dims', truthy: true } }),
    tg('v_frame', 'Frame behind', true, 'View', St),
    tg('v_keeps', 'Keep-outs', false, 'View', St),
    sl('v_w', 'Line weight on screen', 0.05, 1, 0.05, 0.3, 'View', St),
  ];
  // the faceplate's own settings stand aside while the PCB faces are designed
  const both = it => it.key === 'mode' || it.key.startsWith('pc_') || ['g_snap', 'g_osnap'].includes(it.key) || it.group === 'Guides';
  for (const it of items) if ((it.tab === S || it.tab === Gt) && !both(it)) it.show = [...(it.show ? [].concat(it.show) : []), { key: 'mode', eq: 'faceplate' }];
  return items;
}

export function defaults() { return Object.fromEntries(schema().map(i => [i.key, i.value])); }

/** Settings that change the drawing only. A test holds that they never change the laser file. */
export const DISPLAY = ['pc_under', 'pc_mask', 'g_osnap', 'v_grid_op', 'v_grid', 'v_sub', 'v_base', 'v_cells', 'v_mode', 'v_ids', 'v_holes', 'v_dims', 'v_dim_all', 'v_frame', 'v_keeps', 'v_w'];
