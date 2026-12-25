// Course generation and tuning. Pure logic with no rendering, so it can be tested in Node.
//
// Everything on a dragon lives in body coordinates:
//   s = distance from the tail tip, a = angle around the body (0 = spine), h = height off the scales.

export const TAU = Math.PI * 2;
export const BODY_R = 7;
export const START_S = 70;
export const NECK = 170;          // hazard-free run-up before the head
export const STEER = 21;          // sideways speed over the scales, units/s
export const MAX_SPIN = 3.1;      // cap on angular speed, rad/s
export const FIN = { half: 0.95, near: 2.5, height: 4.6 };
export const THORN_H = 1.3;
export const CRYSTAL = { half: 1.7, height: 2.6 };

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const wrap = a => a - TAU * Math.round(a / TAU);
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

export const courseLength = level => Math.min(1500 + 150 * level, 2300);
export const baseSpeed = level => Math.min(46 + 5 * level, 82);
export const speedAt = (level, s, L) => baseSpeed(level) * (1 + 0.18 * clamp(s / L, 0, 1));

export function radius(s, L) {
  const tail = 0.25 + (BODY_R - 0.25) * Math.pow(smooth((s + 60) / 330), 0.7);
  return s < 0 ? tail * clamp(1 + s / 60, 0, 1) : tail - 1.8 * smooth((s - (L - 150)) / 130);
}

export function rng(seed) {       // mulberry32
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCourse(level, seed) {
  const R = rng(seed), L = courseLength(level);
  const c = { level, length: L, fins: [], thorns: [], embers: [], crystals: [], fires: [] };
  const rnd = (a, b) => a + (b - a) * R();
  const fin = (s, a) => c.fins.push({ s, a: wrap(a) });
  const ember = (s, a, h = 1.1) => c.embers.push({ s, a: wrap(a), h });
  const trail = (s, a, n, da = 0, ds = 5) => { for (let i = 0; i < n; i++) ember(s + i * ds, a + da * i); };
  const arch = (s, a) => { for (let i = -3; i <= 3; i++) ember(s + i * 4, a, 4.2 - i * i * 0.33); };

  const patterns = {
    // Blocks of fins, repeated around the body so there is no safe side to camp on.
    rows(s) {
      const folds = 3, a = rnd(0, TAU), n = level > 1 ? 4 : 3;
      for (let k = 0; k < folds; k++) {
        const mid = a + (k * TAU) / folds;
        for (let i = 0; i < n; i++) fin(s + Math.abs(i - (n - 1) / 2) * 3, mid + (i - (n - 1) / 2) * 0.36);
        trail(s - 10, mid + TAU / folds / 2, 5);
      }
      return 6;
    },
    // Staggered fins to weave through.
    slalom(s) {
      const a = rnd(0, TAU), rows = 4, step = 24;
      for (let r = 0; r < rows; r++) for (let k = 0; k < 5; k++) fin(s + r * step, a + (k + (r % 2) / 2) * (TAU / 5));
      for (let k = 0; k < 5; k += 2) trail(s, a + (k + 0.5) * (TAU / 5), 3, 0, 5);
      return rows * step;
    },
    // A cursed bramble all the way round. The only way is up.
    ring(s) {
      c.thorns.push({ s, a: 0, w: Math.PI });
      const a = rnd(0, TAU);
      for (let k = 0; k < 4; k++) arch(s, a + (k * TAU) / 4);
      return 4;
    },
    doubleRing(s) {
      patterns.ring(s);
      const gap = baseSpeed(level) * 1.25;
      patterns.ring(s + gap);
      return gap + 4;
    },
    // Wall of fins with two gaps on opposite sides.
    gate(s) {
      const a = rnd(0, TAU), half = Math.max(0.62, 0.85 - level * 0.04);
      for (let x = half; x < Math.PI - half + 0.01; x += 0.34) { fin(s, a + x); fin(s, a - x); }
      trail(s - 28, a, 9); trail(s - 28, a + Math.PI, 9);
      return 6;
    },
    // Fins wound in a triple helix. Ride the groove.
    helix(s) {
      const a = rnd(0, TAU), dir = R() < 0.5 ? 1 : -1, n = 14;
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
        fin(s + i * 7, a + dir * i * 0.13 + (k * TAU) / 3);
        if (i % 2) ember(s + i * 7, a + dir * i * 0.13 + ((k + 0.5) * TAU) / 3);
      }
      return n * 7;
    },
    // Crystals to slam, guarded by brambles.
    nest(s) {
      const a = rnd(0, TAU);
      for (let k = 0; k < 3; k++) {
        const m = a + (k * TAU) / 3;
        c.crystals.push({ s, a: wrap(m) });
        if (level > 0) c.thorns.push({ s: s - 2, a: wrap(m + TAU / 6), w: 0.45 });
        trail(s - 24, m, 4);
      }
      return 4;
    },
  };

  let bag = [], s = START_S + 130, last = '';
  // The first dragon introduces one idea at a time.
  const intro = level === 0 ? ['rows', 'ring', 'nest', 'gate'] : [];
  const names = ['rows', 'slalom', 'ring', 'gate', 'helix', 'nest'].concat(level > 0 ? ['doubleRing'] : []);
  trail(START_S + 30, 0, 10);
  while (s < L - NECK - 90) {
    let name = intro.shift();
    while (!name) {
      if (!bag.length) bag = names.map(n => [R(), n]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
      name = bag.pop();
      if (name === last) name = '';
    }
    last = name;
    s += patterns[name](s) + speedAt(level, s, L) * Math.max(1.0, 1.35 - level * 0.05);
  }
  const breaths = Math.min(2 + level, 6);
  for (let i = 0; i < breaths; i++) c.fires.push({ s: L * (0.3 + (0.52 * i) / breaths) + rnd(-20, 20) });
  for (const k of ['fins', 'thorns', 'embers', 'crystals', 'fires']) {
    c[k] = c[k].filter(o => o.s < L - NECK).sort((x, y) => x.s - y.s);
  }
  return c;
}
