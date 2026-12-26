/**
 * Original Ironline station models for the five upgrade levels.
 * Level 1 is a brick halt. Level 5 is the grand terminus, Ironline Central:
 * brick hall, cream bands, teal dome, clock tower, and an open barrel shed.
 */
import * as THREE from 'three';

const BRICK = 0xb5502f;
const BRICK_LIGHT = 0xc8643f;
const BRICK_DARK = 0x8e3b24;
const CREAM = 0xf3e2c0;
const CREAM_LIGHT = 0xfff3dc;
const TEAL = 0x2e8b7a;
const TEAL_LIGHT = 0x3fa39b;
const TERRACOTTA = 0xd8743f;
const GLASS_DARK = 0x3e5c73;
const BRASS = 0xe0a93b;
const PLATFORM = 0xd9c7a8;
const SAFETY = 0xf2c230;
const SLATE = 0x4e5a6b;
const WOOD = 0x8a5a36;

function lambert(color: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color });
}

function box(w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addClock(group: THREE.Group, x: number, y: number, z: number, scale = 1): void {
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.32 * scale, 20), lambert(CREAM_LIGHT));
  face.position.set(x, y, z);
  group.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.32 * scale, 0.04 * scale, 8, 20), lambert(BRASS));
  rim.position.set(x, y, z + 0.015);
  group.add(rim);
  group.add(box(0.035 * scale, 0.18 * scale, 0.02, SLATE, x, y + 0.05 * scale, z + 0.03));
  group.add(box(0.14 * scale, 0.03 * scale, 0.02, SLATE, x + 0.05 * scale, y, z + 0.03));
}

function addPlatform(group: THREE.Group, width: number, z: number): void {
  group.add(box(width, 0.12, 0.62, PLATFORM, 0, 0.06, z));
  group.add(box(width * 0.92, 0.02, 0.05, SAFETY, 0, 0.13, z + 0.24));
}

function addCanopy(group: THREE.Group, width: number, z: number): void {
  group.add(box(width, 0.08, 0.7, TEAL, 0, 0.78, z));
  for (const x of [-width * 0.38, 0, width * 0.38]) {
    group.add(box(0.07, 0.7, 0.07, CREAM, x, 0.4, z));
  }
}

function addBench(group: THREE.Group, x: number, z: number): void {
  group.add(box(0.42, 0.08, 0.16, WOOD, x, 0.22, z));
  group.add(box(0.42, 0.16, 0.04, WOOD, x, 0.32, z - 0.06));
}

function addLamp(group: THREE.Group, x: number, z: number): void {
  group.add(box(0.05, 0.7, 0.05, SLATE, x, 0.4, z));
  group.add(box(0.12, 0.1, 0.12, BRASS, x, 0.78, z));
}

function pitchedRoof(group: THREE.Group, width: number, depth: number, y: number, color: number): void {
  const left = box(width * 0.58, 0.08, depth + 0.16, color, -width * 0.22, y, 0);
  left.rotation.z = 0.42;
  const right = box(width * 0.58, 0.08, depth + 0.16, color, width * 0.22, y, 0);
  right.rotation.z = -0.42;
  group.add(left, right);
}

function barrelShed(group: THREE.Group, width: number, length: number, y: number, z: number): void {
  const shed = new THREE.Mesh(
    new THREE.CylinderGeometry(width * 0.5, width * 0.5, length, 16, 1, false, 0, Math.PI),
    lambert(TEAL),
  );
  shed.rotation.z = Math.PI / 2;
  shed.rotation.y = Math.PI / 2;
  shed.position.set(0, y, z);
  shed.castShadow = true;
  group.add(shed);
  group.add(box(0.08, 0.06, length * 0.92, CREAM, 0, y + width * 0.48, z));
}

export function stationLevelFromTrackLevel(level: number): number {
  if (level >= 100) return 5;
  if (level >= 50) return 4;
  if (level >= 25) return 3;
  if (level >= 10) return 2;
  return 1;
}

export function buildStationModel(level: number, landmark: boolean): THREE.Group {
  const g = new THREE.Group();
  const lv = Math.max(1, Math.min(5, level));
  const scale = landmark ? 1.15 : 1;

  if (lv === 1) {
    g.add(box(1.5, 0.08, 1.8, PLATFORM, 0, 0.04, 0.2));
    addPlatform(g, 1.7, 0.85);
    g.add(box(1.15, 0.72, 0.9, BRICK, 0, 0.42, -0.15));
    pitchedRoof(g, 1.25, 1.0, 0.92, TERRACOTTA);
    g.add(box(0.28, 0.42, 0.05, CREAM, 0, 0.32, 0.32));
    addBench(g, 0.55, 0.7);
    addLamp(g, -0.7, 0.7);
    g.add(box(0.08, 0.55, 0.08, WOOD, 0.72, 0.34, 0.55));
    g.add(box(0.28, 0.16, 0.04, CREAM_LIGHT, 0.72, 0.62, 0.55));
  } else if (lv === 2) {
    g.add(box(2.3, 0.08, 2.2, PLATFORM, 0, 0.04, 0.15));
    addPlatform(g, 2.4, 0.95);
    addPlatform(g, 2.4, -0.85);
    g.add(box(1.8, 0.9, 1.15, BRICK, 0, 0.52, -0.1));
    g.add(box(1.9, 0.08, 1.25, CREAM, 0, 1.0, -0.1));
    pitchedRoof(g, 1.95, 1.25, 1.18, TERRACOTTA);
    addClock(g, 0, 1.05, 0.5, 0.7);
    g.add(box(0.32, 0.48, 0.05, CREAM, 0, 0.36, 0.5));
    addCanopy(g, 1.8, 0.85);
    addBench(g, -0.6, 0.8);
    addLamp(g, 0.9, 0.8);
  } else if (lv === 3) {
    g.add(box(3.0, 0.08, 2.6, PLATFORM, 0, 0.04, 0.1));
    addPlatform(g, 3.1, 1.05);
    addPlatform(g, 3.1, -1.0);
    g.add(box(2.3, 1.15, 1.4, BRICK, 0, 0.64, -0.15));
    g.add(box(0.9, 0.9, 1.1, BRICK_LIGHT, 1.45, 0.52, -0.1));
    g.add(box(2.4, 0.1, 1.5, CREAM, 0, 1.26, -0.15));
    pitchedRoof(g, 2.5, 1.5, 1.46, TEAL);
    g.add(box(0.7, 0.85, 0.08, CREAM, 0, 0.52, 0.58));
    g.add(box(0.42, 0.62, 0.05, GLASS_DARK, 0, 0.46, 0.62));
    addClock(g, 0, 1.42, 0.55, 0.85);
    const board = makeSign(landmark ? 'IRONLINE CENTRAL' : 'STATION');
    board.position.set(0, 1.05, 0.72);
    board.scale.set(1.3, 0.26, 1);
    g.add(board);
    addCanopy(g, 2.4, 0.95);
    addCanopy(g, 2.4, -0.9);
  } else if (lv === 4) {
    g.add(box(3.8, 0.08, 3.2, PLATFORM, 0, 0.04, 0.05));
    addPlatform(g, 3.8, 1.2);
    addPlatform(g, 3.8, -1.15);
    addPlatform(g, 3.2, 1.85);
    g.add(box(2.8, 1.35, 1.7, BRICK, -0.15, 0.74, -0.2));
    g.add(box(2.9, 0.1, 1.8, CREAM, -0.15, 1.46, -0.2));
    g.add(box(0.85, 2.3, 0.85, BRICK_LIGHT, 1.15, 1.22, 0.35));
    g.add(box(0.95, 0.12, 0.95, CREAM, 1.15, 2.42, 0.35));
    addClock(g, 1.15, 1.85, 0.8, 1.05);
    addClock(g, 1.6, 1.85, 0.35, 1.05);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), lambert(TEAL));
    dome.position.set(-0.2, 1.85, -0.15);
    dome.scale.y = 0.7;
    dome.castShadow = true;
    g.add(dome);
    barrelShed(g, 1.6, 1.8, 1.15, -1.15);
    addCanopy(g, 3.0, 1.1);
    addCanopy(g, 3.0, -1.05);
    addLamp(g, -1.6, 1.3);
    g.add(box(0.18, 0.35, 0.18, TEAL_LIGHT, -1.5, 0.22, 1.5));
  } else {
    g.add(box(5.2 * scale, 0.1, 4.2 * scale, PLATFORM, 0, 0.05, 0));
    addPlatform(g, 5.0 * scale, 1.45);
    addPlatform(g, 5.0 * scale, -1.45);
    addPlatform(g, 4.4 * scale, 2.15);
    g.add(box(3.4, 1.7, 2.1, BRICK, -0.2, 0.92, -0.15));
    g.add(box(3.5, 0.12, 2.2, CREAM, -0.2, 1.82, -0.15));
    g.add(box(3.5, 0.1, 2.2, BRICK_DARK, -0.2, 1.15, -0.15));
    g.add(box(1.05, 3.3, 1.05, BRICK_LIGHT, 1.35, 1.72, 0.45));
    g.add(box(1.18, 0.14, 1.18, CREAM, 1.35, 3.42, 0.45));
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.9, 4), lambert(TEAL));
    cap.position.set(1.35, 3.95, 0.45);
    cap.rotation.y = Math.PI / 4;
    cap.castShadow = true;
    g.add(cap);
    g.add(box(0.08, 0.28, 0.08, BRASS, 1.35, 4.5, 0.45));
    addClock(g, 1.35, 2.55, 1.0, 1.35);
    addClock(g, 1.9, 2.55, 0.45, 1.35);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.78, 18, 12), lambert(TEAL));
    dome.position.set(-0.25, 2.25, -0.1);
    dome.scale.y = 0.72;
    dome.castShadow = true;
    g.add(dome);
    g.add(box(0.08, 0.32, 0.08, BRASS, -0.25, 2.9, -0.1));
    for (const x of [-1.7, 1.55]) {
      g.add(box(0.42, 1.5, 0.42, BRICK, x, 1.55, 0.7));
      const turret = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.42, 8), lambert(TEAL));
      turret.position.set(x, 2.5, 0.7);
      g.add(turret);
    }
    g.add(box(1.05, 1.15, 0.1, CREAM, -0.15, 0.7, 0.95));
    g.add(box(0.7, 0.9, 0.06, GLASS_DARK, -0.15, 0.62, 1.0));
    const board = makeSign('IRONLINE CENTRAL');
    board.position.set(-0.15, 1.45, 1.05);
    g.add(board);
    barrelShed(g, 2.3, 2.8, 1.35, -1.55);
    addCanopy(g, 4.2, 1.35);
    addCanopy(g, 4.2, -1.35);
    addBench(g, -1.4, 1.7);
    addBench(g, 1.2, 1.7);
    addLamp(g, -2.1, 1.8);
    addLamp(g, 2.1, 1.8);
    g.add(box(0.06, 0.7, 0.06, CREAM, -1.9, 2.6, 0.2));
    g.add(box(0.28, 0.16, 0.02, 0xc23b3b, -1.74, 2.85, 0.2));
  }

  g.userData.stationWidth = lv >= 5 ? 5.2 : 1.4 + lv * 0.7;
  return g;
}

function makeSign(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#fff3dc';
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = '#8e3b24';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 50);
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true }));
  sprite.scale.set(1.9, 0.36, 1);
  return sprite;
}

export function buildShopModel(kind: 'house' | 'shop' | 'factory' | 'depot'): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'factory') {
    g.add(box(1.8, 1.1, 1.4, BRICK, 0, 0.55, 0));
    g.add(box(1.9, 0.12, 1.5, SLATE, 0, 1.16, 0));
    g.add(box(0.22, 0.7, 0.22, BRICK_DARK, 0.55, 1.5, -0.3));
    return g;
  }
  if (kind === 'depot') {
    g.add(box(2.2, 0.9, 1.5, BRICK_LIGHT, 0, 0.45, 0));
    g.add(box(2.3, 0.12, 1.6, TEAL, 0, 0.96, 0));
    g.add(box(0.7, 0.55, 0.08, CREAM, 0, 0.4, 0.78));
    return g;
  }
  const wall = kind === 'shop' ? CREAM : BRICK_LIGHT;
  const roof = kind === 'shop' ? TEAL : TERRACOTTA;
  g.add(box(1.3, 0.85, 1.1, wall, 0, 0.42, 0));
  g.add(box(1.42, 0.12, 1.22, roof, 0, 0.9, 0));
  return g;
}
