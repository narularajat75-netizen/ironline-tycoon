/**
 * Clean rail ribbons: gravel ballast, brown sleepers, steel rails.
 * Curves are sampled from splines so corners stay smooth and no stray
 * Kenney pieces are dropped on the grass. Each ribbon is merged into
 * three meshes so the city stays cheap to draw.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BALLAST = 0x8c8175;
const SLEEPER = 0x6b4a32;
const RAIL = 0xb8bcc2;

function stamp(
  target: THREE.BufferGeometry[],
  geometry: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  yaw: number,
): void {
  const mesh = new THREE.Mesh(geometry);
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  mesh.updateMatrix();
  const baked = geometry.clone();
  baked.applyMatrix4(mesh.matrix);
  target.push(baked);
  geometry.dispose();
}

function addMerged(
  scene: THREE.Scene,
  parts: THREE.BufferGeometry[],
  material: THREE.Material,
  receiveShadow: boolean,
): void {
  if (parts.length === 0) return;
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) return;
  const mesh = new THREE.Mesh(merged, material);
  mesh.receiveShadow = receiveShadow;
  scene.add(mesh);
}

export function addTrackRibbon(scene: THREE.Scene, curve: THREE.Curve<THREE.Vector3>, samples = 48): void {
  const ballastMat = new THREE.MeshLambertMaterial({ color: BALLAST });
  const sleeperMat = new THREE.MeshLambertMaterial({ color: SLEEPER });
  const railMat = new THREE.MeshLambertMaterial({ color: RAIL });
  const points = curve.getSpacedPoints(samples);
  const ballastParts: THREE.BufferGeometry[] = [];
  const sleeperParts: THREE.BufferGeometry[] = [];
  const railParts: THREE.BufferGeometry[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) continue;
    const yaw = Math.atan2(dx, dz);
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;

    stamp(ballastParts, new THREE.BoxGeometry(0.72, 0.06, len + 0.04), mx, 0.03, mz, yaw);

    if (i % 2 === 0) {
      stamp(sleeperParts, new THREE.BoxGeometry(0.58, 0.04, 0.1), mx, 0.07, mz, yaw);
    }

    for (const side of [-0.16, 0.16]) {
      const ox = Math.cos(yaw) * side;
      const oz = -Math.sin(yaw) * side;
      stamp(railParts, new THREE.BoxGeometry(0.035, 0.035, len + 0.02), mx + ox, 0.1, mz + oz, yaw);
    }
  }

  addMerged(scene, ballastParts, ballastMat, true);
  addMerged(scene, sleeperParts, sleeperMat, false);
  addMerged(scene, railParts, railMat, false);
}

export function curveFromTiles(tiles: ReadonlyArray<{ x: number; y: number }>, y = 0.02): THREE.CatmullRomCurve3 {
  const pts = tiles.map((p) => new THREE.Vector3(p.x, y, p.y));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35);
  return curve;
}
