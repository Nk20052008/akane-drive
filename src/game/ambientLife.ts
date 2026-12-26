import * as THREE from 'three';
import type { GraphicsPreset } from './types';
import { getHeightAt } from './worldData';

interface Pedestrian {
  group: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  t: number;
  dir: number;
  speed: number;
  phase: number;
}

interface Bird {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  cx: number;
  cz: number;
  cy: number;
  radius: number;
  speed: number;
  angle: number;
  flapPhase: number;
}

export class AmbientLife {
  public readonly root = new THREE.Group();
  private readonly peds: Pedestrian[] = [];
  private readonly birds: Bird[] = [];
  private maxPeds = 8;

  constructor() {
    const routes: [number, number, number, number, number][] = [
      // Town East sidewalk (near Konbini & Ramen shops)
      [103.8, 34, 103.8, -42, 0x263850],
      [103.8, -36, 103.8, 22, 0x7a343b],
      [103.8, 8, 103.8, -28, 0x3b4d3e],
      // Town West sidewalk (near Izakaya & vending)
      [87.5, -38, 87.5, 22, 0x453b59],
      [87.5, 10, 87.5, -32, 0x8f6b47],
      // Rural village & shrine approach path
      [-108.0, 28, -108.0, -24, 0x364a63],
      [-74.0, -118, -76.0, -138, 0x99352c],
      // Scenic Overlook watcher
      [2.5, 157.5, 11.5, 157.5, 0x2c3645],
    ];

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0cbb0, roughness: 0.65 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1a22, roughness: 0.6 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.85 });

    routes.forEach(([x1, z1, x2, z2, coatHex], i) => {
      const g = new THREE.Group();
      const coatMat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.72 });

      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), coatMat);
      torso.position.y = 1.05;
      torso.castShadow = true;
      g.add(torso);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.26), skinMat);
      head.position.y = 1.48;
      g.add(head);

      const hair = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.28), hairMat);
      hair.position.set(0, 1.58, -0.02);
      g.add(hair);

      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.16), pantsMat);
      legL.position.set(-0.11, 0.42, 0);
      const legR = legL.clone();
      legR.position.x = 0.11;
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.12), coatMat);
      armL.position.set(-0.28, 1.04, 0);
      const armR = armL.clone();
      armR.position.x = 0.28;
      g.add(legL, legR, armL, armR);
      this.root.add(g);

      this.peds.push({
        group: g,
        legL,
        legR,
        armL,
        armR,
        x1,
        z1,
        x2,
        z2,
        t: (i * 0.27) % 1,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 0.022 + (i % 3) * 0.008,
        phase: i * 1.3,
      });
    });

    // Soaring valley birds circling gently
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x262933, side: THREE.DoubleSide });
    const wingGeo = new THREE.PlaneGeometry(0.75, 0.22);
    wingGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const bg = new THREE.Group();
      const wingL = new THREE.Mesh(wingGeo, birdMat);
      wingL.position.x = -0.35;
      const wingR = new THREE.Mesh(wingGeo, birdMat);
      wingR.position.x = 0.35;
      bg.add(wingL, wingR);
      this.root.add(bg);
      this.birds.push({
        group: bg,
        wingL,
        wingR,
        cx: i < 4 ? 10 : -72,
        cz: i < 4 ? -15 : -130,
        cy: 34 + (i % 4) * 5.5,
        radius: 26 + (i % 3) * 14,
        speed: 0.22 + (i % 3) * 0.07,
        angle: i * 0.9,
        flapPhase: i * 1.7,
      });
    }
  }

  public setGraphicsQuality(preset: GraphicsPreset): void {
    this.maxPeds = preset === 'low' ? 2 : preset === 'medium' ? 5 : 8;
  }

  public update(dt: number, elapsed: number, isNight: boolean): void {
    const showPeds = isNight ? Math.min(4, this.maxPeds) : this.maxPeds;
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      const vis = i < showPeds;
      p.group.visible = vis;
      if (!vis) continue;

      p.t += p.speed * p.dir * dt;
      if (p.t >= 1) { p.t = 1; p.dir = -1; }
      if (p.t <= 0) { p.t = 0; p.dir = 1; }

      const px = THREE.MathUtils.lerp(p.x1, p.x2, p.t);
      const pz = THREE.MathUtils.lerp(p.z1, p.z2, p.t);
      const py = getHeightAt(px, pz);
      const yaw = Math.atan2((p.x2 - p.x1) * p.dir, (p.z2 - p.z1) * p.dir);
      p.group.position.set(px, py, pz);
      p.group.rotation.y = yaw;

      p.phase += dt * 5.8;
      const s = Math.sin(p.phase) * 0.42;
      p.legL.rotation.x = s;
      p.legR.rotation.x = -s;
      p.armL.rotation.x = -s * 0.65;
      p.armR.rotation.x = s * 0.65;
    }

    // Birds rest at night
    for (const b of this.birds) {
      b.group.visible = !isNight;
      if (isNight) continue;
      b.angle += b.speed * dt;
      const bx = b.cx + Math.cos(b.angle) * b.radius;
      const bz = b.cz + Math.sin(b.angle) * b.radius;
      const by = b.cy + Math.sin(elapsed * 0.8 + b.flapPhase) * 1.4;
      b.group.position.set(bx, by, bz);
      b.group.rotation.y = -b.angle;
      const flap = Math.sin(elapsed * 5.2 + b.flapPhase) * 0.48;
      b.wingL.rotation.z = flap;
      b.wingR.rotation.z = -flap;
    }
  }
}
