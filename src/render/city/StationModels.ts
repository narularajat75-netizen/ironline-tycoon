/**
 * Original Ironline station models.
 * The asset-pack GLBs were not present in this workspace, so these
 * procedural stations follow the Ironline Central brief: brick, cream
 * trim, teal roof, clock tower and dome. Level 1 is a halt; level 5
 * and the Oakridge landmark read as the grand terminus.
 */
import * as THREE from 'three';

const BRICK = 0xb5502f;
const BRICK_LIGHT = 0xc8643f;
const BRICK_DARK = 0x8e3b24;
const CREAM = 0xf3e2c0;
const CREAM_LIGHT = 0xfff3dc;
const TEAL = 0x2f8c86;
const TEAL_LIGHT = 0x3fa39b;
const GLASS = 0x7fb6d6;
const GLASS_DARK = 0x3e5c73;
const BRASS = 0xe0a93b;
const PLATFORM = 0xd9c7a8;
const SAFETY = 0xf2c230;
const SLATE = 0x4e5a6b;

function lambert(color: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color });
}

function box(
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addWindows(group: THREE.Group, xs: number[], y: number, z: number, w = 0.28, h = 0.34): void {
  for (const x of xs) {
    group.add(box(w, h, 0.04, GLASS_DARK, x, y, z));
    group.add(box(w * 0.72, h * 0.72, 0.05, GLASS, x, y, z + 0.01));
  }
}

function addPlatform(group: THREE.Group, width: number, z: number): void {
  group.add(box(width, 0.12, 0.7, PLATFORM, 0, 0.06, z));
  group.add(box(width, 0.02, 0.06, SAFETY, 0, 0.13, z + 0.28));
}

function addClock(group: THREE.Group, x: number, y: number, z: number, scale = 1): void {
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.28 * scale, 20), lambert(CREAM_LIGHT));
  face.position.set(x, y, z);
  face.castShadow = true;
  group.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28 * scale, 0.035 * scale, 8, 20), lambert(BRASS));
  rim.position.set(x, y, z + 0.01);
  group.add(rim);
  group.add(box(0.03 * scale, 0.16 * scale, 0.02, SLATE, x, y + 0.04 * scale, z + 0.03));
  group.add(box(0.12 * scale, 0.03 * scale, 0.02, SLATE, x + 0.04 * scale, y, z + 0.03));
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
  const lv = landmark ? 5 : Math.max(1, Math.min(5, level));
  const width = landmark ? 4.2 : 1.4 + lv * 0.45;
  const depth = landmark ? 2.4 : 1.1 + lv * 0.12;
  const wallH = landmark ? 1.35 : 0.7 + lv * 0.12;

  g.add(box(width + 0.8, 0.08, depth + 1.3, PLATFORM, 0, 0.04, 0.15));
  addPlatform(g, width + 0.4, depth * 0.5 + 0.55);

  g.add(box(width, wallH, depth, BRICK, 0, wallH * 0.5 + 0.08, 0));
  g.add(box(width + 0.08, 0.1, depth + 0.08, CREAM, 0, wallH + 0.08, 0));
  g.add(box(width + 0.18, 0.16, depth + 0.22, TEAL, 0, wallH + 0.22, 0));
  g.add(box(width * 0.92, 0.08, depth * 0.7, TEAL_LIGHT, 0, wallH + 0.32, 0));

  const cols = Math.max(2, Math.round(width / 0.7));
  const xs: number[] = [];
  for (let i = 0; i < cols; i++) xs.push(-width * 0.38 + (i * width * 0.76) / Math.max(1, cols - 1));
  addWindows(g, xs, wallH * 0.55, depth * 0.5 + 0.02);

  g.add(box(0.42, 0.62, 0.08, CREAM, 0, 0.4, depth * 0.5 + 0.03));
  g.add(box(0.28, 0.5, 0.05, GLASS_DARK, 0, 0.38, depth * 0.5 + 0.06));

  if (lv >= 2) {
    g.add(box(width * 0.7, 0.08, 0.55, CREAM, 0, 0.72, depth * 0.5 + 0.28));
    g.add(box(width * 0.72, 0.06, 0.58, TEAL, 0, 0.8, depth * 0.5 + 0.28));
  }

  if (lv >= 3 || landmark) {
    const towerH = landmark ? 2.6 : 1.5;
    g.add(box(0.7, towerH, 0.7, BRICK_LIGHT, -width * 0.32, towerH * 0.5 + 0.08, -depth * 0.1));
    g.add(box(0.78, 0.1, 0.78, CREAM, -width * 0.32, towerH + 0.1, -depth * 0.1));
    addClock(g, -width * 0.32, towerH * 0.72, depth * 0.28, landmark ? 1.15 : 0.8);
  }

  if (lv >= 4 || landmark) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(landmark ? 0.72 : 0.42, 16, 12), lambert(TEAL));
    dome.position.set(landmark ? 0.15 : 0, wallH + (landmark ? 0.85 : 0.55), 0);
    dome.scale.y = 0.72;
    dome.castShadow = true;
    g.add(dome);
    g.add(box(0.08, 0.28, 0.08, BRASS, landmark ? 0.15 : 0, wallH + (landmark ? 1.45 : 0.95), 0));
  }

  if (landmark) {
    g.add(box(1.8, 0.28, 0.08, CREAM_LIGHT, 0.35, 1.55, depth * 0.5 + 0.06));
    g.add(box(width + 0.3, 0.12, 0.12, BRICK_DARK, 0, 0.14, -depth * 0.5));
    const sign = makeSign('IRONLINE CENTRAL');
    sign.position.set(0.35, 1.55, depth * 0.5 + 0.12);
    g.add(sign);
  }

  g.userData.stationWidth = width;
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
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 50);
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true }));
  sprite.scale.set(1.8, 0.34, 1);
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
  const roof = kind === 'shop' ? TEAL : 0xd8743f;
  g.add(box(1.3, 0.85, 1.1, wall, 0, 0.42, 0));
  g.add(box(1.42, 0.12, 1.22, roof, 0, 0.9, 0));
  addWindows(g, [-0.28, 0.28], 0.48, 0.56, 0.22, 0.26);
  return g;
}
