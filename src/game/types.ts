export type TimeOfDay = 'dawn' | 'golden' | 'dusk' | 'night';
export type WeatherMode = 'clear' | 'sakura' | 'rain';
export type CarPaintId = 'white' | 'midnight' | 'sakura' | 'copper' | 'jade';
export type CameraMode = 'chase' | 'bumper' | 'orbit';
export type PhotoFilter = 'none' | 'warm' | 'film' | 'noir';
export type GameMode = 'title' | 'driving' | 'foot' | 'sitting' | 'photo';

export interface CarPaintDef {
  id: CarPaintId;
  name: string;
  hex: string;
  flakeHex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export const CAR_PAINTS: CarPaintDef[] = [
  { id: 'white', name: 'Championship White', hex: '#ece9e2', flakeHex: '#fffcf5', metalness: 0.18, roughness: 0.22, clearcoat: 1.0 },
  { id: 'midnight', name: 'Midnight Blue', hex: '#14264a', flakeHex: '#3c6cb8', metalness: 0.72, roughness: 0.24, clearcoat: 1.0 },
  { id: 'sakura', name: 'Sakura Pearl', hex: '#e8b9c2', flakeHex: '#ffe6ec', metalness: 0.42, roughness: 0.2, clearcoat: 1.0 },
  { id: 'copper', name: 'Sunset Copper', hex: '#c85a2d', flakeHex: '#ff9d5c', metalness: 0.68, roughness: 0.24, clearcoat: 1.0 },
  { id: 'jade', name: 'Jade Mica', hex: '#1e5b4c', flakeHex: '#52b89a', metalness: 0.62, roughness: 0.23, clearcoat: 1.0 },
];

export type InteractableKind = 'car' | 'shrine_bell' | 'vending' | 'bench';

export interface Interactable {
  id: string;
  kind: InteractableKind;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Optional facing angle for sitting / viewing */
  lookAtX?: number;
  lookAtY?: number;
  lookAtZ?: number;
  camPosX?: number;
  camPosY?: number;
  camPosZ?: number;
  stampId?: string;
}

export interface StampSpot {
  id: string;
  name: string;
  jp: string;
  x: number;
  z: number;
  radius: number;
  collected: boolean;
}

export interface ColliderCircle {
  x: number;
  z: number;
  r: number;
  isGuardrail?: boolean;
}

export interface ColliderBox {
  x: number;
  z: number;
  hx: number;
  hz: number;
  angle: number;
}

export interface BuildingFootprint {
  x: number;
  z: number;
  w: number;
  d: number;
  angle: number;
  kind: 'konbini' | 'ramen' | 'izakaya' | 'shop' | 'minka' | 'shrine_hall' | 'bus_stop';
}

export interface RoadSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  nx: number; // right normal in XZ
  nz: number;
  t: number; // 0..1
  dist: number; // arc distance
  bank: number; // subtle corner banking radians
}

export interface NearestRoadResult {
  distance: number;
  signedDist: number; // + right, - left
  sample: RoadSample;
  index: number;
}

export interface GameSnapshot {
  mode: GameMode;
  speedKmh: number;
  gear: string;
  rpmRatio: number;
  boost: number; // 0..1
  isDrifting: boolean;
  driftScore: number;
  driftCombo: number;
  driftTotal: number;
  driftBannerTimer: number;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  carPaint: CarPaintId;
  cameraMode: CameraMode;
  radioOn: boolean;
  muted: boolean;
  drawerOpen: boolean;
  promptText: string | null;
  promptSub: string | null;
  toastText: string | null;
  toastJp: string | null;
  toastTimer: number;
  stamps: StampSpot[];
  stampsCollected: number;
  photoFilter: PhotoFilter;
  photoLetterbox: boolean;
  photoVignette: boolean;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  carX: number;
  carZ: number;
  carYaw: number;
  inCar: boolean;
  areaName: string;
  areaJp: string;
  isNearRoadEdge: boolean;
}
