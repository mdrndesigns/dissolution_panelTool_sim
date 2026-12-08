/* islesInstitute_dissolution_panelTool — windows on the stage.
   Each window has a title bar (drag = move, double-click = minimize), a minimize button, a close button and a
   resize corner. The dock shows one button for each window. Positions are kept in localStorage.
   Classic script: window.DPWindows. No dependencies. */
(function (root) {
  'use strict';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

  class DPWindows {
    /* stage: the positioned box the windows live in. dock: where the window buttons go. top: height kept free for the dock. */
    constructor({ stage, dock, top = 32, store = 'dispanel.windows.v2' }) {
      this.stage = stage; this.dock = dock; this.top = top; this.store = store;
      this.wins = {}; this.order = []; this.z = 10; this.handlers = [];
      try { this.saved = JSON.parse(localStorage.getItem(store) || 'null'); } catch (e) { this.saved = null; }
      new ResizeObserver(() => this.order.forEach(id => this._place(id))).observe(stage);
    }
    onChange(fn) { this.handlers.push(fn); return this; }

    add({ id, title, key }) {
      const w = { id, key, s: { x: 10, y: this.top + 8, w: 320, h: null, min: false, open: false, z: 0 } };
      w.el = el('div', 'dp-win'); w.el.dataset.id = id;
      w.head = el('div', 'dp-win-h');
      w.status = el('span', 's');
      const bMin = el('button', 'min', '—'), bClose = el('button', 'x', '×');
      bMin.title = 'Minimize or restore (double-click the title bar does the same)'; bClose.title = `Close (key ${key} opens it again)`;
      w.bMin = bMin;
      w.head.append(el('span', 'k', key), el('span', 't', title), w.status, bMin, bClose);
      w.body = el('div', 'dp-win-b');
      w.grip = el('div', 'dp-win-r'); w.grip.title = 'Drag to change the size';
      w.el.append(w.head, w.body, w.grip);
      this.stage.append(w.el);
      w.btn = el('button', null, `${key} ${title.split(' · ')[0]}`); w.btn.title = `Show or hide the ${title} window (key ${key})`;
      w.btn.addEventListener('click', () => this.toggle(id));
      this.dock.append(w.btn);

      bMin.addEventListener('click', () => this.minimize(id));
      bClose.addEventListener('click', () => this.close(id));
      w.head.addEventListener('dblclick', e => { if (e.target.tagName !== 'BUTTON') this.minimize(id); });
      w.el.addEventListener('pointerdown', () => this.front(id), true);
      this._drag(w.head, w, (dx, dy, s0) => { w.s.x = s0.x + dx; w.s.y = s0.y + dy; });
      this._drag(w.grip, w, (dx, dy, s0) => { w.s.w = Math.max(220, s0.w + dx); w.s.h = Math.max(90, s0.h + dy); });
      this.wins[id] = w; this.order.push(id);
      if (this.saved && this.saved[id]) Object.assign(w.s, this.saved[id]);
      this._place(id);
      return w;
    }

    _drag(handle, w, move) {
      handle.addEventListener('pointerdown', e => {
        if (e.target.tagName === 'BUTTON' || e.button !== 0) return;
        e.preventDefault(); try { handle.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that is already gone */ }
        const r = w.el.getBoundingClientRect();
        const s0 = { x: w.s.x, y: w.s.y, w: r.width, h: r.height }, x0 = e.clientX, y0 = e.clientY;
        const mv = ev => { move(ev.clientX - x0, ev.clientY - y0, s0); this._place(w.id); };
        const up = () => { handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); this._save(); };
        handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
      });
    }

    /* put one window where its state says, kept inside the stage */
    _place(id) {
      const w = this.wins[id], s = w.s, W = this.stage.clientWidth, H = this.stage.clientHeight;
      w.el.style.display = s.open ? '' : 'none';
      w.el.classList.toggle('min', !!s.min);
      w.bMin.textContent = s.min ? '+' : '—';
      w.btn.classList.toggle('on', s.open && !s.min); w.btn.classList.toggle('mini', s.open && !!s.min);
      if (!s.open || !W || !H) return;
      s.w = clamp(s.w, 220, W - 8);
      s.x = clamp(s.x, 4, W - (s.min ? 120 : s.w) - 4);
      s.y = clamp(s.y, this.top + 4, H - 28);
      w.el.style.left = s.x + 'px'; w.el.style.top = s.y + 'px'; w.el.style.zIndex = s.z || 10;
      w.el.style.width = s.min ? '' : s.w + 'px';
      const room = H - s.y - 6;
      w.el.style.height = s.min || s.h == null ? '' : Math.min(s.h, room) + 'px';
      w.el.style.maxHeight = s.min ? '' : room + 'px';
    }
    _save() {
      const out = {}; this.order.forEach(id => { out[id] = this.wins[id].s; });
      try { localStorage.setItem(this.store, JSON.stringify(out)); } catch (e) { /* private mode: the layout lasts for this visit */ }
      this.handlers.forEach(fn => fn(this));
    }
    front(id) { const w = this.wins[id]; if (w.s.z !== this.z) { w.s.z = ++this.z; w.el.style.zIndex = w.s.z; } }
    open(id) { const w = this.wins[id]; w.s.open = true; w.s.min = false; this.front(id); this._place(id); this._save(); }
    close(id) { this.wins[id].s.open = false; this._place(id); this._save(); }
    toggle(id) { const s = this.wins[id].s; if (s.open && !s.min) this.close(id); else this.open(id); }
    minimize(id, on) { const s = this.wins[id].s; s.min = on == null ? !s.min : !!on; this._place(id); this._save(); }
    isOpen(id) { return this.wins[id].s.open; }
    hasSaved() { return !!this.saved; }

    /* a named arrangement: rects = { id: {x, y, w, h, min} }. A window that is not in rects closes. */
    arrange(rects) {
      this.order.forEach(id => {
        const s = this.wins[id].s, r = rects[id];
        if (!r) { s.open = false; } else { Object.assign(s, { h: null, min: false }, r, { open: true, z: ++this.z }); }
        this._place(id);
      });
      this._save();
    }
    /* hide all the windows, or show again the windows that were open */
    hideAll() {
      const open = this.order.filter(id => this.wins[id].s.open);
      if (open.length) { this.hidden = open; open.forEach(id => { this.wins[id].s.open = false; this._place(id); }); }
      else if (this.hidden) { this.hidden.forEach(id => { this.wins[id].s.open = true; this._place(id); }); this.hidden = null; }
      this._save();
    }
  }
  root.DPWindows = DPWindows;
})(window);
