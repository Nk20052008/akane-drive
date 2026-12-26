import * as THREE from 'three';
import type { TextureBundle } from './textures';
import {
  BENCHES,
  BRIDGE_CENTER,
  BRIDGE_HALF_LEN,
  BUILDINGS,
  RICE_PADDIES,
  ROAD_HALF_WIDTH,
  ROAD_SAMPLE_COUNT,
  SHRINE_BELL_POS,
  SHRINE_CENTER,
  SHRINE_STAIRS_END,
  SHRINE_STAIRS_START,
  STREAM_WIDTH,
  VENDING_MACHINES,
  WATER_LEVEL,
  POND_CENTER,
  colliderCircles,
  getDistanceToStream,
  getHeightAt,
  getNearestRoad,
  getPondFactor,
  initBaseColliders,
  isClearOfRoad,
  mulberry32,
  roadSamples,
  smoothstep,
  streamCurve,
} from './worldData';

export interface WorldObjects {
  root: THREE.Group;
  asphaltMat: THREE.MeshStandardMaterial;
  waterMats: THREE.MeshStandardMaterial[];
  lanternMeshes: THREE.Mesh[];
  lanternLights: THREE.PointLight[];
  windowGlowMats: THREE.MeshStandardMaterial[];
  streetLampMats: THREE.MeshBasicMaterial[];
  streetLampLights: THREE.PointLight[];
  norenMeshes: THREE.Mesh[];
  shrineBellGroup: THREE.Group;
  vendingLightMap: Map<string, { light: THREE.PointLight; screenMat: THREE.MeshStandardMaterial }>;
  stampRings: Map<string, THREE.Mesh>;
  signalLightMeshes: { red: THREE.MeshBasicMaterial; yellow: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial }[];
  update: (elapsed: number, lampFactor: number, wetness: number) => void;
}

export function buildWorld(textures: TextureBundle): WorldObjects {
  const root = new THREE.Group();
  const rng = mulberry32(20260401);

  initBaseColliders();

  const lanternMeshes: THREE.Mesh[] = [];
  const lanternLights: THREE.PointLight[] = [];
  const windowGlowMats: THREE.MeshStandardMaterial[] = [];
  const streetLampMats: THREE.MeshBasicMaterial[] = [];
  const streetLampLights: THREE.PointLight[] = [];
  const waterMats: THREE.MeshStandardMaterial[] = [];
  const norenMeshes: THREE.Mesh[] = [];
  const vendingLightMap = new Map<string, { light: THREE.PointLight; screenMat: THREE.MeshStandardMaterial }>();
  const stampRings = new Map<string, THREE.Mesh>();
  const signalLightMeshes: { red: THREE.MeshBasicMaterial; yellow: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial }[] = [];

  // Helper: check building clearance before spawning trees/poles
  const isClearOfBuildings = (x: number, z: number, pad: number): boolean => {
    for (const b of BUILDINGS) {
      const dx = x - b.x;
      const dz = z - b.z;
      const r = Math.hypot(b.w, b.d) * 0.5 + pad;
      if (dx * dx + dz * dz < r * r) return false;
    }
    // Clear Konbini parking pad
    if (x > 98 && x < 126 && z > -8 && z < 30) return false;
    // Clear Overlook turnout
    if (Math.hypot(x - 8, z - 158) < 16) return false;
    // Clear Shrine plateau & stair corridor
    if (Math.hypot(x - SHRINE_CENTER.x, z - SHRINE_CENTER.z) < 20) return false;
    if (x > -86 && x < -64 && z > -156 && z < -114) return false;
    // Clear rice paddies
    for (const p of RICE_PADDIES) {
      if (Math.abs(x - p.x) < p.w * 0.5 + pad && Math.abs(z - p.z) < p.d * 0.5 + pad) return false;
    }
    return true;
  };

  // Shared materials
  const cedarMat = new THREE.MeshStandardMaterial({
    map: textures.cedarMap,
    roughness: 0.85,
    metalness: 0.04,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x38251a,
    roughness: 0.86,
  });
  const shikkuiMat = new THREE.MeshStandardMaterial({
    map: textures.shikkuiMap,
    roughness: 0.9,
  });
  const kawaraMat = new THREE.MeshStandardMaterial({
    map: textures.kawaraMap,
    bumpMap: textures.kawaraBump,
    bumpScale: 0.14,
    roughness: 0.72,
    metalness: 0.08,
  });
  const vermilionMat = new THREE.MeshStandardMaterial({
    color: 0xc22f20,
    roughness: 0.48,
    metalness: 0.08,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneMap,
    roughness: 0.9,
  });
  const stoneSolidMat = new THREE.MeshStandardMaterial({
    color: 0x8a8780,
    roughness: 0.88,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x5c636c,
    roughness: 0.42,
    metalness: 0.7,
  });
  const guardrailMat = new THREE.MeshStandardMaterial({
    color: 0xe8e6e0,
    roughness: 0.45,
    metalness: 0.25,
  });

  // -------------------------------------------------------------------------
  // 1. Sculpted Terrain + Outer Mountains + Mt. Fuji
  // -------------------------------------------------------------------------
  const terrainSize = 1040;
  const terrainSegs = 176;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);

  const cGrass = new THREE.Color(0x526e3c);
  const cWarmGrass = new THREE.Color(0x697c3e);
  const cForest = new THREE.Color(0x364f30);
  const cRock = new THREE.Color(0x58545c);
  const cMtn = new THREE.Color(0x464a5d);
  const cSnow = new THREE.Color(0xf0f2f8);
  const cSand = new THREE.Color(0x7c7464);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getHeightAt(x, z);
    posAttr.setY(i, y);

    const rDist = Math.hypot(x, z);
    const fujiDist = Math.hypot(x - 10, z + 380);
    const streamDist = getDistanceToStream(x, z);
    const pondF = getPondFactor(x, z);

    cTmp.copy(cGrass);
    const warmBlend = smoothstep(-40, 140, x) * 0.35 + (Math.sin(x * 0.03) * Math.cos(z * 0.03) * 0.5 + 0.5) * 0.25;
    cTmp.lerp(cWarmGrass, warmBlend);

    // Darker forest slopes
    const slopeForest = smoothstep(5.5, 22, y);
    cTmp.lerp(cForest, slopeForest * 0.85);

    // Distant mountain rock & cool atmospheric hue
    const mtnBlend = smoothstep(18, 65, y) * smoothstep(155, 260, rDist);
    cTmp.lerp(cMtn, mtnBlend);

    // Stream/pond pebble bank
    if (streamDist < STREAM_WIDTH + 3.5 || pondF > 0.2) {
      const sb = Math.max(1 - smoothstep(STREAM_WIDTH * 0.7, STREAM_WIDTH + 3.5, streamDist), pondF);
      cTmp.lerp(cSand, sb * 0.8);
    }

    // Mt. Fuji iconic rocky dark cone + scalloped snow cap
    if (fujiDist < 215 && y > 22) {
      const fRock = smoothstep(24, 65, y);
      cTmp.lerp(cRock, fRock * 0.85);
      const snowLine = 92 + Math.sin(Math.atan2(z + 380, x - 10) * 10.0) * 11.0;
      const snowB = smoothstep(snowLine - 8, snowLine + 14, y);
      cTmp.lerp(cSnow, snowB);
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.grassMap,
    roughness: 0.94,
    metalness: 0.0,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // -------------------------------------------------------------------------
  // 2. Continuous Road Ribbon + Shoulders + Curbs + Pads
  // -------------------------------------------------------------------------
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltMap,
    roughnessMap: textures.asphaltRough,
    roughness: 0.78,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xa6a39a,
    roughness: 0.86,
  });

  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  const curbVerts: number[] = [];
  const curbIndices: number[] = [];

  const halfW = ROAD_HALF_WIDTH;
  const curbW = 0.95;

  for (let i = 0; i <= ROAD_SAMPLE_COUNT; i++) {
    const s = roadSamples[i % ROAD_SAMPLE_COUNT];
    const vCoord = (i / ROAD_SAMPLE_COUNT) * 62;
    const bridgeDX = Math.abs(s.x - BRIDGE_CENTER.x);
    let archLift = 0;
    if (s.z < -90 && bridgeDX < BRIDGE_HALF_LEN) {
      archLift = Math.cos((bridgeDX / BRIDGE_HALF_LEN) * Math.PI * 0.5) * 0.95;
    }

    const by = s.y + archLift + 0.06;
    const sinB = Math.sin(s.bank);
    const cosB = Math.cos(s.bank);

    // Left / Right asphalt edges
    const lx = s.x - s.nx * halfW * cosB;
    const lz = s.z - s.nz * halfW * cosB;
    const ly = by - halfW * sinB;

    const rx = s.x + s.nx * halfW * cosB;
    const rz = s.z + s.nz * halfW * cosB;
    const ry = by + halfW * sinB;

    roadVerts.push(lx, ly, lz, rx, ry, rz);
    roadUvs.push(0, vCoord, 1, vCoord);

    // Curbs/sidewalk shoulders on both sides
    const lox = s.x - s.nx * (halfW + curbW) * cosB;
    const loz = s.z - s.nz * (halfW + curbW) * cosB;
    const loy = ly + 0.1;

    const rox = s.x + s.nx * (halfW + curbW) * cosB;
    const roz = s.z + s.nz * (halfW + curbW) * cosB;
    const roy = ry + 0.1;

    curbVerts.push(
      lox, loy, loz,
      lx, ly + 0.09, lz,
      rx, ry + 0.09, rz,
      rox, roy, roz
    );

    if (i < ROAD_SAMPLE_COUNT) {
      const a = i * 2;
      roadIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);

      const c = i * 4;
      // Left curb
      curbIndices.push(c, c + 1, c + 4, c + 1, c + 5, c + 4);
      // Right curb
      curbIndices.push(c + 2, c + 3, c + 6, c + 3, c + 7, c + 6);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  const curbGeo = new THREE.BufferGeometry();
  curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbVerts, 3));
  curbGeo.setIndex(curbIndices);
  curbGeo.computeVertexNormals();
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  root.add(curbMesh);

  // Town Main Street Crosswalk Stripes + Real Animated Japanese Traffic Signals
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xe8e5dc });
  for (const cz of [2, -26]) {
    const nr = getNearestRoad(96, cz);
    for (let k = -4; k <= 4; k++) {
      const st = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 3.1), stripeMat);
      st.rotation.x = -Math.PI / 2;
      st.position.set(nr.sample.x + k * 1.05, nr.sample.y + 0.085, nr.sample.z);
      root.add(st);
    }
  }
  // Overhead horizontal Japanese traffic signal at z = 2
  const sigNr = getNearestRoad(96, 2);
  const sigPoleX = sigNr.sample.x + 6.4;
  const sigPoleZ = sigNr.sample.z;
  const sigY = getHeightAt(sigPoleX, sigPoleZ);
  const sigPole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 6.2, 8), metalMat);
  sigPole.position.set(sigPoleX, sigY + 3.1, sigPoleZ);
  const sigArm = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, 0.16), metalMat);
  sigArm.position.set(sigPoleX - 3.6, sigY + 5.75, sigPoleZ);
  const sigHousing = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.56, 0.36),
    new THREE.MeshStandardMaterial({ color: 0x262a30, roughness: 0.5, metalness: 0.4 })
  );
  sigHousing.position.set(sigPoleX - 5.2, sigY + 5.75, sigPoleZ);
  const sigGreen = new THREE.MeshBasicMaterial({ color: 0x22ee99 });
  const sigYellow = new THREE.MeshBasicMaterial({ color: 0x30230a });
  const sigRed = new THREE.MeshBasicMaterial({ color: 0x2f0c0a });
  signalLightMeshes.push({ red: sigRed, yellow: sigYellow, green: sigGreen });
  const lensGeo = new THREE.CircleGeometry(0.17, 14);
  for (const faceZ of [0.19, -0.19]) {
    const rot = faceZ > 0 ? 0 : Math.PI;
    const gL = new THREE.Mesh(lensGeo, sigGreen);
    gL.position.set(sigPoleX - 5.72, sigY + 5.75, sigPoleZ + faceZ);
    gL.rotation.y = rot;
    const yL = new THREE.Mesh(lensGeo, sigYellow);
    yL.position.set(sigPoleX - 5.2, sigY + 5.75, sigPoleZ + faceZ);
    yL.rotation.y = rot;
    const rL = new THREE.Mesh(lensGeo, sigRed);
    rL.position.set(sigPoleX - 4.68, sigY + 5.75, sigPoleZ + faceZ);
    rL.rotation.y = rot;
    root.add(gL, yL, rL);
  }
  root.add(sigPole, sigArm, sigHousing);

  // Touge Road Reflectors (amber & red night cat's eyes along mountain curve shoulders)
  const reflGeo = new THREE.BoxGeometry(0.14, 0.08, 0.24);
  const reflMat = new THREE.MeshBasicMaterial({ color: 0xffaa2b });
  const reflMatrices: THREE.Matrix4[] = [];
  const tmpRefl = new THREE.Object3D();
  for (let i = 0; i < ROAD_SAMPLE_COUNT; i += 3) {
    const s = roadSamples[i];
    if (s.z < 48 && s.x > 65) continue;
    for (const side of [-1, 1]) {
      const rx = s.x + s.nx * (ROAD_HALF_WIDTH + 0.12) * side;
      const rz = s.z + s.nz * (ROAD_HALF_WIDTH + 0.12) * side;
      tmpRefl.position.set(rx, s.y + 0.1, rz);
      tmpRefl.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
      tmpRefl.updateMatrix();
      reflMatrices.push(tmpRefl.matrix.clone());
    }
  }
  if (reflMatrices.length > 0) {
    const reflInst = new THREE.InstancedMesh(reflGeo, reflMat, reflMatrices.length);
    reflMatrices.forEach((m, idx) => reflInst.setMatrixAt(idx, m));
    reflInst.instanceMatrix.needsUpdate = true;
    root.add(reflInst);
  }

  // Rural wooden fences flanking village paddies & lakeside wooden viewing pier
  const fencePostGeo = new THREE.BoxGeometry(0.14, 0.92, 0.14);
  const fenceRailGeo = new THREE.BoxGeometry(2.6, 0.09, 0.07);
  for (let fz = -24; fz <= 36; fz += 2.6) {
    const fx = -96.5;
    const fy = getHeightAt(fx, fz);
    const p = new THREE.Mesh(fencePostGeo, cedarMat);
    p.position.set(fx, fy + 0.45, fz);
    const r = new THREE.Mesh(fenceRailGeo, cedarMat);
    r.rotation.y = Math.PI / 2;
    r.position.set(fx, fy + 0.72, fz + 1.3);
    root.add(p, r);
  }
  // Small lakeside timber pier overlooking Mt. Fuji
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 6.8), cedarMat);
  pierDeck.position.set(POND_CENTER.x, WATER_LEVEL + 0.48, POND_CENTER.z + POND_CENTER.rz - 2.2);
  pierDeck.castShadow = true;
  pierDeck.receiveShadow = true;
  root.add(pierDeck);
  for (const px of [-1.45, 1.45]) {
    for (const pz of [-2.4, 0, 2.4]) {
      const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.8, 8), darkWoodMat);
      pile.position.set(POND_CENTER.x + px, WATER_LEVEL - 0.12, POND_CENTER.z + POND_CENTER.rz - 2.2 + pz);
      root.add(pile);
    }
  }

  // Konbini Parking Apron + Painted Bay Lines
  const parkingMat = new THREE.MeshStandardMaterial({
    color: 0x3b3e45,
    roughness: 0.8,
  });
  const konbParking = new THREE.Mesh(new THREE.PlaneGeometry(16, 26), parkingMat);
  konbParking.rotation.x = -Math.PI / 2;
  konbParking.position.set(108.5, 0.56, 10.0);
  konbParking.receiveShadow = true;
  root.add(konbParking);
  for (let i = 0; i < 4; i++) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 0.14), stripeMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(109.5, 0.58, 2.5 + i * 5.0);
    root.add(line);
  }

  // Overlook Turnout Pad
  const overlookPad = new THREE.Mesh(new THREE.PlaneGeometry(24, 15), parkingMat);
  overlookPad.rotation.x = -Math.PI / 2;
  overlookPad.position.set(8, 9.26, 156);
  overlookPad.receiveShadow = true;
  root.add(overlookPad);

  // -------------------------------------------------------------------------
  // 3. Stream, Valley Pond, Terraced Rice Paddies & Animated Water
  // -------------------------------------------------------------------------
  const makeWaterMat = (colorHex: number, opacity = 0.84) => {
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      normalMap: textures.waterNormal.clone(),
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.12,
      metalness: 0.28,
      transparent: true,
      opacity,
    });
    mat.normalMap!.needsUpdate = true;
    waterMats.push(mat);
    return mat;
  };

  // Stream ribbon
  const sPts = streamCurve.getSpacedPoints(100);
  const sVerts: number[] = [];
  const sUvs: number[] = [];
  const sIdx: number[] = [];
  for (let i = 0; i < sPts.length; i++) {
    const p = sPts[i];
    const next = sPts[Math.min(i + 1, sPts.length - 1)];
    const prev = sPts[Math.max(i - 1, 0)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l;
    const nz = dx / l;
    const w = STREAM_WIDTH * 0.62;
    sVerts.push(p.x - nx * w, WATER_LEVEL, p.z - nz * w, p.x + nx * w, WATER_LEVEL, p.z + nz * w);
    sUvs.push(0, i * 0.35, 1, i * 0.35);
    if (i < sPts.length - 1) {
      const a = i * 2;
      sIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const streamGeo = new THREE.BufferGeometry();
  streamGeo.setAttribute('position', new THREE.Float32BufferAttribute(sVerts, 3));
  streamGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUvs, 2));
  streamGeo.setIndex(sIdx);
  streamGeo.computeVertexNormals();
  const streamMesh = new THREE.Mesh(streamGeo, makeWaterMat(0x28566b, 0.86));
  streamMesh.receiveShadow = true;
  root.add(streamMesh);

  // Valley pond
  const pondGeo = new THREE.CircleGeometry(1, 32);
  pondGeo.rotateX(-Math.PI / 2);
  pondGeo.scale(POND_CENTER.rx * 0.96, 1, POND_CENTER.rz * 0.96);
  const pondMesh = new THREE.Mesh(pondGeo, makeWaterMat(0x224c61, 0.88));
  pondMesh.position.set(POND_CENTER.x, WATER_LEVEL + 0.01, POND_CENTER.z);
  root.add(pondMesh);

  // Terraced reflective rice paddies
  const paddyWaterMat = makeWaterMat(0x3b636b, 0.78);
  const bundMat = new THREE.MeshStandardMaterial({ color: 0x5c6b3d, roughness: 0.95 });
  const riceTuftGeo = new THREE.ConeGeometry(0.14, 0.65, 4);
  const riceTuftMat = new THREE.MeshStandardMaterial({ color: 0x6ea03c, roughness: 0.8 });

  let riceCount = 0;
  for (const p of RICE_PADDIES) {
    riceCount += Math.floor((p.w - 3) / 1.8) * Math.floor((p.d - 3) / 1.8);
  }
  const riceInst = new THREE.InstancedMesh(riceTuftGeo, riceTuftMat, riceCount);
  const dummy = new THREE.Object3D();
  let rIdx = 0;

  for (const p of RICE_PADDIES) {
    const pw = new THREE.Mesh(new THREE.PlaneGeometry(p.w - 1.2, p.d - 1.2), paddyWaterMat);
    pw.rotation.x = -Math.PI / 2;
    pw.position.set(p.x, p.y, p.z);
    root.add(pw);

    // Earthen terrace bund walls
    const edgeThick = 0.85;
    const hWall = 0.55;
    const north = new THREE.Mesh(new THREE.BoxGeometry(p.w, hWall, edgeThick), bundMat);
    north.position.set(p.x, p.y - 0.12, p.z - p.d * 0.5);
    const south = north.clone();
    south.position.z = p.z + p.d * 0.5;
    const east = new THREE.Mesh(new THREE.BoxGeometry(edgeThick, hWall, p.d), bundMat);
    east.position.set(p.x + p.w * 0.5, p.y - 0.12, p.z);
    const west = east.clone();
    west.position.x = p.x - p.w * 0.5;
    root.add(north, south, east, west);

    for (let rx = -p.w * 0.5 + 1.8; rx < p.w * 0.5 - 1.8; rx += 1.8) {
      for (let rz = -p.d * 0.5 + 1.8; rz < p.d * 0.5 - 1.8; rz += 1.8) {
        if (rIdx >= riceCount) break;
        dummy.position.set(p.x + rx + (rng() - 0.5) * 0.25, p.y + 0.18, p.z + rz + (rng() - 0.5) * 0.25);
        dummy.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI, (rng() - 0.5) * 0.12);
        const sc = 0.78 + rng() * 0.4;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        riceInst.setMatrixAt(rIdx++, dummy.matrix);
      }
    }
  }
  riceInst.instanceMatrix.needsUpdate = true;
  root.add(riceInst);

  // -------------------------------------------------------------------------
  // 4. Arched Wooden Bridge (太鼓橋) over the Stream
  // -------------------------------------------------------------------------
  const bridgeGroup = new THREE.Group();
  const bBaseY = getNearestRoad(BRIDGE_CENTER.x, BRIDGE_CENTER.z).sample.y;
  bridgeGroup.position.set(BRIDGE_CENTER.x, bBaseY, BRIDGE_CENTER.z);
  const railZ = ROAD_HALF_WIDTH + 0.55;
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a84e, metalness: 0.85, roughness: 0.28 });

  for (const side of [-1, 1]) {
    // Curved vermilion rail beam
    const railPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 18; i++) {
      const u = i / 18;
      const lx = (u - 0.5) * BRIDGE_HALF_LEN * 2;
      const arch = Math.cos((lx / BRIDGE_HALF_LEN) * Math.PI * 0.5) * 0.95;
      railPts.push(new THREE.Vector3(lx, arch + 1.15, side * railZ));
    }
    const rCurve = new THREE.CatmullRomCurve3(railPts);
    const topRail = new THREE.Mesh(new THREE.TubeGeometry(rCurve, 24, 0.14, 8, false), vermilionMat);
    topRail.castShadow = true;
    bridgeGroup.add(topRail);

    const midPts = railPts.map((pt) => new THREE.Vector3(pt.x, pt.y - 0.48, pt.z));
    const midRail = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts), 24, 0.08, 6, false),
      vermilionMat
    );
    bridgeGroup.add(midRail);

    // Bridge posts with bronze giboshi finials
    for (let i = 0; i <= 6; i++) {
      const lx = -BRIDGE_HALF_LEN + (i / 6) * BRIDGE_HALF_LEN * 2;
      const arch = Math.cos((lx / BRIDGE_HALF_LEN) * Math.PI * 0.5) * 0.95;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.38, 0.28), vermilionMat);
      post.position.set(lx, arch + 0.65, side * railZ);
      post.castShadow = true;
      bridgeGroup.add(post);

      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), brassMat);
      cap.scale.set(1, 1.25, 1);
      cap.position.set(lx, arch + 1.42, side * railZ);
      bridgeGroup.add(cap);
    }

    // Timber arch beam underneath deck
    const underPts = railPts.map((pt) => new THREE.Vector3(pt.x, pt.y - 1.38, side * (railZ - 0.2)));
    const underBeam = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(underPts), 24, 0.34, 8, false),
      darkWoodMat
    );
    bridgeGroup.add(underBeam);
  }
  root.add(bridgeGroup);

  // -------------------------------------------------------------------------
  // 5. Buildings: Konbini, Ramen, Izakaya, Minka, Shops, Bus Stop, Shrine
  // -------------------------------------------------------------------------
  const makeGlowWindowMat = (color: number, intensity: number) => {
    const m = new THREE.MeshStandardMaterial({
      color,
      map: textures.shojiMap,
      emissive: color,
      emissiveMap: textures.shojiMap,
      emissiveIntensity: intensity,
      roughness: 0.4,
    });
    windowGlowMats.push(m);
    return m;
  };

  const addLantern = (parent: THREE.Object3D, x: number, y: number, z: number, colorHex = 0xff4c2b, addLight = false) => {
    const lGeo = new THREE.SphereGeometry(0.26, 10, 8);
    lGeo.scale(0.82, 1.22, 0.82);
    const lMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 1.5,
      roughness: 0.5,
    });
    const m = new THREE.Mesh(lGeo, lMat);
    m.position.set(x, y, z);
    parent.add(m);
    lanternMeshes.push(m);

    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.08, 8), darkWoodMat);
    capTop.position.set(x, y + 0.31, z);
    const capBot = capTop.clone();
    capBot.position.y = y - 0.31;
    parent.add(capTop, capBot);

    if (addLight) {
      const pl = new THREE.PointLight(colorHex, 3.6, 13, 1.8);
      pl.position.set(x, y - 0.15, z);
      parent.add(pl);
      lanternLights.push(pl);
    }
  };

  const buildPitchedRoof = (w: number, d: number, h: number, overhang = 0.85): THREE.Mesh => {
    const shape = new THREE.Shape();
    shape.moveTo(-(w * 0.5 + overhang), 0);
    shape.lineTo(0, h);
    shape.lineTo(w * 0.5 + overhang, 0);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: d + overhang * 2,
      bevelEnabled: false,
    });
    geo.translate(0, 0, -(d * 0.5 + overhang));
    geo.rotateY(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, kawaraMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  for (const b of BUILDINGS) {
    const g = new THREE.Group();
    const by = getHeightAt(b.x, b.z);
    g.position.set(b.x, by, b.z);
    g.rotation.y = b.angle;

    if (b.kind === 'konbini') {
      // Modern glowing Japanese convenience store
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, 4.4, b.d),
        new THREE.MeshStandardMaterial({ color: 0xeae7df, roughness: 0.7 })
      );
      body.position.y = 2.2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      // Glowing fascia sign wrapping front
      const fasciaMat = new THREE.MeshStandardMaterial({
        map: textures.konbiniSign,
        emissiveMap: textures.konbiniSign,
        emissive: 0xffffff,
        emissiveIntensity: 0.85,
        roughness: 0.3,
      });
      windowGlowMats.push(fasciaMat);
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.5, 1.15, 0.4), fasciaMat);
      fascia.position.set(0, 3.85, b.d * 0.5 + 0.15);
      g.add(fascia);

      // Bright interior storefront windows
      const storeWinMat = new THREE.MeshStandardMaterial({
        color: 0xf4fbff,
        emissive: 0xfff3d8,
        emissiveIntensity: 1.05,
        roughness: 0.15,
      });
      windowGlowMats.push(storeWinMat);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(b.w - 1.6, 2.35), storeWinMat);
      win.position.set(0, 1.48, b.d * 0.5 + 0.04);
      g.add(win);

      // Awning canopy + soft interior light spill onto parking bays
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.6, 0.22, 1.6), metalMat);
      canopy.position.set(0, 3.15, b.d * 0.5 + 0.75);
      g.add(canopy);

      const konbLight = new THREE.PointLight(0xfff1d6, 9.5, 28, 1.5);
      konbLight.position.set(0, 3.0, b.d * 0.5 + 2.6);
      g.add(konbLight);
      lanternLights.push(konbLight);
    } else if (b.kind === 'ramen' || b.kind === 'izakaya' || b.kind === 'shop') {
      const h = b.kind === 'shop' ? 6.4 : 5.6;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, h, b.d),
        b.kind === 'izakaya' ? cedarMat : shikkuiMat
      );
      body.position.y = h * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      const roof = buildPitchedRoof(b.d, b.w, 1.9, 0.6);
      roof.position.y = h;
      g.add(roof);

      // Ground-floor awning
      const awning = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.2, 0.18, 1.35), kawaraMat);
      awning.position.set(0, 2.85, b.d * 0.5 + 0.6);
      awning.rotation.x = 0.22;
      g.add(awning);

      // Glowing shoji/window panels
      const winMat = makeGlowWindowMat(0xffbe73, 0.95);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(b.w - 2.0, 1.9), winMat);
      win.position.set(0, 1.35, b.d * 0.5 + 0.04);
      g.add(win);

      // Second floor window
      const win2 = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.35), winMat);
      win2.position.set(0, 4.2, b.d * 0.5 + 0.04);
      g.add(win2);

      // Illuminated Japanese signboard
      const signTex =
        b.kind === 'ramen'
          ? textures.ramenSign
          : b.kind === 'izakaya'
          ? textures.izakayaSign
          : textures.shopSign;
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.78,
      });
      windowGlowMats.push(signMat);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.0, 0.22), signMat);
      sign.position.set(0, 3.25, b.d * 0.5 + 0.92);
      g.add(sign);

      // Noren curtains + hanging chōchin lanterns
      if (b.kind === 'ramen' || b.kind === 'izakaya') {
        const nMat = new THREE.MeshStandardMaterial({
          map: b.kind === 'ramen' ? textures.norenRed : textures.norenIndigo,
          transparent: true,
          alphaTest: 0.1,
          side: THREE.DoubleSide,
          roughness: 0.9,
        });
        const noren = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.05), nMat);
        noren.position.set(0, 2.28, b.d * 0.5 + 1.08);
        g.add(noren);
        norenMeshes.push(noren);

        addLantern(g, -2.5, 2.2, b.d * 0.5 + 1.15, 0xff492c, true);
        addLantern(g, 2.5, 2.2, b.d * 0.5 + 1.15, 0xff7038, false);
      }
    } else if (b.kind === 'minka') {
      // Traditional rural timber house with overhanging kawara roof
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.6, 0.65, b.d + 0.6), stoneSolidMat);
      plinth.position.y = 0.25;
      plinth.receiveShadow = true;
      g.add(plinth);

      const lower = new THREE.Mesh(new THREE.BoxGeometry(b.w, 2.2, b.d), cedarMat);
      lower.position.y = 1.6;
      lower.castShadow = true;
      lower.receiveShadow = true;
      g.add(lower);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(b.w - 0.15, 1.8, b.d - 0.15), shikkuiMat);
      upper.position.y = 3.5;
      upper.castShadow = true;
      g.add(upper);

      const roof = buildPitchedRoof(b.d, b.w, 2.8, 1.25);
      roof.position.y = 4.3;
      g.add(roof);

      const shoji = makeGlowWindowMat(0xffc97d, 0.92);
      for (const side of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.65), shoji);
        w.position.set(0, 1.65, side * (b.d * 0.5 + 0.04));
        if (side < 0) w.rotation.y = Math.PI;
        g.add(w);
      }
      // Cozy porch lantern
      addLantern(g, b.w * 0.3, 2.35, b.d * 0.5 + 0.72, 0xffae52, true);
    } else if (b.kind === 'shrine_hall') {
      // Main Shinto Hall (Haiden)
      const base = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.8, 1.1, b.d + 2.2), stoneMat);
      base.position.y = 0.55;
      base.receiveShadow = true;
      g.add(base);

      const hall = new THREE.Mesh(new THREE.BoxGeometry(b.w, 4.2, b.d), vermilionMat);
      hall.position.y = 3.1;
      hall.castShadow = true;
      hall.receiveShadow = true;
      g.add(hall);

      // Front cedar doors + warm shrine interior glow
      const glow = makeGlowWindowMat(0xffcb78, 1.15);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.7), glow);
      door.position.set(0, 2.55, b.d * 0.5 + 0.05);
      g.add(door);

      const roof = buildPitchedRoof(b.d, b.w, 3.2, 1.55);
      roof.position.y = 5.1;
      g.add(roof);

      // Gold ridge finials (chigi / katsuogi accents)
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(b.w + 3.2, 0.32, 0.38), brassMat);
      ridge.position.y = 8.32;
      g.add(ridge);

      // Offering box (saisen-bako)
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 1.1), cedarMat);
      box.position.set(0, 1.55, b.d * 0.5 + 1.25);
      g.add(box);

      // Braided shimenawa rope above entrance
      const rope = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 4.6, 10),
        new THREE.MeshStandardMaterial({ color: 0xc9ab6d, roughness: 0.92 })
      );
      rope.rotation.z = Math.PI / 2;
      rope.position.set(0, 4.15, b.d * 0.5 + 0.55);
      g.add(rope);
    } else if (b.kind === 'bus_stop') {
      // Classic Japanese bus stop shelter
      const back = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, 2.55, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x3b4958, roughness: 0.5, metalness: 0.5 })
      );
      back.position.set(0, 1.28, -0.75);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.4, 0.14, 1.9), metalMat);
      roof.position.set(0, 2.6, 0);
      roof.castShadow = true;
      const bench = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 0.5), cedarMat);
      bench.position.set(0, 0.52, -0.35);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), metalMat);
      pole.position.set(b.w * 0.5 + 0.45, 1.3, 0.4);
      const sign = new THREE.Mesh(
        new THREE.CircleGeometry(0.36, 18),
        new THREE.MeshStandardMaterial({ map: textures.busStopSign, side: THREE.DoubleSide })
      );
      sign.position.set(b.w * 0.5 + 0.45, 2.4, 0.4);
      sign.rotation.y = Math.PI / 2;
      g.add(back, roof, bench, pole, sign);
    }

    root.add(g);
  }

  // -------------------------------------------------------------------------
  // 6. Hillside Shinto Shrine Staircase, Torii Gates, Tōrō Lanterns & Suzu Bell
  // -------------------------------------------------------------------------
  const stairSteps = 28;
  const sdx = SHRINE_STAIRS_END.x - SHRINE_STAIRS_START.x;
  const sdz = SHRINE_STAIRS_END.z - SHRINE_STAIRS_START.z;
  const stairAngle = Math.atan2(sdx, sdz);
  for (let i = 0; i <= stairSteps; i++) {
    const t = i / stairSteps;
    const sx = THREE.MathUtils.lerp(SHRINE_STAIRS_START.x, SHRINE_STAIRS_END.x, t);
    const sz = THREE.MathUtils.lerp(SHRINE_STAIRS_START.z, SHRINE_STAIRS_END.z, t);
    const sy = THREE.MathUtils.lerp(SHRINE_STAIRS_START.y, SHRINE_STAIRS_END.y, t);
    const step = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.45, 1.45), stoneMat);
    step.position.set(sx, sy - 0.14, sz);
    step.rotation.y = stairAngle;
    step.receiveShadow = true;
    root.add(step);
  }

  // Shrine stone terrace paving
  const shrinePlaza = new THREE.Mesh(new THREE.CircleGeometry(14, 24), stoneMat);
  shrinePlaza.rotation.x = -Math.PI / 2;
  shrinePlaza.position.set(SHRINE_CENTER.x, SHRINE_CENTER.y + 0.08, SHRINE_CENTER.z);
  shrinePlaza.receiveShadow = true;
  root.add(shrinePlaza);

  const buildTorii = (x: number, y: number, z: number, angle: number, scale = 1.0) => {
    const tg = new THREE.Group();
    tg.position.set(x, y, z);
    tg.rotation.y = angle;
    tg.scale.setScalar(scale);
    const pillarGeo = new THREE.CylinderGeometry(0.24, 0.3, 4.9, 10);
    const pL = new THREE.Mesh(pillarGeo, vermilionMat);
    pL.position.set(-2.1, 2.45, 0);
    pL.castShadow = true;
    const pR = pL.clone();
    pR.position.x = 2.1;

    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.42, 0.56), vermilionMat);
    topBeam.position.y = 4.95;
    topBeam.castShadow = true;
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.2, 0.7), darkWoodMat);
    topCap.position.y = 5.22;
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.28, 0.34), vermilionMat);
    nuki.position.y = 4.05;
    const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.78, 0.14), darkWoodMat);
    tablet.position.y = 4.52;
    tg.add(pL, pR, topBeam, topCap, nuki, tablet);
    root.add(tg);
  };

  // Procession of vermilion Torii gates up the shrine stairs
  for (const t of [0.08, 0.32, 0.56, 0.8, 0.98]) {
    const tx = THREE.MathUtils.lerp(SHRINE_STAIRS_START.x, SHRINE_STAIRS_END.x, t);
    const tz = THREE.MathUtils.lerp(SHRINE_STAIRS_START.z, SHRINE_STAIRS_END.z, t);
    const ty = THREE.MathUtils.lerp(SHRINE_STAIRS_START.y, SHRINE_STAIRS_END.y, t);
    buildTorii(tx, ty, tz, stairAngle, t < 0.15 ? 1.15 : 0.92);
  }

  // Stone Tōrō Lanterns
  const addToro = (x: number, y: number, z: number) => {
    const tg = new THREE.Group();
    tg.position.set(x, y, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.35, 6), stoneSolidMat);
    base.position.y = 0.17;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.1, 6), stoneSolidMat);
    shaft.position.y = 0.9;
    const fireMat = new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      emissive: 0xffa638,
      emissiveIntensity: 1.8,
    });
    const firebox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.46), fireMat);
    firebox.position.y = 1.66;
    lanternMeshes.push(firebox);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.76, 0.48, 6), stoneSolidMat);
    roof.position.y = 2.08;
    tg.add(base, shaft, firebox, roof);
    root.add(tg);
    colliderCircles.push({ x, z, r: 0.65 });
  };

  for (const t of [0.18, 0.44, 0.7]) {
    const lx = THREE.MathUtils.lerp(SHRINE_STAIRS_START.x, SHRINE_STAIRS_END.x, t);
    const lz = THREE.MathUtils.lerp(SHRINE_STAIRS_START.z, SHRINE_STAIRS_END.z, t);
    const ly = THREE.MathUtils.lerp(SHRINE_STAIRS_START.y, SHRINE_STAIRS_END.y, t);
    addToro(lx - 3.3, ly, lz);
    addToro(lx + 3.3, ly, lz);
  }
  addToro(SHRINE_CENTER.x - 5.2, SHRINE_CENTER.y, SHRINE_CENTER.z + 2.5);
  addToro(SHRINE_CENTER.x + 5.2, SHRINE_CENTER.y, SHRINE_CENTER.z + 2.5);

  // Interactive Shrine Suzu Bell
  const shrineBellGroup = new THREE.Group();
  const bellBaseY = getHeightAt(SHRINE_BELL_POS.x, SHRINE_BELL_POS.z);
  shrineBellGroup.position.set(SHRINE_BELL_POS.x, bellBaseY + 3.9, SHRINE_BELL_POS.z);
  const bellSphere = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 14), brassMat);
  bellSphere.position.y = -0.5;
  const bellRope = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.14, 1.9, 10),
    new THREE.MeshStandardMaterial({ color: 0xded4bf, roughness: 0.92 })
  );
  bellRope.position.y = -1.65;
  const bellFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.2, 8), vermilionMat);
  bellFrame.rotation.z = Math.PI / 2;
  shrineBellGroup.add(bellSphere, bellRope, bellFrame);
  root.add(shrineBellGroup);
  const shrinePL = new THREE.PointLight(0xffb860, 5.5, 18, 1.6);
  shrinePL.position.set(SHRINE_BELL_POS.x, bellBaseY + 2.6, SHRINE_BELL_POS.z + 1.0);
  root.add(shrinePL);
  lanternLights.push(shrinePL);

  // -------------------------------------------------------------------------
  // 7. Vending Machines & Scenic Benches
  // -------------------------------------------------------------------------
  const vmTexMap: Record<string, THREE.CanvasTexture> = {
    '#ff5247': textures.vendingRed,
    '#45a5ff': textures.vendingBlue,
    '#46d18a': textures.vendingGreen,
    '#ffbe45': textures.vendingAmber,
  };
  for (const vm of VENDING_MACHINES) {
    const vy = getHeightAt(vm.x, vm.z);
    const vg = new THREE.Group();
    vg.position.set(vm.x, vy, vm.z);
    vg.rotation.y = vm.angle;

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 2.05, 0.85),
      new THREE.MeshStandardMaterial({ color: 0xe9e8e3, roughness: 0.4, metalness: 0.25 })
    );
    body.position.y = 1.025;
    body.castShadow = true;
    vg.add(body);

    // Concrete foundation plinth extending slightly underground so it never floats on curbs
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.55, 0.96), stoneSolidMat);
    plinth.position.y = -0.22;
    vg.add(plinth);

    const screenTex = vmTexMap[vm.color] || textures.vendingRed;
    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissiveMap: screenTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.92,
      roughness: 0.2,
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.96), screenMat);
    screen.position.set(0, 1.025, 0.435);
    vg.add(screen);

    const vLight = new THREE.PointLight(new THREE.Color(vm.color), 3.4, 9.5, 1.8);
    vLight.position.set(0, 1.35, 1.25);
    vg.add(vLight);
    lanternLights.push(vLight);
    vendingLightMap.set(vm.id, { light: vLight, screenMat });

    root.add(vg);
    colliderCircles.push({ x: vm.x, z: vm.z, r: 0.85 });
  }

  for (const b of BENCHES) {
    const by = getHeightAt(b.x, b.z);
    const bg = new THREE.Group();
    bg.position.set(b.x, by, b.z);
    bg.rotation.y = b.angle;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.6), cedarMat);
    seat.position.y = 0.52;
    seat.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.48, 0.1), cedarMat);
    back.position.set(0, 0.88, -0.26);
    back.rotation.x = -0.14;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.55), metalMat);
    legL.position.set(-0.85, 0.26, 0);
    const legR = legL.clone();
    legR.position.x = 0.85;
    bg.add(seat, back, legL, legR);
    root.add(bg);
    colliderCircles.push({ x: b.x, z: b.z, r: 0.85 });
  }

  // -------------------------------------------------------------------------
  // 8. Streetlights, Guardrails, Utility Poles & Overhead Cables, Mirrors
  // -------------------------------------------------------------------------
  const cablePositions: THREE.Vector3[] = [];
  for (let i = 0; i < ROAD_SAMPLE_COUNT; i += 16) {
    const s = roadSamples[i];
    const onBridge = Math.abs(s.x - BRIDGE_CENTER.x) < BRIDGE_HALF_LEN + 2 && s.z < -90;
    if (onBridge) continue;
    const isTown = s.x > 66 && s.z > -62 && s.z < 55;
    const side = isTown ? 1 : i % 32 === 0 ? -1 : 1;
    const px = s.x + s.nx * (ROAD_HALF_WIDTH + 2.2) * side;
    const pz = s.z + s.nz * (ROAD_HALF_WIDTH + 2.2) * side;
    if (!isClearOfBuildings(px, pz, 1.1)) continue;
    const py = getHeightAt(px, pz);

    // Tall Japanese wooden/concrete utility pole with crossarm & street lamp
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 8.2, 8), stoneSolidMat);
    pole.position.set(px, py + 4.1, pz);
    pole.castShadow = true;
    root.add(pole);
    colliderCircles.push({ x: px, z: pz, r: 0.42 });

    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.14), metalMat);
    arm.position.set(px, py + 7.2, pz);
    arm.rotation.y = Math.atan2(s.nx, s.nz);
    root.add(arm);

    // Warm Japanese sodium street lamp reaching toward road
    const lx = px - s.nx * side * 1.45;
    const lz = pz - s.nz * side * 1.45;
    const lampArm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.08), metalMat);
    lampArm.position.set((px + lx) * 0.5, py + 5.7, (pz + lz) * 0.5);
    lampArm.rotation.y = Math.atan2(s.nx, s.nz);
    root.add(lampArm);

    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd28c });
    streetLampMats.push(bulbMat);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.28), bulbMat);
    bulb.position.set(lx, py + 5.62, lz);
    root.add(bulb);

    if (isTown || s.z > 125 || i % 32 === 0) {
      const pl = new THREE.PointLight(0xffcb82, 5.2, 22, 1.55);
      pl.position.set(lx, py + 5.2, lz);
      root.add(pl);
      streetLampLights.push(pl);
    }

    // Track pole tops in town for sagging overhead cables
    if (isTown && side === 1) {
      cablePositions.push(new THREE.Vector3(px, py + 7.1, pz));
    }
  }

  // Sagging overhead cables between town poles
  const cableMat = new THREE.LineBasicMaterial({ color: 0x1a1d24, transparent: true, opacity: 0.72 });
  for (let i = 0; i < cablePositions.length - 1; i++) {
    const a = cablePositions[i];
    const b = cablePositions[i + 1];
    if (a.distanceTo(b) > 48) continue;
    for (const off of [-0.45, 0.45]) {
      const mid = a.clone().lerp(b, 0.5);
      mid.y -= 1.05;
      mid.z += off;
      const curve = new THREE.QuadraticBezierCurve3(
        a.clone().add(new THREE.Vector3(0, 0, off)),
        mid,
        b.clone().add(new THREE.Vector3(0, 0, off))
      );
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(12));
      root.add(new THREE.Line(geo, cableMat));
    }
  }

  // Orange convex street mirrors at key intersections
  const addConvexMirror = (x: number, z: number, yaw: number) => {
    const y = getHeightAt(x, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.0, 8), guardrailMat);
    pole.position.set(x, y + 1.5, z);
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: 0xf26419, roughness: 0.4 })
    );
    rim.rotation.z = Math.PI / 2;
    rim.rotation.y = yaw;
    rim.position.set(x, y + 2.85, z);
    const glass = new THREE.Mesh(
      new THREE.CircleGeometry(0.39, 16),
      new THREE.MeshStandardMaterial({ color: 0xd8e4f0, metalness: 0.96, roughness: 0.08 })
    );
    glass.position.set(x + Math.cos(yaw) * 0.08, y + 2.85, z - Math.sin(yaw) * 0.08);
    glass.rotation.y = Math.PI / 2 + yaw;
    root.add(pole, rim, glass);
  };
  addConvexMirror(89.5, -5.5, 0.4);
  addConvexMirror(103.5, 42.0, -2.5);
  addConvexMirror(-102.0, -86.0, 0.7);

  // Touge white guardrails on outer edge of elevated S-curves & overlook
  const railPostGeo = new THREE.BoxGeometry(0.14, 0.92, 0.14);
  const railMatrices: THREE.Matrix4[] = [];
  const postMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < ROAD_SAMPLE_COUNT; i += 2) {
    const s = roadSamples[i];
    if (s.z < 55) continue;
    // Skip overlook pad opening so player can pull off smoothly
    if (Math.abs(s.x - 8) < 11 && s.z > 136) continue;
    const gx = s.x + s.nx * (ROAD_HALF_WIDTH + 1.05);
    const gz = s.z + s.nz * (ROAD_HALF_WIDTH + 1.05);
    const gy = s.y + 0.05;
    const yaw = Math.atan2(s.tx, s.tz);

    dummy.position.set(gx, gy + 0.46, gz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postMatrices.push(dummy.matrix.clone());

    dummy.position.set(gx, gy + 0.68, gz);
    dummy.scale.set(0.14, 0.34, 4.9);
    dummy.updateMatrix();
    railMatrices.push(dummy.matrix.clone());

    colliderCircles.push({ x: gx, z: gz, r: 0.55, isGuardrail: true });
  }

  // Overlook north scenic guardrail framing Fuji view
  for (let i = -9; i <= 9; i += 2) {
    const gx = 8 + i * 1.15;
    const gz = 163.0;
    const gy = 9.26;
    dummy.position.set(gx, gy + 0.46, gz);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postMatrices.push(dummy.matrix.clone());
    dummy.position.set(gx, gy + 0.68, gz);
    dummy.scale.set(0.14, 0.34, 2.5);
    dummy.updateMatrix();
    railMatrices.push(dummy.matrix.clone());
  }

  if (postMatrices.length > 0) {
    const postInst = new THREE.InstancedMesh(railPostGeo, metalMat, postMatrices.length);
    const railInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), guardrailMat, railMatrices.length);
    postMatrices.forEach((m, idx) => postInst.setMatrixAt(idx, m));
    railMatrices.forEach((m, idx) => railInst.setMatrixAt(idx, m));
    postInst.instanceMatrix.needsUpdate = true;
    railInst.instanceMatrix.needsUpdate = true;
    root.add(postInst, railInst);
  }

  // -------------------------------------------------------------------------
  // 9. Instanced Vegetation: Sakura Trees, Cedar/Pines, Bamboo Grove, Grass
  // -------------------------------------------------------------------------
  interface TreeSpot { x: number; y: number; z: number; scale: number; rot: number; }
  const sakuraSpots: TreeSpot[] = [];
  const pineSpots: TreeSpot[] = [];
  const bambooSpots: TreeSpot[] = [];

  // Hero sakura framing start, Konbini corner, Bridge, Shrine & Overlook (kept clear of initial chase cam)
  const heroSakura: [number, number, number][] = [
    [84.8, 24.5, 1.28],
    [104.2, 26.5, 1.25],
    [86.5, -5.0, 1.18],
    [-34.0, -96.0, 1.35],
    [-8.5, -100.0, 1.22],
    [22.0, 152.5, 1.3],
    [-6.0, 156.0, 1.25],
    [SHRINE_CENTER.x - 10, SHRINE_CENTER.z + 4, 1.35],
    [SHRINE_CENTER.x + 11, SHRINE_CENTER.z + 2, 1.28],
  ];
  for (const [hx, hz, sc] of heroSakura) {
    sakuraSpots.push({ x: hx, y: getHeightAt(hx, hz), z: hz, scale: sc, rot: rng() * Math.PI * 2 });
  }

  // Line Touge S-curves with gorgeous sakura tunnel trees
  for (let i = 0; i < ROAD_SAMPLE_COUNT; i += 9) {
    const s = roadSamples[i];
    if (s.z < 52 && !(s.x < -75 && s.z < -40)) continue;
    for (const side of [-1, 1]) {
      const tx = s.x + s.nx * (ROAD_HALF_WIDTH + 4.8 + rng() * 2.5) * side;
      const tz = s.z + s.nz * (ROAD_HALF_WIDTH + 4.8 + rng() * 2.5) * side;
      if (!isClearOfRoad(tx, tz, 2.2) || !isClearOfBuildings(tx, tz, 3.0)) continue;
      if (getDistanceToStream(tx, tz) < STREAM_WIDTH + 1.5) continue;
      sakuraSpots.push({ x: tx, y: getHeightAt(tx, tz), z: tz, scale: 0.92 + rng() * 0.45, rot: rng() * Math.PI * 2 });
    }
  }

  // Bamboo grove framing NW village approach
  for (let i = 0; i < 150; i++) {
    const bx = -126 + (rng() - 0.5) * 42;
    const bz = -92 + (rng() - 0.5) * 34;
    if (!isClearOfRoad(bx, bz, 2.6) || !isClearOfBuildings(bx, bz, 2.6)) continue;
    if (getDistanceToStream(bx, bz) < STREAM_WIDTH + 1.2) continue;
    bambooSpots.push({ x: bx, y: getHeightAt(bx, bz), z: bz, scale: 0.85 + rng() * 0.55, rot: rng() * Math.PI * 2 });
  }

  // Valley & hillside cedar/pines + occasional wild sakura
  for (let i = 0; i < 420; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = 25 + Math.pow(rng(), 0.72) * 185;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    if (!isClearOfRoad(tx, tz, 3.6) || !isClearOfBuildings(tx, tz, 4.2)) continue;
    if (getDistanceToStream(tx, tz) < STREAM_WIDTH + 2.4 || getPondFactor(tx, tz) > 0.05) continue;
    const ty = getHeightAt(tx, tz);
    if (ty > 42) continue;
    if (rng() < 0.16 && dist < 135) {
      sakuraSpots.push({ x: tx, y: ty, z: tz, scale: 0.88 + rng() * 0.5, rot: rng() * Math.PI * 2 });
    } else {
      pineSpots.push({ x: tx, y: ty, z: tz, scale: 0.85 + rng() * 0.9, rot: rng() * Math.PI * 2 });
    }
  }

  // Sakura InstancedMeshes (multi-puff organic canopy for crisp cozy silhouette)
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 4.2, 7);
  trunkGeo.translate(0, 2.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x45312b, roughness: 0.92 });
  const sakTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, sakuraSpots.length);
  sakTrunkInst.castShadow = true;

  const puffGeo = new THREE.DodecahedronGeometry(1.75, 1);
  const sakBlossomMat = new THREE.MeshStandardMaterial({
    color: 0xffbfd1,
    roughness: 0.72,
    metalness: 0.0,
    emissive: 0x6b283b,
    emissiveIntensity: 0.14,
  });
  const puffCountPerTree = 5;
  const sakCanopyInst = new THREE.InstancedMesh(puffGeo, sakBlossomMat, sakuraSpots.length * puffCountPerTree);
  sakCanopyInst.castShadow = true;
  sakCanopyInst.receiveShadow = true;

  const sakColor = new THREE.Color();
  const puffOffsets: [number, number, number, number][] = [
    [0, 5.25, 0, 0.96],
    [1.4, 4.55, 0.45, 0.76],
    [-1.35, 4.65, -0.55, 0.78],
    [0.25, 4.5, -1.25, 0.7],
    [-0.25, 4.75, 1.15, 0.68],
  ];

  sakuraSpots.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y - 0.1, sp.z);
    dummy.rotation.set(0, sp.rot, 0);
    dummy.scale.setScalar(sp.scale);
    dummy.updateMatrix();
    sakTrunkInst.setMatrixAt(i, dummy.matrix);

    if (Math.hypot(sp.x, sp.z) < 155) {
      colliderCircles.push({ x: sp.x, z: sp.z, r: 0.65 });
    }

    const cos = Math.cos(sp.rot);
    const sin = Math.sin(sp.rot);
    for (let k = 0; k < puffCountPerTree; k++) {
      const [ox, oy, oz, os] = puffOffsets[k];
      dummy.position.set(
        sp.x + (ox * cos - oz * sin) * sp.scale,
        sp.y + oy * sp.scale,
        sp.z + (ox * sin + oz * cos) * sp.scale
      );
      dummy.rotation.set(rng() * 0.4, sp.rot + k, rng() * 0.4);
      dummy.scale.set(sp.scale * os * 1.15, sp.scale * os * 0.78, sp.scale * os * 1.12);
      dummy.updateMatrix();
      const idx = i * puffCountPerTree + k;
      sakCanopyInst.setMatrixAt(idx, dummy.matrix);
      sakColor.setHSL(0.95 + (rng() - 0.5) * 0.03, 0.68 + rng() * 0.15, 0.8 + rng() * 0.1);
      sakCanopyInst.setColorAt(idx, sakColor);
    }
  });
  sakTrunkInst.instanceMatrix.needsUpdate = true;
  sakCanopyInst.instanceMatrix.needsUpdate = true;
  if (sakCanopyInst.instanceColor) sakCanopyInst.instanceColor.needsUpdate = true;
  root.add(sakTrunkInst, sakCanopyInst);

  // Cedar / Pine InstancedMeshes (layered cones)
  const pineTrunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 3.2, 6);
  pineTrunkGeo.translate(0, 1.6, 0);
  const pineTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, pineSpots.length);
  const pineConeGeo = new THREE.ConeGeometry(2.3, 4.6, 7);
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x2f4b34, roughness: 0.88 });
  const pineCanopyInst = new THREE.InstancedMesh(pineConeGeo, pineMat, pineSpots.length * 2);
  pineCanopyInst.castShadow = true;
  const pCol = new THREE.Color();

  pineSpots.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y - 0.1, sp.z);
    dummy.rotation.set(0, sp.rot, 0);
    dummy.scale.setScalar(sp.scale);
    dummy.updateMatrix();
    pineTrunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sp.x, sp.y + 4.3 * sp.scale, sp.z);
    dummy.scale.set(sp.scale * 1.08, sp.scale * 1.0, sp.scale * 1.08);
    dummy.updateMatrix();
    pineCanopyInst.setMatrixAt(i * 2, dummy.matrix);

    dummy.position.set(sp.x, sp.y + 6.9 * sp.scale, sp.z);
    dummy.scale.set(sp.scale * 0.72, sp.scale * 0.9, sp.scale * 0.72);
    dummy.updateMatrix();
    pineCanopyInst.setMatrixAt(i * 2 + 1, dummy.matrix);

    pCol.setHSL(0.34 + (rng() - 0.5) * 0.04, 0.28, 0.24 + rng() * 0.08);
    pineCanopyInst.setColorAt(i * 2, pCol);
    pineCanopyInst.setColorAt(i * 2 + 1, pCol.clone().multiplyScalar(1.12));
  });
  pineTrunkInst.instanceMatrix.needsUpdate = true;
  pineCanopyInst.instanceMatrix.needsUpdate = true;
  if (pineCanopyInst.instanceColor) pineCanopyInst.instanceColor.needsUpdate = true;
  root.add(pineTrunkInst, pineCanopyInst);

  // Bamboo Grove InstancedMesh
  const bambooGeo = new THREE.CylinderGeometry(0.09, 0.14, 11.5, 6);
  bambooGeo.translate(0, 5.75, 0);
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x5c8b46, roughness: 0.55 });
  const bambooInst = new THREE.InstancedMesh(bambooGeo, bambooMat, bambooSpots.length);
  const bLeafGeo = new THREE.DodecahedronGeometry(1.1, 0);
  const bLeafMat = new THREE.MeshStandardMaterial({ color: 0x629648, roughness: 0.78 });
  const bLeafInst = new THREE.InstancedMesh(bLeafGeo, bLeafMat, bambooSpots.length);
  bambooSpots.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y - 0.2, sp.z);
    dummy.rotation.set((rng() - 0.5) * 0.09, sp.rot, (rng() - 0.5) * 0.09);
    dummy.scale.setScalar(sp.scale);
    dummy.updateMatrix();
    bambooInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sp.x, sp.y + 10.6 * sp.scale, sp.z);
    dummy.scale.set(sp.scale * 1.4, sp.scale * 0.55, sp.scale * 1.4);
    dummy.updateMatrix();
    bLeafInst.setMatrixAt(i, dummy.matrix);
  });
  bambooInst.instanceMatrix.needsUpdate = true;
  bLeafInst.instanceMatrix.needsUpdate = true;
  root.add(bambooInst, bLeafInst);

  // Subtle decorative Stamp Spot ground halos (for cozy discovery without clutter)
  const stampDefs = [
    { id: 'konbini', x: 102, z: 10 },
    { id: 'village', x: -106, z: 2 },
    { id: 'bridge', x: -22, z: -108 },
    { id: 'shrine', x: SHRINE_CENTER.x, z: SHRINE_CENTER.z + 2 },
    { id: 'overlook', x: 8, z: 152 },
  ];
  for (const st of stampDefs) {
    const sy = (st.id === 'bridge' ? bBaseY + 1.02 : getHeightAt(st.x, st.z) + 0.14);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.35, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffd088,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(st.x, sy, st.z);
    root.add(ring);
    stampRings.set(st.id, ring);
  }

  // Dynamic update hook for rippling water, fluttering noren, glowing lamps & wet asphalt
  const update = (elapsed: number, lampFactor: number, wetness: number) => {
    for (const wm of waterMats) {
      if (wm.normalMap) {
        wm.normalMap.offset.set(elapsed * 0.04, elapsed * 0.08);
      }
      wm.roughness = wetness > 0.3 ? 0.05 : 0.12;
    }

    // Wet asphalt shimmer scaled smoothly across Clear / Light Rain / Heavy Rain
    const targetRough = THREE.MathUtils.lerp(0.78, 0.14, wetness);
    const targetMetal = THREE.MathUtils.lerp(0.06, 0.48, wetness);
    asphaltMat.roughness = THREE.MathUtils.lerp(asphaltMat.roughness, targetRough, 0.08);
    asphaltMat.metalness = THREE.MathUtils.lerp(asphaltMat.metalness, targetMetal, 0.08);
    asphaltMat.color.setHex(wetness > 0.6 ? 0x808896 : wetness > 0.2 ? 0x9aa2b0 : 0xffffff);

    // Subtle wind sway on noren curtains
    for (let i = 0; i < norenMeshes.length; i++) {
      norenMeshes[i].rotation.x = Math.sin(elapsed * 2.4 + i * 1.7) * 0.09 + 0.05;
    }

    // Modulate glowing lanterns, windows & streetlamps by time of day
    for (const m of lanternMeshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.65 + lampFactor * 1.75;
    }
    for (const wm of windowGlowMats) {
      wm.emissiveIntensity = 0.4 + lampFactor * 0.85;
    }
    for (const pl of lanternLights) {
      pl.intensity = (1.6 + lampFactor * 4.2);
    }
    for (const sl of streetLampLights) {
      sl.intensity = lampFactor * 6.8;
    }
    for (const sm of streetLampMats) {
      sm.color.setHex(lampFactor > 0.45 ? 0xffe0a3 : 0xd8d3c5);
    }
    // Gently pulse uncollected stamp spot rings
    stampRings.forEach((ring, id) => {
      if (!ring.visible) return;
      const pulse = 1 + Math.sin(elapsed * 2.5 + id.length) * 0.12;
      ring.scale.set(pulse, pulse, 1);
    });
  };

  return {
    root,
    asphaltMat,
    waterMats,
    lanternMeshes,
    lanternLights,
    windowGlowMats,
    streetLampMats,
    streetLampLights,
    norenMeshes,
    shrineBellGroup,
    vendingLightMap,
    stampRings,
    signalLightMeshes,
    update,
  };
}
