import * as THREE from 'three';
import {
  CAR_PAINTS,
  VEHICLE_SPECS,
  type CarPaintId,
  type SurfaceKind,
  type TurnSignal,
  type VehicleId,
  type VehicleSpec,
} from './types';
import type { TextureBundle } from './textures';
import type { ParticleSystem } from './particles';
import {
  BRIDGE_CENTER,
  BRIDGE_HALF_LEN,
  CAR_SPAWN,
  ROAD_HALF_WIDTH,
  WATER_LEVEL,
  WORLD_HALF_SIZE,
  colliderBoxes,
  colliderCircles,
  getDistanceToStream,
  getNearestRoad,
  getPondFactor,
  getSurfaceHeightAt,
} from './worldData';

export interface CarInput {
  throttle: number;
  brake: number;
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
  public yaw = CAR_SPAWN.yaw;
  public vx = 0;
  public vz = 0;
  public speed = 0;
  public lateralSpeed = 0;
  public steerAngle = 0;
  public rpm = 0.14;
  public gear = 1;
  public boostMeter = 1.0;
  public isDrifting = false;
  public isBoosting = false;
  public justShifted = false;
  public lastImpactStrength = 0;
  public surface: SurfaceKind = 'asphalt';
  public turnSignal: TurnSignal = 'off';
  public signalBlink = false;
  public odometerKm = 0;
  public wheelSpin = 0;
  public paintId: CarPaintId = 'white';
  public vehicleId: VehicleId = 'akane_gtr';
  public spec: VehicleSpec = VEHICLE_SPECS[0];

  private roll = 0;
  private pitch = 0;
  private bounceY = 0;
  private bounceVel = 0;
  private prevSpeed = 0;
  private backfireTimer = 0;
  private skidCooldown = 0;
  private smokeCooldown = 0;
  private signalTimer = 0;
  private turnSignalAutoCancelArm = false;

  // Materials & dynamic meshes
  private readonly paintMat: THREE.MeshPhysicalMaterial;
  private readonly brakeLightMat: THREE.MeshBasicMaterial;
  private readonly reverseLightMat: THREE.MeshBasicMaterial;
  private readonly headLightMat: THREE.MeshBasicMaterial;
  private readonly sigLeftMat: THREE.MeshBasicMaterial;
  private readonly sigRightMat: THREE.MeshBasicMaterial;
  private readonly headSpotL: THREE.SpotLight;
  private readonly headSpotR: THREE.SpotLight;
  private readonly tailPointLight: THREE.PointLight;
  private readonly exhaustFlameL: THREE.Mesh;
  private readonly exhaustFlameR: THREE.Mesh;
  private readonly wheelGroups: THREE.Group[] = [];
  private readonly wheelSpinMeshes: THREE.Group[] = [];
  private readonly wingGroup = new THREE.Group();
  private readonly gtWingMesh: THREE.Mesh;
  private readonly ducktailMesh: THREE.Mesh;
  private readonly steeringWheelPivot = new THREE.Group();
  private readonly bodyShell = new THREE.Group();

  // Dynamic cockpit digital gauge canvas
  private readonly gaugeCanvas: HTMLCanvasElement;
  private readonly gaugeCtx: CanvasRenderingContext2D;
  private readonly gaugeTex: THREE.CanvasTexture;
  private gaugeAccum = 0;

  // Skid marks pool
  private readonly skidMeshes: THREE.Mesh[] = [];
  private readonly skidAges: number[] = [];
  private skidCursor = 0;
  private readonly maxSkids = 180;

  constructor(textures: TextureBundle) {
    this.root.add(this.chassis);
    this.chassis.add(this.bodyShell);

    const def = CAR_PAINTS[0];
    this.paintMat = new THREE.MeshPhysicalMaterial({
      color: def.hex,
      metalness: def.metalness,
      roughness: def.roughness,
      clearcoat: def.clearcoat,
      clearcoatRoughness: 0.08,
      reflectivity: 1.0,
    });

    const carbonMat = new THREE.MeshStandardMaterial({ color: 0x16181e, roughness: 0.36, metalness: 0.45 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x111c2d,
      metalness: 0.18,
      roughness: 0.07,
      transparent: true,
      opacity: 0.52,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
    });
    const interiorMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.82 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x26282e, roughness: 0.65 });
    const redStitchMat = new THREE.MeshStandardMaterial({ color: 0xc8352a, roughness: 0.6 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x5c6472, metalness: 0.9, roughness: 0.24 });
    const discMat = new THREE.MeshStandardMaterial({ color: 0x8a929e, metalness: 0.88, roughness: 0.36 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.14 });
    const caliperMat = new THREE.MeshStandardMaterial({ color: 0xd93025, roughness: 0.35, metalness: 0.4 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.88, metalness: 0.04 });

    this.headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff7e6 });
    this.brakeLightMat = new THREE.MeshBasicMaterial({ color: 0xff2b24 });
    this.reverseLightMat = new THREE.MeshBasicMaterial({ color: 0x2a2c32 });
    this.sigLeftMat = new THREE.MeshBasicMaterial({ color: 0x452c0d });
    this.sigRightMat = new THREE.MeshBasicMaterial({ color: 0x452c0d });

    // Sculpted wedge exterior body
    const profile = new THREE.Shape();
    profile.moveTo(-2.22, 0.28);
    profile.lineTo(-2.3, 0.62);
    profile.lineTo(-2.22, 0.92);
    profile.quadraticCurveTo(-1.82, 0.98, -1.2, 1.02);
    profile.quadraticCurveTo(-0.55, 1.06, 0.9, 0.94);
    profile.quadraticCurveTo(1.78, 0.78, 2.26, 0.56);
    profile.lineTo(2.3, 0.34);
    profile.lineTo(1.9, 0.22);
    profile.lineTo(-1.95, 0.22);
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
    bodyGeo.rotateY(-Math.PI / 2);
    const bodyMesh = new THREE.Mesh(bodyGeo, this.paintMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    this.bodyShell.add(bodyMesh);

    // Sleek tapered coupe roofline & angled C-pillars
    const roofPanel = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.06, 1.38), this.paintMat);
    roofPanel.position.set(0, 1.31, -0.18);
    roofPanel.castShadow = true;
    this.bodyShell.add(roofPanel);

    const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.8), glassMat);
    windshield.position.set(0, 1.12, 0.72);
    windshield.rotation.x = -0.98;
    this.bodyShell.add(windshield);

    const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.82), glassMat);
    rearGlass.position.set(0, 1.12, -1.14);
    rearGlass.rotation.x = 1.06;
    this.bodyShell.add(rearGlass);

    for (const side of [-1, 1]) {
      // Sleek angled A & C pillars
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.56, 0.07), carbonMat);
      aPillar.position.set(side * 0.69, 1.12, 0.67);
      aPillar.rotation.x = -0.78;
      aPillar.rotation.z = side * 0.14;
      this.bodyShell.add(aPillar);

      const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.54, 0.11), this.paintMat);
      cPillar.position.set(side * 0.68, 1.11, -1.08);
      cPillar.rotation.x = 0.88;
      cPillar.rotation.z = side * 0.16;
      this.bodyShell.add(cPillar);

      const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.36), glassMat);
      sideGlass.position.set(side * 0.76, 1.13, -0.22);
      sideGlass.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.bodyShell.add(sideGlass);

      // Side skirts, wide haunches, intakes, mirrors
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 2.65), carbonMat);
      skirt.position.set(side * 0.94, 0.28, 0.02);
      this.bodyShell.add(skirt);

      const haunch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 1.15), this.paintMat);
      haunch.position.set(side * 0.96, 0.66, -1.25);
      haunch.castShadow = true;
      this.bodyShell.add(haunch);

      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.62), carbonMat);
      intake.position.set(side * 0.98, 0.62, -0.52);
      this.bodyShell.add(intake);

      const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.08), carbonMat);
      mirrorArm.position.set(side * 0.96, 0.93, 0.62);
      const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.22), this.paintMat);
      mirrorCap.position.set(side * 1.07, 0.96, 0.56);
      this.bodyShell.add(mirrorArm, mirrorCap);
    }

    // --- Detailed Cockpit Interior (visible from outside & First-Person Cockpit Cam!) ---
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.28, 0.44), interiorMat);
    dash.position.set(0, 0.91, 0.56);
    this.bodyShell.add(dash);

    const dashPad = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.04, 0.46), redStitchMat);
    dashPad.position.set(0, 1.03, 0.56);
    this.bodyShell.add(dashPad);

    const centerConsole = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 1.1), interiorMat);
    centerConsole.position.set(0, 0.72, 0.08);
    this.bodyShell.add(centerConsole);

    // Live Digital Instrument Cluster Canvas (speed, RPM, gear inside cockpit!)
    this.gaugeCanvas = document.createElement('canvas');
    this.gaugeCanvas.width = 256;
    this.gaugeCanvas.height = 96;
    this.gaugeCtx = this.gaugeCanvas.getContext('2d')!;
    this.gaugeTex = new THREE.CanvasTexture(this.gaugeCanvas);
    this.gaugeTex.colorSpace = THREE.SRGBColorSpace;
    const gaugeScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.13),
      new THREE.MeshBasicMaterial({ map: this.gaugeTex })
    );
    // JDM Right-Hand-Drive position (driver sits at x = -0.38 looking +Z!)
    gaugeScreen.position.set(-0.38, 0.96, 0.33);
    gaugeScreen.rotation.y = Math.PI;
    this.bodyShell.add(gaugeScreen);

    // Animated Steering Wheel (RHD: x = -0.38)
    this.steeringWheelPivot.position.set(-0.38, 0.92, 0.24);
    this.steeringWheelPivot.rotation.x = 0.32;
    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 22), leatherMat);
    const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.028, 0.02), carbonMat);
    const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.14, 0.02), carbonMat);
    spokeV.position.y = -0.07;
    const topMarker = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.036, 0.034), redStitchMat);
    topMarker.position.y = 0.16;
    this.steeringWheelPivot.add(wheelRim, spokeH, spokeV, topMarker);
    this.bodyShell.add(this.steeringWheelPivot);

    // Bucket seats
    for (const sx of [-0.38, 0.38]) {
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.14), leatherMat);
      seatBack.position.set(sx, 0.86, -0.45);
      seatBack.rotation.x = -0.18;
      this.bodyShell.add(seatBack);
    }

    // Splitter & rear diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.06, 0.45), carbonMat);
    splitter.position.set(0, 0.22, 2.24);
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.22, 0.36), carbonMat);
    diffuser.position.set(0, 0.3, -2.2);
    this.bodyShell.add(splitter, diffuser);

    // Swappable Rear Wing Styles (GT / Ducktail / None for Executive V8)
    this.bodyShell.add(this.wingGroup);
    const gtGroup = new THREE.Group();
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.06, 0.34), carbonMat);
    wingBlade.position.set(0, 1.18, -2.06);
    wingBlade.rotation.x = 0.12;
    wingBlade.castShadow = true;
    gtGroup.add(wingBlade);
    for (const side of [-0.46, 0.46]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.22), carbonMat);
      pylon.position.set(side, 1.02, -1.96);
      gtGroup.add(pylon);
    }
    this.gtWingMesh = new THREE.Mesh(); // placeholder wrapper holder
    this.wingGroup.add(gtGroup);
    this.wingGroup.userData.gt = gtGroup;

    const duck = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.14, 0.28), this.paintMat);
    duck.position.set(0, 1.0, -2.14);
    duck.rotation.x = 0.42;
    duck.visible = false;
    this.ducktailMesh = duck;
    this.wingGroup.add(duck);

    // Twin titanium exhaust + flames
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
    this.bodyShell.add(this.exhaustFlameL, this.exhaustFlameR);
    for (const side of [-0.42, 0.42]) {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.24, 14), chromeMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(side, 0.31, -2.32);
      this.bodyShell.add(tip);
    }

    // LED DRL Headlights + Turn Signals (Front & Rear)
    for (const side of [-1, 1]) {
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.2), this.headLightMat);
      drl.position.set(side * 0.68, 0.62, 2.2);
      drl.rotation.y = side * -0.18;
      drl.rotation.x = 0.25;
      this.bodyShell.add(drl);

      const sMat = side < 0 ? this.sigRightMat : this.sigLeftMat; // note: facing +Z, car-left is +X!
      const fSig = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.14), sMat);
      fSig.position.set(side * 0.88, 0.57, 2.15);
      const rSig = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.052, 0.09), sMat);
      rSig.position.set(side * 0.72, 0.67, -2.29);
      this.bodyShell.add(fSig, rSig);
    }

    // Rear recessed carbon fascia + continuous glowing LED lightbar + reverse lights
    const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.24, 0.12), carbonMat);
    rearFascia.position.set(0, 0.77, -2.23);
    this.bodyShell.add(rearFascia);
    const lightbar = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.072, 0.08), this.brakeLightMat);
    lightbar.position.set(0, 0.78, -2.295);
    this.bodyShell.add(lightbar);

    const revL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.048, 0.09), this.reverseLightMat);
    revL.position.set(-0.46, 0.67, -2.29);
    const revR = revL.clone();
    revR.position.x = 0.46;
    this.bodyShell.add(revL, revR);

    const plateMat = new THREE.MeshStandardMaterial({ map: textures.licensePlate, roughness: 0.45 });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.22), plateMat);
    plate.position.set(0, 0.52, -2.34);
    plate.rotation.y = Math.PI;
    this.bodyShell.add(plate);

    // Wheels with ventilated brake discs, spokes & red calipers
    const wheelPositions: [number, number, number][] = [
      [-0.94, 0.35, 1.38],
      [0.94, 0.35, 1.38],
      [-0.98, 0.36, -1.34],
      [0.98, 0.36, -1.34],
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
      // Ventilated steel brake disc
      const rotor = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, 0.04, 20), discMat);
      rotor.rotation.z = Math.PI / 2;
      rotor.position.x = sideSign * (width * 0.34);
      spinGroup.add(rotor);

      // 7 crisp metallic spokes
      for (let s = 0; s < 7; s++) {
        const ang = (s / 7) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.03, radius * 0.68, 0.045), chromeMat);
        spoke.position.set(sideSign * (width * 0.46), Math.sin(ang) * radius * 0.32, Math.cos(ang) * radius * 0.32);
        spoke.rotation.x = -ang;
        spinGroup.add(spoke);
      }

      const cal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.19, 0.14), caliperMat);
      cal.position.set(sideSign * 0.08, 0.06, i < 2 ? -0.14 : 0.14);
      steerPivot.add(cal);

      this.chassis.add(steerPivot);
      this.wheelGroups.push(steerPivot);
      this.wheelSpinMeshes.push(spinGroup);
    }

    // SpotLights for headlights + subtle rear bloom point light
    this.headSpotL = new THREE.SpotLight(0xfff0d2, 0, 62, Math.PI * 0.24, 0.55, 1.35);
    this.headSpotL.position.set(-0.68, 0.68, 2.25);
    this.headSpotL.target.position.set(-1.2, 0.12, 24);
    this.chassis.add(this.headSpotL, this.headSpotL.target);

    this.headSpotR = new THREE.SpotLight(0xfff0d2, 0, 62, Math.PI * 0.24, 0.55, 1.35);
    this.headSpotR.position.set(0.68, 0.68, 2.25);
    this.headSpotR.target.position.set(1.2, 0.12, 24);
    this.chassis.add(this.headSpotR, this.headSpotR.target);

    this.tailPointLight = new THREE.PointLight(0xff2a24, 0.85, 11, 2.0);
    this.tailPointLight.position.set(0, 0.56, -3.15);
    this.chassis.add(this.tailPointLight);

    // Pooled fading skid marks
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
    this.drawCockpitGauge();
    this.syncTransform();
  }

  public setVehicle(id: VehicleId, applyDefaultPaint = false): void {
    const sp = VEHICLE_SPECS.find((v) => v.id === id) || VEHICLE_SPECS[0];
    this.vehicleId = sp.id;
    this.spec = sp;
    // Scale silhouette cleanly per car model
    const scaleX = sp.bodyWidth / 1.9;
    const scaleY = sp.roofHeight / 1.32;
    const scaleZ = sp.bodyLength / 4.56;
    this.bodyShell.scale.set(scaleX, scaleY, scaleZ);

    const gt = this.wingGroup.userData.gt as THREE.Group;
    gt.visible = sp.wingStyle === 'gt';
    this.ducktailMesh.visible = sp.wingStyle === 'ducktail';

    if (applyDefaultPaint) {
      this.setPaint(sp.defaultPaint);
    }
  }

  public setPaint(id: CarPaintId): void {
    const def = CAR_PAINTS.find((p) => p.id === id) || CAR_PAINTS[0];
    this.paintId = def.id;
    this.paintMat.color.set(def.hex);
    this.paintMat.metalness = def.metalness;
    this.paintMat.roughness = def.roughness;
    this.paintMat.clearcoat = def.clearcoat;
  }

  public toggleTurnSignal(side: 'left' | 'right'): void {
    this.turnSignal = this.turnSignal === side ? 'off' : side;
    this.signalTimer = 0;
    this.turnSignalAutoCancelArm = false;
  }

  public resetToPoint(x: number, z: number, yaw: number): void {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.y = getSurfaceHeightAt(x, z);
    this.roll = 0;
    this.pitch = 0;
    this.syncTransform();
  }

  public resetToSpawn(): void {
    this.resetToPoint(CAR_SPAWN.x, CAR_SPAWN.z, CAR_SPAWN.yaw);
  }

  public getDriverDoorPosition(): THREE.Vector3 {
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    return new THREE.Vector3(this.x + rx * -1.85, this.y, this.z + rz * -1.85);
  }

  public getCockpitWorldPos(out: THREE.Vector3): THREE.Vector3 {
    // RHD driver eye position framed slightly higher/back for crisp gauge + road sightline
    const lx = -0.38;
    const ly = 1.16;
    const lz = -0.28;
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    out.set(this.x + lx * cy + lz * sy, this.y + ly + this.bounceY, this.z - lx * sy + lz * cy);
    return out;
  }

  public update(
    dt: number,
    elapsed: number,
    input: CarInput,
    occupied: boolean,
    lampFactor: number,
    wetness: number,
    particles: ParticleSystem,
    aiCars?: { x: number; z: number }[]
  ): void {
    this.lastImpactStrength = 0;

    // Detect road surface for realistic grip & audio
    const onBridge = Math.abs(this.x - BRIDGE_CENTER.x) < BRIDGE_HALF_LEN && Math.abs(this.z - BRIDGE_CENTER.z) < ROAD_HALF_WIDTH + 1.0;
    const nr = getNearestRoad(this.x, this.z);
    if (onBridge) this.surface = 'wood';
    else if (nr.distance < ROAD_HALF_WIDTH + 0.35) this.surface = 'asphalt';
    else if (nr.distance < ROAD_HALF_WIDTH + 2.8) this.surface = 'gravel';
    else this.surface = 'grass';

    const surfaceGripMult =
      this.surface === 'asphalt' ? 1.0 : this.surface === 'wood' ? 0.88 : this.surface === 'gravel' ? 0.72 : 0.62;
    const wetGripMult = 1.0 - wetness * 0.28;

    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);

    let forwardVel = this.vx * fx + this.vz * fz;
    let latVel = this.vx * rx + this.vz * rz;
    const absSpeed = Math.abs(forwardVel);

    // Boost logic
    this.isBoosting = occupied && input.boost && input.throttle > 0.1 && this.boostMeter > 0.02;
    if (this.isBoosting) {
      this.boostMeter = Math.max(0, this.boostMeter - dt * 0.28);
      this.backfireTimer = 0.08;
    } else {
      const driftBonus = this.isDrifting ? 0.12 : 0.04;
      this.boostMeter = Math.min(1, this.boostMeter + dt * driftBonus);
    }

    const maxForward = this.isBoosting ? this.spec.boostSpeed : this.spec.maxSpeed;
    const maxReverse = 12;

    if (occupied) {
      if (input.throttle > 0) {
        if (forwardVel < -0.5) {
          forwardVel += this.spec.brakeForce * dt;
        } else {
          const boostMult = this.isBoosting ? 1.52 : 1.0;
          const powerCurve = Math.max(0.24, 1 - forwardVel / maxForward);
          forwardVel += (this.spec.power / this.spec.mass) * input.throttle * boostMult * powerCurve * dt;
        }
      }
      if (input.brake > 0) {
        if (forwardVel > 0.5) {
          forwardVel = Math.max(0, forwardVel - this.spec.brakeForce * wetGripMult * input.brake * dt);
        } else {
          forwardVel = Math.max(-maxReverse, forwardVel - 12 * input.brake * dt);
        }
      }
      if (input.handbrake) {
        forwardVel *= Math.pow(0.28, dt);
      }
    } else {
      forwardVel *= Math.pow(0.06, dt);
    }

    // Surface rolling resistance & aerodynamic drag
    const surfaceDrag = this.surface === 'grass' ? 0.96 : this.surface === 'gravel' ? 0.98 : 0.993;
    forwardVel *= Math.pow(occupied ? surfaceDrag : 0.9, dt * 60);
    if (Math.abs(forwardVel) < 0.04 && (!occupied || (input.throttle === 0 && input.brake === 0))) {
      forwardVel = 0;
    }

    // Speed-sensitive steering
    const steerTarget = occupied ? -input.steer * 0.56 : 0;
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, steerTarget, Math.min(1, dt * 9.5));

    const speedSteerFactor = Math.min(1, absSpeed / 4.2) / (1 + absSpeed * 0.044);
    const revSign = forwardVel >= -0.05 ? 1 : -1;
    const driftTurnBoost = input.handbrake ? 1.48 : 1.0;
    const yawRate = this.steerAngle * speedSteerFactor * 4.5 * driftTurnBoost * revSign;
    this.yaw += yawRate * dt;

    // Auto-cancel turn signals after completing a turn
    if (this.turnSignal !== 'off') {
      if (Math.abs(this.steerAngle) > 0.3) this.turnSignalAutoCancelArm = true;
      else if (this.turnSignalAutoCancelArm && Math.abs(this.steerAngle) < 0.08) {
        this.turnSignal = 'off';
        this.turnSignalAutoCancelArm = false;
      }
      this.signalTimer += dt;
      this.signalBlink = Math.floor(this.signalTimer * 2.4) % 2 === 0;
    } else {
      this.signalBlink = false;
    }

    // Lateral tire grip influenced by car spec, surface, wetness & handbrake
    const baseGrip = this.spec.grip * surfaceGripMult * wetGripMult;
    const lateralGrip = input.handbrake ? this.spec.driftFactor : this.isDrifting ? this.spec.driftFactor * 1.9 : baseGrip;
    latVel *= Math.exp(-lateralGrip * dt);

    if (occupied && input.handbrake && absSpeed > 5 && Math.abs(input.steer) > 0.1) {
      latVel += input.steer * Math.min(absSpeed * 0.28, 4.8) * dt * 2.2;
    }

    const nfx = Math.sin(this.yaw);
    const nfz = Math.cos(this.yaw);
    const nrx = Math.cos(this.yaw);
    const nrz = -Math.sin(this.yaw);
    this.vx = nfx * forwardVel + nrx * latVel;
    this.vz = nfz * forwardVel + nrz * latVel;

    this.speed = forwardVel;
    this.lateralSpeed = latVel;
    this.isDrifting =
      occupied && absSpeed > 6.5 && (Math.abs(latVel) > 2.5 || (input.handbrake && Math.abs(input.steer) > 0.15));

    const prevX = this.x;
    const prevZ = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    if (occupied) {
      this.odometerKm += Math.hypot(this.x - prevX, this.z - prevZ) * 0.001;
    }

    // World boundary bounce
    const lim = WORLD_HALF_SIZE - 18;
    if (this.x < -lim) { this.x = -lim; this.vx = Math.abs(this.vx) * 0.35; }
    if (this.x > lim) { this.x = lim; this.vx = -Math.abs(this.vx) * 0.35; }
    if (this.z < -lim) { this.z = -lim; this.vz = Math.abs(this.vz) * 0.35; }
    if (this.z > lim) { this.z = lim; this.vz = -Math.abs(this.vz) * 0.35; }

    // Stream/pond wading slowdown
    if (!onBridge) {
      const sd = getDistanceToStream(this.x, this.z);
      const pf = getPondFactor(this.x, this.z);
      if ((sd < 3.4 || pf > 0.4) && this.y < WATER_LEVEL + 0.4) {
        this.vx *= 0.65;
        this.vz *= 0.65;
      }
    }

    const carR = 1.38;
    // Building collisions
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
        const cInv = Math.cos(box.angle);
        const sInv = Math.sin(box.angle);
        const wnx = (dlx / d) * cInv - (dlz / d) * sInv;
        const wnz = (dlx / d) * sInv + (dlz / d) * cInv;
        this.x += wnx * pen;
        this.z += wnz * pen;
        const vn = this.vx * wnx + this.vz * wnz;
        if (vn < 0) {
          this.lastImpactStrength = Math.max(this.lastImpactStrength, Math.min(1, -vn / 14));
          this.vx -= 1.35 * vn * wnx;
          this.vz -= 1.35 * vn * wnz;
        }
      }
    }

    // Props / trees / guardrails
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
          this.lastImpactStrength = Math.max(this.lastImpactStrength, Math.min(1, -vn / 14));
          this.vx -= 1.25 * vn * nx;
          this.vz -= 1.25 * vn * nz;
        }
      }
    }

    // AI traffic car collisions
    if (aiCars) {
      for (const ac of aiCars) {
        const dx = this.x - ac.x;
        const dz = this.z - ac.z;
        const minD = 2.65;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const nz = dz / d;
          this.x += nx * (minD - d);
          this.z += nz * (minD - d);
          const vn = this.vx * nx + this.vz * nz;
          if (vn < 0) {
            this.lastImpactStrength = Math.max(this.lastImpactStrength, Math.min(1, -vn / 12));
            this.vx -= 1.3 * vn * nx;
            this.vz -= 1.3 * vn * nz;
          }
        }
      }
    }

    // Terrain follow & suspension spring-damper
    const targetY = getSurfaceHeightAt(this.x, this.z);
    const dy = targetY - this.y;
    this.y = THREE.MathUtils.lerp(this.y, targetY, Math.min(1, dt * 18));
    this.bounceVel += (-dy * 22 - this.bounceY * 45 - this.bounceVel * 7.5) * dt;
    this.bounceY = THREE.MathUtils.clamp(this.bounceY + this.bounceVel * dt, -0.14, 0.14);

    // Visual weight transfer (softer roll on Executive V8)
    const accel = (this.speed - this.prevSpeed) / Math.max(dt, 0.001);
    this.prevSpeed = this.speed;
    const rollMult = this.spec.mass;
    this.pitch = THREE.MathUtils.lerp(this.pitch, THREE.MathUtils.clamp(-accel * 0.0048, -0.055, 0.055), Math.min(1, dt * 9));
    this.roll = THREE.MathUtils.lerp(this.roll, THREE.MathUtils.clamp((latVel * 0.011 + yawRate * 0.032) * rollMult, -0.08, 0.08), Math.min(1, dt * 8));

    // Automatic 6-speed gearbox & RPM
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
      const thresholds = [0, 26, 54, 84, 114, 144];
      let g = 1;
      for (let i = 1; i < thresholds.length; i++) if (kmh >= thresholds[i]) g = i + 1;
      this.gear = g;
      const lo = thresholds[g - 1];
      const hi = g < 6 ? thresholds[g] : 185;
      this.rpm = THREE.MathUtils.lerp(
        this.rpm,
        THREE.MathUtils.clamp(0.25 + ((kmh - lo) / (hi - lo)) * 0.72 + input.throttle * 0.08, 0.18, 0.99),
        Math.min(1, dt * 11)
      );
      if (this.gear > prevGear && prevGear >= 1 && occupied) {
        this.justShifted = true;
        this.backfireTimer = 0.09;
      }
    }

    // Wheels & Steering Wheel animation
    this.wheelSpin += (this.speed / 0.35) * dt;
    for (let i = 0; i < 4; i++) {
      this.wheelSpinMeshes[i].rotation.x = this.wheelSpin;
      if (i < 2) this.wheelGroups[i].rotation.y = this.steerAngle;
    }
    this.steeringWheelPivot.rotation.z = -this.steerAngle * 2.6;

    // Lights & Turn Signals
    const hlIntensity = lampFactor > 0.25 ? 28 + lampFactor * 30 : 4;
    this.headSpotL.intensity = hlIntensity;
    this.headSpotR.intensity = hlIntensity;

    const isBraking = occupied && (input.brake > 0.1 || input.handbrake) && forwardVel >= -0.2;
    this.brakeLightMat.color.setHex(isBraking ? 0xff6b57 : 0xff2b24);
    this.tailPointLight.intensity = isBraking ? 2.6 : 0.9;
    this.reverseLightMat.color.setHex(occupied && forwardVel < -0.3 ? 0xffffff : 0x2a2c32);

    this.sigLeftMat.color.setHex(this.signalBlink && (this.turnSignal === 'left' || this.turnSignal === 'hazard') ? 0xffae1f : 0x452c0d);
    this.sigRightMat.color.setHex(this.signalBlink && (this.turnSignal === 'right' || this.turnSignal === 'hazard') ? 0xffae1f : 0x452c0d);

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

    // Skid marks + smoke / gravel dust
    this.skidCooldown -= dt;
    this.smokeCooldown -= dt;
    if (this.isDrifting && this.skidCooldown <= 0 && this.surface === 'asphalt') {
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
    if ((this.isDrifting || (absSpeed > 7 && (this.surface === 'gravel' || this.surface === 'grass'))) && this.smokeCooldown <= 0) {
      this.smokeCooldown = 0.05;
      const col = this.surface === 'gravel' || this.surface === 'grass' ? 0xb5a694 : 0xeae7f2;
      for (const side of [-0.92, 0.92]) {
        const sx = this.x - nfx * 1.4 + nrx * side;
        const sz = this.z - nfz * 1.4 + nrz * side;
        particles.spawnSmoke(sx, this.y + 0.25, sz, (Math.random() - 0.5) * 0.9, 0.8 + Math.random() * 0.5, (Math.random() - 0.5) * 0.9, 0.85, 0.85, col);
      }
    }

    for (let i = 0; i < this.maxSkids; i++) {
      if (this.skidAges[i] > 0) {
        this.skidAges[i] -= dt;
        const m = this.skidMeshes[i];
        if (this.skidAges[i] <= 0) m.visible = false;
        else (m.material as THREE.MeshBasicMaterial).opacity = Math.min(0.42, this.skidAges[i] * 0.055);
      }
    }

    // Throttled cockpit digital gauge redraw (~15Hz)
    this.gaugeAccum += dt;
    if (this.gaugeAccum >= 0.065) {
      this.gaugeAccum = 0;
      this.drawCockpitGauge();
    }

    this.syncTransform();
  }

  private drawCockpitGauge(): void {
    const ctx = this.gaugeCtx;
    ctx.fillStyle = '#0a0d14';
    ctx.fillRect(0, 0, 256, 96);
    // RPM bar
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(14, 14, 228, 12);
    const g = ctx.createLinearGradient(14, 0, 242, 0);
    g.addColorStop(0, '#f5c36c');
    g.addColorStop(1, '#e84338');
    ctx.fillStyle = g;
    ctx.fillRect(14, 14, Math.round(228 * this.rpm), 12);
    // Gear
    ctx.fillStyle = '#e85543';
    ctx.font = 'bold 42px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(this.getGearLabel(), 18, 76);
    // Speed
    ctx.fillStyle = '#f5f0e6';
    ctx.font = 'bold 46px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(Math.abs(this.speed) * 3.6)), 208, 76);
    ctx.fillStyle = '#9aa3b2';
    ctx.font = '14px "Segoe UI", sans-serif';
    ctx.fillText('km/h', 246, 74);
    this.gaugeTex.needsUpdate = true;
  }

  public getGearLabel(): string {
    if (this.gear === -1) return 'R';
    if (this.gear === 0) return 'N';
    return String(this.gear);
  }

  private syncTransform(): void {
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);

    const hF = getSurfaceHeightAt(this.x + fx * 1.45, this.z + fz * 1.45);
    const hB = getSurfaceHeightAt(this.x - fx * 1.45, this.z - fz * 1.45);
    const hL = getSurfaceHeightAt(this.x - rx * 0.95, this.z - rz * 0.95);
    const hR = getSurfaceHeightAt(this.x + rx * 0.95, this.z + rz * 0.95);

    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = this.yaw;
    this.root.rotation.x = Math.atan2(hB - hF, 2.9);
    this.root.rotation.z = Math.atan2(hL - hR, 1.9);

    this.chassis.position.y = this.bounceY;
    this.chassis.rotation.x = this.pitch;
    this.chassis.rotation.z = this.roll;
  }
}
