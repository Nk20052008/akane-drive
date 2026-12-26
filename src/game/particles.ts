import * as THREE from 'three';
import type { TextureBundle } from './textures';
import type { GraphicsPreset, WeatherMode } from './types';

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
}

export class ParticleSystem {
  public readonly group = new THREE.Group();

  private readonly petalCount = 340;
  private readonly petalInst: THREE.InstancedMesh;
  private readonly petalData: { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; scale: number; phase: number }[] = [];

  private readonly burstCount = 90;
  private readonly burstInst: THREE.InstancedMesh;
  private readonly burstData: Puff[] = [];

  private readonly rainCount = 1200;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPos: Float32Array;
  private readonly rainData: { x: number; y: number; z: number; speed: number }[] = [];

  private readonly smokeCount = 96;
  private readonly smokeSprites: THREE.Sprite[] = [];
  private readonly smokeData: Puff[] = [];
  private smokeCursor = 0;

  private qualityScale = 1.0;
  private readonly dummy = new THREE.Object3D();

  constructor(textures: TextureBundle) {
    const pGeo = new THREE.PlaneGeometry(0.24, 0.24);
    const pMat = new THREE.MeshBasicMaterial({
      map: textures.petalAlpha,
      color: 0xffd2e0,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.petalInst = new THREE.InstancedMesh(pGeo, pMat, this.petalCount);
    this.petalInst.frustumCulled = false;

    for (let i = 0; i < this.petalCount; i++) {
      this.petalData.push({
        x: (Math.random() - 0.5) * 65,
        y: Math.random() * 16 + 0.5,
        z: (Math.random() - 0.5) * 65,
        vx: -0.9 - Math.random() * 0.8,
        vy: -0.55 - Math.random() * 0.55,
        vz: 0.4 + (Math.random() - 0.5) * 1.1,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        scale: 0.7 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
      });
    }
    this.group.add(this.petalInst);

    const bMat = new THREE.MeshBasicMaterial({
      map: textures.petalAlpha,
      color: 0xffe4b8,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.burstInst = new THREE.InstancedMesh(pGeo, bMat, this.burstCount);
    this.burstInst.frustumCulled = false;
    for (let i = 0; i < this.burstCount; i++) {
      this.burstData.push({ x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1 });
    }
    this.group.add(this.burstInst);

    this.rainPos = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainData.push({
        x: (Math.random() - 0.5) * 60,
        y: Math.random() * 28,
        z: (Math.random() - 0.5) * 60,
        speed: 22 + Math.random() * 14,
      });
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    const rMat = new THREE.LineBasicMaterial({
      color: 0xc8daf4,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rGeo, rMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.group.add(this.rainLines);

    for (let i = 0; i < this.smokeCount; i++) {
      const mat = new THREE.SpriteMaterial({
        map: textures.smokeTex,
        color: 0xebe8f0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      this.group.add(sp);
      this.smokeSprites.push(sp);
      this.smokeData.push({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1 });
    }
  }

  public setGraphicsQuality(preset: GraphicsPreset): void {
    this.qualityScale = preset === 'low' ? 0.35 : preset === 'medium' ? 0.68 : preset === 'high' ? 1.0 : 1.0;
  }

  public spawnSmoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, size = 0.75, maxLife = 0.9, color = 0xe9e6ee): void {
    const i = this.smokeCursor++ % this.smokeCount;
    const d = this.smokeData[i];
    d.x = x;
    d.y = y;
    d.z = z;
    d.vx = vx;
    d.vy = vy;
    d.vz = vz;
    d.life = maxLife;
    d.maxLife = maxLife;
    d.size = size;
    const sp = this.smokeSprites[i];
    sp.visible = true;
    (sp.material as THREE.SpriteMaterial).color.setHex(color);
  }

  public triggerShrineBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < this.burstCount; i++) {
      const d = this.burstData[i];
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 5.2;
      d.x = x + (Math.random() - 0.5) * 1.4;
      d.y = y + Math.random() * 1.2;
      d.z = z + (Math.random() - 0.5) * 1.4;
      d.vx = Math.cos(ang) * spd;
      d.vy = 2.4 + Math.random() * 4.5;
      d.vz = Math.sin(ang) * spd;
      d.maxLife = 2.6 + Math.random() * 1.8;
      d.life = d.maxLife;
      d.size = 0.9 + Math.random() * 1.1;
    }
  }

  public update(
    dt: number,
    elapsed: number,
    focusX: number,
    focusY: number,
    focusZ: number,
    weather: WeatherMode,
    carWakeX: number,
    carWakeY: number,
    carWakeZ: number,
    carSpeed: number
  ): void {
    const isRain = weather === 'light_rain' || weather === 'heavy_rain';
    const isHeavy = weather === 'heavy_rain';
    const basePetals =
      weather === 'sakura' ? this.petalCount : isHeavy ? 20 : weather === 'light_rain' ? 50 : weather === 'fog' ? 60 : 120;
    const activePetals = Math.round(basePetals * this.qualityScale);
    const windBoost = weather === 'sakura' ? 2.1 : isHeavy ? 2.5 : 1.0;

    for (let i = 0; i < this.petalCount; i++) {
      if (i >= activePetals) {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.petalInst.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const p = this.petalData[i];
      p.x += (p.vx * windBoost + Math.sin(elapsed * 1.2 + p.phase) * 0.75) * dt;
      p.y += (p.vy + Math.sin(elapsed * 2.1 + p.phase) * 0.25) * dt;
      p.z += (p.vz * windBoost + Math.cos(elapsed * 1.1 + p.phase) * 0.55) * dt;

      if (carSpeed > 4) {
        const dx = p.x - carWakeX;
        const dy = p.y - carWakeY;
        const dz = p.z - carWakeZ;
        const dist2 = dx * dx + dy * dy + dz * dz;
        if (dist2 < 26) {
          const push = (1 - dist2 / 26) * Math.min(carSpeed * 0.35, 8.5) * dt;
          p.y += push * 1.2;
          p.x += (dx >= 0 ? 1 : -1) * push * 0.65;
          p.z += (dz >= 0 ? 1 : -1) * push * 0.65;
        }
      }

      const half = 32;
      if (p.x < focusX - half) p.x += half * 2;
      else if (p.x > focusX + half) p.x -= half * 2;
      if (p.z < focusZ - half) p.z += half * 2;
      else if (p.z > focusZ + half) p.z -= half * 2;
      if (p.y < focusY - 1.5 || p.y > focusY + 20) {
        p.y = focusY + 12 + Math.random() * 6;
        p.x = focusX + (Math.random() - 0.5) * half * 2;
        p.z = focusZ + (Math.random() - 0.5) * half * 2;
      }

      p.rx += 1.8 * dt;
      p.ry += 1.2 * dt;
      p.rz += 0.9 * dt;

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rx, p.ry, p.rz);
      this.dummy.scale.setScalar(p.scale);
      this.dummy.updateMatrix();
      this.petalInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.petalInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.burstCount; i++) {
      const b = this.burstData[i];
      if (b.life <= 0) {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.burstInst.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      b.life -= dt;
      b.vy -= 1.65 * dt;
      b.vx *= 0.985;
      b.vz *= 0.985;
      b.x += (b.vx + Math.sin(elapsed * 3.5 + i) * 0.8) * dt;
      b.y += b.vy * dt;
      b.z += (b.vz + Math.cos(elapsed * 3.1 + i) * 0.8) * dt;
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(elapsed * 3 + i, elapsed * 2.1 + i * 0.5, i);
      this.dummy.scale.setScalar(b.size * Math.min(1, b.life));
      this.dummy.updateMatrix();
      this.burstInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.burstInst.instanceMatrix.needsUpdate = true;

    // Rain streaks (scaled by Light vs Heavy + graphics preset)
    this.rainLines.visible = isRain;
    if (isRain) {
      const activeRain = Math.round((isHeavy ? this.rainCount : 580) * this.qualityScale);
      const streakLen = isHeavy ? 1.85 : 1.15;
      const windX = isHeavy ? -0.34 : -0.14;
      (this.rainLines.material as THREE.LineBasicMaterial).opacity = isHeavy ? 0.52 : 0.3;
      const pos = this.rainPos;
      for (let i = 0; i < this.rainCount; i++) {
        const j = i * 6;
        if (i >= activeRain) {
          pos[j] = pos[j + 1] = pos[j + 2] = pos[j + 3] = pos[j + 4] = pos[j + 5] = -999;
          continue;
        }
        const r = this.rainData[i];
        r.y -= r.speed * (isHeavy ? 1.25 : 0.95) * dt;
        r.x += windX * 14 * dt;
        if (r.y < focusY - 2) {
          r.y = focusY + 22 + Math.random() * 6;
          r.x = focusX + (Math.random() - 0.5) * 58;
          r.z = focusZ + (Math.random() - 0.5) * 58;
        }
        pos[j] = r.x;
        pos[j + 1] = r.y;
        pos[j + 2] = r.z;
        pos[j + 3] = r.x + windX * streakLen;
        pos[j + 4] = r.y - streakLen;
        pos[j + 5] = r.z;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    for (let i = 0; i < this.smokeCount; i++) {
      const s = this.smokeData[i];
      const sp = this.smokeSprites[i];
      if (s.life <= 0) {
        sp.visible = false;
        continue;
      }
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.vx *= 0.94;
      s.vz *= 0.94;
      const t = 1 - s.life / s.maxLife;
      sp.position.set(s.x, s.y, s.z);
      const curSize = s.size * (0.6 + t * 1.9);
      sp.scale.set(curSize, curSize, 1);
      (sp.material as THREE.SpriteMaterial).opacity = (1 - t) * 0.42;
    }
  }
}
