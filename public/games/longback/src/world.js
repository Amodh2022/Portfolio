import * as THREE from './three.js';
import { rng, TAU } from './course.js';
import { toon } from './toon.js';

const CLOUDS = 420, ROCKS = 34, SPAN = 2400;

export class World {
  constructor(scene) {
    this.scene = scene;
    scene.fog = new THREE.FogExp2(0xffffff, 0.0008);
    this.key = new THREE.DirectionalLight(0xffffff, 2.9);
    this.fill = new THREE.HemisphereLight(0xffffff, 0x888888, 1.7);
    scene.add(this.key, this.key.target, this.fill);
    this.sunDir = new THREE.Vector3(0.86, 0.2, -0.46).normalize();
    this.u = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sun: { value: new THREE.Color() }, dir: { value: this.sunDir }, t: { value: 0 } };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.u,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 top, low, sun, dir; uniform float t;
        void main(){
          vec3 n = normalize(d);
          float h = n.y * .5 + .5, a = atan(n.z, n.x);
          float band = floor((h + .012 * sin(a * 7. + t * .05) + .008 * sin(a * 17. - t * .08)) * 13.) / 13.;
          vec3 c = mix(low, top, smoothstep(.44, .92, band));
          c = mix(c, low, .35 * (1. - smoothstep(.2, .5, h)));
          float s = acos(clamp(dot(n, dir), -1., 1.));
          float ray = step(.5, fract(atan(n.y - dir.y, n.z - dir.z) * 24. / 6.28318 + t * .01));
          c = mix(c, sun, ray * .16 * smoothstep(1.3, .2, s));
          c = mix(c, sun, .35 * step(s, .23));
          c = mix(c, sun, step(s, .17));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    }));
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; scene.add(this.sky);

    const R = rng(99);
    this.cloudMat = toon(0xffffff); this.rockMat = toon(0xffffff);
    this.clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), this.cloudMat, CLOUDS);
    this.puffs = [];
    while (this.puffs.length < CLOUDS) {
      const high = R() < 0.3, side = R() < 0.5 ? -1 : 1;
      const x = R() * SPAN, z = high ? side * (230 + R() * 600) : (R() - 0.5) * 1700, y = high ? -60 + R() * 330 : -290 - R() * 70, big = high ? 26 : 62;
      for (let i = 0; i < 7 && this.puffs.length < CLOUDS; i++) {
        const r = big * (0.5 + R() * 0.7);
        this.puffs.push({ x: x + (i - 3) * big * 0.75, y: y + R() * big * 0.4, z: z + (R() - 0.5) * big, sx: r * 1.25, sy: r * 0.7, sz: r });
      }
    }
    const rock = new THREE.CylinderGeometry(0.55, 1, 1, 9, 7), p = rock.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.16 * Math.sin(a * 3 + y * 9) + 0.1 * Math.sin(y * 23);
      p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    }
    rock.computeVertexNormals();
    this.rocks = new THREE.InstancedMesh(rock, this.rockMat, ROCKS);
    this.pillars = Array.from({ length: ROCKS }, (_, i) => ({ x: (i / ROCKS) * SPAN, z: (i % 2 ? 1 : -1) * (290 + R() * 560), top: -80 + R() * 320, r: 34 + R() * 60, q: R() * TAU }));
    this.clouds.frustumCulled = this.rocks.frustumCulled = false;
    scene.add(this.clouds, this.rocks);
  }

  load(p) {
    this.u.top.value.set(p.skyTop); this.u.low.value.set(p.skyLow); this.u.sun.value.set(p.sun);
    this.scene.fog.color.set(p.fog); this.scene.background = new THREE.Color(p.fog);
    this.key.color.set(p.light); this.fill.color.set(p.light); this.fill.groundColor.set(p.ground);
    this.cloudMat.color.set(p.cloud); this.cloudMat.emissive.set(p.cloudShade).multiplyScalar(0.25);
    this.rockMat.color.set(p.rock);
  }

  // The dragon swims east; scenery streams west and wraps around the camera.
  update(t, cam, up) {
    this.u.t.value = t;
    this.sky.position.copy(cam);
    const drift = t * 34, w = x => ((((x - drift - cam.x) % SPAN) + SPAN * 1.35) % SPAN) - SPAN * 0.35 + cam.x;
    this.puffs.forEach((c, i) => this.clouds.setMatrixAt(i, M.makeScale(c.sx, c.sy, c.sz).setPosition(w(c.x), c.y, c.z)));
    this.pillars.forEach((c, i) => this.rocks.setMatrixAt(i, M.makeRotationY(c.q).scale(V.set(c.r, 620, c.r)).setPosition(w(c.x), c.top - 310, c.z)));
    this.clouds.instanceMatrix.needsUpdate = this.rocks.instanceMatrix.needsUpdate = true;
    // Light leans towards the rider's own "up", so the underside of the dragon stays readable.
    this.key.target.position.copy(cam);
    this.key.position.copy(cam).addScaledVector(this.sunDir, 60).addScaledVector(up, 85);
    this.fill.position.copy(up);
  }
}
const M = new THREE.Matrix4(), V = new THREE.Vector3();
