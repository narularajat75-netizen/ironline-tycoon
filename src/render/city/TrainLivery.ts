/**
 * Original Ironline locomotive and wagon liveries.
 * Starter steam: emerald, brass, red cowcatcher.
 * Mid diesel: cream and burgundy art-deco.
 * Top electric/maglev: pearl white with a teal stripe.
 * No flat blue engines.
 */
import * as THREE from 'three';
import type { LocoClass } from '../../core/types.ts';

const EMERALD = 0x148a4a;
const EMERALD_DARK = 0x0c5c32;
const EMERALD_DEEP = 0x084426;
const BRASS = 0xe0b03a;
const BRASS_DARK = 0xb8860b;
const COW = 0xd32222;
const CREAM = 0xf4e6c4;
const CREAM_DARK = 0xe4d0a4;
const BURGUNDY = 0x7c1e2c;
const BURGUNDY_DARK = 0x54141e;
const PEARL = 0xf6f3ec;
const PEARL_SHADE = 0xe4e0d6;
const TEAL = 0x1aa8a4;
const TEAL_DARK = 0x0e7a78;
const INK = 0x1c232b;
const WHEEL = 0x2a3038;
const GLASS = 0x1a2834;
const LAMP = 0xffe7a0;
const WINDOW = 0xf3d27a;
const SMOKE = 0xf7f4ee;

const mats = new Map<string, THREE.MeshStandardMaterial>();

function mat(color: number, metal = 0.18, rough = 0.42): THREE.MeshStandardMaterial {
  const key = `${color}:${metal}:${rough}`;
  let cached = mats.get(key);
  if (!cached) {
    cached = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough });
    mats.set(key, cached);
  }
  return cached;
}

function mesh(
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

function addWheels(
  group: THREE.Group,
  xs: number[],
  radius = 0.16,
  y = 0.16,
  z = 0.3,
  hub = BRASS,
): void {
  const wheelMat = mat(WHEEL, 0.35, 0.48);
  const hubMat = mat(hub, 0.72, 0.28);
  const rimMat = mat(BRASS_DARK, 0.65, 0.32);
  for (const x of xs) {
    for (const side of [-z, z]) {
      const wheel = mesh(new THREE.CylinderGeometry(radius, radius, 0.07, 14), wheelMat, x, y, side);
      wheel.rotation.z = Math.PI / 2;
      group.add(wheel);
      const rim = mesh(new THREE.TorusGeometry(radius * 0.78, 0.018, 6, 14), rimMat, x, y, side, false);
      rim.rotation.y = Math.PI / 2;
      group.add(rim);
      const hubMesh = mesh(new THREE.CylinderGeometry(radius * 0.28, radius * 0.28, 0.08, 8), hubMat, x, y, side, false);
      hubMesh.rotation.z = Math.PI / 2;
      group.add(hubMesh);
    }
  }
}

function addSideWindows(
  group: THREE.Group,
  xs: number[],
  y: number,
  z: number,
  w: number,
  h: number,
  frame: number,
): void {
  const glass = mat(WINDOW, 0.08, 0.22);
  const trim = mat(frame, 0.7, 0.28);
  for (const x of xs) {
    for (const side of [-1, 1]) {
      group.add(mesh(new THREE.BoxGeometry(w + 0.03, h + 0.03, 0.02), trim, x, y, side * z, false));
      group.add(mesh(new THREE.BoxGeometry(w, h, 0.025), glass, x, y, side * (z + 0.006), false));
    }
  }
}

function buildSteam(): THREE.Group {
  const g = new THREE.Group();
  const emerald = mat(EMERALD, 0.28, 0.36);
  const emeraldDark = mat(EMERALD_DARK, 0.24, 0.4);
  const brass = mat(BRASS, 0.78, 0.26);
  const ink = mat(INK, 0.32, 0.48);

  const chassis = mesh(new THREE.BoxGeometry(1.92, 0.1, 0.52), ink, 0.02, 0.2, 0);
  g.add(chassis);
  const running = mesh(new THREE.BoxGeometry(1.78, 0.04, 0.62), mat(EMERALD_DEEP, 0.22, 0.45), 0.04, 0.27, 0);
  g.add(running);

  const boiler = mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.18, 20), emerald, 0.12, 0.52, 0);
  boiler.rotation.z = Math.PI / 2;
  g.add(boiler);

  const smokebox = mesh(new THREE.CylinderGeometry(0.305, 0.305, 0.16, 20), emeraldDark, 0.74, 0.52, 0);
  smokebox.rotation.z = Math.PI / 2;
  g.add(smokebox);
  const face = mesh(new THREE.CircleGeometry(0.3, 20), mat(0x102018, 0.2, 0.5), 0.825, 0.52, 0, false);
  face.rotation.y = Math.PI / 2;
  g.add(face);
  const faceRing = mesh(new THREE.TorusGeometry(0.3, 0.028, 8, 20), brass, 0.82, 0.52, 0, false);
  faceRing.rotation.y = Math.PI / 2;
  g.add(faceRing);

  for (const x of [-0.28, 0.08, 0.42]) {
    const band = mesh(new THREE.TorusGeometry(0.312, 0.028, 8, 20), brass, x, 0.52, 0, false);
    band.rotation.y = Math.PI / 2;
    g.add(band);
  }

  const cab = mesh(new THREE.BoxGeometry(0.52, 0.58, 0.66), emeraldDark, -0.68, 0.66, 0);
  g.add(cab);
  const cabRoof = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.62, 14, 1, false, 0, Math.PI), emerald, -0.68, 0.96, 0);
  cabRoof.rotation.z = Math.PI / 2;
  g.add(cabRoof);
  const cabLip = mesh(new THREE.BoxGeometry(0.62, 0.03, 0.76), brass, -0.68, 0.93, 0, false);
  g.add(cabLip);
  addSideWindows(g, [-0.68], 0.7, 0.34, 0.22, 0.2, BRASS);
  const rearWindow = mesh(new THREE.BoxGeometry(0.02, 0.18, 0.28), mat(WINDOW, 0.08, 0.22), -0.95, 0.7, 0, false);
  g.add(rearWindow);

  const stack = mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.34, 12), ink, 0.5, 0.98, 0);
  g.add(stack);
  const stackLip = mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.07, 12), brass, 0.5, 1.16, 0, false);
  g.add(stackLip);

  const dome = mesh(new THREE.SphereGeometry(0.13, 14, 12), brass, 0.02, 0.84, 0);
  dome.scale.set(1, 0.85, 1);
  g.add(dome);
  const sand = mesh(new THREE.SphereGeometry(0.09, 12, 10), brass, 0.28, 0.82, 0);
  sand.scale.set(1.1, 0.8, 1);
  g.add(sand);

  const lampHousing = mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.1, 12), brass, 0.86, 0.58, 0);
  lampHousing.rotation.z = Math.PI / 2;
  g.add(lampHousing);
  const lamp = mesh(new THREE.SphereGeometry(0.055, 10, 8), mat(LAMP, 0.15, 0.22), 0.92, 0.58, 0, false);
  g.add(lamp);

  const bell = mesh(new THREE.SphereGeometry(0.045, 10, 8), brass, -0.28, 0.86, 0, false);
  g.add(bell);

  const cow = mesh(new THREE.ConeGeometry(0.38, 0.52, 4), mat(COW, 0.18, 0.42), 1.12, 0.24, 0);
  cow.rotation.z = -Math.PI / 2;
  cow.rotation.y = Math.PI / 4;
  g.add(cow);
  const cowBar = mesh(new THREE.BoxGeometry(0.05, 0.05, 0.58), brass, 0.9, 0.36, 0, false);
  g.add(cowBar);
  for (const z of [-0.2, -0.1, 0, 0.1, 0.2]) {
    const slat = mesh(new THREE.BoxGeometry(0.36, 0.03, 0.025), mat(0xb91c1c, 0.2, 0.4), 1.08, 0.2, z, false);
    slat.rotation.z = -0.42;
    g.add(slat);
  }

  const rod = mesh(new THREE.BoxGeometry(0.92, 0.035, 0.03), brass, -0.08, 0.16, 0.33, false);
  g.add(rod);
  const rodR = mesh(new THREE.BoxGeometry(0.92, 0.035, 0.03), brass, -0.08, 0.16, -0.33, false);
  g.add(rodR);

  addWheels(g, [-0.62, -0.28, 0.08, 0.42], 0.18, 0.18, 0.32);
  addWheels(g, [0.72], 0.12, 0.13, 0.3);

  const puffMat = new THREE.MeshStandardMaterial({
    color: SMOKE,
    metalness: 0.02,
    roughness: 0.85,
    transparent: true,
    opacity: 0.88,
  });
  for (let i = 0; i < 3; i++) {
    const puff = mesh(new THREE.SphereGeometry(0.1 + i * 0.035, 10, 8), puffMat, 0.42 - i * 0.08, 1.28 + i * 0.1, i * 0.03, false);
    puff.name = 'puff';
    puff.userData.puff = i;
    g.add(puff);
  }
  return g;
}

function buildDiesel(): THREE.Group {
  const g = new THREE.Group();
  const burgundy = mat(BURGUNDY, 0.28, 0.34);
  const burgundyDark = mat(BURGUNDY_DARK, 0.24, 0.4);
  const cream = mat(CREAM, 0.16, 0.38);
  const brass = mat(BRASS, 0.72, 0.28);
  const ink = mat(INK, 0.3, 0.5);

  g.add(mesh(new THREE.BoxGeometry(1.95, 0.1, 0.5), ink, -0.02, 0.18, 0));
  g.add(mesh(new THREE.BoxGeometry(1.7, 0.08, 0.58), burgundyDark, -0.08, 0.26, 0));

  const body = mesh(new THREE.BoxGeometry(1.52, 0.42, 0.66), burgundy, -0.2, 0.5, 0);
  g.add(body);
  const upper = mesh(new THREE.BoxGeometry(1.46, 0.22, 0.64), cream, -0.22, 0.78, 0);
  g.add(upper);
  const roof = mesh(new THREE.BoxGeometry(1.38, 0.1, 0.7), cream, -0.24, 0.92, 0);
  g.add(roof);
  const roofCap = mesh(new THREE.BoxGeometry(1.1, 0.05, 0.5), mat(CREAM_DARK, 0.18, 0.4), -0.24, 0.91, 0, false);
  g.add(roofCap);

  const nose = mesh(new THREE.SphereGeometry(0.4, 16, 12), cream, 0.68, 0.54, 0);
  nose.scale.set(1.35, 0.86, 0.92);
  g.add(nose);
  const noseCap = mesh(new THREE.BoxGeometry(0.22, 0.28, 0.5), cream, 0.92, 0.5, 0);
  g.add(noseCap);
  const noseBand = mesh(new THREE.BoxGeometry(0.08, 0.08, 0.58), burgundy, 0.42, 0.4, 0, false);
  g.add(noseBand);

  const belt = mesh(new THREE.BoxGeometry(1.55, 0.06, 0.66), cream, -0.1, 0.4, 0, false);
  g.add(belt);
  const pinstripe = mesh(new THREE.BoxGeometry(1.5, 0.025, 0.665), brass, -0.1, 0.46, 0, false);
  g.add(pinstripe);

  addSideWindows(g, [-0.55, -0.22, 0.1], 0.64, 0.33, 0.22, 0.16, BRASS);

  const windshield = mesh(new THREE.BoxGeometry(0.06, 0.2, 0.42), mat(GLASS, 0.2, 0.12), 0.9, 0.64, 0, false);
  windshield.rotation.z = -0.18;
  g.add(windshield);
  const brow = mesh(new THREE.BoxGeometry(0.18, 0.04, 0.48), cream, 0.82, 0.76, 0, false);
  g.add(brow);

  for (const z of [-0.16, 0.16]) {
    g.add(mesh(new THREE.SphereGeometry(0.045, 10, 8), mat(LAMP, 0.12, 0.22), 0.96, 0.46, z, false));
  }

  const vent = mesh(new THREE.BoxGeometry(0.28, 0.04, 0.36), burgundyDark, -0.35, 0.94, 0, false);
  g.add(vent);

  addWheels(g, [-0.62, -0.32, 0.28, 0.58], 0.15, 0.15, 0.3, BRASS);
  return g;
}

function buildBullet(maglev: boolean): THREE.Group {
  const g = new THREE.Group();
  const pearl = mat(PEARL, 0.42, 0.24);
  const shade = mat(PEARL_SHADE, 0.28, 0.32);
  const teal = mat(TEAL, 0.32, 0.3);
  const tealDark = mat(TEAL_DARK, 0.28, 0.34);

  const profile = [
    new THREE.Vector2(0.02, 0),
    new THREE.Vector2(0.16, 0.12),
    new THREE.Vector2(0.28, 0.32),
    new THREE.Vector2(0.33, 0.58),
    new THREE.Vector2(0.34, 1.15),
    new THREE.Vector2(0.33, 1.62),
    new THREE.Vector2(0.26, 1.82),
    new THREE.Vector2(0.04, 1.9),
  ];
  const hull = mesh(new THREE.LatheGeometry(profile, 20), pearl, 0, 0.5, 0);
  hull.rotation.z = Math.PI / 2;
  hull.position.set(0.95, 0.5, 0);
  g.add(hull);

  const stripe = mesh(new THREE.BoxGeometry(1.82, 0.12, 0.74), teal, -0.08, 0.42, 0, false);
  g.add(stripe);
  const noseStripe = mesh(new THREE.BoxGeometry(0.42, 0.1, 0.5), teal, 0.72, 0.36, 0, false);
  g.add(noseStripe);
  const noseBand = mesh(new THREE.TorusGeometry(0.22, 0.035, 8, 16), teal, 0.78, 0.42, 0, false);
  noseBand.rotation.y = Math.PI / 2;
  g.add(noseBand);
  const skirt = mesh(new THREE.BoxGeometry(1.78, 0.1, 0.52), maglev ? tealDark : shade, -0.06, 0.22, 0);
  g.add(skirt);
  const skirtStripe = mesh(new THREE.BoxGeometry(1.7, 0.035, 0.54), teal, -0.06, 0.28, 0, false);
  g.add(skirtStripe);

  const glass = mesh(new THREE.SphereGeometry(0.24, 14, 10), mat(GLASS, 0.22, 0.1), 0.62, 0.54, 0, false);
  glass.scale.set(1.15, 0.62, 0.92);
  g.add(glass);

  for (const x of [-0.55, -0.22, 0.12]) {
    for (const side of [-1, 1]) {
      g.add(mesh(new THREE.BoxGeometry(0.22, 0.12, 0.03), mat(GLASS, 0.18, 0.12), x, 0.58, side * 0.33, false));
    }
  }

  const lamp = mesh(new THREE.SphereGeometry(0.04, 8, 8), mat(LAMP, 0.1, 0.2), 0.9, 0.4, 0, false);
  g.add(lamp);

  if (!maglev) {
    const pantograph = mesh(new THREE.BoxGeometry(0.22, 0.03, 0.28), mat(INK, 0.4, 0.4), -0.2, 0.86, 0, false);
    g.add(pantograph);
    const arm = mesh(new THREE.BoxGeometry(0.03, 0.16, 0.03), mat(BRASS, 0.6, 0.3), -0.2, 0.94, 0, false);
    g.add(arm);
  } else {
    const glow = mesh(new THREE.BoxGeometry(1.5, 0.04, 0.4), mat(TEAL, 0.2, 0.25), -0.05, 0.12, 0, false);
    g.add(glow);
  }

  addWheels(g, [-0.58, -0.22, 0.22, 0.55], 0.12, 0.13, 0.26, TEAL);
  return g;
}

function buildWagon(loco: LocoClass, index: number): THREE.Group {
  const g = new THREE.Group();
  let body = EMERALD;
  let roof = BRASS;
  let stripe = BRASS;
  let windowFrame = BRASS;
  let skirt = EMERALD_DEEP;
  if (loco === 'diesel') {
    body = index % 2 === 0 ? CREAM : BURGUNDY;
    roof = index % 2 === 0 ? BURGUNDY : CREAM;
    stripe = BRASS;
    windowFrame = BRASS;
    skirt = BURGUNDY_DARK;
  } else if (loco === 'electric' || loco === 'maglev') {
    body = PEARL;
    roof = PEARL_SHADE;
    stripe = TEAL;
    windowFrame = TEAL_DARK;
    skirt = TEAL_DARK;
  } else if (index % 2 === 1) {
    body = CREAM;
    roof = EMERALD_DARK;
    stripe = BRASS;
    windowFrame = BRASS;
    skirt = 0x8a6230;
  }

  g.add(mesh(new THREE.BoxGeometry(1.18, 0.08, 0.5), mat(INK, 0.3, 0.5), 0, 0.18, 0));
  g.add(mesh(new THREE.BoxGeometry(1.16, 0.08, 0.58), mat(skirt, 0.2, 0.45), 0, 0.26, 0));
  const hull = mesh(new THREE.BoxGeometry(1.22, 0.42, 0.62), mat(body, 0.22, 0.38), 0, 0.5, 0);
  g.add(hull);
  const top = mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.2, 14, 1, false, 0, Math.PI), mat(roof, 0.4, 0.32), 0, 0.7, 0);
  top.rotation.z = Math.PI / 2;
  top.rotation.y = Math.PI / 2;
  g.add(top);
  const band = mesh(new THREE.BoxGeometry(1.16, 0.045, 0.62), mat(stripe, 0.55, 0.3), 0, 0.38, 0, false);
  g.add(band);
  addSideWindows(g, [-0.28, 0.08, 0.36], 0.54, 0.31, 0.18, 0.14, windowFrame);
  addWheels(g, [-0.34, 0.34], 0.13, 0.14, 0.28, loco === 'electric' || loco === 'maglev' ? TEAL : BRASS);
  return g;
}

const locoCache = new Map<LocoClass, THREE.Group>();
const wagonCache = new Map<string, THREE.Group>();

export function buildLocoMesh(loco: LocoClass): THREE.Group {
  let template = locoCache.get(loco);
  if (!template) {
    if (loco === 'diesel') template = buildDiesel();
    else if (loco === 'electric' || loco === 'maglev') template = buildBullet(loco === 'maglev');
    else template = buildSteam();
    locoCache.set(loco, template);
  }
  return template.clone(true);
}

export function buildWagonMesh(loco: LocoClass, index: number): THREE.Group {
  const key = `${loco}:${index % 2}`;
  let template = wagonCache.get(key);
  if (!template) {
    template = buildWagon(loco, index);
    wagonCache.set(key, template);
  }
  return template.clone(true);
}
