import * as THREE from 'three';
import { CAR_PAINTS, type CarPaintId } from './types';
import type { TextureBundle } from './textures';
import type { ParticleSystem } from './particles';
import {
  BRIDGE_CENTER,
  BRIDGE_HALF_LEN,
  CAR_SPAWN,
  WATER_LEVEL,
  WORLD_HALF_SIZE,
  colliderBoxes,
  colliderCircles,
  getDistanceToStream,
  getPondFactor,
  getSurfaceHeightAt,
} from './worldData';

export interface CarInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1 (right positive)
  handbrake: boolean;
  boost: boolean;
}

export class Supercar {
  public readonly root = new THREE.Group();
  public readonly chassis = new THREE.Group();
  public readonly skidGroup = new THREE.Group();

  // State
  public x = CAR_SPAWN.x;
  public y = 0.6;
  public z = CAR_SPAWN.z;
  public yaw = CAR_SPAWN.yaw; // forward direction = (sin(yaw), 0, cos(yaw))
  public vx = 0;
  public vz = 0;
  public speed = 0; // signed forward speed (m/s)
  public lateralSpeed = 0;
  public steerAngle = 0;
  public rpm = 0.14;
  public gear = 1;
  public boostMeter = 1.0; // 0..1
  public isDrifting = false;
  public isBoosting = false;
  public justShifted = false;
  public wheelSpin = 0;
  public paintId: CarPaintId = 'white';

  // Suspension visual feel
  private roll = 0;
  private pitch = 0;
  private bounceY = 0;
  private bounceVel = 0;
  private prevSpeed = 0;
  private backfireTimer = 0;
  private skidCooldown = 0;
  private smokeCooldown = 0;

  // Materials & meshes
  private readonly paintMat: THREE.MeshPhysicalMaterial;
  private readonly brakeLightMat: THREE.MeshBasicMaterial;
  private readonly reverseLightMat: THREE.MeshBasicMaterial;
  private readonly headLightMat: THREE.MeshBasicMaterial;
  private readonly headSpotL: THREE.SpotLight;
  private readonly headSpotR: THREE.SpotLight;
  private readonly tailPointLight: THREE.PointLight;
  private readonly exhaustFlameL: THREE.Mesh;
  private readonly exhaustFlameR: THREE.Mesh;
  private readonly wheelGroups: THREE.Group[] = []; // FL, FR, RL, RR steer pivots
  private readonly wheelSpinMeshes: THREE.Group[] = [];

  // Persistent fading skid mark ring buffer
  private readonly skidMeshes: THREE.Mesh[] = [];
  private readonly skidAges: number[] = [];
  private skidCursor = 0;
  private readonly maxSkids = 160;

  constructor(textures: TextureBundle) {
    this.root.add(this.chassis);

    const def = CAR_PAINTS[0];
    this.paintMat = new THREE.MeshPhysicalMaterial({
      color: def.hex,
      metalness: def.metalness,
      roughness: def.roughness,
      clearcoat: def.clearcoat,
      clearcoatRoughness: 0.08,
      reflectivity: 1.0,
    });

    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x16181e,
      roughness: 0.36,
      metalness: 0.45,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0e1828,
      metalness: 0.2,
      roughness: 0.08,
      transmission: 0.25,
      transparent: true,
      opacity: 0.88,
      clearcoat: 1.0,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x525a68,
      metalness: 0.9,
      roughness: 0.24,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.96,
      roughness: 0.14,
    });
    const caliperMat = new THREE.MeshStandardMaterial({
      color: 0xd93025,
      roughness: 0.35,
      metalness: 0.4,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x14161a,
      roughness: 0.86,
      metalness: 0.04,
    });

    // Clearcoat metallic paint + crisp emissive rear LED lightbar
    this.headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff7e6 });
    this.brakeLightMat = new THREE.MeshBasicMaterial({ color: 0xff2b24 });
    this.reverseLightMat = new THREE.MeshBasicMaterial({ color: 0x2a2c32 });

    // --- Sculpted Wedge Supercar Body (Extruded side profile along Z) ---
    const profile = new THREE.Shape();
    profile.moveTo(-2.22, 0.28); // rear diffuser bottom
    profile.lineTo(-2.3, 0.62); // rear bumper lip
    profile.lineTo(-2.22, 0.92); // rear deck tail
    profile.quadraticCurveTo(-1.82, 0.98, -1.2, 1.02); // rear haunch
    profile.quadraticCurveTo(-0.55, 1.32, 0.15, 1.3); // sleek roofline
    profile.quadraticCurveTo(0.88, 1.24, 1.24, 0.9); // steep windshield
    profile.quadraticCurveTo(1.78, 0.78, 2.26, 0.56); // sculpted hood slope
    profile.lineTo(2.3, 0.34); // front nose splitter
    profile.lineTo(1.9, 0.22); // chin
    profile.lineTo(-1.95, 0.22); // undertray
    profile.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(profile, {
      depth: 1.72,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.08,
      bevelSegments: 4,
      curveSegments: 16,
    });
    bodyGeo.translate(0, 0, -0.86);
    // Align profile X axis to car forward +Z axis
    bodyGeo.rotateY(-Math.PI / 2);
    const bodyMesh = new THREE.Mesh(bodyGeo, this.paintMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    this.chassis.add(bodyMesh);

    // Wide muscular rear fenders / side skirts
    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 2.65), carbonMat);
      skirt.position.set(side * 0.94, 0.28, 0.02);
      this.chassis.add(skirt);

      const haunch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 1.15), this.paintMat);
      haunch.position.set(side * 0.96, 0.66, -1.25);
      haunch.castShadow = true;
      this.chassis.add(haunch);

      // Dark sculpted side air intake
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.62), carbonMat);
      intake.position.set(side * 0.98, 0.62, -0.52);
      this.chassis.add(intake);

      // Sleek side mirrors
      const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.08), carbonMat);
      mirrorArm.position.set(side * 0.96, 0.93, 0.62);
      const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.22), this.paintMat);
      mirrorCap.position.set(side * 1.07, 0.96, 0.56);
      this.chassis.add(mirrorArm, mirrorCap);
    }

    // Cabin Greenhouse (tinted glass canopy + dark interior silhouette)
    const cabinShape = new THREE.Shape();
    cabinShape.moveTo(-1.12, 0.98);
    cabinShape.quadraticCurveTo(-0.55, 1.33, 0.14, 1.31);
    cabinShape.quadraticCurveTo(0.84, 1.25, 1.18, 0.9);
    cabinShape.lineTo(-1.12, 0.92);
    cabinShape.closePath();
    const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
      depth: 1.48,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    cabinGeo.translate(0, 0, -0.74);
    cabinGeo.rotateY(-Math.PI / 2);
    const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
    cabinMesh.position.y = 0.03;
    this.chassis.add(cabinMesh);

    // Front splitter & aggressive carbon rear diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.06, 0.45), carbonMat);
    splitter.position.set(0, 0.22, 2.24);
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.22, 0.36), carbonMat);
    diffuser.position.set(0, 0.3, -2.2);
    this.chassis.add(splitter, diffuser);

    // Subtle GT Ducktail / Swan-Neck Rear Wing
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.06, 0.34), carbonMat);
    wingBlade.position.set(0, 1.18, -2.06);
    wingBlade.rotation.x = 0.12;
    wingBlade.castShadow = true;
    for (const side of [-0.46, 0.46]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.22), carbonMat);
      pylon.position.set(side, 1.02, -1.96);
      this.chassis.add(pylon);
    }
    this.chassis.add(wingBlade);

    // Twin titanium exhaust tips + flame cones
    const flameGeo = new THREE.ConeGeometry(0.11, 0.65, 8);
    flameGeo.rotateX(-Math.PI / 2);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x6cd8ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.exhaustFlameL = new THREE.Mesh(flameGeo, flameMat);
    this.exhaustFlameR = new THREE.Mesh(flameGeo, flameMat.clone());
    this.exhaustFlameL.position.set(-0.42, 0.31, -2.62);
    this.exhaustFlameR.position.set(0.42, 0.31, -2.62);
    this.exhaustFlameL.visible = false;
    this.exhaustFlameR.visible = false;
    this.chassis.add(this.exhaustFlameL, this.exhaustFlameR);

    for (const side of [-0.42, 0.42]) {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.24, 14), chromeMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(side, 0.31, -2.32);
      this.chassis.add(tip);
    }

    // Sharp LED DRL Headlights
    for (const side of [-1, 1]) {
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.22), this.headLightMat);
      drl.position.set(side * 0.68, 0.62, 2.2);
      drl.rotation.y = side * -0.18;
      drl.rotation.x = 0.25;
      this.chassis.add(drl);
    }

    // Glowing continuous rear LED lightbar + recessed dark fascia + rear window louvre
    const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.24, 0.12), carbonMat);
    rearFascia.position.set(0, 0.77, -2.23);
    this.chassis.add(rearFascia);

    const lightbar = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.072, 0.08), this.brakeLightMat);
    lightbar.position.set(0, 0.78, -2.295);
    this.chassis.add(lightbar);

    // Subtle dark rear window louver panel for sharper exotic silhouette
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.06, 0.72), glassMat);
    rearGlass.position.set(0, 1.07, -1.26);
    rearGlass.rotation.x = 0.24;
    this.chassis.add(rearGlass);

    const revL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.048, 0.09), this.reverseLightMat);
    revL.position.set(-0.62, 0.67, -2.26);
    const revR = revL.clone();
    revR.position.x = 0.62;
    this.chassis.add(revL, revR);

    // Japanese rear license plate
    const plateMat = new THREE.MeshStandardMaterial({ map: textures.licensePlate, roughness: 0.45 });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.22), plateMat);
    plate.position.set(0, 0.52, -2.34);
    plate.rotation.y = Math.PI;
    this.chassis.add(plate);

    // Detailed Multi-Spoke Wheels with Brake Rotors & Calipers
    const wheelPositions: [number, number, number][] = [
      [-0.94, 0.35, 1.38], // FL
      [0.94, 0.35, 1.38],  // FR
      [-0.98, 0.36, -1.34], // RL
      [0.98, 0.36, -1.34],  // RR
    ];
    for (let i = 0; i < 4; i++) {
      const [wx, wy, wz] = wheelPositions[i];
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, wy, wz);
      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);

      const radius = i >= 2 ? 0.36 : 0.345;
      const width = i >= 2 ? 0.32 : 0.27;
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 24), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      spinGroup.add(tire);

      const rimBarrel = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, width + 0.02, 20), rimMat);
      rimBarrel.rotation.z = Math.PI / 2;
      spinGroup.add(rimBarrel);

      const sideSign = wx < 0 ? -1 : 1;
      // 7 crisp metallic spokes
      for (let s = 0; s < 7; s++) {
        const ang = (s / 7) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.03, radius * 0.68, 0.045), chromeMat);
        spoke.position.set(sideSign * (width * 0.45), Math.sin(ang) * radius * 0.32, Math.cos(ang) * radius * 0.32);
        spoke.rotation.x = -ang;
        spinGroup.add(spoke);
      }
      // Red brake caliper mounted to non-spinning steer pivot
      const cal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.19, 0.14), caliperMat);
      cal.position.set(sideSign * 0.06, 0.06, i < 2 ? -0.14 : 0.14);
      steerPivot.add(cal);

      this.chassis.add(steerPivot);
      this.wheelGroups.push(steerPivot);
      this.wheelSpinMeshes.push(spinGroup);
    }

    // Real dynamic headlights (SpotLights) & rear red glow
    this.headSpotL = new THREE.SpotLight(0xfff0d2, 0, 56, Math.PI * 0.23, 0.55, 1.35);
    this.headSpotL.position.set(-0.68, 0.68, 2.25);
    this.headSpotL.target.position.set(-1.2, 0.15, 22);
    this.chassis.add(this.headSpotL, this.headSpotL.target);

    this.headSpotR = new THREE.SpotLight(0xfff0d2, 0, 56, Math.PI * 0.23, 0.55, 1.35);
    this.headSpotR.position.set(0.68, 0.68, 2.25);
    this.headSpotR.target.position.set(1.2, 0.15, 22);
    this.chassis.add(this.headSpotR, this.headSpotR.target);

    this.tailPointLight = new THREE.PointLight(0xff2a24, 0.85, 11, 2.0);
    this.tailPointLight.position.set(0, 0.56, -3.15);
    this.chassis.add(this.tailPointLight);

    // Pooled skid marks
    const skidGeo = new THREE.PlaneGeometry(0.28, 0.72);
    skidGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < this.maxSkids; i++) {
      const m = new THREE.Mesh(
        skidGeo,
        new THREE.MeshBasicMaterial({
          color: 0x101114,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      );
      m.visible = false;
      this.skidGroup.add(m);
      this.skidMeshes.push(m);
      this.skidAges.push(0);
    }

    this.y = getSurfaceHeightAt(this.x, this.z);
    this.syncTransform();
  }

  public setPaint(id: CarPaintId): void {
    const def = CAR_PAINTS.find((p) => p.id === id) || CAR_PAINTS[0];
    this.paintId = def.id;
    this.paintMat.color.set(def.hex);
    this.paintMat.metalness = def.metalness;
    this.paintMat.roughness = def.roughness;
    this.paintMat.clearcoat = def.clearcoat;
  }

  public resetToSpawn(): void {
    this.x = CAR_SPAWN.x;
    this.z = CAR_SPAWN.z;
    this.yaw = CAR_SPAWN.yaw;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.y = getSurfaceHeightAt(this.x, this.z);
    this.roll = 0;
    this.pitch = 0;
    this.syncTransform();
  }

  public getDriverDoorPosition(): THREE.Vector3 {
    // JDM right-hand drive or accessible left/right side: step out nicely on the roadside
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    return new THREE.Vector3(this.x + rx * -1.85, this.y, this.z + rz * -1.85);
  }

  public update(
    dt: number,
    elapsed: number,
    input: CarInput,
    occupied: boolean,
    lampFactor: number,
    isRain: boolean,
    particles: ParticleSystem
  ): void {
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);

    // Decompose current velocity into local forward/lateral frame
    let forwardVel = this.vx * fx + this.vz * fz;
    let latVel = this.vx * rx + this.vz * rz;

    const absSpeed = Math.abs(forwardVel);

    // Boost logic
    this.isBoosting = occupied && input.boost && input.throttle > 0.1 && this.boostMeter > 0.02;
    if (this.isBoosting) {
      this.boostMeter = Math.max(0, this.boostMeter - dt * 0.28);
      this.backfireTimer = 0.08;
    } else {
      // Gentle recharge when cruising/drifting
      const driftBonus = this.isDrifting ? 0.12 : 0.04;
      this.boostMeter = Math.min(1, this.boostMeter + dt * driftBonus);
    }

    // Acceleration, braking & reverse
    const maxForward = this.isBoosting ? 46 : 36; // ~165 km/h boost, ~130 km/h cruise
    const maxReverse = 12;

    if (occupied) {
      if (input.throttle > 0) {
        if (forwardVel < -0.5) {
          forwardVel += 30 * dt;
        } else {
          const boostMult = this.isBoosting ? 1.55 : 1.0;
          const powerCurve = Math.max(0.28, 1 - forwardVel / maxForward);
          forwardVel += 22.5 * input.throttle * boostMult * powerCurve * dt;
        }
      }
      if (input.brake > 0) {
        if (forwardVel > 0.5) {
          forwardVel = Math.max(0, forwardVel - 32 * input.brake * dt);
        } else {
          forwardVel = Math.max(-maxReverse, forwardVel - 12 * input.brake * dt);
        }
      }
      if (input.handbrake) {
        forwardVel *= Math.pow(0.28, dt);
      }
    } else {
      // Soft parked braking settle
      forwardVel *= Math.pow(0.06, dt);
    }

    // Natural drag & rolling resistance
    const drag = occupied ? 0.992 : 0.9;
    forwardVel *= Math.pow(drag, dt * 60);
    if (Math.abs(forwardVel) < 0.04 && (!occupied || (input.throttle === 0 && input.brake === 0))) {
      forwardVel = 0;
    }

    // Speed-sensitive steering (joystick-smooth feel)
    const steerTarget = occupied ? -input.steer * 0.56 : 0;
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, steerTarget, Math.min(1, dt * 9.5));

    const speedSteerFactor = Math.min(1, absSpeed / 4.2) / (1 + absSpeed * 0.042);
    const revSign = forwardVel >= -0.05 ? 1 : -1;
    const driftTurnBoost = input.handbrake ? 1.48 : 1.0;
    const yawRate = this.steerAngle * speedSteerFactor * 4.45 * driftTurnBoost * revSign;
    this.yaw += yawRate * dt;

    // Lateral grip (rain slightly looser, handbrake unlocks joyful controllable drift!)
    const baseGrip = isRain ? 6.2 : 8.6;
    const lateralGrip = input.handbrake ? 1.65 : this.isDrifting ? 3.2 : baseGrip;
    latVel *= Math.exp(-lateralGrip * dt);

    // Extra slip kick on handbrake turn
    if (occupied && input.handbrake && absSpeed > 5 && Math.abs(input.steer) > 0.1) {
      latVel += input.steer * Math.min(absSpeed * 0.28, 4.8) * dt * 2.2;
    }

    // Recompose world velocity using updated heading
    const nfx = Math.sin(this.yaw);
    const nfz = Math.cos(this.yaw);
    const nrx = Math.cos(this.yaw);
    const nrz = -Math.sin(this.yaw);
    this.vx = nfx * forwardVel + nrx * latVel;
    this.vz = nfz * forwardVel + nrz * latVel;

    this.speed = forwardVel;
    this.lateralSpeed = latVel;
    this.isDrifting = occupied && absSpeed > 6.5 && (Math.abs(latVel) > 2.6 || (input.handbrake && Math.abs(input.steer) > 0.15));

    // Integrate position
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // World bounds keep car inside sculpted valley
    const lim = WORLD_HALF_SIZE - 18;
    if (this.x < -lim) { this.x = -lim; this.vx = Math.abs(this.vx) * 0.35; }
    if (this.x > lim) { this.x = lim; this.vx = -Math.abs(this.vx) * 0.35; }
    if (this.z < -lim) { this.z = -lim; this.vz = Math.abs(this.vz) * 0.35; }
    if (this.z > lim) { this.z = lim; this.vz = -Math.abs(this.vz) * 0.35; }

    // Keep car out of deep stream/pond unless safely on arched bridge
    const onBridge = Math.abs(this.x - BRIDGE_CENTER.x) < BRIDGE_HALF_LEN + 1.0 && Math.abs(this.z - BRIDGE_CENTER.z) < 7.0;
    if (!onBridge) {
      const sd = getDistanceToStream(this.x, this.z);
      const pf = getPondFactor(this.x, this.z);
      if ((sd < 3.4 || pf > 0.4) && this.y < WATER_LEVEL + 0.4) {
        this.vx *= 0.65;
        this.vz *= 0.65;
      }
    }

    // Collide against buildings (OBB approximation via local circle push)
    const carR = 1.38;
    for (const box of colliderBoxes) {
      const dx = this.x - box.x;
      const dz = this.z - box.z;
      const ca = Math.cos(-box.angle);
      const sa = Math.sin(-box.angle);
      const lx = dx * ca - dz * sa;
      const lz = dx * sa + dz * ca;
      const cx = THREE.MathUtils.clamp(lx, -box.hx, box.hx);
      const cz = THREE.MathUtils.clamp(lz, -box.hz, box.hz);
      const dlx = lx - cx;
      const dlz = lz - cz;
      const d2 = dlx * dlx + dlz * dlz;
      if (d2 < carR * carR && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const pen = carR - d;
        const nLocalX = dlx / d;
        const nLocalZ = dlz / d;
        const cInv = Math.cos(box.angle);
        const sInv = Math.sin(box.angle);
        const wnx = nLocalX * cInv - nLocalZ * sInv;
        const wnz = nLocalX * sInv + nLocalZ * cInv;
        this.x += wnx * pen;
        this.z += wnz * pen;
        const vn = this.vx * wnx + this.vz * wnz;
        if (vn < 0) {
          this.vx -= 1.35 * vn * wnx;
          this.vz -= 1.35 * vn * wnz;
        }
      }
    }

    // Collide against trees, poles, toro, guardrails
    for (const c of colliderCircles) {
      const dx = this.x - c.x;
      const dz = this.z - c.z;
      const minD = carR + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const pen = minD - d;
        const nx = dx / d;
        const nz = dz / d;
        this.x += nx * pen;
        this.z += nz * pen;
        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          this.vx -= 1.25 * vn * nx;
          this.vz -= 1.25 * vn * nz;
        }
      }
    }

    // Terrain following & subtle suspension bounce
    const targetY = getSurfaceHeightAt(this.x, this.z);
    const dy = targetY - this.y;
    this.y = THREE.MathUtils.lerp(this.y, targetY, Math.min(1, dt * 18));
    this.bounceVel += (-dy * 22 - this.bounceY * 45 - this.bounceVel * 7.5) * dt;
    this.bounceY = THREE.MathUtils.clamp(this.bounceY + this.bounceVel * dt, -0.14, 0.14);

    // Visual weight transfer: squat on accel, dive on brake, roll in corners
    const accel = (this.speed - this.prevSpeed) / Math.max(dt, 0.001);
    this.prevSpeed = this.speed;
    const targetPitch = THREE.MathUtils.clamp(-accel * 0.0048, -0.055, 0.055);
    const targetRoll = THREE.MathUtils.clamp(latVel * 0.011 + yawRate * 0.032, -0.075, 0.075);
    this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, Math.min(1, dt * 9));
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, Math.min(1, dt * 8));

    // Automatic 6-speed gearbox & RPM curve
    const prevGear = this.gear;
    this.justShifted = false;
    const kmh = absSpeed * 3.6;
    if (forwardVel < -0.5) {
      this.gear = -1;
      this.rpm = THREE.MathUtils.clamp(0.24 + (kmh / 45) * 0.72, 0.16, 0.96);
    } else if (absSpeed < 0.8 && input.throttle < 0.1) {
      this.gear = 0;
      this.rpm = 0.14 + Math.sin(elapsed * 18) * 0.008;
    } else {
      const thresholds = [0, 26, 52, 80, 110, 138];
      let g = 1;
      for (let i = 1; i < thresholds.length; i++) {
        if (kmh >= thresholds[i]) g = i + 1;
      }
      this.gear = g;
      const lo = thresholds[g - 1];
      const hi = g < 6 ? thresholds[g] : 178;
      const targetRpm = 0.25 + ((kmh - lo) / (hi - lo)) * 0.72 + (input.throttle * 0.08);
      this.rpm = THREE.MathUtils.lerp(this.rpm, THREE.MathUtils.clamp(targetRpm, 0.18, 0.99), Math.min(1, dt * 11));
      if (this.gear > prevGear && prevGear >= 1 && occupied) {
        this.justShifted = true;
        this.backfireTimer = 0.09;
      }
    }

    // Wheel spin & steering visual update
    this.wheelSpin += (this.speed / 0.35) * dt;
    for (let i = 0; i < 4; i++) {
      this.wheelSpinMeshes[i].rotation.x = this.wheelSpin;
      if (i < 2) {
        this.wheelGroups[i].rotation.y = this.steerAngle;
      }
    }

    // Headlights, brake lights, reverse lights & exhaust flames
    const hlIntensity = lampFactor > 0.25 ? 24 + lampFactor * 28 : 4;
    this.headSpotL.intensity = hlIntensity;
    this.headSpotR.intensity = hlIntensity;

    const isBraking = occupied && (input.brake > 0.1 || input.handbrake) && forwardVel >= -0.2;
    this.brakeLightMat.color.setHex(isBraking ? 0xff6b57 : 0xff2b24);
    this.tailPointLight.intensity = isBraking ? 2.6 : 0.9;

    const isReversing = occupied && forwardVel < -0.3;
    this.reverseLightMat.color.setHex(isReversing ? 0xffffff : 0x3a3a3d);

    if (this.backfireTimer > 0) {
      this.backfireTimer -= dt;
      const s = 0.65 + Math.random() * 0.75;
      this.exhaustFlameL.visible = true;
      this.exhaustFlameR.visible = true;
      this.exhaustFlameL.scale.set(s, s, s * (0.8 + Math.random() * 0.6));
      this.exhaustFlameR.scale.set(s, s, s * (0.8 + Math.random() * 0.6));
    } else {
      this.exhaustFlameL.visible = false;
      this.exhaustFlameR.visible = false;
    }

    // Persistent fading skid marks + stylized tire smoke during drifts
    this.skidCooldown -= dt;
    this.smokeCooldown -= dt;
    if (this.isDrifting && this.skidCooldown <= 0) {
      this.skidCooldown = 0.04;
      for (const side of [-0.94, 0.94]) {
        const sx = this.x - nfx * 1.32 + nrx * side;
        const sz = this.z - nfz * 1.32 + nrz * side;
        const sy = getSurfaceHeightAt(sx, sz) + 0.045;
        const idx = this.skidCursor++ % this.maxSkids;
        const sk = this.skidMeshes[idx];
        sk.visible = true;
        sk.position.set(sx, sy, sz);
        sk.rotation.y = Math.atan2(this.vx, this.vz);
        (sk.material as THREE.MeshBasicMaterial).opacity = 0.42;
        this.skidAges[idx] = 10.0;
      }
    }
    if (this.isDrifting && this.smokeCooldown <= 0) {
      this.smokeCooldown = 0.045;
      for (const side of [-0.92, 0.92]) {
        const sx = this.x - nfx * 1.4 + nrx * side;
        const sz = this.z - nfz * 1.4 + nrz * side;
        particles.spawnSmoke(sx, this.y + 0.25, sz, (Math.random() - 0.5) * 0.9, 0.8 + Math.random() * 0.5, (Math.random() - 0.5) * 0.9, 0.85, 0.85, 0xeae7f2);
      }
    }

    // Fade old skids
    for (let i = 0; i < this.maxSkids; i++) {
      if (this.skidAges[i] > 0) {
        this.skidAges[i] -= dt;
        const m = this.skidMeshes[i];
        if (this.skidAges[i] <= 0) {
          m.visible = false;
        } else {
          (m.material as THREE.MeshBasicMaterial).opacity = Math.min(0.42, this.skidAges[i] * 0.055);
        }
      }
    }

    this.syncTransform();
  }

  public getGearLabel(): string {
    if (this.gear === -1) return 'R';
    if (this.gear === 0) return 'N';
    return String(this.gear);
  }

  private syncTransform(): void {
    // Align pitch gently with terrain slope ahead/behind
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);

    const hF = getSurfaceHeightAt(this.x + fx * 1.45, this.z + fz * 1.45);
    const hB = getSurfaceHeightAt(this.x - fx * 1.45, this.z - fz * 1.45);
    const hL = getSurfaceHeightAt(this.x - rx * 0.95, this.z - rz * 0.95);
    const hR = getSurfaceHeightAt(this.x + rx * 0.95, this.z + rz * 0.95);

    const slopePitch = Math.atan2(hB - hF, 2.9);
    const slopeRoll = Math.atan2(hL - hR, 1.9);

    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = this.yaw;
    this.root.rotation.x = slopePitch;
    this.root.rotation.z = slopeRoll;

    this.chassis.position.y = this.bounceY;
    this.chassis.rotation.x = this.pitch;
    this.chassis.rotation.z = this.roll;
  }
}
