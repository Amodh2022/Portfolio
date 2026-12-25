// Everything you hear is synthesised: taiko, bass, plucked strings and effects.
const SCALE = [0, 1, 5, 7, 8, 12, 13, 17, 19, 20];   // in-sen
const hz = n => 110 * Math.pow(2, n / 12);

export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.energy = 0; this.playing = false; }

  start() {
    if (this.ctx) { this.ctx.resume().catch(() => {}); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.5;
    const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination);
    this.music = c.createGain(); this.music.gain.value = 0.7; this.music.connect(this.out);
    const n = this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.step = 0; this.next = c.currentTime + 0.1; this.note = 4;
    setInterval(() => this.schedule(), 60);
  }
  mute(m) { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.03); }
  pause(p) { if (this.ctx) (p ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); }

  env(t, peak, dur, dest) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(dest || this.out); return g;
  }
  tone(t, f0, f1, dur, peak, type = 'sine', dest) {
    const o = this.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(this.env(t, peak, dur, dest)); o.start(t); o.stop(t + dur + 0.05);
  }
  hiss(t, f0, f1, dur, peak, q = 1, dest) {
    const s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter();
    s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.Q.value = q;
    b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur);
    s.connect(b).connect(this.env(t, peak, dur, dest)); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  schedule() {
    const c = this.ctx;
    if (!this.playing || c.state !== 'running') { this.next = Math.max(this.next, c.currentTime + 0.05); return; }
    if (this.next < c.currentTime) this.next = c.currentTime + 0.02;
    while (this.next < c.currentTime + 0.18) {
      const s = this.step % 16, bar = Math.floor(this.step / 16), t = this.next, m = this.music, e = this.energy;
      if ([0, 3, 6, 10, 12].includes(s)) { this.tone(t, s ? 105 : 130, 46, 0.32, s ? 0.5 : 0.85, 'sine', m); this.hiss(t, 500, 160, 0.06, 0.25, 1, m); }
      if (s % 2 === 0 || (e > 0.4 && bar % 2)) this.hiss(t, 5200, 4200, 0.04, s % 4 === 2 ? 0.14 : 0.06, 2, m);
      if (s === 4 || s === 12) this.hiss(t, 1500, 900, 0.14, 0.3, 0.8, m);
      const root = [0, 0, -4, 1][Math.floor(bar / 2) % 4];
      if ([0, 2, 5, 8, 10, 13].includes(s)) this.tone(t, hz(root - 12), hz(root - 12.1), 0.2, 0.22, 'sawtooth', m);
      if (bar > 1 && Math.random() < 0.3 + e * 0.3 && s % 2 === 0) {
        this.note = Math.min(9, Math.max(0, this.note + Math.floor(Math.random() * 5) - 2));
        const f = hz(12 + SCALE[this.note]); this.tone(t, f * 1.01, f, 0.42, 0.15, 'triangle', m); this.tone(t, f * 2, f * 2, 0.12, 0.05, 'square', m);
      }
      this.next += 60 / (132 + e * 26) / 4; this.step++;
    }
  }

  fx(name, x = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'jump': this.hiss(t, 500, 2400, 0.22, 0.3); this.tone(t, 220, 480, 0.16, 0.12, 'triangle'); break;
      case 'ember': { const f = hz(24 + SCALE[x % 10]); this.tone(t, f, f, 0.16, 0.13, 'triangle'); this.tone(t, f * 2, f * 2, 0.1, 0.05); break; }
      case 'land': this.tone(t, 120, 60, 0.12, 0.3); break;
      case 'slam': this.tone(t, 170, 32, 0.45, 0.9); this.hiss(t, 1600, 200, 0.3, 0.5, 0.6); break;
      case 'smash': [0, 5, 7, 12].forEach((n, i) => this.tone(t + i * 0.03, hz(36 + n), hz(35 + n), 0.3, 0.13, 'triangle')); this.hiss(t, 6000, 2500, 0.25, 0.4); break;
      case 'close': this.hiss(t, 900, 3800, 0.18, 0.28, 3); break;
      case 'hit': this.tone(t, 260, 40, 0.5, 0.7, 'sawtooth'); this.hiss(t, 900, 150, 0.4, 0.8, 0.5); break;
      case 'warn': this.tone(t, 440, 440, 0.09, 0.2, 'square'); this.tone(t + 0.16, 440, 440, 0.09, 0.2, 'square'); break;
      case 'fire': this.hiss(t, 300, 900, 1.3, 0.9, 0.5); this.fx('roar'); break;
      case 'boost': this.hiss(t, 400, 3500, 0.6, 0.45, 0.8); this.tone(t, 90, 260, 0.5, 0.25, 'sawtooth'); break;
      case 'roar': this.tone(t, 95, 48, 1.2, 0.4, 'sawtooth'); this.tone(t, 141, 61, 1.1, 0.28, 'sawtooth'); this.hiss(t, 700, 240, 1.2, 0.5, 0.7); break;
      case 'free': [0, 7, 12, 17, 19, 24].forEach((n, i) => this.tone(t + i * 0.09, hz(12 + n), hz(12 + n), 1.4, 0.17, 'triangle')); break;
    }
  }
}
