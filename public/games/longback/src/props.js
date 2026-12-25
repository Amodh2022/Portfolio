import * as THREE from './three.js';
import { toon, inkMaterial, inkGeometry, bladeGeometry } from './toon.js';
import { newFrame } from './dragon.js';
import { radius, FIN } from './course.js';
import { CURSE } from './palettes.js';

const BACK = 30, AHEAD = 470;

// A pool of identical instances with a matching outline pass.
class Pool {
  constructor(scene, geo, mat, max, ink) {
    this.max = max; this.n = 0;
    this.mesh = new THREE.InstancedMesh(geo, mat, max); this.all = [this.mesh];
    if (ink) { const o = new THREE.InstancedMesh(inkGeometry(geo), inkMaterial(ink), max); o.instanceMatrix = this.mesh.instanceMatrix; this.all.push(o); }
    for (const m of this.all) { m.frustumCulled = false; scene.add(m); }
  }
  put(m) { if (this.n < this.max) this.mesh.setMatrixAt(this.n++, m); }
  // Send only the instances in use, not the whole pool.
  flush() {
    for (const m of this.all) m.count = this.n;
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, this.n) * a.itemSize); a.needsUpdate = true; }
    this.n = 0;
  }
}

export class Props {
  constructor(scene) {
    this.finMat = toon(0xffffff);
    this.fins = new Pool(scene, bladeGeometry(FIN.height + 0.7, 3.4, 0.45), this.finMat, 420, 0.1);
    this.thorns = new Pool(scene, new THREE.ConeGeometry(0.62, 2.3, 5).translate(0, 0.9, 0), toon(0x3a1440), 700, 0.07);
    this.tips = new Pool(scene, new THREE.ConeGeometry(0.3, 0.95, 5).translate(0, 1.75, 0), new THREE.MeshBasicMaterial({ color: CURSE }), 700);
    this.embers = new Pool(scene, new THREE.OctahedronGeometry(0.62), new THREE.MeshBasicMaterial({ color: 0xfff27a }), 260, 0.12);
    this.crystals = new Pool(scene, new THREE.OctahedronGeometry(1).scale(1.15, 2.4, 1.15).translate(0, 1.6, 0), toon(CURSE, { emissive: 0x7a0838 }), 90, 0.1);
    this.shards = new Pool(scene, new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 500, 0.14);
    this.shards.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(1500), 3);
    this.bits = [];

    this.wave = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    this.wave.visible = false; scene.add(this.wave);

    // Fire lane: a strip that follows the body from the head down past the rider.
    this.seg = 90; this.wid = 8;
    const g = new THREE.PlaneGeometry(1, 1, this.wid, this.seg);
    this.fireU = { t: { value: 0 }, burn: { value: 0 }, front: { value: 1 } };
    this.fire = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.fireU, transparent: true, side: THREE.DoubleSide, depthWrite: false,
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec2 v; uniform float t, burn, front;
        float n(vec2 p){ return .5 + .25 * sin(p.x * 3.1 + 2. * sin(p.y * 1.3)) + .25 * sin(p.y * 2.3 + 1.7 * sin(p.x * 1.9 + t)); }
        void main(){
          float e = abs(v.x - .5) * 2.;
          if (burn < .5) {
            float d = step(.5, fract(v.y * 60. + e * 1.2 + t * 3.));
            float a = max(step(.88, e), d * .55) * (.55 + .45 * sin(t * 22.));
            gl_FragColor = vec4(1., .16, .1, a * .85); return;
          }
          if (v.y < front) discard;
          float f = n(vec2(v.x * 7., v.y * 90. + t * 26.)) + (1. - e) * .9;
          if (f < .55) discard;
          vec3 c = f < .8 ? vec3(.85, .1, .05) : f < 1.08 ? vec3(1., .45, .06) : f < 1.4 ? vec3(1., .82, .2) : vec3(1., .98, .82);
          gl_FragColor = vec4(c, 1.);
        }`,
    }));
    this.fire.frustumCulled = false; this.fire.visible = false; scene.add(this.fire);
  }

  load(course, palette) {
    this.c = course; this.finMat.color.set(palette.fin); this.bits.length = 0; this.fire.visible = this.wave.visible = false;
    // Expand each bramble arc into individual thorns.
    this.spikes = course.thorns.flatMap((o, j) => {
      const r = radius(o.s, course.length), n = Math.max(3, Math.round((o.w * 2 * r) / 1.0));
      return Array.from({ length: n }, (_, i) => ({ s: o.s + ((i * 7) % 3 - 1) * 0.45, a: o.a - o.w + ((i + 0.5) / n) * 2 * o.w, k: 0.8 + ((i * 5 + j) % 4) * 0.13, q: ((i * 3) % 5 - 2) * 0.2 }));
    });
  }

  burst(pos, n, colors, speed = 14, size = 0.4, life = 0.9, bias = null) {
    for (let i = 0; i < n; i++) {
      if (this.bits.length > 490) this.bits.shift();
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      if (bias) v.add(bias);
      this.bits.push({ p: pos.clone(), v, q: new THREE.Vector3(Math.random() * 6, Math.random() * 6, 0), size: size * (0.6 + Math.random() * 0.9), t: 0, life: life * (0.6 + Math.random() * 0.7), c: new THREE.Color(colors[i % colors.length]) });
    }
  }
  shock(f, size) { this.wave.visible = true; this.waveT = 0; this.waveSize = size; this.waveF = { pos: f.pos.clone(), right: f.right.clone(), up: f.up.clone(), fwd: f.fwd.clone() }; }

  update(dragon, s, t, dt) {
    const put = (pool, o, h, lean, sx, sy, sz, spin = 0) => {
      dragon.frame(o.s, o.a, h, F);
      M.makeBasis(F.right, F.up, Z.copy(F.fwd).negate()).setPosition(F.pos);
      if (spin) M.multiply(M2.makeRotationY(spin));
      if (lean) M.multiply(M2.makeRotationX(lean));
      pool.put(M.scale(V.set(sx, sy, sz)));
    };
    const near = o => o.s > s - BACK && o.s < s + AHEAD;
    for (const o of this.c.fins) if (near(o) && !o.done) put(this.fins, o, 0, 0, 1, 1, 1);
    for (const o of this.spikes) if (near(o)) { put(this.thorns, o, 0, o.q, o.k, o.k, o.k); this.tips.put(M); }
    for (const o of this.c.embers) if (near(o) && !o.done) put(this.embers, o, o.h + 0.12 * Math.sin(t * 5 + o.s), 0, 0.8, 1.15, 0.8, t * 3 + o.s);
    for (const o of this.c.crystals) if (near(o) && !o.done) { put(this.crystals, o, 0, 0, 1, 1, 1, 0.4); put(this.crystals, { s: o.s + 0.7, a: o.a + 0.16 }, 0, 0.3, 0.6, 0.6, 0.6, 1); put(this.crystals, { s: o.s - 0.5, a: o.a - 0.17 }, 0, -0.35, 0.55, 0.5, 0.55, 2); }

    let i = 0;
    this.bits = this.bits.filter(b => (b.t += dt) < b.life);
    for (const b of this.bits) {
      b.p.addScaledVector(b.v, dt); b.v.multiplyScalar(1 - 1.6 * dt);
      const k = b.size * (1 - b.t / b.life);
      Q.setFromEuler(E.set(b.q.x + b.t * 7, b.q.y + b.t * 5, 0));
      this.shards.put(M.compose(b.p, Q, V.set(k, k, k))); this.shards.mesh.setColorAt(i++, b.c);
    }
    for (const p of [this.fins, this.thorns, this.tips, this.embers, this.crystals, this.shards]) p.flush();

    if (this.wave.visible) {
      const k = (this.waveT += dt) / 0.4;
      if (k >= 1) this.wave.visible = false;
      else {
        const f = this.waveF, r = this.waveSize * (0.2 + 0.8 * Math.sqrt(k));
        this.wave.matrixAutoUpdate = false;
        this.wave.matrix.makeBasis(f.right, f.up, Z.copy(f.fwd).negate()).setPosition(V.copy(f.pos).addScaledVector(f.up, 0.5)).scale(Z.set(r, 1, r));
        this.wave.material.opacity = 1 - k;
      }
    }
  }

  // Returns true while flames cover the rider's position.
  updateFire(dragon, lane, s, t) {
    this.fire.visible = !!lane;
    if (!lane) return false;
    const s0 = s - 14, len = 360, p = this.fire.geometry.attributes.position, burn = lane.t > lane.warn;
    const u = this.fireU; u.t.value = t; u.burn.value = burn ? 1 : 0;
    const front = burn ? 1 - (lane.t - lane.warn) / 0.35 : 1; u.front.value = front;
    for (let i = 0; i <= this.seg; i++) {
      const v = 1 - i / this.seg, d = v * v, ss = Math.min(s0 + d * len, dragon.L - 4);
      const r = radius(ss, dragon.L), half = lane.w / 2 / r;
      for (let j = 0; j <= this.wid; j++) {
        const x = j / this.wid - 0.5, k = i * (this.wid + 1) + j;
        dragon.frame(ss, lane.a + x * 2 * half, burn ? 0.4 + 2.6 * (1 - 4 * x * x) * (0.75 + 0.25 * Math.sin(ss * 0.6 + t * 30)) : 0.14, F);
        p.setXYZ(k, F.pos.x, F.pos.y, F.pos.z);
        this.fire.geometry.attributes.uv.setXY(k, j / this.wid, d);
      }
    }
    p.needsUpdate = this.fire.geometry.attributes.uv.needsUpdate = true;
    return burn && front < 14 / len;
  }
}
const F = newFrame(), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), V = new THREE.Vector3(), Z = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();
