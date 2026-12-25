import * as THREE from './three.js';

// Ink-and-flat-colour look: stepped lighting plus inverted-hull outlines.
const steps = new THREE.DataTexture(new Uint8Array([95, 165, 255]), 3, 1, THREE.RedFormat);
steps.minFilter = steps.magFilter = THREE.NearestFilter;
steps.needsUpdate = true;

export const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: steps, ...extra });

export function inkMaterial(width, color = 0x14101c) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>',
      `vec3 transformed = position + normalize(normal) * ${width.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => 'ink' + width;
  return m;
}

// Hard-edged shapes have split normals, which would tear the outline apart at the edges.
export function inkGeometry(geo) {
  const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal, sum = new Map();
  const key = i => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) {
    const v = sum.get(key(i)) || sum.set(key(i), new THREE.Vector3()).get(key(i));
    v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i);
  }
  for (let i = 0; i < p.count; i++) { const v = sum.get(key(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

export function inked(geo, mat, width = 0.05) {
  const mesh = new THREE.Mesh(geo, mat);
  if (width) mesh.add(new THREE.Mesh(inkGeometry(geo), inkMaterial(width)));
  return mesh;
}

// Tube that narrows from r0 to r1 along its path.
export function taperTube(points, r0, r1, seg = 24, rad = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, 1, rad), p = g.attributes.position, c = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, c);
    const r = r0 + (r1 - r0) * (i / seg);
    for (let j = 0; j <= rad; j++) {
      const k = i * (rad + 1) + j;
      p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r);
    }
  }
  return g;
}

// Curved blade standing on y=0 and sweeping towards +z (the tail).
export function bladeGeometry(h, len, thick) {
  const s = new THREE.Shape();
  s.moveTo(-len * 0.55, -0.6);
  s.quadraticCurveTo(-len * 0.3, h * 0.65, len * 0.62, h);
  s.quadraticCurveTo(len * 0.22, h * 0.72, len * 0.42, h * 0.5);
  s.quadraticCurveTo(len * 0.12, h * 0.4, len * 0.5, h * 0.16);
  s.lineTo(len * 0.5, -0.6);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -thick / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}

export const css = hex => '#' + hex.toString(16).padStart(6, '0');
