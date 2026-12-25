import { clamp } from './course.js';

// Keyboard, touch and mouse folded into one small state object.
export class Input {
  constructor(surface, boostBtn) {
    this.keys = new Set(); this.drag = 0; this.jump = this.slam = this.act = false; this.touchBoost = false; this.holding = false;
    const map = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'j', ArrowUp: 'j', KeyW: 'j', ArrowDown: 's', KeyS: 's', ShiftLeft: 'b', ShiftRight: 'b', KeyE: 'b' };
    const off = {};
    addEventListener('keydown', e => {
      const k = map[e.code];
      if (!k || e.ctrlKey || e.metaKey || e.target.closest?.('button') && e.code === 'Space') return;
      e.preventDefault();
      if (!e.repeat && !this.keys.has(k)) { if (k === 'j') this.jump = this.act = true; if (k === 's') this.slam = this.act = true; }
      clearTimeout(off[k]); this.keys.add(k);
    });
    // Some Linux set-ups report a held key as rapid release-and-press; wait a moment before believing a release.
    addEventListener('keyup', e => { const k = map[e.code]; if (k) { clearTimeout(off[k]); off[k] = setTimeout(() => this.keys.delete(k), 25); } });
    surface.addEventListener('contextmenu', e => e.preventDefault());   // right-click or long press would interrupt the ride
    addEventListener('blur', () => this.clear());

    let id = null, ax = 0, ay = 0, t0 = 0, moved = false;
    surface.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      this.act = true;
      if (id !== null) { this.jump = true; return; }       // second finger jumps
      id = e.pointerId; ax = e.clientX; ay = e.clientY; t0 = e.timeStamp; moved = false; this.holding = true;
      try { surface.setPointerCapture(id); } catch { /* synthetic pointer */ }
    });
    surface.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - ax, dy = e.clientY - ay;
      this.drag = clamp(dx / 55, -1, 1);
      if (Math.abs(dx) > 55) ax = e.clientX - Math.sign(dx) * 55;   // the stick follows the thumb
      if (Math.abs(dx) > 12) moved = true;
      if (dy < -34) { this.jump = moved = true; ay = e.clientY; } else if (dy > 34) { this.slam = moved = true; ay = e.clientY; }
    });
    const up = e => {
      if (e.pointerId !== id) return;
      if (!moved && e.type === 'pointerup' && e.timeStamp - t0 < 260) this.jump = true;
      id = null; this.drag = 0; this.holding = false;
    };
    surface.addEventListener('pointerup', up); surface.addEventListener('pointercancel', up);
    boostBtn.addEventListener('pointerdown', e => { e.preventDefault(); this.touchBoost = true; });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) boostBtn.addEventListener(n, () => { this.touchBoost = false; });
  }
  clear() { this.keys.clear(); this.drag = 0; this.touchBoost = this.holding = false; this.flush(); }
  flush() { this.jump = this.slam = this.act = false; }
  get steer() { return clamp((this.keys.has('r') ? 1 : 0) - (this.keys.has('l') ? 1 : 0) + this.drag, -1, 1); }
  get boost() { return this.keys.has('b') || this.touchBoost; }
  get float() { return this.keys.has('j') || this.holding; }
}
