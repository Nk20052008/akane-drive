export type TimeOfDay = 'sunrise' | 'morning' | 'afternoon' | 'golden' | 'sunset' | 'bluehour' | 'night';
export type WeatherMode = 'clear' | 'cloudy' | 'sakura' | 'light_rain' | 'heavy_rain' | 'fog';
export type CarPaintId = 'white' | 'midnight' | 'sakura' | 'copper' | 'jade' | 'graphite' | 'crimson';
export type VehicleId = 'akane_gtr' | 'fuji_86' | 'kuroda_v8';
export type CameraMode = 'chase' | 'close' | 'hood' | 'cockpit' | 'cinematic' | 'orbit';
export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';
export type PhotoFilter = 'none' | 'warm' | 'film' | 'noir';
export type GameMode = 'loading' | 'title' | 'driving' | 'foot' | 'sitting' | 'paused' | 'photo';
export type SpawnId = 'town' | 'village' | 'bridge' | 'overlook';
export type SurfaceKind = 'asphalt' | 'wood' | 'gravel' | 'grass';
export type TurnSignal = 'off' | 'left' | 'right' | 'hazard';

export interface CarPaintDef {
  id: CarPaintId;
  name: string;
  hex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export const CAR_PAINTS: CarPaintDef[] = [
  { id: 'white', name: 'Championship White', hex: '#ece9e2', metalness: 0.16, roughness: 0.22, clearcoat: 1.0 },
  { id: 'midnight', name: 'Midnight Blue', hex: '#14264a', metalness: 0.72, roughness: 0.24, clearcoat: 1.0 },
  { id: 'sakura', name: 'Sakura Pearl', hex: '#e8b9c2', metalness: 0.38, roughness: 0.2, clearcoat: 1.0 },
  { id: 'copper', name: 'Sunset Copper', hex: '#b85026', metalness: 0.68, roughness: 0.24, clearcoat: 1.0 },
  { id: 'jade', name: 'Jade Mica', hex: '#1b5748', metalness: 0.62, roughness: 0.23, clearcoat: 1.0 },
  { id: 'graphite', name: 'Gunmetal Grey', hex: '#383d46', metalness: 0.78, roughness: 0.25, clearcoat: 1.0 },
  { id: 'crimson', name: 'Akane Red', hex: '#9e2020', metalness: 0.56, roughness: 0.22, clearcoat: 1.0 },
];

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  jp: string;
  subtitle: string;
  power: number;       // accel strength
  maxSpeed: number;    // m/s (no boost)
  boostSpeed: number;  // m/s (with boost)
  grip: number;        // base lateral tire grip
  driftFactor: number; // slip control
  mass: number;        // inertia multiplier
  brakeForce: number;
  bodyLength: number;
  bodyWidth: number;
  roofHeight: number;
  wingStyle: 'gt' | 'ducktail' | 'none';
  defaultPaint: CarPaintId;
  stats: { speed: number; handling: number; drift: number; comfort: number }; // 0..100 for UI bars
}

export const VEHICLE_SPECS: VehicleSpec[] = [
  {
    id: 'akane_gtr',
    name: 'Akane GT-R',
    jp: '茜 GT-R',
    subtitle: 'Twin-Turbo Widebody Coupe',
    power: 24.5,
    maxSpeed: 40, // ~144 km/h
    boostSpeed: 50, // ~180 km/h
    grip: 9.4,
    driftFactor: 1.75,
    mass: 1.0,
    brakeForce: 34,
    bodyLength: 4.56,
    bodyWidth: 1.9,
    roofHeight: 1.32,
    wingStyle: 'gt',
    defaultPaint: 'white',
    stats: { speed: 92, handling: 88, drift: 82, comfort: 70 },
  },
  {
    id: 'fuji_86',
    name: 'Fuji Touge 86',
    jp: '富士峠 86',
    subtitle: 'Lightweight Drift Specialist',
    power: 21.0,
    maxSpeed: 34, // ~122 km/h
    boostSpeed: 42, // ~151 km/h
    grip: 8.1,
    driftFactor: 1.35,
    mass: 0.82,
    brakeForce: 30,
    bodyLength: 4.24,
    bodyWidth: 1.78,
    roofHeight: 1.3,
    wingStyle: 'ducktail',
    defaultPaint: 'crimson',
    stats: { speed: 74, handling: 94, drift: 98, comfort: 64 },
  },
  {
    id: 'kuroda_v8',
    name: 'Kuroda Executive',
    jp: '黒田 V8',
    subtitle: 'Flagship Grand Tourer Sedan',
    power: 22.8,
    maxSpeed: 42, // ~151 km/h
    boostSpeed: 49, // ~176 km/h
    grip: 10.2,
    driftFactor: 2.1,
    mass: 1.24,
    brakeForce: 36,
    bodyLength: 4.92,
    bodyWidth: 1.94,
    roofHeight: 1.42,
    wingStyle: 'none',
    defaultPaint: 'graphite',
    stats: { speed: 89, handling: 80, drift: 62, comfort: 98 },
  },
];

export interface SpawnPointDef {
  id: SpawnId;
  name: string;
  jp: string;
  x: number;
  z: number;
  yaw: number;
}

export const SPAWN_POINTS: SpawnPointDef[] = [
  { id: 'town', name: 'Town Main Street', jp: '町通り', x: 94.0, z: 18.0, yaw: Math.PI },
  { id: 'village', name: 'Rural Village', jp: '田舎の里', x: -115.5, z: 12.0, yaw: Math.PI },
  { id: 'bridge', name: 'Crimson Bridge', jp: '太鼓橋', x: -34.0, z: -108.0, yaw: Math.PI * 0.5 },
  { id: 'overlook', name: 'Fuji Overlook', jp: '富士見峠', x: 8.0, z: 146.5, yaw: -Math.PI * 0.5 },
];

export interface KeyBindings {
  accelerate: string;
  brake: string;
  left: string;
  right: string;
  handbrake: string;
  boost: string;
  camera: string;
  reset: string;
  interact: string;
  pause: string;
  fullscreen: string;
  photo: string;
  radio: string;
  signalLeft: string;
  signalRight: string;
}

export const DEFAULT_BINDINGS: KeyBindings = {
  accelerate: 'KeyW',
  brake: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  handbrake: 'Space',
  boost: 'ShiftLeft',
  camera: 'KeyC',
  reset: 'KeyR',
  interact: 'KeyE',
  pause: 'Escape',
  fullscreen: 'KeyF',
  photo: 'KeyV',
  radio: 'KeyM',
  signalLeft: 'KeyQ',
  signalRight: 'KeyZ',
};

export interface AudioVolumes {
  master: number;   // 0..1
  engine: number;   // 0..1
  ambience: number; // 0..1
  radio: number;    // 0..1
}

export interface PersistentSettings {
  hasSavedSession: boolean;
  graphics: GraphicsPreset;
  volumes: AudioVolumes;
  bindings: KeyBindings;
  vehicleId: VehicleId;
  paintId: CarPaintId;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  autoTimeCycle: boolean;
  odometerKm: number;
  bestLapSec: number | null;
  collectedStamps: string[];
  totalDriftScore: number;
}

export type InteractableKind = 'car' | 'shrine_bell' | 'vending' | 'bench';

export interface Interactable {
  id: string;
  kind: InteractableKind;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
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
  kind: 'konbini' | 'ramen' | 'izakaya' | 'shop' | 'minka' | 'modern_office' | 'farm_shed' | 'shrine_hall' | 'bus_stop';
}

export interface RoadSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  nx: number;
  nz: number;
  t: number;
  dist: number;
  bank: number;
}

export interface NearestRoadResult {
  distance: number;
  signedDist: number;
  sample: RoadSample;
  index: number;
}

export interface GameSnapshot {
  mode: GameMode;
  loadProgress: number;
  loadLabel: string;
  speedKmh: number;
  gear: string;
  rpmRatio: number;
  boost: number;
  surface: SurfaceKind;
  turnSignal: TurnSignal;
  signalBlink: boolean;
  headlightsOn: boolean;
  isDrifting: boolean;
  driftScore: number;
  driftCombo: number;
  driftTotal: number;
  driftBannerTimer: number;
  odometerKm: number;
  fps: number;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  autoTimeCycle: boolean;
  vehicleId: VehicleId;
  carPaint: CarPaintId;
  cameraMode: CameraMode;
  graphics: GraphicsPreset;
  volumes: AudioVolumes;
  bindings: KeyBindings;
  listeningBindKey: keyof KeyBindings | null;
  radioOn: boolean;
  muted: boolean;
  hasSavedSession: boolean;
  promptText: string | null;
  toastText: string | null;
  toastJp: string | null;
  toastTimer: number;
  stamps: StampSpot[];
  stampsCollected: number;
  checkpointActive: boolean;
  checkpointIndex: number;
  checkpointTotal: number;
  checkpointTimeSec: number;
  bestLapSec: number | null;
  photoFilter: PhotoFilter;
  photoLetterbox: boolean;
  photoVignette: boolean;
  playerX: number;
  playerZ: number;
  carX: number;
  carZ: number;
  carYaw: number;
  inCar: boolean;
  areaName: string;
  areaJp: string;
  trafficDots: { x: number; z: number }[];
  trafficLightRed: boolean;
}
