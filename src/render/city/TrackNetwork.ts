/**
 * Clean rail ribbons: gravel ballast, brown sleepers, steel rails.
 * Curves are sampled from splines so corners stay smooth and no stray
 * Kenney pieces are dropped on the grass.
 */
import * as THREE from 'three';

const BALLAST = 0x8c8175;
const SLEEPER = 0x6b4a32;
const RAIL = 0xb8bcc2;

export function addTrackRibbon(scene: THREE.Scene, curve: THREE.Curve<THREE.Vector3>, samples = 48): void {
  const ballastMat = new THREE.MeshLambertMaterial({ color: BALLAST });
  const sleeperMat = new THREE.MeshLambertMaterial({ color: SLEEPER });
  const railMat = new THREE.MeshLambertMaterial({ color: RAIL });
  const points = curve.getSpacedPoints(samples);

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

    const ballast = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.06, len + 0.04), ballastMat);
    ballast.position.set(mx, 0.03, mz);
    ballast.rotation.y = yaw;
    ballast.receiveShadow = true;
    scene.add(ballast);

    if (i % 2 === 0) {
      const sleeper = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.1), sleeperMat);
      sleeper.position.set(mx, 0.07, mz);
      sleeper.rotation.y = yaw;
      sleeper.castShadow = true;
      scene.add(sleeper);
    }

    for (const side of [-0.16, 0.16]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, len + 0.02), railMat);
      const ox = Math.cos(yaw) * side;
      const oz = -Math.sin(yaw) * side;
      rail.position.set(mx + ox, 0.1, mz + oz);
      rail.rotation.y = yaw;
      scene.add(rail);
    }
  }
}

export function curveFromTiles(tiles: ReadonlyArray<{ x: number; y: number }>, y = 0.02): THREE.CatmullRomCurve3 {
  const pts = tiles.map((p) => new THREE.Vector3(p.x, y, p.y));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35);
  return curve;
}
