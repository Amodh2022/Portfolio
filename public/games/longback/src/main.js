import * as THREE from './three.js';
import { makeCourse, radius, speedAt, wrap, clamp, STEER, MAX_SPIN, FIN, THORN_H, CRYSTAL, START_S, NECK } from './course.js';
import { PALETTES, CURSE } from './palettes.js';
import { Dragon, newFrame } from './dragon.js';
import { World } from './world.js';
import { Rider } from './rider.js';
import { Props } from './props.js';
import { Input } from './input.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id);
const canvas = $('view'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 1, 0.3, 5000);
const world = new World(scene), dragon = new Dragon(scene), rider = new Rider(scene), props = new Props(scene);
const input = new Input(canvas, $('boost')), sound = new Sound();

const GRAVITY = 52, JUMP = 20, HEARTS = 3;
const g = { state: 'menu', paused: false, t: 0, level: 0, score: 0, hearts: HEARTS, meter: 0.35, freed: 0 };
let best = 0;
try { best = +localStorage.getItem('longback.best') || 0; } catch { /* storage blocked */ }

const f = newFrame(), ground = newFrame(), c1 = newFrame(), c2 = newFrame();
const v = new THREE.Vector3(), camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camUp = new THREE.Vector3(0, 1, 0);
const blendPos = new THREE.Vector3(), blendLook = new THREE.Vector3(); let blend = 0;

/* ---------- set-up ---------- */

function loadLevel(n, seed = (Math.random() * 2 ** 31) | 0) {
  const pal = PALETTES[n % PALETTES.length], course = makeCourse(n, seed);
  Object.assign(g, {
    level: n, course, pal, s: START_S, a: 0, h: 46, vh: 0, va: 0, air: true, slam: false, boost: false, camA: 0, camH: 46, mult: 1, multT: 0, chain: 0,
    safe: 1.5, slow: 1, lane: null, fireAt: 0, shake: 0, steer: 0, stagger: 0, clock: 0, clockSpeed: 1, hinted: g.hinted || {},
  });
  world.load(pal); dragon.load(course, pal, seed); props.load(course, pal);
  document.documentElement.style.setProperty('--accent', '#' + new THREE.Color(pal.fin).getHexString());
  rider.fresh = true; rider.spin = 0;
}

function play() {
  sound.start(); sound.playing = true;
  Object.assign(g, { score: 0, hearts: HEARTS, meter: 0.35, freed: 0, hinted: {} });
  loadLevel(0); enter('run'); announce(PALETTES[0].name + ' dragon');
}

function enter(state) {
  g.state = state; g.st = 0; input.flush();
  document.body.dataset.state = state;
  $('aim').hidden = true;
}

function setPaused(p) {
  if (p && !['run', 'leap', 'freed'].includes(g.state)) return;
  g.paused = p; $('pausebox').hidden = !p; sound.pause(p); input.clear();
  if (p) $('resume').focus();
}

function cutCamera() { blendPos.copy(camPos); blendLook.copy(camLook); blend = 1; }

/* ---------- feedback ---------- */

function pop(text, big) {
  const e = document.createElement('div'); e.className = 'pop' + (big ? ' big' : ''); e.textContent = text;
  const box = $('pops'); while (box.children.length > 2) box.firstChild.remove();
  box.append(e); setTimeout(() => e.remove(), 900);
}
function announce(text) { const e = $('banner'); e.textContent = text; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
function hint(key, keysText, touchText) {
  if (g.hinted[key]) return;
  g.hinted[key] = true; $('hint').textContent = touch ? touchText : keysText; $('hint').classList.add('show');
  clearTimeout(hint.t); hint.t = setTimeout(() => $('hint').classList.remove('show'), 3600);
}
function award(points, text, big) {
  g.score += points * g.mult;
  if (text) { g.mult = Math.min(9, g.mult + 1); g.multT = 5; pop(`${text} +${points * g.mult}`, big); }
}
function hurt() {
  if (g.safe > 0 || g.boost) return;
  g.hearts--; g.safe = 1.9; g.stagger = 1; g.mult = 1; g.shake = 1; g.vh = Math.max(g.vh, 9); g.air = true; g.slam = false;
  sound.fx('hit'); props.burst(f.pos, 26, [0xff4a2e, 0xfff3dc, 0x14101c], 15, 0.5);
  $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go');
  if (g.hearts <= 0) gameOver();
}
function gameOver() {
  cutCamera(); enter('over'); sound.playing = false; g.lane = null;
  const score = Math.round(g.score), record = score > best;
  if (record) { best = score; try { localStorage.setItem('longback.best', best); } catch { /* storage blocked */ } }
  $('final').textContent = score.toLocaleString();
  $('summary').textContent = `${g.freed} ${g.freed === 1 ? 'dragon' : 'dragons'} freed. ${record ? 'A new best.' : 'Best: ' + best.toLocaleString() + '.'}`;
  setTimeout(() => $('again').focus(), 300);
}

/* ---------- riding ---------- */

function ride(dt) {
  const { course } = g, L = course.length, prev = g.s;
  const neck = g.s > L - NECK;
  // Boost
  const want = input.boost && !neck && (g.boost ? g.meter > 0 : g.meter > 0.2);
  if (want && !g.boost) { sound.fx('boost'); if (!calm) g.shake = 0.35; }
  if (g.boost && !want) g.safe = Math.max(g.safe, 0.5);
  g.boost = want; if (want) g.meter = Math.max(0, g.meter - dt * 0.27);
  g.stagger = Math.max(0, g.stagger - dt * 0.9);
  g.speed = speedAt(g.level, g.s, L) * (g.boost ? 1.6 : 1) * (1 - 0.45 * g.stagger);
  g.s += g.speed * dt;

  // Steering slides you around the body; on the neck the rider lines up with the head.
  const r = radius(g.s, L), top = Math.min(MAX_SPIN, STEER / r);
  g.steer = neck ? 0 : input.steer;
  g.va += (g.steer * top - g.va) * Math.min(1, dt * (g.air ? 8 : 13));
  g.a = wrap(g.a + g.va * dt);
  if (neck) g.a *= Math.exp(-dt * 3.2);

  // Jump, float, slam
  if (input.jump) g.jumpT = 0.13;
  g.jumpT = (g.jumpT || 0) - dt;
  if (g.jumpT > 0 && !g.air) { g.vh = JUMP; g.air = true; g.jumpT = 0; sound.fx('jump'); }
  if (input.slam && g.air && !g.slam && g.h > 0.8) { g.slam = true; g.vh = -62; }
  if (g.air) {
    g.vh -= GRAVITY * (g.vh > 0 && input.float ? 0.72 : 1) * dt; g.h += g.vh * dt;
    if (g.h <= 0) {
      const hard = g.slam || g.vh < -45;
      g.h = 0; g.vh = 0; g.air = g.slam = false;
      dragon.frame(g.s, g.a, 0, f);
      if (hard) { sound.fx('slam'); props.shock(f, 8); if (!calm) g.shake = Math.max(g.shake, 0.5); smash(8); props.burst(f.pos, 12, [0xffffff, g.pal.body], 10, 0.35, 0.6); }
      else { sound.fx('land'); props.burst(f.pos, 4, [0xffffff], 5, 0.25, 0.4); }
    }
  }
  collide(prev, r);
  if (g.state !== 'run') return;
  breathe(dt);
  if (g.state !== 'run') return;

  g.safe -= dt; g.multT -= dt;
  if (g.multT <= 0 && g.mult > 1) { g.mult--; g.multT = 1.6; }
  g.score += (g.s - prev) * 0.5 * g.mult;
  if (g.level === 0) coach();
  if (g.s > L - 34) { cutCamera(); g.from = f.pos.clone(); g.h = 0; enter('leap'); sound.fx('jump'); announce('Break the curse'); g.struck = 0; g.hitQ = 0; }
}

function coach() {
  const ahead = list => list.some(o => o.s > g.s && o.s < g.s + 105);
  hint('steer', 'Left and right arrows slide you all the way around the body', 'Drag left or right to slide all the way around the body');
  if (g.s > START_S + 100 && ahead(g.course.fins)) hint('fins', 'Go around the fins. Closer is worth more.', 'Go around the fins. Closer is worth more.');
  if (ahead(g.course.thorns)) hint('thorns', 'Space to jump the brambles', 'Tap or flick up to jump the brambles');
  if (ahead(g.course.crystals)) hint('crystal', 'Jump, then press Down to slam the crystals', 'Jump, then flick down to slam the crystals');
  if (g.meter > 0.75) hint('boost', 'Hold Shift to boost. You break everything you touch.', 'Hold Boost. You break everything you touch.');
}

function breakCrystal(o) {
  o.done = true; dragon.frame(o.s, o.a, 1.6, c1);
  props.burst(c1.pos, 20, [CURSE, 0xffffff, 0xff8ab8], 17, 0.55); sound.fx('smash');
  g.meter = Math.min(1, g.meter + 0.16); award(250, 'Smash', true);
}
function smash(reach) {
  const r = radius(g.s, g.course.length);
  for (const o of g.course.crystals) if (!o.done && Math.abs(o.s - g.s - 2) < reach && Math.abs(wrap(o.a - g.a)) * r < reach) breakCrystal(o);
}

function collide(prev, r) {
  const { course } = g, lo = prev - 1.1, hi = g.s + 1.1;
  for (const o of course.fins) {
    if (o.s > hi) break;
    if (o.done || o.seen || o.s < lo) continue;
    const d = Math.abs(wrap(o.a - g.a)) * r;
    if (d < FIN.half && g.h < FIN.height) {
      if (g.boost) { o.done = true; dragon.frame(o.s, o.a, 2, c1); props.burst(c1.pos, 10, [g.pal.fin, 0xffffff], 18, 0.6); sound.fx('smash'); award(50); if (!calm) g.shake = Math.max(g.shake, 0.3); }
      else hurt();
      o.seen = true;
    } else if (o.s < g.s - 0.2) {
      o.seen = true;
      if (d < FIN.near && g.h < FIN.height && g.safe <= 0 && !g.boost && g.clock - (g.lastClose || -9) > 0.5) { g.lastClose = g.clock; g.meter = Math.min(1, g.meter + 0.05); sound.fx('close'); award(50, 'Close'); }
    }
  }
  for (const o of course.thorns) {
    if (o.s > hi) break;
    if (o.seen || o.s < lo) continue;
    if (Math.abs(wrap(o.a - g.a)) <= o.w && g.h < THORN_H) { o.seen = true; hurt(); }
  }
  for (const o of course.crystals) {
    if (o.s > hi + 0.6) break;
    if (o.done || o.s < lo - 0.6 || Math.abs(wrap(o.a - g.a)) * r > CRYSTAL.half || g.h > CRYSTAL.height + 1.4) continue;
    if (g.boost || g.slam) breakCrystal(o); else if (g.h < CRYSTAL.height && !o.seen) { o.seen = true; hurt(); }
  }
  for (const o of course.embers) {
    if (o.s > hi + 1) break;
    if (o.done || o.s < lo - 1 || Math.abs(wrap(o.a - g.a)) * r > 2.1 || Math.abs(o.h - g.h - 0.9) > 2.2) continue;
    o.done = true; g.chain = g.clock - (g.lastEmber || -9) < 0.6 ? g.chain + 1 : 0; g.lastEmber = g.clock;
    g.meter = Math.min(1, g.meter + 0.025); g.multT = Math.max(g.multT, 1.5); award(10); sound.fx('ember', Math.min(g.chain, 9));
    dragon.frame(o.s, o.a, o.h, c1); props.burst(c1.pos, 3, [0xfff27a, 0xffffff], 8, 0.28, 0.4);
  }
}

function breathe(dt) {
  const next = g.course.fires[g.fireAt];
  if (!g.lane && next && g.s > next.s) {
    g.fireAt++; g.lane = { a: g.a, w: Math.min(9 + g.level, 14), t: 0, warn: Math.max(1.35 - g.level * 0.05, 1), burn: 1.2 };
    sound.fx('warn'); pop('Fire!', true);
  }
  const l = g.lane;
  if (l) {
    const was = l.t; l.t += dt;
    if (was <= l.warn && l.t > l.warn) { sound.fx('fire'); if (!calm) g.shake = 0.6; }
    if (l.t > l.warn + l.burn) g.lane = null;
  }
  dragon.roar += ((l && l.t > l.warn - 0.2 ? 1 : 0) - dragon.roar) * Math.min(1, dt * 6);
}

/* ---------- finale ---------- */

const AIM = 1.75;                       // seconds into the leap when the ring closes
function leap(dt) {
  dragon.frame(dragon.L - 3, 0, 0, c1);
  const gem = dragon.gemPos;
  if (!g.struck) {
    const u = clamp(g.st / AIM, 0, 1.25), e = 1 - (1 - Math.min(u, 1)) ** 2;
    v.copy(gem).addScaledVector(c1.up, 15).addScaledVector(c1.fwd, -7);
    f.pos.copy(g.from).lerp(v, e).addScaledVector(c1.up, Math.sin(Math.min(u, 1) * Math.PI) * 7);
    f.up.copy(c1.up); f.fwd.copy(c1.fwd); f.right.copy(c1.right);
    const aim = $('aim'); aim.hidden = false;
    v.copy(gem).project(camera);
    aim.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px)`;
    $('ring').style.transform = `scale(${1 + Math.max(0, 1 - u) * 3.2})`;
    if ((input.act && u > 0.45) || u >= 1.2) {
      const off = Math.abs(u - 1);
      g.hitQ = u >= 1.2 ? 0 : off < 0.06 ? 2 : off < 0.17 ? 1 : 0;
      g.struck = g.st; g.from.copy(f.pos); aim.hidden = true; g.slam = true; sound.fx('close');
    }
  } else {
    const u = (g.st - g.struck) / 0.24;
    f.pos.copy(g.from).lerp(gem, Math.min(1, u * u));
    if (u >= 1) {
      cutCamera(); enter('freed'); g.freed++; dragon.gem.visible = false; g.slam = false; g.shake = calm ? 0 : 1.4;
      g.hearts = Math.min(HEARTS, g.hearts + 1);
      props.burst(gem, 120, [CURSE, 0xffffff, 0xff8ab8, 0xfff27a], 46, 1.3, 2); props.shock(c1, 60);
      sound.fx('slam'); sound.fx('smash'); sound.fx('roar'); sound.fx('free');
      const pts = [500, 1000, 2500][g.hitQ]; g.score += pts;
      pop(`${['Curse broken', 'Clean hit', 'Perfect strike'][g.hitQ]} +${pts}`, true); announce(`${g.pal.name} dragon freed`);
    }
  }
}

function freed(dt) {
  const u = g.st;
  dragon.glow = 0.75 * Math.max(0, Math.sin(Math.min(u * 1.4, Math.PI))) ** 0.6;
  dragon.roar = Math.min(1, u * 2);
  dragon.frame(dragon.L - 3, 0, 0, c1);
  f.pos.copy(dragon.gemPos).addScaledVector(c1.up, 4 + u * 17 - u * u * 3.2).addScaledVector(c1.fwd, u * 6).addScaledVector(c1.right, u * 4);
  f.up.copy(c1.up); f.fwd.copy(c1.fwd); f.right.copy(c1.right);
  if (Math.random() < dt * 22) { dragon.frame(dragon.L - 20 - Math.random() * 150, Math.random() * 6.28, 1, c2); props.burst(c2.pos, 6, [0xfff27a, 0xffffff, g.pal.fin], 13, 0.8, 1.6, c2.up.clone().multiplyScalar(14)); }
  $('wipe').classList.toggle('on', u > 3.1);
  if (u > 3.75) { loadLevel(g.level + 1); enter('run'); blend = 0; announce(g.pal.name + ' dragon'); setTimeout(() => $('wipe').classList.remove('on'), 120); }
}

/* ---------- camera ---------- */

function aimCamera(dt) {
  let fov = 72;
  const tall = innerHeight > innerWidth;
  if (g.state === 'menu' || g.state === 'over') {
    dragon.frame(dragon.L - 8, 0, 0, c1);
    const q = Math.sin(g.t * 0.16) * 0.22 + (g.state === 'over' ? 0.5 : 0), d = tall ? 74 : 50;
    camPos.copy(c1.pos).addScaledVector(c1.fwd, d * Math.cos(0.62 + q)).addScaledVector(c1.right, d * Math.sin(0.62 + q)).addScaledVector(WORLD_UP, 3);
    camLook.copy(c1.pos).addScaledVector(WORLD_UP, tall ? -15 : -3);
    if (!tall) { v.copy(camLook).sub(camPos).cross(WORLD_UP).normalize(); camLook.addScaledVector(v, -15); }
    camUp.copy(g.state === 'over' ? c1.up : WORLD_UP); fov = 58;
  } else if (g.state === 'run') {
    const k = 1 - Math.exp(-dt * 7.5);
    g.camA = wrap(g.camA + wrap(g.a - g.camA) * k); g.camH += (g.h - g.camH) * (1 - Math.exp(-dt * 9));
    const back = tall ? 12.5 : 10;
    dragon.frame(g.s - back, g.camA, 5 + Math.min(g.camH * 0.55, 26), c1); dragon.frame(g.s + 22, g.camA, 1.6 + Math.min(g.camH * 0.2, 6), c2);
    // Keep the camera a fixed height off the scales even where the tail is thin.
    camPos.copy(c1.pos); camLook.copy(c2.pos);
    camUp.lerp(f.up, 1 - Math.exp(-dt * 10)).normalize();
    fov = 74 + (g.boost && !calm ? 20 : 0) + (tall ? 10 : 0);
  } else {
    dragon.frame(dragon.L - 3, 0, 0, c1);
    if (g.state === 'leap') camPos.copy(dragon.gemPos).addScaledVector(c1.fwd, -36).addScaledVector(c1.up, 20).addScaledVector(c1.right, 20);
    else camPos.copy(dragon.gemPos).addScaledVector(c1.fwd, 44 + g.st * 8).addScaledVector(c1.up, 9).addScaledVector(c1.right, 26 - g.st * 9);
    camLook.copy(dragon.gemPos).lerp(f.pos, g.state === 'leap' ? 0.48 : 0.12);
    camUp.lerp(c1.up, 1 - Math.exp(-dt * 4)).normalize(); fov = tall ? 84 : 66;
  }
  if (blend > 0) {
    blend = Math.max(0, blend - dt / 0.55); const e = blend * blend * (3 - 2 * blend);
    camPos.lerp(blendPos, e); camLook.lerp(blendLook, e);
  }
  camera.position.copy(camPos);
  g.shake = Math.max(0, g.shake - dt * 2.4);
  if (g.shake > 0 && !calm) { const m = g.shake * g.shake * 0.9; camera.position.add(v.set((Math.random() - 0.5) * m, (Math.random() - 0.5) * m, (Math.random() - 0.5) * m)); }
  camera.up.copy(camUp); camera.lookAt(camLook);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); }
}
const WORLD_UP = new THREE.Vector3(0, 1, 0);

/* ---------- HUD ---------- */

const path = $('spine'), pathLen = path.getTotalLength(), dots = Array.from({ length: 201 }, (_, i) => path.getPointAtLength(pathLen * i / 200));
let shown = {}, scoreAt = -1;
function set(id, key, val, apply) { if (shown[id + key] !== val) { shown[id + key] = val; apply($(id), val); } }
function hud() {
  if (!(g.t - scoreAt < 0.1 && g.t >= scoreAt)) { scoreAt = g.t; set('score', 't', Math.round(g.score).toLocaleString(), (e, x) => { e.textContent = x; }); }
  set('mult', 't', g.mult > 1 ? '×' + g.mult : '', (e, x) => { e.textContent = x; });
  set('hearts', 'n', g.hearts, (e, x) => { e.setAttribute('aria-label', `${Math.max(0, x)} of ${HEARTS} lives`); [...e.children].forEach((c, i) => c.classList.toggle('lost', i >= x)); });
  set('meter', 'w', Math.round(g.meter * 100), (e, x) => { e.style.setProperty('--m', x / 100); });
  set('meter', 'r', g.meter > 0.2 || g.boost, (e, x) => e.classList.toggle('ready', x));
  set('dot', 'p', Math.round(200 * clamp(g.s / g.course.length, 0, 1)), (e, x) => { e.setAttribute('cx', dots[x].x); e.setAttribute('cy', dots[x].y); });
}

/* ---------- loop ---------- */

const lines = $('lines').getContext('2d');
function speedLines(dt) {
  const c = lines.canvas, on = g.state === 'run' && g.boost && !calm;
  c.hidden = !on; if (!on) return;
  if (c.width !== innerWidth || c.height !== innerHeight) { c.width = innerWidth; c.height = innerHeight; }
  const w = c.width, h = c.height, R = Math.hypot(w, h) / 2;
  lines.clearRect(0, 0, w, h); lines.fillStyle = '#' + new THREE.Color(g.pal.sun).lerp(new THREE.Color(g.pal.fin), g.pal.name === 'Moon' ? 0 : 0.45).getHexString();
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * 6.283, r = R * (0.62 + Math.random() * 0.3), k = 0.003 + Math.random() * 0.006;
    lines.beginPath(); lines.moveTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
    lines.lineTo(w / 2 + Math.cos(a - k) * R * 1.1, h / 2 + Math.sin(a - k) * R * 1.1); lines.lineTo(w / 2 + Math.cos(a + k) * R * 1.1, h / 2 + Math.sin(a + k) * R * 1.1); lines.fill();
  }
}

function step(dt) {
  g.t += dt; g.st = (g.st || 0) + dt; g.clock += dt;
  dragon.update(g.t);
  if (g.state === 'run') { ride(dt); if (g.state === 'run' || g.state === 'over') dragon.frame(g.s, g.a, g.h, f); }
  else if (g.state === 'leap') leap(dt);
  else if (g.state === 'freed') freed(dt);
  else if (g.state === 'over') { g.h += (g.vh -= 30 * dt) * dt; dragon.frame(g.s, g.a, Math.max(g.h, 0), f); f.pos.addScaledVector(f.right, g.st * 14); }
  else { g.s = dragon.L - 40; g.a = 0; g.h = 0; dragon.frame(g.s, 0, 0, f); }

  const onBody = g.state === 'run' || g.state === 'menu';
  if (onBody) dragon.frame(g.s, g.a, 0, ground);
  rider.pose(f, onBody ? ground : null, {
    steer: g.state === 'run' ? g.steer : 0, h: g.h, vh: g.state === 'run' ? g.vh : 0, air: !onBody || g.air && g.state === 'run', slam: g.slam, boost: g.boost && g.state === 'run',
    trick: g.state === 'freed' || g.state === 'over' || (g.state === 'run' && g.h > 9), blink: g.state === 'run' && g.stagger > 0 && Math.sin(g.t * 50) > 0.2,
  }, dt, g.t);
  props.update(dragon, g.s, g.t, dt);
  if (props.updateFire(dragon, g.state === 'run' ? g.lane : null, g.s, g.t) && Math.abs(wrap(g.lane.a - g.a)) * radius(g.s, dragon.L) < g.lane.w / 2 - 0.3) hurt();
  aimCamera(dt);
  world.update(g.t, camera.position, camUp);
  sound.energy = g.state === 'run' ? clamp(g.level * 0.15 + g.s / dragon.L * 0.5 + (g.boost ? 0.4 : 0), 0, 1) : 0.2;
  input.flush();
}

// Start no sharper than about 3.7 million pixels, then drop resolution on machines that cannot hold about 50 fps.
const sharpest = () => Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.7e6 / (innerWidth * innerHeight)));
let last = 0, ratio = sharpest(), spent = 0, count = 0, before = null;
function pace(raw) {
  if (raw > 0.5) { spent = count = 0; return; }              // came back from another tab
  spent += raw; count++;
  if (spent < 0.8 || count < 8) return;
  const avg = spent / count; spent = count = 0;
  if (before) {
    if (avg > before.avg * 0.93) { ratio = before.ratio; before = null; pace.done = true; resize(); return; }   // fewer pixels did not help
    before = null;
  }
  if (avg > 0.02 && ratio > 0.6 && !pace.done) { before = { avg, ratio }; ratio = Math.max(0.6, ratio * 0.75); resize(); }
}
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  if (g.paused) return;
  step(clamp(raw, 0.001, 0.045));
  if (document.body.dataset.state !== 'menu') hud();
  speedLines();
  renderer.render(scene, camera);
  pace(raw);
}
function resize() {
  renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

$('play').onclick = play; $('again').onclick = play; $('resume').onclick = () => setPaused(false);
$('quit').onclick = () => { setPaused(false); sound.playing = false; $('wipe').classList.remove('on'); loadLevel(0, 8); g.h = 0; g.lane = null; enter('menu'); showBest(); };
$('pause').onclick = () => setPaused(true);
$('mute').onclick = () => { sound.mute(!sound.muted); $('mute').setAttribute('aria-pressed', sound.muted); $('mute').title = sound.muted ? 'Unmute' : 'Mute'; };
// Hand the keyboard back to the game, or Space would press the button again.
for (const id of ['mute', 'pause', 'play', 'again', 'resume', 'boost']) $(id).addEventListener('click', e => e.currentTarget.blur());
addEventListener('keydown', e => {
  if (e.code === 'Escape' || e.code === 'KeyP') setPaused(!g.paused);
  if (e.code === 'KeyM') $('mute').click();
  if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && g.state === 'over') play();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
const showBest = () => { $('best').textContent = best ? `Best ride: ${best.toLocaleString()}` : ''; };

loadLevel(0, 8); g.h = 0; enter('menu'); showBest(); aimCamera(0.016);
$('play').disabled = false; $('play').textContent = 'Ride'; $('play').focus({ preventScroll: true });
// Draw the fire and shockwave once while the menu loads, so their first use does not stall the ride.
props.fire.visible = props.wave.visible = true; renderer.render(scene, camera); props.fire.visible = props.wave.visible = false;
requestAnimationFrame(frame);
globalThis.longback = { g, input, step, loadLevel, enter, play, dragon };   // handy from the console, used by tests/smoke.mjs
