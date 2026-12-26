import * as THREE from 'three';
import type { ParticleSystem } from './particles';
import type { Supercar } from './car';
import {
  WORLD_HALF_SIZE,
  colliderBoxes,
  colliderCircles,
  getSurfaceHeightAt,
} from './worldData';

export interface FootInput {
  moveX: number; // camera-relative right
  moveZ: number; // camera-relative forward
  sprint: boolean;
  jump: boolean;
  camYaw: number;
}

export class Character {
  public readonly root = new THREE.Group();
  public readonly bodyGroup = new THREE.Group();

  public x = 90.0;
  public y = 0.5;
  public z = 18.0;
  public yaw = 0;
  public vy = 0;
  public speed = 0;
  public grounded = true;
  public sitting = false;
  public justStepped = false;

  private walkPhase = 0;
  private stepCooldown = 0;
  private squash = 1.0;

  // Articulated limbs
  private readonly headGroup = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly scarfSegments: THREE.Mesh[] = [];
  private readonly scarfAngles: number[] = [0, 0, 0, 0];

  constructor() {
    this.root.add(this.bodyGroup);

    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x202836, roughness: 0.65 }); // dark indigo bomber/haori
    const haoriTrimMat = new THREE.MeshStandardMaterial({ color: 0xcf3a2e, roughness: 0.55 }); // akane crimson trim
    const innerTeeMat = new THREE.MeshStandardMaterial({ color: 0xede7dc, roughness: 0.85 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.8 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1ccb0, roughness: 0.6 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1b1822, roughness: 0.55 });
    const sneakerMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.55 });
    const scarfMat = new THREE.MeshStandardMaterial({ color: 0xd94136, roughness: 0.78 });
    const hpMat = new THREE.MeshStandardMaterial({ color: 0xd9a74c, metalness: 0.75, roughness: 0.3 });

    // Torso (cropped bomber jacket + cream inner tee + crimson haori accent stripe)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.25), jacketMat);
    torso.position.y = 1.08;
    torso.castShadow = true;
    this.bodyGroup.add(torso);

    const teeFront = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 0.265), innerTeeMat);
    teeFront.position.y = 1.07;
    this.bodyGroup.add(teeFront);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.27), haoriTrimMat);
    trim.position.y = 0.82;
    this.bodyGroup.add(trim);

    // Head + stylized hair + headphones around neck
    this.headGroup.position.set(0, 1.48, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.3), skinMat);
    head.castShadow = true;
    this.headGroup.add(head);

    const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 0.34), hairMat);
    hairTop.position.set(0, 0.12, -0.01);
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.14), hairMat);
    hairBack.position.set(0, -0.01, -0.11);
    this.headGroup.add(hairTop, hairBack);

    // Simple clean eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x16141a });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.02), eyeMat);
    eyeL.position.set(-0.075, 0.0, 0.155);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.075;
    this.headGroup.add(eyeL, eyeR);
    this.bodyGroup.add(this.headGroup);

    // Headphones around neck
    const hpBand = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.024, 8, 16, Math.PI * 1.4), jacketMat);
    hpBand.rotation.x = Math.PI / 2;
    hpBand.rotation.z = Math.PI * 0.8;
    hpBand.position.set(0, 1.35, 0.01);
    const hpCupL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), hpMat);
    hpCupL.rotation.z = Math.PI / 2;
    hpCupL.position.set(-0.14, 1.34, 0.06);
    const hpCupR = hpCupL.clone();
    hpCupR.position.x = 0.14;
    this.bodyGroup.add(hpBand, hpCupL, hpCupR);

    // Flowing Akane crimson scarf (4 articulated segments for secondary drag physics)
    const scarfKnot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.26), scarfMat);
    scarfKnot.position.set(0, 1.34, 0);
    this.bodyGroup.add(scarfKnot);

    let parent: THREE.Object3D = this.bodyGroup;
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(0.15 - i * 0.015, 0.045, 0.22),
        scarfMat
      );
      seg.castShadow = true;
      if (i === 0) {
        seg.position.set(0, 1.32, -0.2);
      } else {
        seg.position.set(0, 0, -0.19);
      }
      parent.add(seg);
      this.scarfSegments.push(seg);
      parent = seg;
    }

    // Arms
    const buildArm = (side: number, pivot: THREE.Group) => {
      pivot.position.set(side * 0.3, 1.3, 0);
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.15), jacketMat);
      sleeve.position.y = -0.18;
      sleeve.castShadow = true;
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.1), skinMat);
      hand.position.y = -0.42;
      pivot.add(sleeve, hand);
      this.bodyGroup.add(pivot);
    };
    buildArm(-1, this.armL);
    buildArm(1, this.armR);

    // Legs + Sneakers
    const buildLeg = (side: number, pivot: THREE.Group) => {
      pivot.position.set(side * 0.125, 0.78, 0);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.64, 0.19), pantsMat);
      leg.position.y = -0.32;
      leg.castShadow = true;
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.28), sneakerMat);
      shoe.position.set(0, -0.68, 0.04);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.045, 0.285), haoriTrimMat);
      sole.position.set(0, -0.73, 0.04);
      pivot.add(leg, shoe, sole);
      this.bodyGroup.add(pivot);
    };
    buildLeg(-1, this.legL);
    buildLeg(1, this.legR);

    this.root.visible = false;
  }

  public spawnAt(x: number, z: number, yaw: number): void {
    this.x = x;
    this.z = z;
    this.y = getSurfaceHeightAt(x, z);
    this.yaw = yaw;
    this.vy = 0;
    this.speed = 0;
    this.grounded = true;
    this.sitting = false;
    this.root.visible = true;
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.yaw;
  }

  public update(dt: number, elapsed: number, input: FootInput, car: Supercar, particles: ParticleSystem): void {
    this.justStepped = false;
    if (!this.root.visible) return;

    if (this.sitting) {
      // Relaxed seated pose watching scenery
      this.bodyGroup.position.y = -0.22;
      this.legL.rotation.x = -1.35;
      this.legR.rotation.x = -1.35;
      this.armL.rotation.x = -0.32;
      this.armR.rotation.x = -0.32;
      this.headGroup.rotation.y = Math.sin(elapsed * 0.45) * 0.24;
      this.headGroup.rotation.x = -0.05;
      for (let i = 0; i < this.scarfSegments.length; i++) {
        this.scarfSegments[i].rotation.x = -0.22 + Math.sin(elapsed * 2.2 + i * 0.8) * 0.08;
        this.scarfSegments[i].rotation.y = Math.sin(elapsed * 1.5 + i * 0.6) * 0.14;
      }
      this.root.position.set(this.x, this.y, this.z);
      this.root.rotation.y = this.yaw;
      return;
    }

    // Camera-relative horizontal movement direction
    const camF_x = -Math.sin(input.camYaw);
    const camF_z = -Math.cos(input.camYaw);
    const camR_x = Math.cos(input.camYaw);
    const camR_z = -Math.sin(input.camYaw);

    let dx = camF_x * input.moveZ + camR_x * input.moveX;
    let dz = camF_z * input.moveZ + camR_z * input.moveX;
    const mag = Math.hypot(dx, dz);
    if (mag > 0.01) {
      dx /= mag;
      dz /= mag;
    }

    const maxSpeed = input.sprint ? 7.6 : 4.2;
    const targetSpeed = mag > 0.05 ? maxSpeed : 0;
    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * 11));

    if (mag > 0.05) {
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 12);
    }

    this.x += Math.sin(this.yaw) * this.speed * dt;
    this.z += Math.cos(this.yaw) * this.speed * dt;

    // World bounds
    const lim = WORLD_HALF_SIZE - 14;
    this.x = THREE.MathUtils.clamp(this.x, -lim, lim);
    this.z = THREE.MathUtils.clamp(this.z, -lim, lim);

    // Collide against buildings, props, and parked car
    const pR = 0.42;
    for (const box of colliderBoxes) {
      const bdx = this.x - box.x;
      const bdz = this.z - box.z;
      const ca = Math.cos(-box.angle);
      const sa = Math.sin(-box.angle);
      const lx = bdx * ca - bdz * sa;
      const lz = bdx * sa + bdz * ca;
      const cx = THREE.MathUtils.clamp(lx, -box.hx, box.hx);
      const cz = THREE.MathUtils.clamp(lz, -box.hz, box.hz);
      const dlx = lx - cx;
      const dlz = lz - cz;
      const d2 = dlx * dlx + dlz * dlz;
      if (d2 < pR * pR && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const pen = pR - d;
        const cInv = Math.cos(box.angle);
        const sInv = Math.sin(box.angle);
        this.x += ((dlx / d) * cInv - (dlz / d) * sInv) * pen;
        this.z += ((dlx / d) * sInv + (dlz / d) * cInv) * pen;
      }
    }
    for (const c of colliderCircles) {
      if (c.isGuardrail) continue; // walkable edge around scenic rail
      const cdx = this.x - c.x;
      const cdz = this.z - c.z;
      const minD = pR + c.r;
      const d2 = cdx * cdx + cdz * cdz;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        this.x += (cdx / d) * (minD - d);
        this.z += (cdz / d) * (minD - d);
      }
    }
    // Parked car collision
    const cdx = this.x - car.x;
    const cdz = this.z - car.z;
    const cca = Math.cos(-car.yaw);
    const csa = Math.sin(-car.yaw);
    const clx = cdx * cca - cdz * csa;
    const clz = cdx * csa + cdz * cca;
    const ccx = THREE.MathUtils.clamp(clx, -1.1, 1.1);
    const ccz = THREE.MathUtils.clamp(clz, -2.35, 2.35);
    const cdlx = clx - ccx;
    const cdlz = clz - ccz;
    const cd2 = cdlx * cdlx + cdlz * cdlz;
    if (cd2 < pR * pR && cd2 > 0.0001) {
      const d = Math.sqrt(cd2);
      const pen = pR - d;
      const ci = Math.cos(car.yaw);
      const si = Math.sin(car.yaw);
      this.x += ((cdlx / d) * ci - (cdlz / d) * si) * pen;
      this.z += ((cdlx / d) * si + (cdlz / d) * ci) * pen;
    }

    // Jump & gravity
    const groundY = getSurfaceHeightAt(this.x, this.z);
    if (this.grounded && input.jump) {
      this.vy = 6.2;
      this.grounded = false;
      this.squash = 1.18;
    }
    if (!this.grounded) {
      this.vy -= 17.5 * dt;
      this.y += this.vy * dt;
      if (this.y <= groundY) {
        this.y = groundY;
        this.vy = 0;
        this.grounded = true;
        this.squash = 0.84;
        particles.spawnSmoke(this.x, this.y + 0.08, this.z, 0, 0.2, 0, 0.45, 0.45, 0xe8dfe4);
      }
    } else {
      this.y = THREE.MathUtils.lerp(this.y, groundY, Math.min(1, dt * 16));
    }

    // Squash & stretch recovery
    this.squash = THREE.MathUtils.lerp(this.squash, 1.0, Math.min(1, dt * 12));
    this.bodyGroup.scale.set(1 / Math.sqrt(this.squash), this.squash, 1 / Math.sqrt(this.squash));

    // Procedural walk / sprint / idle animation
    const movingRatio = THREE.MathUtils.clamp(this.speed / 4.2, 0, 1.6);
    if (this.speed > 0.3 && this.grounded) {
      this.walkPhase += (6.2 + this.speed * 1.15) * dt;
      const swing = Math.sin(this.walkPhase) * (0.48 * Math.min(movingRatio, 1.3));
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
      this.armL.rotation.x = -swing * 0.85;
      this.armR.rotation.x = swing * 0.85;
      this.bodyGroup.position.y = Math.abs(Math.cos(this.walkPhase)) * 0.065 * Math.min(movingRatio, 1.2);
      this.headGroup.rotation.y = Math.sin(elapsed * 0.9) * 0.06;

      this.stepCooldown -= dt;
      if (this.stepCooldown <= 0) {
        this.stepCooldown = input.sprint ? 0.27 : 0.42;
        this.justStepped = true;
        particles.spawnSmoke(this.x, this.y + 0.08, this.z, (Math.random() - 0.5) * 0.4, 0.25, (Math.random() - 0.5) * 0.4, 0.24, 0.38, 0xf2dae2);
      }
    } else if (!this.grounded) {
      this.legL.rotation.x = 0.28;
      this.legR.rotation.x = -0.28;
      this.armL.rotation.x = -0.55;
      this.armR.rotation.x = -0.55;
    } else {
      // Cozy idle breathing & subtle head glance
      this.legL.rotation.x = THREE.MathUtils.lerp(this.legL.rotation.x, 0, dt * 10);
      this.legR.rotation.x = THREE.MathUtils.lerp(this.legR.rotation.x, 0, dt * 10);
      this.armL.rotation.x = THREE.MathUtils.lerp(this.armL.rotation.x, Math.sin(elapsed * 1.8) * 0.04, dt * 8);
      this.armR.rotation.x = THREE.MathUtils.lerp(this.armR.rotation.x, -Math.sin(elapsed * 1.8) * 0.04, dt * 8);
      this.bodyGroup.position.y = Math.sin(elapsed * 2.1) * 0.022;
      this.headGroup.rotation.y = Math.sin(elapsed * 0.65) * 0.2;
      this.headGroup.rotation.x = Math.sin(elapsed * 0.45) * 0.05;
    }

    // Flowing scarf secondary wave & velocity drag
    const windSpeed = 0.6 + this.speed * 0.35;
    for (let i = 0; i < this.scarfSegments.length; i++) {
      const targetX = -0.18 - Math.min(this.speed * 0.05, 0.3) + Math.sin(elapsed * (3.2 + windSpeed) - i * 1.1) * (0.1 + windSpeed * 0.04);
      this.scarfAngles[i] = THREE.MathUtils.lerp(this.scarfAngles[i], targetX, Math.min(1, dt * (8 - i)));
      this.scarfSegments[i].rotation.x = this.scarfAngles[i];
      this.scarfSegments[i].rotation.y = Math.sin(elapsed * (2.4 + windSpeed * 0.5) - i * 0.9) * (0.14 + Math.min(this.speed * 0.02, 0.16));
    }

    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.yaw;
  }
}
