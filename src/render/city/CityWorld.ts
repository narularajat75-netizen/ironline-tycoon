/**
 * Three.js isometric city for Ironline Tycoon.
 * Uses curated Kenney CC0 models (see public/models/kenney/CREDITS.txt).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildLocoMesh, buildWagonMesh } from './TrainLivery.ts';
import { buildShopModel, buildStationModel, stationLevelFromTrackLevel } from './StationModels.ts';
import { addTrackRibbon, curveFromTiles } from './TrackNetwork.ts';
import type { LocoClass, RegionId, SaveStateV1 } from '../../core/types.ts';
import { REGION_MAP } from '../../data/gameData.ts';
import {
  CITY_BUILDINGS,
  CITY_ROUTES,
  CITY_TRACK_RIBBONS,
  DISTRICTS,
  buildingCenter,
  trainTilePosition,
  type CityBuilding,
} from '../iso/IsoCity.ts';

export interface CityTrainView {
  active: boolean;
  trackId: string;
  progress: number;
  direction: 1 | -1;
  locoClass: LocoClass;
  wagonCount: number;
}

export interface CityPick {
  type: 'train' | 'building' | 'ground';
  index?: number;
  trackId?: string;
  building?: CityBuilding;
}

interface ModelBank {
  [key: string]: THREE.Object3D;
}

const MODEL_URLS: Record<string, string> = {
  shop: './models/kenney/commercial/building-a.glb',
  shopB: './models/kenney/commercial/building-c.glb',
  factory: './models/kenney/commercial/building-g.glb',
  tower: './models/kenney/commercial/building-skyscraper-c.glb',
  awning: './models/kenney/commercial/detail-awning-wide.glb',
  house: './models/kenney/suburban/building-type-a.glb',
  houseB: './models/kenney/suburban/building-type-e.glb',
  houseC: './models/kenney/suburban/building-type-k.glb',
  tree: './models/kenney/nature/tree_default.glb',
  treeOak: './models/kenney/nature/tree_oak.glb',
  pine: './models/kenney/nature/tree_pineTallB.glb',
  bush: './models/kenney/nature/plant_bush.glb',
  road: './models/kenney/roads/road-straight.glb',
  roadBend: './models/kenney/roads/road-bend.glb',
  bridge: './models/kenney/roads/road-bridge.glb',
  lamp: './models/kenney/roads/light-square.glb',
  sedan: './models/kenney/cars/sedan.glb',
  taxi: './models/kenney/cars/taxi.glb',
  van: './models/kenney/cars/van.glb',
};

export class CityWorld {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly loader = new GLTFLoader();
  private readonly models: ModelBank = {};
  private readonly buildingNodes = new Map<string, THREE.Object3D>();
  private readonly trainNodes: THREE.Group[] = [];
  private readonly cloudGroups = new Map<RegionId, THREE.Group>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private target = new THREE.Vector3(12, 0, 33);
  private zoom = 1;
  private readonly selectionRing: THREE.Mesh;
  private viewW = 390;
  private viewH = 844;
  private ready = false;
  private built = false;
  private readonly people: THREE.Object3D[] = [];
  private readonly cars: THREE.Object3D[] = [];
  private lowPower = false;
  private readonly softwareGl: boolean;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    });
    this.softwareGl = detectSoftwareGl(this.renderer);
    this.lowPower = this.softwareGl;
    this.renderer.setClearColor(0xbfe3f2, 1);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = !this.softwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
    this.scene.fog = new THREE.Fog(0xd5eef6, 42, 88);
    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(2.3, 2.6, 36),
      new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);
    this.addLights();
    void this.loadModels();
  }

  get isReady(): boolean {
    return this.ready;
  }

  setLowPower(low: boolean): void {
    this.lowPower = low || this.softwareGl;
    this.renderer.shadowMap.enabled = !this.lowPower;
  }

  resize(width: number, height: number, dpr: number): void {
    this.viewW = width;
    this.viewH = height;
    const cap = this.lowPower ? 1 : 1.5;
    this.renderer.setPixelRatio(Math.min(cap, dpr));
    this.renderer.setSize(width, height, false);
    this.updateCameraProjection();
  }

  pan(dxScreen: number, dyScreen: number): void {
    const scale = 0.035 / this.zoom;
    this.target.x -= (dxScreen - dyScreen) * scale;
    this.target.z -= (dxScreen + dyScreen) * scale;
    this.target.x = Math.max(4, Math.min(42, this.target.x));
    this.target.z = Math.max(4, Math.min(42, this.target.z));
  }

  zoomBy(factor: number): void {
    this.zoom = Math.max(0.6, Math.min(1.8, this.zoom * factor));
    this.updateCameraProjection();
  }

  focusTile(tileX: number, tileY: number): void {
    this.target.set(tileX, 0, tileY);
  }

  projectTile(tileX: number, tileY: number): { x: number; y: number } {
    const v = new THREE.Vector3(tileX, 0.4, tileY).project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * this.viewW,
      y: (-v.y * 0.5 + 0.5) * this.viewH,
    };
  }

  pick(localX: number, localY: number, trains: readonly CityTrainView[]): CityPick {
    this.pointer.x = (localX / this.viewW) * 2 - 1;
    this.pointer.y = -(localY / this.viewH) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    let bestTrain = -1;
    let bestDist = 1.6;
    for (let i = 0; i < trains.length; i++) {
      const tr = trains[i];
      if (!tr.active) continue;
      const tile = trainTilePosition(tr.trackId, tr.progress);
      const p = this.projectTile(tile.x, tile.y);
      const d = Math.hypot(p.x - localX, p.y - localY);
      if (d < 28 && d < bestDist * 20) {
        bestDist = d / 20;
        bestTrain = i;
      }
    }
    if (bestTrain >= 0) {
      return { type: 'train', index: bestTrain, trackId: trains[bestTrain].trackId };
    }

    const hits = this.raycaster.intersectObjects([...this.buildingNodes.values()], true);
    if (hits.length > 0) {
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj) {
        const id = obj.userData.buildingId as string | undefined;
        if (id) {
          const building = CITY_BUILDINGS.find((b) => b.id === id);
          if (building) return { type: 'building', building };
        }
        obj = obj.parent;
      }
    }
    return { type: 'ground' };
  }

  sync(
    state: SaveStateV1,
    trains: readonly CityTrainView[],
    followIndex: number | null,
    selectedBuildingId: string | null,
    timeSec: number,
  ): void {
    if (!this.ready) return;
    if (!this.built) this.buildStaticCity();
    this.syncLocks(state);
    this.syncBuildings(state, selectedBuildingId);
    this.syncTrains(trains, followIndex);
    this.animateLife(timeSec);
    if (followIndex !== null && trains[followIndex]?.active) {
      const tile = trainTilePosition(trains[followIndex].trackId, trains[followIndex].progress);
      this.target.x += (tile.x - this.target.x) * 0.12;
      this.target.z += (tile.y - this.target.z) * 0.12;
    }
    this.placeCamera();
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }

  private addLights(): void {
    const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x8a9a5b, 0.9);
    this.scene.add(hemi);
    this.scene.add(new THREE.AmbientLight(0xffe9cc, 0.25));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    sun.position.set(-30, 45, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -40;
    sun.shadow.camera.right = 40;
    sun.shadow.camera.top = 40;
    sun.shadow.camera.bottom = -40;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 150;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xd6e8ff, 0.35);
    rim.position.set(25, 18, -30);
    this.scene.add(rim);
  }

  private async loadModels(): Promise<void> {
    const entries = Object.entries(MODEL_URLS);
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const gltf = await this.loader.loadAsync(url);
          const root = gltf.scene;
          root.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.castShadow = false;
              mesh.receiveShadow = true;
            }
          });
          this.models[key] = root;
        } catch {
          // Keep the city running if one optional model fails to load.
        }
      }),
    );
    this.ready = true;
  }

  private clone(key: string): THREE.Object3D | null {
    const src = this.models[key];
    if (!src) return null;
    return src.clone(true);
  }

  private buildStaticCity(): void {
    this.built = true;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 180),
      new THREE.MeshLambertMaterial({ map: this.makeGroundTexture() }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(23, -0.02, 23);
    ground.receiveShadow = true;
    this.scene.add(ground);

    for (const d of DISTRICTS) {
      if (d.id === 'oakridge') continue;
      const patch = new THREE.Mesh(
        new THREE.PlaneGeometry(19, 19),
        new THREE.MeshLambertMaterial({ color: new THREE.Color(d.ground) }),
      );
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(d.originX + 9.5, -0.01, d.originY + 9.5);
      patch.receiveShadow = true;
      this.scene.add(patch);
    }

    const bank = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 26),
      new THREE.MeshLambertMaterial({ color: 0xd8c49a }),
    );
    bank.rotation.x = -Math.PI / 2;
    bank.position.set(20.5, 0.005, 32);
    bank.receiveShadow = true;
    this.scene.add(bank);

    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(5.4, 24),
      new THREE.MeshLambertMaterial({ color: 0x3fa7d6 }),
    );
    river.rotation.x = -Math.PI / 2;
    river.position.set(20.5, 0.02, 32);
    this.scene.add(river);

    const park = new THREE.Mesh(
      new THREE.CircleGeometry(3.4, 24),
      new THREE.MeshLambertMaterial({ color: 0x74b85a }),
    );
    park.rotation.x = -Math.PI / 2;
    park.position.set(8.2, 0.02, 36.2);
    this.scene.add(park);

    const plaza = new THREE.Mesh(
      new THREE.CircleGeometry(3.6, 24),
      new THREE.MeshLambertMaterial({ color: 0xd9c7a8 }),
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(12, 0.015, 33);
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    const fountain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.75, 0.32, 16),
      new THREE.MeshLambertMaterial({ color: 0xf3e2c0 }),
    );
    fountain.position.set(8.2, 0.2, 36.2);
    fountain.castShadow = true;
    this.scene.add(fountain);

    this.placeRoadGrid();
    this.placeTracks();
    this.placeScenery();
    this.placeBuildings();
    this.placeLife();
    this.placeBridge();
  }

  private makeGroundTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#7DB356';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 18; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(143,194,100,0.45)' : 'rgba(106,160,70,0.4)';
        ctx.beginPath();
        ctx.ellipse(40 + (i * 67) % 460, 30 + (i * 91) % 460, 48 + (i % 4) * 10, 32, i, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private placeRoadGrid(): void {
    const asphalt = new THREE.MeshLambertMaterial({ color: 0x5e6470 });
    const walk = new THREE.MeshLambertMaterial({ color: 0xe3d6bc });
    const mark = new THREE.MeshLambertMaterial({ color: 0xf2ead6 });
    for (const d of DISTRICTS) {
      const roads: Array<[number, number, number, number]> = [
        [d.originX + 9, d.originY + 9, 16, 1.3],
        [d.originX + 9, d.originY + 9, 1.3, 16],
      ];
      for (const [x, z, w, h] of roads) {
        const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.04, h + 0.7), walk);
        sidewalk.position.set(x, 0.02, z);
        sidewalk.receiveShadow = true;
        this.scene.add(sidewalk);
        const road = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, h), asphalt);
        road.position.set(x, 0.04, z);
        road.receiveShadow = true;
        this.scene.add(road);
        const dashCount = Math.floor(Math.max(w, h) / 1.4);
        const dashParts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < dashCount; i++) {
          const dashGeo = new THREE.BoxGeometry(w > h ? 0.5 : 0.08, 0.02, w > h ? 0.08 : 0.5);
          dashGeo.translate(w > h ? x - w * 0.45 + i * 1.4 : x, 0.07, w > h ? z : z - h * 0.45 + i * 1.4);
          dashParts.push(dashGeo);
        }
        if (dashParts.length > 0) {
          const merged = mergeGeometries(dashParts, false);
          for (const part of dashParts) part.dispose();
          if (merged) this.scene.add(new THREE.Mesh(merged, mark));
        }
      }
      const lamp = this.clone('lamp');
      if (lamp) {
        lamp.position.set(d.originX + 7.4, 0, d.originY + 7.4);
        this.scene.add(lamp);
      }
    }
  }

  private placeTracks(): void {
    for (const ribbon of CITY_TRACK_RIBBONS) {
      addTrackRibbon(this.scene, curveFromTiles(ribbon.tiles), ribbon.tiles.length > 8 ? 56 : 16);
    }
  }

  private placeScenery(): void {
    const treeKeys = ['tree', 'treeOak', 'pine'];
    for (let i = 0; i < 90; i++) {
      const key = treeKeys[i % treeKeys.length];
      const tree = this.softwareGl ? makeSimpleTree(i) : this.clone(key);
      if (!tree) continue;
      const x = 2 + ((i * 7) % 42) + (i % 3) * 0.3;
      const z = 2 + ((i * 11) % 42);
      if (x > 17 && x < 24 && z > 18 && z < 46) continue;
      if (x > 8 && x < 16 && z > 29 && z < 37) continue;
      tree.position.set(x, 0, z);
      tree.scale.setScalar(0.85 + (i % 4) * 0.08);
      this.scene.add(tree);
    }
    for (let i = 0; i < 16; i++) {
      const bush = this.softwareGl ? makeSimpleBush() : this.clone('bush');
      if (!bush) continue;
      bush.position.set(15 + (i % 4) * 0.8, this.softwareGl ? 0.22 : 0, 32.5 + Math.floor(i / 4) * 0.8);
      this.scene.add(bush);
    }
  }

  private placeBuildings(): void {
    for (const building of CITY_BUILDINGS) {
      const group = new THREE.Group();
      group.userData.buildingId = building.id;
      const c = buildingCenter(building);
      group.position.set(c.x, 0, c.y);

      if (building.kind === 'station') {
        const landmark = building.trackId === 'oak_t0';
        const model = buildStationModel(landmark ? 1 : 1, landmark);
        model.name = 'station-model';
        group.add(model);
        group.userData.stationLevel = 1;
      } else if (building.kind === 'factory') {
        group.add(buildShopModel('factory'));
      } else if (building.kind === 'depot') {
        group.add(buildShopModel('depot'));
      } else {
        group.add(buildShopModel('shop'));
      }
      this.scene.add(group);
      this.buildingNodes.set(building.id, group);
    }

    const extras: Array<[number, number]> = [
      [6, 28],
      [8, 37],
      [15, 28],
      [7, 34],
      [16, 38],
      [5, 31],
      [17, 31],
      [9, 26],
      [14, 39],
      [4, 35],
      [28, 30],
      [32, 36],
      [30, 12],
      [35, 8],
      [10, 8],
      [14, 14],
    ];
    for (const [x, z] of extras) {
      const model = buildShopModel((x + z) % 2 === 0 ? 'house' : 'shop');
      model.position.set(x, 0, z);
      this.scene.add(model);
    }
  }

  private placeBridge(): void {
    const bridge = this.clone('bridge');
    if (!bridge) return;
    bridge.position.set(20.5, 0.05, 30);
    bridge.rotation.y = Math.PI / 2;
    this.scene.add(bridge);
  }

  private placeLife(): void {
    const carKeys = ['sedan', 'taxi', 'van'];
    for (let i = 0; i < 8; i++) {
      const car = this.softwareGl ? makeSimpleCar(i) : this.clone(carKeys[i % carKeys.length]);
      if (!car) continue;
      car.userData.lane = i;
      this.scene.add(car);
      this.cars.push(car);
    }
    for (let i = 0; i < 14; i++) {
      const person = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.16, 0.38, 3, 6),
        new THREE.MeshLambertMaterial({ color: [0xef4444, 0x2563eb, 0xf59e0b, 0x16a34a][i % 4] }),
      );
      body.position.y = 0.38;
      body.castShadow = true;
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 8, 8),
        new THREE.MeshLambertMaterial({ color: 0xf6d7b0 }),
      );
      head.position.y = 0.72;
      person.add(body, head);
      person.userData.seed = i;
      this.scene.add(person);
      this.people.push(person);
    }
  }

  private syncLocks(state: SaveStateV1): void {
    for (const d of DISTRICTS) {
      const locked = !state.unlockedRegions.includes(d.id);
      let group = this.cloudGroups.get(d.id);
      if (!group) {
        group = new THREE.Group();
        for (let i = 0; i < 10; i++) {
          const cloud = new THREE.Mesh(
            new THREE.SphereGeometry(1.1 + (i % 3) * 0.25, 10, 10),
            new THREE.MeshLambertMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.92 }),
          );
          cloud.position.set((i % 5) * 2.4 - 4, 2.2 + (i % 2) * 0.6, Math.floor(i / 5) * 3 - 1);
          group.add(cloud);
        }
        const badge = this.makePriceSprite(REGION_MAP[d.id].unlockCost);
        badge.position.set(0, 4.4, 0);
        group.add(badge);
        this.scene.add(group);
        this.cloudGroups.set(d.id, group);
      }
      group.visible = locked;
      group.position.set(d.originX + 9, 0, d.originY + 9);
    }
  }

  private makePriceSprite(cost: number): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(8, 16, 240, 96, 28);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🔒', 70, 78);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 36px sans-serif';
      const label = cost >= 1_000_000 ? `$${(cost / 1_000_000).toFixed(0)}M` : `$${Math.round(cost / 1000)}K`;
      ctx.fillText(label, 160, 78);
    }
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(4.2, 2.1, 1);
    return sprite;
  }

  private syncBuildings(state: SaveStateV1, selectedId: string | null): void {
    for (const building of CITY_BUILDINGS) {
      const node = this.buildingNodes.get(building.id);
      if (!node) continue;
      const regionOpen = state.unlockedRegions.includes(building.regionId);
      node.visible = regionOpen;
      if (building.kind === 'station' && building.trackId) {
        const level = stationLevelFromTrackLevel(state.tracks[building.trackId]?.level ?? 1);
        if (node.userData.stationLevel !== level) {
          const old = node.getObjectByName('station-model');
          if (old) node.remove(old);
          const model = buildStationModel(level, building.trackId === 'oak_t0');
          model.name = 'station-model';
          node.add(model);
          node.userData.stationLevel = level;
        }
      }
    }
    const selected = selectedId ? this.buildingNodes.get(selectedId) : null;
    if (selected?.visible) {
      this.selectionRing.visible = true;
      this.selectionRing.position.set(selected.position.x, 0.05, selected.position.z);
    } else {
      this.selectionRing.visible = false;
    }
  }

  private syncTrains(trains: readonly CityTrainView[], followIndex: number | null): void {
    while (this.trainNodes.length < trains.length) {
      const g = new THREE.Group();
      this.scene.add(g);
      this.trainNodes.push(g);
    }
    for (let i = 0; i < this.trainNodes.length; i++) {
      const node = this.trainNodes[i];
      const tr = trains[i];
      if (!tr?.active) {
        node.visible = false;
        continue;
      }
      node.visible = true;
      const cars = Math.min(4, Math.max(2, tr.wagonCount || 3));
      if (node.userData.locoClass !== tr.locoClass || node.userData.cars !== cars) {
        while (node.children.length > 0) node.remove(node.children[0]);
        node.add(buildLocoMesh(tr.locoClass));
        for (let c = 0; c < cars; c++) {
          node.add(buildWagonMesh(tr.locoClass, c));
        }
        node.userData.locoClass = tr.locoClass;
        node.userData.cars = cars;
      }
      const route = CITY_ROUTES.find((r) => r.trackId === tr.trackId);
      if (!route) continue;
      const curve = new THREE.CatmullRomCurve3(route.tiles.map((p) => new THREE.Vector3(p.x, 0.08, p.y)));
      const spacing = 0.078;
      node.children.forEach((child, idx) => {
        let t = tr.progress - idx * spacing * (tr.direction === 1 ? 1 : -1);
        t = Math.max(0, Math.min(1, t));
        const pos = curve.getPointAt(t);
        const tan = curve.getTangentAt(t);
        child.position.copy(pos);
        child.scale.setScalar(1.48);
        const yaw = Math.atan2(-tan.z, tan.x) + (tr.direction === 1 ? 0 : Math.PI);
        child.rotation.y = yaw;
        child.traverse((obj) => {
          if (obj.name !== 'puff') return;
          const puff = obj.userData.puff as number;
          obj.position.y = 1.28 + puff * 0.1 + Math.sin(tr.progress * 28 + puff) * 0.03;
        });
      });
      node.userData.follow = followIndex === i;
    }
  }

  private animateLife(timeSec: number): void {
    this.cars.forEach((car, i) => {
      const t = (timeSec * 0.08 + i * 0.13) % 1;
      car.scale.setScalar(1.2);
      car.position.set(8 + t * 16, 0, 12 + (i % 3) * 3.2);
      car.rotation.y = Math.PI / 2;
    });
    this.people.forEach((person) => {
      const seed = person.userData.seed as number;
      const t = (timeSec * 0.15 + seed * 0.2) % 1;
      person.position.set(14 + Math.sin(t * Math.PI * 2) * 2.2, 0, 33 + Math.cos(t * Math.PI * 2) * 1.6);
      person.rotation.y = t * Math.PI * 2;
    });
  }

  private updateCameraProjection(): void {
    const aspect = this.viewW / Math.max(1, this.viewH);
    const frustum = 12.4 / this.zoom;
    this.camera.left = -frustum * aspect;
    this.camera.right = frustum * aspect;
    this.camera.top = frustum;
    this.camera.bottom = -frustum;
    this.camera.updateProjectionMatrix();
  }

  private placeCamera(): void {
    const elev = (35 * Math.PI) / 180;
    const yaw = (45 * Math.PI) / 180;
    const dist = 32;
    const horiz = Math.cos(elev) * dist;
    this.camera.position.set(
      this.target.x + Math.sin(yaw) * horiz,
      Math.sin(elev) * dist,
      this.target.z + Math.cos(yaw) * horiz,
    );
    this.camera.lookAt(this.target.x, 0.4, this.target.z);
  }
}

function detectSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  const gl = renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const label = debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) ?? '') : '';
  return /swiftshader|llvmpipe|softpipe|software/i.test(label);
}

function makeSimpleTree(seed: number): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.11, 0.45, 5),
    new THREE.MeshLambertMaterial({ color: 0x6b4a32 }),
  );
  trunk.position.y = 0.22;
  const crown = new THREE.Mesh(
    new THREE.ConeGeometry(0.42 + (seed % 3) * 0.05, 0.9, 6),
    new THREE.MeshLambertMaterial({ color: seed % 2 === 0 ? 0x3f8f3a : 0x2f7a34 }),
  );
  crown.position.y = 0.85;
  tree.add(trunk, crown);
  return tree;
}

function makeSimpleBush(): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 6, 5),
    new THREE.MeshLambertMaterial({ color: 0x3f8f3a }),
  );
}

function makeSimpleCar(seed: number): THREE.Group {
  const car = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.28, 0.38),
    new THREE.MeshLambertMaterial({ color: [0xd64545, 0xf0c14a, 0x3d7ad6, 0xf4f1ea][seed % 4] }),
  );
  body.position.y = 0.22;
  car.add(body);
  return car;
}
