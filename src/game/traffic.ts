import * as THREE from 'three';
import type { GraphicsPreset } from './types';
import {
  BRIDGE_CENTER,
  BRIDGE_HALF_LEN,
  ROAD_LENGTH,
  ROAD_SAMPLE_COUNT,
  roadCurve,
  roadSamples,
} from './worldData';

interface AICar {
  group: THREE.Group;
  brakeMat: THREE.MeshBasicMaterial;
  headMat: THREE.MeshBasicMaterial;
  s: number; // normalized spline distance 0..1
  laneSign: number; // -1 left lane (clockwise), +1 right lane (counter-clockwise)
  baseSpeed: number; // m/s
  curSpeed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  active: boolean;
}

const AI_COLORS = [
  0xe8e5de, // Pearl White kei
  0x2b323d, // Dark charcoal sedan
  0x7a1f24, // Burgundy coupe
  0x234466, // Deep navy hatchback
  0x486655, // Forest green wagon
  0xc9b896, // Champagne metallic
  0xd46a2c, // Sunset kei van
];

// Traffic signal intersection index along road loop (Town Main Street crosswalk ~z = 2)
const SIGNAL_INDEX = (() => {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < ROAD_SAMPLE_COUNT; i++) {
    const s = roadSamples[i];
    const d = Math.hypot(s.x - 96, s.z - 2);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
})();

export class TrafficSystem {
  public readonly root = new THREE.Group();
  public readonly cars: AICar[] = [];
  public signalIsRed = false;
  public signalPhase = 0; // 0..16s cycle (green 9s, yellow 2s, red 5s)
  public signalLightMeshes: { red: THREE.MeshBasicMaterial; yellow: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial }[] = [];

  private maxActive = 10;
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpTan = new THREE.Vector3();

  constructor() {
    const poolSize = 12;
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.85 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x101826, roughness: 0.14, metalness: 0.4 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1f2228, roughness: 0.6 });

    for (let i = 0; i < poolSize; i++) {
      const g = new THREE.Group();
      const isKei = i % 3 === 0;
      const isSedan = i % 3 === 1;
      const bodyLen = isKei ? 3.5 : isSedan ? 4.35 : 4.1;
      const bodyW = isKei ? 1.54 : 1.78;
      const bodyH = isKei ? 0.66 : 0.56;
      const cabH = isKei ? 0.82 : isSedan ? 0.54 : 0.5;
      const cabLen = isKei ? 2.5 : isSedan ? 2.1 : 1.85;

      const paintMat = new THREE.MeshPhysicalMaterial({
        color: AI_COLORS[i % AI_COLORS.length],
        metalness: i % 2 === 0 ? 0.22 : 0.55,
        roughness: 0.28,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
      });

      const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyLen), paintMat);
      body.position.y = 0.56;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.16, cabH, cabLen), paintMat);
      cabin.position.set(0, 0.56 + bodyH * 0.5 + cabH * 0.46, isKei ? -0.15 : -0.22);
      cabin.castShadow = true;
      g.add(cabin);

      const windshield = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.14, cabH * 0.72, cabLen + 0.04), glassMat);
      windshield.position.copy(cabin.position);
      g.add(windshield);

      const bumperF = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.04, 0.16, 0.18), darkMat);
      bumperF.position.set(0, 0.34, bodyLen * 0.5);
      const bumperR = bumperF.clone();
      bumperR.position.z = -bodyLen * 0.5;
      g.add(bumperF, bumperR);

      // Headlights & taillights
      const headMat = new THREE.MeshBasicMaterial({ color: 0xfff5de });
      const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), headMat);
      hlL.position.set(-bodyW * 0.34, 0.62, bodyLen * 0.5 + 0.02);
      const hlR = hlL.clone();
      hlR.position.x = bodyW * 0.34;
      g.add(hlL, hlR);

      const brakeMat = new THREE.MeshBasicMaterial({ color: 0x9c1818 });
      const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), brakeMat);
      tlL.position.set(-bodyW * 0.34, 0.64, -bodyLen * 0.5 - 0.02);
      const tlR = tlL.clone();
      tlR.position.x = bodyW * 0.34;
      g.add(tlL, tlR);

      // Wheels
      const wx = bodyW * 0.48;
      const wz = bodyLen * 0.31;
      for (const [sx, sz] of [[-wx, wz], [wx, wz], [-wx, -wz], [wx, -wz]]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(sx, 0.32, sz);
        g.add(w);
      }

      this.root.add(g);

      const laneSign = i % 2 === 0 ? -1 : 1;
      // Spread cars evenly and well away from player start (x=94, z=18)
      const sInit = ((i / poolSize) + 0.14) % 1;
      this.cars.push({
        group: g,
        brakeMat,
        headMat,
        s: sInit,
        laneSign,
        baseSpeed: isKei ? 9.5 : 11.8 + (i % 3) * 1.4,
        curSpeed: 9.0,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        active: true,
      });
    }
  }

  public setGraphicsQuality(preset: GraphicsPreset): void {
    this.maxActive = preset === 'low' ? 4 : preset === 'medium' ? 7 : preset === 'high' ? 10 : 12;
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerSpeed: number,
    isNight: boolean,
    lampFactor: number
  ): void {
    // 1. Update Main Street traffic signal cycle (18s: Green 10s -> Yellow 2.5s -> Red 5.5s)
    this.signalPhase = (this.signalPhase + dt) % 18.0;
    const isGreen = this.signalPhase < 10.0;
    const isYellow = this.signalPhase >= 10.0 && this.signalPhase < 12.5;
    this.signalIsRed = this.signalPhase >= 12.5;

    for (const sm of this.signalLightMeshes) {
      sm.green.color.setHex(isGreen ? 0x22ee99 : 0x0b2a22);
      sm.yellow.color.setHex(isYellow ? 0xffbe33 : 0x30230a);
      sm.red.color.setHex(this.signalIsRed ? 0xff3b30 : 0x2f0c0a);
    }

    const activeLimit = Math.min(this.cars.length, isNight ? Math.max(3, Math.floor(this.maxActive * 0.72)) : this.maxActive);
    const sigT = SIGNAL_INDEX / ROAD_SAMPLE_COUNT;

    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      c.active = i < activeLimit;
      c.group.visible = c.active;
      if (!c.active) continue;

      let targetSpeed = c.baseSpeed;
      let braking = false;

      // Check traffic signal ahead (stop cleanly before crosswalk)
      if (this.signalIsRed || isYellow) {
        let dT = c.laneSign > 0 ? sigT - c.s : c.s - sigT;
        if (dT < -0.5) dT += 1;
        else if (dT > 0.5) dT -= 1;
        const dMeters = dT * ROAD_LENGTH;
        if (dMeters > 4.0 && dMeters < 18.0) {
          targetSpeed = 0;
          braking = true;
        }
      }

      // Check spacing against other AI cars in same lane
      for (let j = 0; j < activeLimit; j++) {
        if (i === j) continue;
        const o = this.cars[j];
        if (o.laneSign !== c.laneSign) continue;
        let dT = c.laneSign > 0 ? o.s - c.s : c.s - o.s;
        if (dT < 0) dT += 1;
        const dMeters = dT * ROAD_LENGTH;
        if (dMeters > 0 && dMeters < 15.0) {
          targetSpeed = Math.min(targetSpeed, dMeters < 9.5 ? 0 : o.curSpeed * 0.85);
          if (targetSpeed < c.curSpeed - 0.5) braking = true;
        }
      }

      // Basic obstacle avoidance for player car ahead
      const dxP = playerX - c.x;
      const dzP = playerZ - c.z;
      const distP = Math.hypot(dxP, dzP);
      if (distP < 14.5) {
        const dot = (dxP * Math.sin(c.yaw) + dzP * Math.cos(c.yaw)) / Math.max(distP, 0.01);
        if (dot > 0.55) {
          targetSpeed = distP < 8.5 ? 0 : Math.min(targetSpeed, Math.abs(playerSpeed) * 0.8);
          braking = true;
        }
      }

      const rate = braking ? 9.5 : 3.2;
      c.curSpeed = THREE.MathUtils.lerp(c.curSpeed, targetSpeed, Math.min(1, dt * rate));
      const dir = c.laneSign > 0 ? 1 : -1;
      c.s = (c.s + ((c.curSpeed * dt) / ROAD_LENGTH) * dir + 1) % 1;

      roadCurve.getPointAt(c.s, this.tmpPos);
      roadCurve.getTangentAt(c.s, this.tmpTan);

      const tLen = Math.hypot(this.tmpTan.x, this.tmpTan.z) || 1;
      const tx = this.tmpTan.x / tLen;
      const tz = this.tmpTan.z / tLen;
      const nx = -tz;
      const nz = tx;

      // Japanese left-hand drive offset (2.55m from center line)
      const laneOffset = c.laneSign * 2.55;
      c.x = this.tmpPos.x + nx * laneOffset;
      c.z = this.tmpPos.z + nz * laneOffset;

      let archLift = 0;
      const bridgeDX = Math.abs(c.x - BRIDGE_CENTER.x);
      if (c.z < -90 && bridgeDX < BRIDGE_HALF_LEN) {
        archLift = Math.cos((bridgeDX / BRIDGE_HALF_LEN) * Math.PI * 0.5) * 0.95;
      }
      c.y = this.tmpPos.y + archLift + 0.05;
      c.yaw = Math.atan2(tx * dir, tz * dir);

      c.group.position.set(c.x, c.y, c.z);
      c.group.rotation.y = c.yaw;
      c.brakeMat.color.setHex(braking ? 0xff4236 : lampFactor > 0.35 ? 0xd9221d : 0x6e1414);
      c.headMat.color.setHex(lampFactor > 0.25 ? 0xfff6e0 : 0xaeb6bf);
    }
  }

  public getMinimapDots(): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    for (const c of this.cars) {
      if (c.active) out.push({ x: c.x, z: c.z });
    }
    return out;
  }
}
