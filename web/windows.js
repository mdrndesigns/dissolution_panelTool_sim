/* islesInstitute_dissolution_panelTool — windows on the stage.
   A window floats, or is docked to the left, right, top or bottom edge of the stage. Docked windows in one edge share
   it (a zone); drag the zone's inner edge to change its size. Drag a title bar to move a window; drop it near an edge to
   dock it there; drag a docked window's title bar away to float it. The ▦ button on the title bar gives the same choices.
   — minimizes: a docked window folds to its title bar in its zone, a floating one goes to the tray along the bottom.
   ▢ maximizes a window over the whole view. × closes; the dock button (or its key) opens it again.
   The view (the 3D drawing) keeps the space the zones leave: the stage carries --dp-l, --dp-r, --dp-t, --dp-b.
   Positions, zone sizes and states are kept in localStorage. Classic script: window.DPWindows. No dependencies. */
(function (root) {
  'use strict';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  const EDGES = ['left', 'right', 'top', 'bottom'];
  const GLYPH = { float: '', left: '◧', right: '◨', top: '⬒', bottom: '⬓' };
  const WORDS = { float: 'Floating', left: 'Dock left', right: 'Dock right', top: 'Dock top', bottom: 'Dock bottom' };
  const SNAP = 22;                                     // px from an edge of the stage: a dropped window docks there

  class DPWindows {
    /* stage: the positioned box the windows live in. dock: where the window buttons go (add() can name another).
       top: height kept free for the bars at the top. zones: starting sizes of the four edges. */
    constructor({ stage, dock, top = 32, store = 'dispanel.windows.v4', zones = {} }) {
      this.stage = stage; this.dock = dock; this.top = top; this.store = store;
      this.wins = {}; this.order = []; this.z = 10; this.handlers = [];
      this.zones = { left: 340, right: 360, top: 240, bottom: 260, ...zones };
      this.zoneEl = {}; this.handle = {};
      for (const z of EDGES) {
        const e = el('div', 'dp-zone ' + z); e.dataset.zone = z;
        const h = el('div', 'dp-zone-h'); h.title = 'Drag to change the size of this edge'; e.append(h);
        this.zoneEl[z] = e; this.handle[z] = h; stage.append(e); this._zoneDrag(z, h);
      }
      this.tray = el('div', 'dp-tray'); stage.append(this.tray);
      this.band = el('div', 'dp-band'); stage.append(this.band);
      try { this.saved = JSON.parse(localStorage.getItem(store) || 'null'); } catch (e) { this.saved = null; }
      if (this.saved && this.saved._zones) Object.assign(this.zones, this.saved._zones);
      this.menu = null;
      document.addEventListener('pointerdown', e => { if (this.menu && !this.menu.contains(e.target)) this._closeMenu(); }, true);
      new ResizeObserver(() => this.place()).observe(stage);
    }
    onChange(fn) { this.handlers.push(fn); return this; }

    add({ id, title, key, dock, tip }) {
      const w = { id, key, title, s: { x: 10, y: this.top + 8, w: 320, h: null, min: false, max: false, dock: 'float', open: false, z: 0, order: this.order.length } };
      w.el = el('div', 'dp-win'); w.el.dataset.id = id;
      w.head = el('div', 'dp-win-h');
      w.status = el('span', 's');
      const bMenu = el('button', 'menu', '▦'), bMax = el('button', 'max', '▢'), bMin = el('button', 'min', '—'), bClose = el('button', 'x', '×');
      bMenu.title = 'Where this window goes: floating, or docked to an edge'; bMax.title = 'Maximize over the view, or restore';
      bMin.title = 'Minimize (double-click the title bar does the same)'; bClose.title = `Close (key ${key} or its button opens it again)`;
      w.bMin = bMin; w.bMax = bMax;
      w.head.append(el('span', 'k', key), el('span', 't', title), w.status, bMenu, bMax, bMin, bClose);
      w.body = el('div', 'dp-win-b');
      w.grip = el('div', 'dp-win-r'); w.grip.title = 'Drag to change the size';
      w.el.append(w.head, w.body, w.grip);
      this.stage.append(w.el);
      w.btn = el('button', null, `${key} ${title.split(' · ')[0]}`); w.glyph = el('i'); w.btn.append(w.glyph);
      w.btn.title = (tip ? tip + ' · ' : '') + `Show or hide this window (key ${key})`;
      w.btn.addEventListener('click', () => this.toggle(id));
      (dock || this.dock).append(w.btn);

      bMenu.addEventListener('click', e => { e.stopPropagation(); this._openMenu(w, bMenu); });
      bMax.addEventListener('click', () => this.maximize(id));
      bMin.addEventListener('click', () => this.minimize(id));
      bClose.addEventListener('click', () => this.close(id));
      w.head.addEventListener('dblclick', e => { if (e.target.tagName !== 'BUTTON') this.minimize(id); });
      w.el.addEventListener('pointerdown', () => this.front(id), true);
      this._headDrag(w);
      this._drag(w.grip, w, (dx, dy, s0) => { w.s.w = Math.max(220, s0.w + dx); w.s.h = Math.max(90, s0.h + dy); });
      this.wins[id] = w; this.order.push(id);
      if (this.saved && this.saved[id]) Object.assign(w.s, this.saved[id]);
      this.place();
      return w;
    }

    /* ---- dragging */
    _drag(handle, w, move, done) {
      handle.addEventListener('pointerdown', e => {
        if (e.target.tagName === 'BUTTON' || e.button !== 0) return;
        e.preventDefault(); try { handle.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that is already gone */ }
        const r = w.el.getBoundingClientRect();
        const s0 = { x: w.s.x, y: w.s.y, w: r.width, h: r.height }, x0 = e.clientX, y0 = e.clientY;
        const mv = ev => { move(ev.clientX - x0, ev.clientY - y0, s0, ev); this.place(); };
        const up = ev => { handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); if (done) done(ev); this._save(); };
        handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
      });
    }
    /* the title bar: move a floating window; near an edge of the stage, dock it there; a docked one comes free when pulled */
    _headDrag(w) {
      let edge = null, ghost = null;
      this._drag(w.head, w, (dx, dy, s0, ev) => {
        const s = w.s;
        if (s.max) return;
        if (s.dock !== 'float') {                                 // docked: pull it free; the ghost shows where it will float
          if (Math.hypot(dx, dy) < 14 && !ghost) return;
          const r = this.stage.getBoundingClientRect();
          if (!ghost) { ghost = el('div', 'dp-ghost'); ghost.style.width = Math.min(480, Math.max(220, w.el.offsetWidth)) + 'px'; ghost.style.height = '160px'; this.stage.append(ghost); }
          ghost.style.left = (ev.clientX - r.left - 60) + 'px'; ghost.style.top = (ev.clientY - r.top - 12) + 'px';
          edge = this._edgeAt(ev); this._band(edge); this._skip = true; return;
        }
        if (s.min) return;
        s.x = s0.x + dx; s.y = s0.y + dy;
        edge = this._edgeAt(ev);
        this._band(edge);
      }, ev => {
        this._band(null); this._skip = false;
        if (ghost) {
          const r = this.stage.getBoundingClientRect(), s = w.s;
          ghost.remove(); ghost = null;
          if (!edge) { s.dock = 'float'; s.min = false; s.w = Math.min(480, Math.max(220, w.el.offsetWidth)); s.x = ev.clientX - r.left - 60; s.y = ev.clientY - r.top - 12; this.front(w.id); }
        }
        if (edge) this.dockTo(w.id, edge); else this.place();
        edge = null;
      });
    }
    _edgeAt(ev) {
      const r = this.stage.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      if (x < 0 || y < 0 || x > r.width || y > r.height) return null;
      if (x < SNAP) return 'left'; if (x > r.width - SNAP) return 'right';
      if (y < this.top + SNAP) return 'top'; if (y > r.height - SNAP) return 'bottom';
      return null;
    }
    _band(edge) { this.band.className = 'dp-band' + (edge ? ' on ' + edge : ''); }
    _zoneDrag(z, handle) {
      handle.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault(); try { handle.setPointerCapture(e.pointerId); } catch (err) { /* gone */ }
        const v0 = this.zones[z], x0 = e.clientX, y0 = e.clientY;
        const mv = ev => {
          const d = z === 'left' ? ev.clientX - x0 : z === 'right' ? x0 - ev.clientX : z === 'top' ? ev.clientY - y0 : y0 - ev.clientY;
          const lim = (z === 'left' || z === 'right' ? this.stage.clientWidth : this.stage.clientHeight - this.top) - 160;
          this.zones[z] = clamp(v0 + d, 160, lim); this.place();
        };
        const up = () => { handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); this._save(); };
        handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up);
      });
    }

    /* ---- the menu on a title bar */
    _openMenu(w, at) {
      this._closeMenu();
      const m = el('div', 'dp-menu');
      const item = (text, on, fn, cls) => { const b = el('button', cls, text); if (on) b.classList.add('on'); b.addEventListener('click', () => { this._closeMenu(); fn(); }); m.append(b); };
      for (const d of ['float', ...EDGES]) item((GLYPH[d] ? GLYPH[d] + ' ' : '') + WORDS[d], w.s.dock === d && !w.s.max, () => this.dockTo(w.id, d));
      item(w.s.max ? '▢ Restore the size' : '▢ Maximize', false, () => this.maximize(w.id), 'sep');
      item('— Minimize', false, () => this.minimize(w.id));
      item('× Close', false, () => this.close(w.id));
      const r = at.getBoundingClientRect(), st = this.stage.getBoundingClientRect();
      m.style.left = clamp(r.left - st.left - 120, 4, st.width - 164) + 'px'; m.style.top = (r.bottom - st.top + 2) + 'px';
      this.stage.append(m); this.menu = m;
    }
    _closeMenu() { if (this.menu) { this.menu.remove(); this.menu = null; } }

    /* ---- where everything stands */
    inset() {
      const vis = z => this.zoneEl[z].style.display !== 'none';
      return { left: vis('left') ? this.zoneEl.left.offsetWidth : 0, right: vis('right') ? this.zoneEl.right.offsetWidth : 0,
               top: vis('top') ? this.zoneEl.top.offsetHeight : 0, bottom: vis('bottom') ? this.zoneEl.bottom.offsetHeight : 0 };
    }
    place() {
      const st = this.stage, W = st.clientWidth, H = st.clientHeight;
      if (!W || !H || this._skip) return;
      const open = this.order.map(id => this.wins[id]).filter(w => w.s.open);
      // the zones: their windows in order, each with its share; a zone of folded windows is only their title bars
      for (const z of EDGES) {
        const e = this.zoneEl[z], ws = open.filter(w => w.s.dock === z && !w.s.max).sort((a, b) => a.s.order - b.s.order);
        e.style.display = ws.length ? '' : 'none';
        if (!ws.length) continue;
        const side = z === 'left' || z === 'right', allMin = ws.every(w => w.s.min);
        e.style.top = (z === 'bottom' ? '' : this.top + 'px');
        if (side) { e.style.width = this.zones[z] + 'px'; e.style.height = ''; } else { e.style.height = allMin ? 'auto' : this.zones[z] + 'px'; e.style.width = ''; }
        this._inOrder(e, ws, this.handle[z]); ws.forEach(w => this._paint(w, 'docked'));
        const h = this.handle[z]; h.style.display = allMin && !side ? 'none' : '';
      }
      const left = this.zoneEl.left.style.display !== 'none' ? this.zones.left : 0, right = this.zoneEl.right.style.display !== 'none' ? this.zones.right : 0;
      for (const z of ['top', 'bottom']) { this.zoneEl[z].style.left = left + 'px'; this.zoneEl[z].style.right = right + 'px'; }
      const top = this.zoneEl.top.style.display !== 'none' ? this.zoneEl.top.offsetHeight : 0, bottom = this.zoneEl.bottom.style.display !== 'none' ? this.zoneEl.bottom.offsetHeight : 0;
      st.style.setProperty('--dp-l', left + 'px'); st.style.setProperty('--dp-r', right + 'px');
      st.style.setProperty('--dp-t', top + 'px'); st.style.setProperty('--dp-b', bottom + 'px');
      // the tray: folded floating windows, along the bottom of the view
      const tray = open.filter(w => w.s.dock === 'float' && w.s.min).sort((a, b) => a.s.order - b.s.order);
      this.tray.style.display = tray.length ? '' : 'none';
      this.tray.style.left = left + 'px'; this.tray.style.right = right + 'px'; this.tray.style.bottom = bottom + 'px';
      this._inOrder(this.tray, tray, null); tray.forEach(w => this._paint(w, 'tray'));
      const trayH = tray.length ? this.tray.offsetHeight : 0;
      // floating windows, inside the view the zones leave; a maximized one fills it
      const vx0 = left + 4, vx1 = W - right - 4, vy0 = Math.max(this.top, top) + 4, vy1 = H - bottom - trayH - 4;
      for (const w of open) {
        if (w.s.dock !== 'float' && !w.s.max || w.s.min) continue;
        if (w.el.parentNode !== st) st.append(w.el);
        const s = w.s; this._paint(w, s.max ? 'max' : 'float');
        if (s.max) { Object.assign(w.el.style, { left: vx0 + 'px', top: vy0 + 'px', width: Math.max(220, vx1 - vx0) + 'px', height: Math.max(90, vy1 - vy0) + 'px', maxHeight: '', zIndex: s.z || 10 }); continue; }
        s.w = clamp(s.w, 220, Math.max(220, vx1 - vx0));
        s.x = clamp(s.x, vx0, Math.max(vx0, vx1 - s.w)); s.y = clamp(s.y, vy0, Math.max(vy0, vy1 - 28));
        const room = vy1 - s.y;
        Object.assign(w.el.style, { left: s.x + 'px', top: s.y + 'px', width: s.w + 'px', height: s.h == null ? '' : Math.min(s.h, room) + 'px', maxHeight: room + 'px', zIndex: s.z || 10 });
      }
      for (const w of this.order.map(id => this.wins[id])) {
        w.el.style.display = w.s.open ? '' : 'none';
        w.btn.classList.toggle('on', w.s.open && !w.s.min); w.btn.classList.toggle('mini', w.s.open && !!w.s.min);
        w.glyph.textContent = w.s.open ? (w.s.max ? '▢' : GLYPH[w.s.dock]) : '';
      }
      this.handlers.forEach(fn => fn(this));
    }
    /* the windows in this order inside host, before `end`; a window already in its place is not touched */
    _inOrder(host, ws, end) {
      let prev = null;
      for (const w of ws) {
        const want = prev ? prev.nextSibling : host.firstChild;
        if (w.el.parentNode !== host || w.el !== want) host.insertBefore(w.el, prev ? prev.nextSibling : (end && host.firstChild === end ? end : host.firstChild));
        prev = w.el;
      }
    }
    _paint(w, mode) {
      const s = w.s;
      w.el.classList.toggle('docked', mode === 'docked'); w.el.classList.toggle('tray', mode === 'tray'); w.el.classList.toggle('max', mode === 'max');
      w.el.classList.toggle('min', !!s.min);
      w.bMin.textContent = s.min ? '+' : '—'; w.bMax.textContent = s.max ? '❐' : '▢';
      if (mode !== 'float' && mode !== 'max') Object.assign(w.el.style, { left: '', top: '', width: '', height: '', maxHeight: '', zIndex: '' });
      if (mode === 'docked') w.el.style.flex = s.min ? '0 0 auto' : '1 1 0';
      else w.el.style.flex = '';
    }
    _save() {
      const out = { _zones: this.zones }; this.order.forEach(id => { out[id] = this.wins[id].s; });
      try { localStorage.setItem(this.store, JSON.stringify(out)); } catch (e) { /* private mode: the layout lasts for this visit */ }
      this.handlers.forEach(fn => fn(this));
    }

    /* ---- what the page and the keys call */
    front(id) { const w = this.wins[id]; if (w.s.z !== this.z) { w.s.z = ++this.z; if (w.s.dock === 'float' || w.s.max) w.el.style.zIndex = w.s.z; } }
    open(id) { const w = this.wins[id]; w.s.open = true; w.s.min = false; this.front(id); this.place(); this._save(); }
    close(id) { this.wins[id].s.open = false; this.place(); this._save(); }
    toggle(id) { const s = this.wins[id].s; if (s.open && !s.min) this.close(id); else this.open(id); }
    minimize(id, on) { const s = this.wins[id].s; s.min = on == null ? !s.min : !!on; this.place(); this._save(); }
    maximize(id, on) { const s = this.wins[id].s; s.max = on == null ? !s.max : !!on; s.min = false; s.open = true; this.front(id); this.place(); this._save(); }
    /* dock a window to an edge, or set it floating; it goes last in that edge */
    dockTo(id, where) {
      const s = this.wins[id].s;
      s.dock = EDGES.includes(where) ? where : 'float'; s.max = false; s.min = false; s.open = true;
      s.order = Math.max(-1, ...this.order.map(i => this.wins[i].s.order)) + 1;
      this.front(id); this.place(); this._save();
    }
    isOpen(id) { return this.wins[id].s.open; }
    hasSaved() { return !!this.saved; }

    /* a named arrangement: rects = { id: { dock, size?, min? } | { x, y, w, h, min? } | { max: true } }. A window that is not
       named closes. size sets the edge's width (left, right) or height (top, bottom). The order given is the order in an edge. */
    arrange(rects) {
      let n = 0;
      this.order.forEach(id => {
        const s = this.wins[id].s, r = rects[id];
        if (!r) { s.open = false; return; }
        Object.assign(s, { h: null, min: false, max: false, dock: 'float' }, r, { open: true, z: ++this.z, order: Object.keys(rects).indexOf(id) });
        if (r.size && EDGES.includes(r.dock)) this.zones[r.dock] = r.size;
        n++;
      });
      this.place(); this._save();
      return n;
    }
    /* hide all the windows, or show again the windows that were open */
    hideAll() {
      const open = this.order.filter(id => this.wins[id].s.open);
      if (open.length) { this.hidden = open; open.forEach(id => { this.wins[id].s.open = false; }); }
      else if (this.hidden) { this.hidden.forEach(id => { this.wins[id].s.open = true; }); this.hidden = null; }
      this.place(); this._save();
    }
  }
  root.DPWindows = DPWindows;
})(window);
