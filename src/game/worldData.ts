import * as THREE from 'three';
import type {
  BuildingFootprint,
  ColliderBox,
  ColliderCircle,
  Interactable,
  NearestRoadResult,
  RoadSample,
  StampSpot,
} from './types';

export const WORLD_HALF_SIZE = 250; // 500m x 500m playable region
export const TERRAIN_EXTENT = 560; // sculpted surrounding mountains reach ~560m radius
export const ROAD_HALF_WIDTH = 5.4; // 10.8m asphalt width
export const ROAD_SHOULDER = 1.6; // curbs + sidewalk apron

// Deterministic PRNG so layout & props never jitter between loads
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise for organic hills & terrain
function hash2(ix: number, iz: number): number {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += noise2D(x * freq, z * freq) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------
// 1. Road Loop Spline (Single Source of Truth)
// Clockwise loop connecting Town (East), Touge S-curves & Overlook (South),
// Rural Village (West), and Arched Bridge crossing (North)
// ---------------------------------------------------------------------------
const ROAD_CONTROL_POINTS: [number, number, number][] = [
  // East: Main Street (straight-ish boulevard with glowing Konbini & Izakaya)
  [92, 0.55, -55],
  [96, 0.5, -10],
  [96, 0.5, 36],
  // South-East: Climbing entry to Touge
  [84, 2.2, 84],
  [54, 5.4, 108],
  [36, 7.6, 134],
  // South: Scenic Overlook Crest (faces North across town/valley to Mt. Fuji)
  [8, 9.2, 146],
  [-32, 8.2, 132],
  // South-West: Sweeping Sakura S-curves descending into Village
  [-58, 6.2, 106],
  [-92, 4.4, 92],
  [-114, 3.0, 60],
  // West: Rural Village & Rice Paddies
  [-118, 2.0, 14],
  [-116, 1.8, -32],
  [-102, 2.0, -78],
  // North-West -> North: Bamboo bend leading to Arched Wooden Bridge
  [-68, 1.8, -104],
  [-22, 2.4, -108], // Bridge crest over stream
  [24, 1.2, -106],
  [66, 0.75, -92],
];

export const roadCurve = new THREE.CatmullRomCurve3(
  ROAD_CONTROL_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  true,
  'catmullrom',
  0.5
);

export const ROAD_SAMPLE_COUNT = 320;
export const roadSamples: RoadSample[] = [];
export const ROAD_LENGTH = roadCurve.getLength();

(() => {
  const pts = roadCurve.getSpacedPoints(ROAD_SAMPLE_COUNT);
  for (let i = 0; i < ROAD_SAMPLE_COUNT; i++) {
    const p = pts[i];
    const prev = pts[(i - 1 + ROAD_SAMPLE_COUNT) % ROAD_SAMPLE_COUNT];
    const next = pts[(i + 1) % ROAD_SAMPLE_COUNT];
    const tVec = next.clone().sub(prev).normalize();
    const lenXZ = Math.hypot(tVec.x, tVec.z) || 1;
    const tx = tVec.x / lenXZ;
    const tz = tVec.z / lenXZ;
    // Right-hand normal perpendicular to forward (tx, tz)
    const nx = -tz;
    const nz = tx;

    // Curvature estimate for subtle banking in sweeping corners
    const v1 = p.clone().sub(prev);
    const v2 = next.clone().sub(p);
    const cross = v1.x * v2.z - v1.z * v2.x;
    const dLen = (v1.length() * v2.length()) || 1;
    const curv = THREE.MathUtils.clamp(cross / dLen, -0.18, 0.18);
    // Do not bank straight bridge or town main street
    const inTown = p.x > 75 && p.z > -60 && p.z < 45;
    const onBridge = Math.abs(p.x + 22) < 18 && p.z < -85;
    const bank = inTown || onBridge ? 0 : curv * 0.28;

    roadSamples.push({
      x: p.x,
      y: p.y,
      z: p.z,
      tx: tVec.x,
      ty: tVec.y,
      tz: tVec.z,
      nx,
      nz,
      t: i / ROAD_SAMPLE_COUNT,
      dist: (i / ROAD_SAMPLE_COUNT) * ROAD_LENGTH,
      bank,
    });
  }
})();

export function getNearestRoad(x: number, z: number): NearestRoadResult {
  let bestIdx = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < ROAD_SAMPLE_COUNT; i++) {
    const s = roadSamples[i];
    const dx = x - s.x;
    const dz = z - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  const sample = roadSamples[bestIdx];
  const dist = Math.sqrt(bestD2);
  const signedDist = (x - sample.x) * sample.nx + (z - sample.z) * sample.nz;
  return { distance: dist, signedDist, sample, index: bestIdx };
}

// Fast check for prop placement
export function isClearOfRoad(x: number, z: number, margin: number): boolean {
  const r = getNearestRoad(x, z);
  return r.distance > ROAD_HALF_WIDTH + ROAD_SHOULDER + margin;
}

// ---------------------------------------------------------------------------
// 2. Stream Curve (flows NW -> under arched bridge -> SE pond)
// ---------------------------------------------------------------------------
export const STREAM_POINTS: [number, number][] = [
  [-58, -210],
  [-44, -172],
  [-30, -138],
  [-22, -108], // passes directly under arched bridge
  [-10, -76],
  [8, -42],
  [16, -4],
  [4, 34],
  [-18, 66],
  [-4, 102],
  [36, 178],
];

export const streamCurve = new THREE.CatmullRomCurve3(
  STREAM_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z))
);
export const streamSamples: { x: number; z: number }[] = streamCurve
  .getSpacedPoints(120)
  .map((p) => ({ x: p.x, z: p.z }));

export const STREAM_WIDTH = 6.2;
export const WATER_LEVEL = -0.35;

export function getDistanceToStream(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < streamSamples.length; i++) {
    const s = streamSamples[i];
    const d = (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// Pond in the valley center-east of village
export const POND_CENTER = { x: 8, z: -12, rx: 16, rz: 20 };

export function getPondFactor(x: number, z: number): number {
  const dx = (x - POND_CENTER.x) / POND_CENTER.rx;
  const dz = (z - POND_CENTER.z) / POND_CENTER.rz;
  return 1 - smoothstep(0.6, 1.15, Math.hypot(dx, dz));
}

// ---------------------------------------------------------------------------
// 3. Special Flat Pads (Konbini, Overlook, Shrine Plateau, Village, Paddies)
// ---------------------------------------------------------------------------
export const KONBINI_PAD = { x: 112, z: 10, rx: 22, rz: 26, y: 0.52 };
export const OVERLOOK_PAD = { x: 8, z: 158, rx: 18, rz: 12, y: 9.2 };
export const SHRINE_CENTER = { x: -78, z: -158, y: 12.2 };
export const SHRINE_STAIRS_START = { x: -72, z: -116, y: 1.9 };
export const SHRINE_STAIRS_END = { x: -78, z: -144, y: 12.2 };

export const RICE_PADDIES = [
  { x: -78, z: -14, w: 30, d: 24, y: 1.35 },
  { x: -74, z: 16, w: 28, d: 22, y: 1.1 },
  { x: -72, z: 44, w: 26, d: 20, y: 0.85 },
];

export const BRIDGE_CENTER = { x: -22, z: -108 };
export const BRIDGE_HALF_LEN = 12.5;

export function isOnBridge(x: number, z: number): boolean {
  return Math.abs(x - BRIDGE_CENTER.x) < BRIDGE_HALF_LEN && Math.abs(z - BRIDGE_CENTER.z) < 9.5;
}

// ---------------------------------------------------------------------------
// 4. Unified Terrain Height Function getHeightAt(x, z)
// ---------------------------------------------------------------------------
export function getHeightAt(x: number, z: number): number {
  const rDist = Math.hypot(x, z);

  // Base gentle valley terrain
  const n1 = fbm2D(x * 0.008 + 11.3, z * 0.008 + 4.7, 4);
  const n2 = fbm2D(x * 0.025 + 2.1, z * 0.025 + 9.4, 3);
  let h = (n1 - 0.35) * 8.0 + (n2 - 0.5) * 1.2;

  // Slightly higher gentle ridge on the south touge side and NW shrine side
  const southRidge = smoothstep(55, 165, z) * 5.2;
  const nwRidge = smoothstep(60, 170, -z) * smoothstep(-15, -135, x) * 10.5;
  h += southRidge + nwRidge;

  // Outer sculpted mountain ring beyond playable valley
  const mountainStart = 188;
  const mountainFactor = smoothstep(mountainStart, 355, rDist);
  if (mountainFactor > 0) {
    const ridgeNoise = fbm2D(x * 0.0055 + 3.2, z * 0.0055 + 7.9, 4);
    const angle = Math.atan2(z, x);
    const peakWave = 0.65 + 0.35 * Math.sin(angle * 5.0 + 0.7) * Math.cos(angle * 3.0 - 0.4);
    h += mountainFactor * mountainFactor * (95 + ridgeNoise * 80) * peakWave;
  }

  // Iconic Mt. Fuji inspired snow-capped volcano far to the North (10, -380)
  const fujiDist = Math.hypot(x - 10, z + 380);
  if (fujiDist < 225) {
    const f = 1 - fujiDist / 225;
    const concaveSlope = Math.pow(Math.max(0, f), 1.6);
    const summitFlat = Math.min(concaveSlope, 0.88);
    const fujiH = summitFlat * 195;
    // Slight crater dip right at apex
    const crater = fujiDist < 18 ? (1 - fujiDist / 18) * 6.0 : 0;
    h = Math.max(h, fujiH - crater);
  }

  // Flatten Town / Konbini parking pad
  const konbD = Math.hypot((x - KONBINI_PAD.x) / KONBINI_PAD.rx, (z - KONBINI_PAD.z) / KONBINI_PAD.rz);
  if (konbD < 1.35) {
    const blend = 1 - smoothstep(0.75, 1.35, konbD);
    h = THREE.MathUtils.lerp(h, KONBINI_PAD.y, blend);
  }

  // Flatten general town area around Main Street so sidewalks/alley sit clean
  const townBlend =
    smoothstep(65, 84, x) *
    (1 - smoothstep(126, 152, x)) *
    smoothstep(-80, -55, z) *
    (1 - smoothstep(46, 72, z));
  if (townBlend > 0) {
    h = THREE.MathUtils.lerp(h, 0.48, townBlend * 0.92);
  }

  // Flatten Rice Paddies terraces
  for (const pad of RICE_PADDIES) {
    const dx = Math.abs(x - pad.x) / (pad.w * 0.5);
    const dz = Math.abs(z - pad.z) / (pad.d * 0.5);
    const m = Math.max(dx, dz);
    if (m < 1.35) {
      const b = 1 - smoothstep(0.85, 1.35, m);
      h = THREE.MathUtils.lerp(h, pad.y - 0.12, b);
    }
  }

  // Flatten Scenic Overlook Turnout
  const ovD = Math.hypot((x - OVERLOOK_PAD.x) / OVERLOOK_PAD.rx, (z - OVERLOOK_PAD.z) / OVERLOOK_PAD.rz);
  if (ovD < 1.4) {
    const b = 1 - smoothstep(0.75, 1.4, ovD);
    h = THREE.MathUtils.lerp(h, OVERLOOK_PAD.y, b);
  }

  // Shrine plateau
  const shD = Math.hypot((x - SHRINE_CENTER.x) / 22, (z - SHRINE_CENTER.z) / 18);
  if (shD < 1.65) {
    const b = 1 - smoothstep(0.7, 1.65, shD);
    h = THREE.MathUtils.lerp(h, SHRINE_CENTER.y, b);
  }

  // Shrine stone staircase ramp (smoothly walkable)
  const sdx = SHRINE_STAIRS_END.x - SHRINE_STAIRS_START.x;
  const sdz = SHRINE_STAIRS_END.z - SHRINE_STAIRS_START.z;
  const sLen2 = sdx * sdx + sdz * sdz;
  const st = ((x - SHRINE_STAIRS_START.x) * sdx + (z - SHRINE_STAIRS_START.z) * sdz) / sLen2;
  if (st >= -0.1 && st <= 1.1) {
    const px = SHRINE_STAIRS_START.x + sdx * THREE.MathUtils.clamp(st, 0, 1);
    const pz = SHRINE_STAIRS_START.z + sdz * THREE.MathUtils.clamp(st, 0, 1);
    const perp = Math.hypot(x - px, z - pz);
    if (perp < 7.5) {
      const stairY = THREE.MathUtils.lerp(
        SHRINE_STAIRS_START.y,
        SHRINE_STAIRS_END.y,
        THREE.MathUtils.clamp(st, 0, 1)
      );
      const b = 1 - smoothstep(2.6, 7.5, perp);
      h = THREE.MathUtils.lerp(h, stairY, b);
    }
  }

  // Carve stream channel (before road bridge overrides road deck height!)
  const streamDist = getDistanceToStream(x, z);
  if (streamDist < STREAM_WIDTH + 6.5) {
    const carve = 1 - smoothstep(STREAM_WIDTH * 0.45, STREAM_WIDTH + 5.5, streamDist);
    h = THREE.MathUtils.lerp(h, WATER_LEVEL - 1.35, carve);
  }

  // Carve valley pond
  const pondF = getPondFactor(x, z);
  if (pondF > 0) {
    h = THREE.MathUtils.lerp(h, WATER_LEVEL - 1.25, pondF);
  }

  // Blend smoothly to road spline height along the entire loop
  const nr = getNearestRoad(x, z);
  const roadEdge = ROAD_HALF_WIDTH + ROAD_SHOULDER;
  if (nr.distance < roadEdge + 14) {
    let deckY = nr.sample.y;
    // Slight graceful arch on the wooden bridge
    const bridgeDX = Math.abs(x - BRIDGE_CENTER.x);
    if (nr.sample.z < -90 && bridgeDX < BRIDGE_HALF_LEN) {
      const arch = Math.cos((bridgeDX / BRIDGE_HALF_LEN) * Math.PI * 0.5);
      deckY += arch * 0.95;
    }
    const blend = 1 - smoothstep(roadEdge - 0.1, roadEdge + 13.0, nr.distance);
    // Keep stream carved underneath the bridge deck for terrain mesh, handled separately in getWalkDriveHeight
    const isUnderBridge = nr.sample.z < -90 && bridgeDX < 8.5 && nr.distance < ROAD_HALF_WIDTH + 1.4;
    if (!isUnderBridge) {
      h = THREE.MathUtils.lerp(h, deckY, blend);
    }
  }

  return h;
}

/**
 * Exact surface height for car tires and character feet.
 * On the arched wooden bridge, returns the elevated bridge deck rather than the riverbed.
 */
export function getSurfaceHeightAt(x: number, z: number): number {
  const bridgeDX = Math.abs(x - BRIDGE_CENTER.x);
  const bridgeDZ = Math.abs(z - BRIDGE_CENTER.z);
  if (bridgeDX < BRIDGE_HALF_LEN && bridgeDZ < ROAD_HALF_WIDTH + 1.2) {
    const nr = getNearestRoad(x, z);
    const arch = Math.cos((bridgeDX / BRIDGE_HALF_LEN) * Math.PI * 0.5);
    return nr.sample.y + arch * 0.95 + 0.06;
  }

  const nr = getNearestRoad(x, z);
  if (nr.distance < ROAD_HALF_WIDTH + 0.5) {
    // Include subtle bank elevation
    const bankOffset = THREE.MathUtils.clamp(nr.signedDist, -ROAD_HALF_WIDTH, ROAD_HALF_WIDTH) * Math.sin(nr.sample.bank);
    return nr.sample.y + bankOffset + 0.03;
  }

  return getHeightAt(x, z);
}

// ---------------------------------------------------------------------------
// 5. Building Footprints (Town, Village, Shrine)
// ---------------------------------------------------------------------------
export const BUILDINGS: BuildingFootprint[] = [
  // Town Main Street — East side
  { x: 118, z: 10, w: 15, d: 11, angle: -Math.PI / 2, kind: 'konbini' },
  { x: 113, z: -18, w: 10, d: 9, angle: -Math.PI / 2, kind: 'ramen' },
  { x: 113, z: -30, w: 10, d: 9, angle: -Math.PI / 2, kind: 'izakaya' },
  { x: 113, z: -43, w: 10, d: 10, angle: -Math.PI / 2, kind: 'shop' },
  { x: 113, z: 36, w: 10, d: 10, angle: -Math.PI / 2, kind: 'shop' },
  // Town West-side Izakaya / Shops across Main Street
  { x: 78, z: -24, w: 9, d: 9, angle: Math.PI / 2, kind: 'izakaya' },
  { x: 78, z: -37, w: 9, d: 9, angle: Math.PI / 2, kind: 'ramen' },
  { x: 79, z: 26, w: 8, d: 9, angle: Math.PI / 2, kind: 'shop' },
  // Bus stop shelter near Konbini north edge
  { x: 104.2, z: -6.5, w: 4.6, d: 2.2, angle: -Math.PI / 2, kind: 'bus_stop' },

  // Rural Village — Minka timber houses
  { x: -136, z: 30, w: 12, d: 9, angle: 0.12, kind: 'minka' },
  { x: -139, z: -12, w: 13, d: 9.5, angle: -0.05, kind: 'minka' },
  { x: -132, z: -56, w: 11.5, d: 8.5, angle: 0.35, kind: 'minka' },
  { x: -94, z: -48, w: 11, d: 8.5, angle: 1.55, kind: 'minka' },
  { x: -46, z: 42, w: 11, d: 8.5, angle: 0.72, kind: 'minka' },
  { x: -108, z: 108, w: 11.5, d: 8.5, angle: -0.55, kind: 'minka' },

  // Hillside Shinto Shrine Main Hall
  { x: SHRINE_CENTER.x, z: SHRINE_CENTER.z - 5, w: 11, d: 8, angle: 0.16, kind: 'shrine_hall' },
];

// ---------------------------------------------------------------------------
// 6. Colliders (populated cleanly + augmented by worldBuilder props)
// ---------------------------------------------------------------------------
export const colliderCircles: ColliderCircle[] = [];
export const colliderBoxes: ColliderBox[] = [];

export function initBaseColliders(): void {
  colliderCircles.length = 0;
  colliderBoxes.length = 0;

  for (const b of BUILDINGS) {
    if (b.kind === 'bus_stop') continue; // open-sided shelter
    colliderBoxes.push({
      x: b.x,
      z: b.z,
      hx: b.w * 0.5 + 0.35,
      hz: b.d * 0.5 + 0.35,
      angle: b.angle,
    });
  }
}

// ---------------------------------------------------------------------------
// 7. Interactive POIs & Scenic Stamp Spots
// ---------------------------------------------------------------------------
export const VENDING_MACHINES: { id: string; x: number; z: number; angle: number; color: string }[] = [
  { id: 'vending-konbini', x: 110.2, z: 1.2, angle: -Math.PI / 2, color: '#ff5247' },
  { id: 'vending-alley', x: 84.5, z: -17.0, angle: Math.PI / 2, color: '#45a5ff' },
  { id: 'vending-overlook', x: 14.5, z: 159.5, angle: Math.PI, color: '#46d18a' },
  { id: 'vending-village', x: -105.0, z: -42.0, angle: Math.PI / 2, color: '#ffbe45' },
];

export const BENCHES: { id: string; x: number; z: number; angle: number; lookX: number; lookY: number; lookZ: number }[] = [
  {
    id: 'bench-overlook',
    x: 5.5,
    z: 158.0,
    angle: Math.PI,
    lookX: 12,
    lookY: 16,
    lookZ: -120,
  },
  {
    id: 'bench-shrine',
    x: -69.5,
    z: -152.0,
    angle: 0.45,
    lookX: 10,
    lookY: 4,
    lookZ: -20,
  },
  {
    id: 'bench-bridge',
    x: -36.5,
    z: -99.0,
    angle: -0.65,
    lookX: -12,
    lookY: 3,
    lookZ: -108,
  },
];

export const SHRINE_BELL_POS = {
  x: SHRINE_CENTER.x + 0.5,
  z: SHRINE_CENTER.z + 1.2,
};

export function createInitialStamps(): StampSpot[] {
  return [
    { id: 'konbini', name: 'Konbini Corner', jp: 'コンビニ街', x: 102, z: 10, radius: 14, collected: false },
    { id: 'village', name: 'Minka Rice Terraces', jp: '棚田の里', x: -106, z: 2, radius: 16, collected: false },
    { id: 'bridge', name: 'Crimson Arch Bridge', jp: '太鼓橋', x: -22, z: -108, radius: 14, collected: false },
    { id: 'shrine', name: 'Hillside Shinto Shrine', jp: '茜神社', x: SHRINE_CENTER.x, z: SHRINE_CENTER.z + 2, radius: 14, collected: false },
    { id: 'overlook', name: 'Touge Fuji Overlook', jp: '富士見峠', x: 8, z: 152, radius: 15, collected: false },
  ];
}

export function createStaticInteractables(): Interactable[] {
  const list: Interactable[] = [];

  list.push({
    id: 'shrine-bell',
    kind: 'shrine_bell',
    label: 'Ring Suzu Bell',
    x: SHRINE_BELL_POS.x,
    y: getHeightAt(SHRINE_BELL_POS.x, SHRINE_BELL_POS.z) + 1.8,
    z: SHRINE_BELL_POS.z,
    radius: 4.5,
    stampId: 'shrine',
  });

  for (const vm of VENDING_MACHINES) {
    list.push({
      id: vm.id,
      kind: 'vending',
      label: 'Buy Hot Coffee',
      x: vm.x,
      y: getHeightAt(vm.x, vm.z) + 1.2,
      z: vm.z,
      radius: 3.4,
    });
  }

  for (const b of BENCHES) {
    const by = getHeightAt(b.x, b.z);
    const fx = b.lookX - b.x;
    const fz = b.lookZ - b.z;
    const flen = Math.hypot(fx, fz) || 1;
    list.push({
      id: b.id,
      kind: 'bench',
      label: 'Sit & Watch',
      x: b.x,
      y: by + 0.6,
      z: b.z,
      radius: 3.2,
      lookAtX: b.lookX,
      lookAtY: b.lookY,
      lookAtZ: b.lookZ,
      camPosX: b.x - (fx / flen) * 4.2 + 1.2,
      camPosY: by + 2.2,
      camPosZ: b.z - (fz / flen) * 4.2,
    });
  }

  return list;
}

export function getAreaLabel(x: number, z: number): { name: string; jp: string } {
  if (Math.hypot(x - SHRINE_CENTER.x, z - SHRINE_CENTER.z) < 28) {
    return { name: 'Akane Shrine', jp: '茜神社' };
  }
  if (Math.hypot(x - BRIDGE_CENTER.x, z - BRIDGE_CENTER.z) < 26) {
    return { name: 'Stream Bridge', jp: '川辺の橋' };
  }
  if (z > 125 && Math.abs(x) < 62) {
    return { name: 'Fuji Overlook', jp: '富士見峠' };
  }
  if (z > 78) {
    return { name: 'Sakura Touge', jp: '桜峠' };
  }
  if (x > 64 && z > -65 && z < 60) {
    return { name: 'Town Main Street', jp: '町通り' };
  }
  if (x < -42) {
    return { name: 'Rural Village', jp: '田舎の里' };
  }
  return { name: 'Akane Valley', jp: '茜の谷' };
}

// Spawn position: Centered cleanly in the left lane of Main Street facing North toward Mt. Fuji
export const CAR_SPAWN = {
  x: 94.0,
  z: 18.0,
  yaw: Math.PI, // Facing -Z (North, down Main Street toward Mt. Fuji!)
};
