import * as THREE from './three.js';
import { toon, inked } from './toon.js';

export class Rider {
  constructor(scene) {
    const g = this.root = new THREE.Group(), b = this.body = new THREE.Group();
    scene.add(g); g.add(b);
    const cloth = toon(0x23305c), cream = toon(0xfff3dc), straw = toon(0xf6c65a), red = toon(0xff4a2e), skin = toon(0xd99a6c);
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, par = b) => {
      const m = inked(geo, mat, 0.055); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); par.add(m); return m;
    };
    // Board, nose towards -z
    const s = new THREE.Shape();
    s.moveTo(0, 2.1); s.bezierCurveTo(0.75, 1.4, 0.62, -1, 0.42, -1.6); s.lineTo(0, -1.3); s.lineTo(-0.42, -1.6); s.bezierCurveTo(-0.62, -1, -0.75, 1.4, 0, 2.1);
    const board = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 });
    board.rotateX(-Math.PI / 2);
    this.board = new THREE.Group(); b.add(this.board);
    add(board, cream, 0, 0.12, 0, 0, 0, 0, this.board);
    add(new THREE.BoxGeometry(0.16, 0.03, 2.9), red, 0, 0.31, -0.1, 0, 0, 0, this.board);
    // Rider, standing sideways
    const p = this.person = new THREE.Group(); p.position.y = 0.3; p.rotation.y = -0.95; b.add(p);
    const limb = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 8);
    add(limb(0.17, 0.62), cloth, 0.42, 0.42, 0, 0, 0, 0.42, p);
    add(limb(0.17, 0.62), cloth, -0.42, 0.42, 0, 0, 0, -0.42, p);
    this.torso = new THREE.Group(); this.torso.position.y = 0.8; p.add(this.torso);
    add(new THREE.CylinderGeometry(0.27, 0.4, 0.85, 8), red, 0, 0.4, 0, 0, 0, 0, this.torso);
    add(new THREE.CylinderGeometry(0.4, 0.4, 0.14, 8), cream, 0, 0.08, 0, 0, 0, 0, this.torso);
    this.arms = [-1, 1].map(x => {
      const a = new THREE.Group(); a.position.set(x * 0.28, 0.72, 0); this.torso.add(a);
      add(limb(0.12, 0.62), red, x * 0.38, 0, 0, 0, 0, Math.PI / 2, a); add(new THREE.SphereGeometry(0.14, 8, 6), skin, x * 0.82, 0, 0, 0, 0, 0, a);
      return a;
    });
    add(new THREE.SphereGeometry(0.27, 12, 10), skin, 0, 1.12, 0, 0, 0, 0, this.torso);
    add(new THREE.ConeGeometry(0.82, 0.5, 14), straw, 0, 1.42, 0, 0, 0, 0, this.torso);

    // Scarf: a chain of points dragged through the air
    this.n = 16; this.pts = Array.from({ length: this.n }, () => new THREE.Vector3());
    const sg = new THREE.BufferGeometry(), idx = [];
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 6), 3));
    for (let i = 0; i < this.n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    sg.setIndex(idx);
    this.scarf = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xffe23d, side: THREE.DoubleSide }));
    this.scarf.frustumCulled = false; scene.add(this.scarf);

    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x14101c, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
    scene.add(this.shadow);
    this.spin = 0; this.lean = 0; this.fresh = true;
  }

  // f: frame at the board, ground: frame on the scales below (or null when far from the body)
  pose(f, ground, st, dt, t) {
    M.makeBasis(f.right, f.up, V.copy(f.fwd).negate());
    this.root.position.copy(f.pos); this.root.quaternion.setFromRotationMatrix(M);
    this.lean += (st.steer - this.lean) * Math.min(1, dt * 11);
    if (st.trick) { this.spin += dt * 9; } else this.spin += (Math.round(this.spin / 6.2832) * 6.2832 - this.spin) * Math.min(1, dt * 16);
    this.body.rotation.set(st.slam ? -0.5 : THREE.MathUtils.clamp(st.vh * 0.018, -0.35, 0.45), -this.lean * 0.42 + this.spin, -this.lean * 0.5);
    const crouch = st.boost ? 0.5 : st.air ? 0.3 : 0.1 + 0.05 * Math.sin(t * 9);
    this.torso.rotation.set(0, 0, crouch * 0.8); this.person.scale.y = 1 - crouch * 0.28;
    this.arms[0].rotation.z = st.air ? -0.8 : -0.25 + this.lean * 0.5; this.arms[1].rotation.z = st.air ? 0.8 : 0.25 + this.lean * 0.5;
    this.root.visible = this.scarf.visible = !st.blink;
    this.shadow.visible = !!ground && !st.blink;
    if (ground) {
      this.shadow.position.copy(ground.pos).addScaledVector(ground.up, 0.1); this.shadow.quaternion.copy(this.root.quaternion);
      const k = 1 / (1 + st.h * 0.13); this.shadow.scale.set(0.95 * k, 1, 1.7 * k);
    }
    // Scarf
    const P = this.pts, a = this.scarf.geometry.attributes.position;
    P[0].copy(f.pos).addScaledVector(f.up, 2.05).addScaledVector(f.fwd, -0.2);
    for (let i = 1; i < this.n; i++) {
      if (this.fresh) P[i].copy(P[0]).addScaledVector(f.fwd, -0.3 * i);
      W.copy(P[i]).sub(P[i - 1]).addScaledVector(f.fwd, -0.22).addScaledVector(f.up, 0.05 * Math.sin(t * 14 - i * 0.9)).addScaledVector(f.right, 0.06 * Math.sin(t * 10 - i * 0.7));
      P[i].copy(P[i - 1]).addScaledVector(W.normalize(), st.boost ? 0.42 : 0.3);
    }
    this.fresh = false;
    for (let i = 0; i < this.n; i++) {
      const w = 0.2 * (1 - i / this.n * 0.4);
      a.setXYZ(i * 2, P[i].x + f.up.x * w, P[i].y + f.up.y * w, P[i].z + f.up.z * w);
      a.setXYZ(i * 2 + 1, P[i].x - f.up.x * w, P[i].y - f.up.y * w, P[i].z - f.up.z * w);
    }
    a.needsUpdate = true;
  }
}
const M = new THREE.Matrix4(), V = new THREE.Vector3(), W = new THREE.Vector3();
