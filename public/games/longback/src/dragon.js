import * as THREE from './three.js';
import { radius, rng } from './course.js';
import { toon, inked, taperTube, bladeGeometry, css } from './toon.js';
import { CURSE } from './palettes.js';

const DS = 4, RAD = 36, MAX = 610;

function scaleTexture(p) {
  const W = 1024, H = 512, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), R = rng(7), cols = 26, rows = 14, cw = W / cols, rh = H / rows;
  const tint = hex => { const c = new THREE.Color(hex); c.offsetHSL((R() - 0.5) * 0.025, 0, (R() - 0.5) * 0.07); return '#' + c.getHexString(); };
  const colors = [];
  for (let r = 0; r < rows; r++) colors.push(Array.from({ length: cols }, () => tint(R() < 0.72 ? p.body : p.alt)));
  g.fillStyle = css(p.alt); g.fillRect(0, 0, W, H);
  g.lineWidth = 4; g.strokeStyle = '#14101c';
  // Bottom of the canvas is the tail end; each row overlaps the one behind it.
  for (let r = rows + 1; r >= -2; r--) for (let c = -1; c <= cols; c++) {
    const rr = (r + rows * 2) % rows, x = (c + (rr % 2) / 2 + 0.5) * cw, y = r * rh;
    g.beginPath();
    g.moveTo(x - cw / 2, y - rh); g.lineTo(x - cw / 2, y + rh * 0.35);
    g.quadraticCurveTo(x - cw * 0.42, y + rh * 0.95, x, y + rh * 1.25);
    g.quadraticCurveTo(x + cw * 0.42, y + rh * 0.95, x + cw / 2, y + rh * 0.35);
    g.lineTo(x + cw / 2, y - rh); g.closePath();
    g.fillStyle = colors[rr][(c + cols) % cols]; g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.2)';
    g.beginPath(); g.ellipse(x - cw * 0.17, y + rh * 0.55, cw * 0.07, rh * 0.3, 0.25, 0, 7); g.fill();
  }
  // Belly plates, half way round the body.
  const bw = W * 0.2, bx = W / 2 - bw / 2, plates = 6, ph = H / plates;
  for (let r = plates; r >= -1; r--) {
    g.beginPath();
    g.moveTo(bx, (r - 1) * ph); g.lineTo(bx, r * ph + ph * 0.1);
    g.quadraticCurveTo(W / 2, r * ph + ph * 0.7, bx + bw, r * ph + ph * 0.1);
    g.lineTo(bx + bw, (r - 1) * ph); g.closePath();
    g.fillStyle = css(p.belly); g.fill(); g.lineWidth = 6; g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// The body is posed on the graphics card: the processor only sends the spine, one texel per ring (point + radius, N, B).
// Vertex "position" holds (ring, cos, sin); grow pushes the outline shell outwards.
function posed(mat, spine, grow = 0) {
  mat.onBeforeCompile = s => {
    s.uniforms.spine = { value: spine };
    s.vertexShader = 'uniform highp sampler2D spine;\nvec4 ring(int row) { return texelFetch(spine, ivec2(int(position.x + .5), row), 0); }\nvec3 outward() { return ring(1).xyz * position.y + ring(2).xyz * position.z; }\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = outward();')
      .replace('#include <begin_vertex>', `vec4 at = ring(0); vec3 transformed = at.xyz + outward() * (at.w + ${grow.toFixed(3)});`);
  };
  mat.customProgramCacheKey = () => 'posed' + grow;
  return mat;
}

export class Dragon {
  constructor(scene) {
    this.group = new THREE.Group(); scene.add(this.group);
    for (const k of ['P', 'T', 'N', 'B']) this[k] = new Float32Array(MAX * 3);
    const geo = this.geo = new THREE.BufferGeometry(), nv = MAX * (RAD + 1);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
    for (let i = 0; i < MAX; i++) for (let j = 0; j <= RAD; j++) geo.attributes.position.setXYZ(i * (RAD + 1) + j, i, COS[j], SIN[j]);
    this.spine = new THREE.DataTexture(new Float32Array(MAX * 3 * 4), MAX, 3, THREE.RGBAFormat, THREE.FloatType);
    const idx = [];
    for (let i = 0; i < MAX - 1; i++) for (let j = 0; j < RAD; j++) {
      const a = i * (RAD + 1) + j, b = a + RAD + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    geo.setIndex(idx);
    this.mat = posed(toon(0xffffff), this.spine);
    const body = new THREE.Mesh(geo, this.mat), ink = new THREE.Mesh(geo, posed(new THREE.MeshBasicMaterial({ color: 0x14101c, side: THREE.BackSide }), this.spine, 0.16));
    body.frustumCulled = ink.frustumCulled = false;
    this.group.add(body, ink);
    this.head = null;
    this.glow = 0;
  }

  load(course, palette, seed) {
    const R = rng(seed);
    this.L = course.length; this.level = course.level; this.palette = palette;
    this.phase = Array.from({ length: 5 }, () => R() * 6.28);
    this.wild = Math.min(1 + course.level * 0.07, 1.35);
    this.count = Math.floor(this.L / DS) + 1;
    this.R = Float32Array.from({ length: this.count }, (_, i) => radius(i * DS, this.L));
    this.mat.map?.dispose();
    this.mat.map = scaleTexture(palette); this.mat.needsUpdate = true;
    const uv = this.geo.attributes.uv;
    for (let i = 0; i < this.count; i++) for (let j = 0; j <= RAD; j++) uv.setXY(i * (RAD + 1) + j, j / RAD, (i * DS) / 22);
    uv.needsUpdate = true;
    this.geo.setDrawRange(0, (this.count - 1) * RAD * 6);
    this.glow = 0;
    if (this.head) { this.group.remove(this.head); this.head.traverse(m => m.geometry?.dispose()); }
    this.buildHead(palette);
    this.update(0);
  }

  // Integrate the spine from the tail so arc length stays exact however hard it writhes.
  update(t) {
    const { P, T, N, B, R, phase: f, wild: w, count } = this;
    const roll = Math.min(0.35 + this.level * 0.2, 1.1);
    let x = 0, y = 0, z = 0, nx = 0, ny = 1, nz = 0;
    const tex = this.spine.image.data, n1 = MAX * 4, b1 = MAX * 8;
    for (let i = 0, k = 0; i < count; i++, k += 3) {
      const s = i * DS;
      const yaw = w * (0.72 * Math.sin(0.0105 * s - 0.25 * t + f[0]) + 0.3 * Math.sin(0.023 * s - 0.4 * t + f[1]));
      const pit = w * (0.5 * Math.sin(0.0085 * s - 0.22 * t + f[2]) + 0.24 * Math.sin(0.019 * s - 0.35 * t + f[3]));
      const cp = Math.cos(pit), tx = cp * Math.cos(yaw), ty = Math.sin(pit), tz = cp * Math.sin(yaw);
      P[k] = x; P[k + 1] = y; P[k + 2] = z;
      x += tx * DS; y += ty * DS; z += tz * DS;
      const d = nx * tx + ny * ty + nz * tz;
      nx -= d * tx; ny -= d * ty; nz -= d * tz;
      const l = 1 / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l;
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      const q = roll * Math.sin(0.007 * s + f[4]), cq = Math.cos(q), sq = Math.sin(q);
      T[k] = tx; T[k + 1] = ty; T[k + 2] = tz;
      N[k] = nx * cq + bx * sq; N[k + 1] = ny * cq + by * sq; N[k + 2] = nz * cq + bz * sq;
      B[k] = bx * cq - nx * sq; B[k + 1] = by * cq - ny * sq; B[k + 2] = bz * cq - nz * sq;
      const q4 = i * 4; tex[q4 + 3] = R[i];
      for (let c = 0; c < 3; c++) { tex[q4 + c] = P[k + c]; tex[n1 + q4 + c] = N[k + c]; tex[b1 + q4 + c] = B[k + c]; }
    }
    this.spine.needsUpdate = true;
    this.mat.emissive.setHex(0xffc84a).multiplyScalar(this.glow);
    this.placeHead(t);
  }

  // World frame at (s, a, h): position, up (away from the scales), forward and right.
  frame(s, a, h, out) {
    const i = Math.min(Math.max(s / DS, 0), this.count - 1.001), k0 = Math.floor(i) * 3, u = i - Math.floor(i);
    const mix = (A, v) => v.set(A[k0] + (A[k0 + 3] - A[k0]) * u, A[k0 + 1] + (A[k0 + 4] - A[k0 + 1]) * u, A[k0 + 2] + (A[k0 + 5] - A[k0 + 2]) * u);
    mix(this.T, out.fwd).normalize(); mix(this.N, out.up); mix(this.B, out.right);
    const r = this.R[k0 / 3] + (this.R[k0 / 3 + 1] - this.R[k0 / 3]) * u;
    out.up.multiplyScalar(Math.cos(a)).addScaledVector(out.right, Math.sin(a)).normalize();
    out.right.crossVectors(out.fwd, out.up).normalize();
    mix(this.P, out.pos).addScaledVector(out.up, r + h).addScaledVector(out.fwd, s < 0 ? s : s > this.L ? s - this.L : 0);
    return out;
  }

  placeHead(t) {
    const f = this.frame(this.L - 3, 0, 0, F);
    f.pos.addScaledVector(f.up, -this.R[this.count - 1]);
    M.makeBasis(f.right, f.up, V.copy(f.fwd).negate());
    this.head.position.copy(f.pos);
    this.head.quaternion.setFromRotationMatrix(M);
    this.head.updateMatrixWorld();
    this.jaw.rotation.x = -0.32 - 0.1 * Math.sin(t * 1.7) - this.roar * 0.35;
    this.whiskers.forEach((m, i) => { m.rotation.y = (i ? -1 : 1) * 0.18 * Math.sin(t * 1.9 + i); m.rotation.x = 0.12 * Math.sin(t * 1.3 + i); });
    this.gem.rotation.y = t * 1.6;
    this.halo.scale.setScalar(1 + 0.12 * Math.sin(t * 6));
    this.gem.getWorldPosition(this.gemPos);
  }

  buildHead(p) {
    const h = this.head = new THREE.Group(); this.group.add(h);
    this.roar = 0; this.gemPos ??= new THREE.Vector3();
    const skin = toon(p.body), alt = toon(p.alt), fin = toon(p.fin), pale = toon(p.belly), bone = toon(0xfff4dc), mouth = toon(0x8a1430);
    const sph = new THREE.SphereGeometry(1, 28, 20);
    const add = (par, geo, mat, pos, scale = [1, 1, 1], rot = [0, 0, 0], ink = 0.16) => {
      const g = geo.clone().scale(...scale); g.computeVertexNormals();
      const m = inked(g, mat, ink); m.position.set(...pos); m.rotation.set(...rot); par.add(m); return m;
    };
    add(h, sph, skin, [0, 0.4, -2], [6.4, 5.6, 8.5]);
    add(h, sph, skin, [0, -0.2, -11], [4.1, 2.7, 8]);
    add(h, sph, alt, [0, 1.9, -11], [1.7, 1.5, 6.4]);
    for (const x of [-1, 1]) {
      add(h, sph, skin, [x * 2.1, 1.1, -17], [1.5, 1.3, 1.7]);
      add(h, sph, mouth, [x * 2.3, 1.5, -18.3], [0.55, 0.5, 0.5], [0, 0, 0], 0);
      add(h, sph, skin, [x * 4.6, -1.8, -3.5], [2.7, 2.6, 4]);
      add(h, sph, new THREE.MeshBasicMaterial({ color: 0xffe14a }), [x * 4.15, 2.3, -8], [1.25, 1.3, 1.7], [0, x * 0.35, 0]);
      add(h, sph, new THREE.MeshBasicMaterial({ color: 0x14101c }), [x * 5.05, 2.3, -8.5], [0.4, 1.05, 0.5], [0, x * 0.35, 0], 0);
      add(h, sph, fin, [x * 4.1, 4.1, -7.6], [1.7, 0.95, 3.5], [0.3, x * 0.3, x * -0.35]);
      // Antlers
      const horn = pts => add(h, taperTube(pts.map(q => [q[0] * x, q[1], q[2]]), 1.05, 0.12), bone, [0, 0, 0]);
      horn([[3, 4.6, -1], [4.6, 9, 3], [5.2, 12, 10], [8, 16, 17]]);
      h.add(inked(taperTube([[4.9 * x, 10.4, 5.6], [7.6 * x, 13, 6], [9 * x, 16.5, 9]], 0.65, 0.08), bone, 0.14));
      // Side frills
      for (let i = 0; i < 4; i++) {
        const b = inked(bladeGeometry(8 - i * 0.9, 5, 0.3), fin, 0.14);
        b.position.set(x * 5, 1.6 - i * 1.9, 0.5 + i * 0.4); b.rotation.set(0.75, 0, x * -(1.0 + i * 0.32)); h.add(b);
      }
      for (let i = 0; i < 6; i++) add(h, new THREE.ConeGeometry(0.42, i ? 1.5 : 2.6, 6), bone, [x * (2 + i * 0.36), -2.3, -17 + i * 2], [1, 1, 1], [Math.PI, 0, 0], 0.08);
    }
    for (let i = 0; i < 5; i++) {
      const b = inked(bladeGeometry(6.5 - Math.abs(i - 2) * 1.1, 4.5, 0.35), fin, 0.14);
      b.position.set((i - 2) * 1.9, 4.2 - Math.abs(i - 2) * 0.5, 2.5); b.rotation.set(0.5, 0, (2 - i) * 0.35); h.add(b);
    }
    const jaw = this.jaw = new THREE.Group(); jaw.position.set(0, -2.2, -3.5); h.add(jaw);
    add(jaw, sph, pale, [0, -1.3, -6], [3.5, 1.5, 7.4]);
    add(jaw, sph, mouth, [0, -0.45, -6], [2.8, 0.9, 6.3], [0, 0, 0], 0);
    for (const x of [-1, 1]) for (let i = 0; i < 5; i++) add(jaw, new THREE.ConeGeometry(0.36, 1.4, 6), bone, [x * (1.5 + i * 0.36), 0.5, -11.6 + i * 1.9], [1, 1, 1], [0, 0, 0], 0.08);
    for (let i = 0; i < 3; i++) { const b = inked(bladeGeometry(4 - i * 0.6, 2.4, 0.3), fin, 0.12); b.position.set(0, -2.2, -10 + i * 3); b.rotation.set(-0.3, 0, Math.PI); jaw.add(b); }
    this.whiskers = [-1, 1].map(x => {
      const m = inked(taperTube([[0, 0, 0], [x * 4, 1.6, -2], [x * 8, 1.4, 0], [x * 11, 0, 5], [x * 13, 0.6, 11], [x * 16, 2.4, 17], [x * 20, 2, 22]], 0.45, 0.06, 36), fin, 0.1);
      m.position.set(x * 3, 0, -16.5); h.add(m); return m;
    });
    const gem = this.gem = new THREE.Group(); gem.position.set(0, 8.6, -5.5); h.add(gem);
    gem.add(inked(new THREE.OctahedronGeometry(2.1).scale(0.8, 1.35, 0.8), new THREE.MeshBasicMaterial({ color: CURSE }), 0.18));
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.16, 6, 32), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.halo.rotation.x = Math.PI / 2; gem.add(this.halo);
  }
}
const COS = Array.from({ length: RAD + 1 }, (_, j) => Math.cos((j / RAD) * Math.PI * 2));
const SIN = Array.from({ length: RAD + 1 }, (_, j) => Math.sin((j / RAD) * Math.PI * 2));
const V = new THREE.Vector3(), M = new THREE.Matrix4();
export const newFrame = () => ({ pos: new THREE.Vector3(), up: new THREE.Vector3(), fwd: new THREE.Vector3(), right: new THREE.Vector3() });
const F = newFrame();
