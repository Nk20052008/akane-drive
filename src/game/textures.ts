import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  srgb = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface TextureBundle {
  asphaltMap: THREE.CanvasTexture;
  asphaltRough: THREE.CanvasTexture;
  kawaraMap: THREE.CanvasTexture;
  kawaraBump: THREE.CanvasTexture;
  cedarMap: THREE.CanvasTexture;
  shikkuiMap: THREE.CanvasTexture;
  shojiMap: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  konbiniSign: THREE.CanvasTexture;
  ramenSign: THREE.CanvasTexture;
  izakayaSign: THREE.CanvasTexture;
  shopSign: THREE.CanvasTexture;
  norenRed: THREE.CanvasTexture;
  norenIndigo: THREE.CanvasTexture;
  licensePlate: THREE.CanvasTexture;
  busStopSign: THREE.CanvasTexture;
  speedSign: THREE.CanvasTexture;
  vendingRed: THREE.CanvasTexture;
  vendingBlue: THREE.CanvasTexture;
  vendingGreen: THREE.CanvasTexture;
  vendingAmber: THREE.CanvasTexture;
  petalAlpha: THREE.CanvasTexture;
  smokeTex: THREE.CanvasTexture;
}

export function createProceduralTextures(): TextureBundle {
  // 1. Asphalt with aggregate grain, tire tracks, lane markings & subtle Japanese edge dashes
  const [ac, actx] = makeCanvas(512, 512);
  actx.fillStyle = '#2d3036';
  actx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 30 + Math.floor(Math.random() * 34);
    actx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    actx.fillRect(x, y, 2, 2);
  }
  // Subtle darker worn tire tracks in both lanes
  const drawTrack = (cx: number) => {
    const g = actx.createLinearGradient(cx - 28, 0, cx + 28, 0);
    g.addColorStop(0, 'rgba(18,20,24,0)');
    g.addColorStop(0.3, 'rgba(18,20,24,0.34)');
    g.addColorStop(0.7, 'rgba(18,20,24,0.34)');
    g.addColorStop(1, 'rgba(18,20,24,0)');
    actx.fillStyle = g;
    actx.fillRect(cx - 28, 0, 56, 512);
  };
  drawTrack(118);
  drawTrack(168);
  drawTrack(344);
  drawTrack(394);
  // Crisp outer white lines (Japanese touge style)
  actx.fillStyle = '#dcd9d0';
  actx.fillRect(18, 0, 8, 512);
  actx.fillRect(486, 0, 8, 512);
  // Center dashed warm amber-yellow line
  actx.fillStyle = '#d9a441';
  for (let y = 0; y < 512; y += 128) {
    actx.fillRect(252, y + 14, 8, 72);
  }
  const asphaltMap = finalizeTexture(ac, 1, 1, true);

  // Asphalt roughness map (darker = smoother/wetter tire paths)
  const [arc, arctx] = makeCanvas(512, 512);
  arctx.fillStyle = '#bdbdbd';
  arctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 135 + Math.floor(Math.random() * 90);
    arctx.fillStyle = `rgb(${v},${v},${v})`;
    arctx.fillRect(x, y, 3, 3);
  }
  // Subtle patches of smoother puddle/worn polish
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 24 + Math.random() * 52;
    const g = arctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(60,60,60,0.65)');
    g.addColorStop(1, 'rgba(180,180,180,0)');
    arctx.fillStyle = g;
    arctx.beginPath();
    arctx.arc(x, y, r, 0, Math.PI * 2);
    arctx.fill();
  }
  const asphaltRough = finalizeTexture(arc, 1, 1, false);

  // 2. Kawara clay roof tiles
  const [kc, kctx] = makeCanvas(256, 256);
  const [kbc, kbctx] = makeCanvas(256, 256);
  kctx.fillStyle = '#363b42';
  kctx.fillRect(0, 0, 256, 256);
  kbctx.fillStyle = '#808080';
  kbctx.fillRect(0, 0, 256, 256);
  const cols = 8;
  const rows = 8;
  const cw = 256 / cols;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw;
      const y = r * rh;
      const g = kctx.createLinearGradient(x, y, x + cw, y);
      const tone = 50 + Math.floor(Math.random() * 14);
      g.addColorStop(0, `rgb(${tone - 14},${tone - 12},${tone - 8})`);
      g.addColorStop(0.5, `rgb(${tone + 18},${tone + 20},${tone + 24})`);
      g.addColorStop(1, `rgb(${tone - 16},${tone - 14},${tone - 10})`);
      kctx.fillStyle = g;
      kctx.fillRect(x, y, cw, rh - 2);
      kctx.fillStyle = 'rgba(12,14,18,0.55)';
      kctx.fillRect(x, y + rh - 4, cw, 4);

      const bg = kbctx.createLinearGradient(x, y, x + cw, y);
      bg.addColorStop(0, '#303030');
      bg.addColorStop(0.5, '#f0f0f0');
      bg.addColorStop(1, '#303030');
      kbctx.fillStyle = bg;
      kbctx.fillRect(x, y, cw, rh - 2);
    }
  }
  const kawaraMap = finalizeTexture(kc, 3, 2, true);
  const kawaraBump = finalizeTexture(kbc, 3, 2, false);

  // 3. Aged cedar wood slats
  const [cc, cctx] = makeCanvas(256, 256);
  cctx.fillStyle = '#5c4030';
  cctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16; i++) {
    const x = i * 16;
    const base = 72 + Math.floor(Math.random() * 24);
    cctx.fillStyle = `rgb(${base + 14},${Math.floor(base * 0.72)},${Math.floor(base * 0.5)})`;
    cctx.fillRect(x, 0, 15, 256);
    cctx.fillStyle = 'rgba(20,10,5,0.45)';
    cctx.fillRect(x + 15, 0, 1, 256);
    for (let s = 0; s < 12; s++) {
      cctx.fillStyle = 'rgba(35,18,8,0.16)';
      cctx.fillRect(x + Math.random() * 14, 0, 1, 256);
    }
  }
  const cedarMap = finalizeTexture(cc, 2, 1, true);

  // 4. Shikkui plaster wall
  const [sc, sctx] = makeCanvas(256, 256);
  sctx.fillStyle = '#e7dfd0';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const d = Math.floor(Math.random() * 20) - 10;
    sctx.fillStyle = `rgb(${231 + d},${223 + d},${208 + d})`;
    sctx.fillRect(x, y, 3, 3);
  }
  // Subtle lower weathering
  const wg = sctx.createLinearGradient(0, 190, 0, 256);
  wg.addColorStop(0, 'rgba(90,82,66,0)');
  wg.addColorStop(1, 'rgba(90,82,66,0.22)');
  sctx.fillStyle = wg;
  sctx.fillRect(0, 190, 256, 66);
  const shikkuiMap = finalizeTexture(sc, 1, 1, true);

  // 5. Glowing shoji lattice window
  const [shc, shctx] = makeCanvas(256, 256);
  const sg = shctx.createLinearGradient(0, 0, 0, 256);
  sg.addColorStop(0, '#ffd89a');
  sg.addColorStop(1, '#ffad54');
  shctx.fillStyle = sg;
  shctx.fillRect(0, 0, 256, 256);
  shctx.fillStyle = '#4a3222';
  for (let x = 0; x <= 256; x += 64) shctx.fillRect(x - 3, 0, 6, 256);
  for (let y = 0; y <= 256; y += 42) shctx.fillRect(0, y - 2, 256, 5);
  shctx.strokeStyle = '#382317';
  shctx.lineWidth = 10;
  shctx.strokeRect(0, 0, 256, 256);
  const shojiMap = finalizeTexture(shc, 1, 1, true);

  // 6. Stone shrine paving with moss seams
  const [stc, stctx] = makeCanvas(256, 256);
  stctx.fillStyle = '#536044';
  stctx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const ox = r % 2 === 0 ? 0 : 28;
      const x = ((c * 64 + ox) % 256) - 16;
      const y = r * 64;
      const v = 112 + Math.floor(Math.random() * 28);
      stctx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
      stctx.fillRect(x + 4, y + 4, 56, 56);
      if (x + 256 < 280) stctx.fillRect(x + 260, y + 4, 56, 56);
    }
  }
  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    stctx.fillStyle = 'rgba(40,44,36,0.18)';
    stctx.fillRect(x, y, 2, 2);
  }
  const stoneMap = finalizeTexture(stc, 4, 4, true);

  // 7. Soft meadow grass texture
  const [gc, gctx] = makeCanvas(256, 256);
  gctx.fillStyle = '#4e6f3d';
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = Math.floor(Math.random() * 34);
    gctx.fillStyle = `rgb(${64 + v},${96 + v},${46 + Math.floor(v * 0.6)})`;
    gctx.fillRect(x, y, 2, 4);
  }
  const grassMap = finalizeTexture(gc, 24, 24, true);

  // 8. Procedural water normal-ish ripple map
  const [wc, wctx] = makeCanvas(256, 256);
  wctx.fillStyle = 'rgb(128,128,255)';
  wctx.fillRect(0, 0, 256, 256);
  const img = wctx.getImageData(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const dx = Math.cos(u * 4 + Math.sin(v * 3)) * 18 + Math.cos(v * 6 - u * 2) * 10;
      const dy = Math.sin(v * 5 + Math.cos(u * 4)) * 18 + Math.sin(u * 7 + v * 3) * 10;
      const idx = (y * 256 + x) * 4;
      img.data[idx] = 128 + dx;
      img.data[idx + 1] = 128 + dy;
      img.data[idx + 2] = 245;
      img.data[idx + 3] = 255;
    }
  }
  wctx.putImageData(img, 0, 0);
  const waterNormal = finalizeTexture(wc, 6, 6, false);

  // 9. Konbini glowing fascia sign (inspired by classic green/white/orange stripes)
  const [ksc, ksctx] = makeCanvas(512, 96);
  ksctx.fillStyle = '#f8f7f2';
  ksctx.fillRect(0, 0, 512, 96);
  ksctx.fillStyle = '#0e8a58';
  ksctx.fillRect(0, 0, 512, 22);
  ksctx.fillStyle = '#f27024';
  ksctx.fillRect(0, 74, 512, 12);
  ksctx.fillStyle = '#d93832';
  ksctx.fillRect(0, 86, 512, 10);
  ksctx.fillStyle = '#0e6a46';
  ksctx.font = 'bold 34px "Segoe UI", sans-serif';
  ksctx.textAlign = 'center';
  ksctx.textBaseline = 'middle';
  ksctx.fillText('AKANE MART  あかねマート', 256, 48);
  const konbiniSign = finalizeTexture(ksc, 1, 1, true);

  // 10. Ramen sign
  const [rc, rctx] = makeCanvas(256, 80);
  rctx.fillStyle = '#a81e1a';
  rctx.fillRect(0, 0, 256, 80);
  rctx.strokeStyle = '#ffdf9e';
  rctx.lineWidth = 4;
  rctx.strokeRect(5, 5, 246, 70);
  rctx.fillStyle = '#fff3d4';
  rctx.font = 'bold 34px "Segoe UI", sans-serif';
  rctx.textAlign = 'center';
  rctx.textBaseline = 'middle';
  rctx.fillText('ラーメン 茜', 128, 42);
  const ramenSign = finalizeTexture(rc, 1, 1, true);

  // 11. Izakaya sign
  const [ic, ictx] = makeCanvas(256, 80);
  ictx.fillStyle = '#241a15';
  ictx.fillRect(0, 0, 256, 80);
  ictx.strokeStyle = '#e5a44d';
  ictx.lineWidth = 4;
  ictx.strokeRect(6, 6, 244, 68);
  ictx.fillStyle = '#ffd691';
  ictx.font = 'bold 30px "Segoe UI", sans-serif';
  ictx.textAlign = 'center';
  ictx.textBaseline = 'middle';
  ictx.fillText('居酒屋 月光', 128, 42);
  const izakayaSign = finalizeTexture(ic, 1, 1, true);

  // 12. General shop sign
  const [shpc, shpctx] = makeCanvas(256, 80);
  shpctx.fillStyle = '#1f3654';
  shpctx.fillRect(0, 0, 256, 80);
  shpctx.fillStyle = '#e8f1ff';
  shpctx.font = 'bold 28px "Segoe UI", sans-serif';
  shpctx.textAlign = 'center';
  shpctx.textBaseline = 'middle';
  shpctx.fillText('珈琲 喫茶 茜', 128, 42);
  const shopSign = finalizeTexture(shpc, 1, 1, true);

  // 13. Noren curtains
  const makeNoren = (bg: string, fg: string, text: string) => {
    const [nc, nctx] = makeCanvas(256, 128);
    nctx.fillStyle = bg;
    nctx.fillRect(0, 0, 256, 128);
    nctx.clearRect(82, 34, 6, 94);
    nctx.clearRect(168, 34, 6, 94);
    nctx.fillStyle = fg;
    nctx.font = 'bold 48px "Segoe UI", sans-serif';
    nctx.textAlign = 'center';
    nctx.textBaseline = 'middle';
    const chars = [...text];
    nctx.fillText(chars[0] || '', 42, 76);
    nctx.fillText(chars[1] || '', 128, 76);
    nctx.fillText(chars[2] || '', 214, 76);
    const t = new THREE.CanvasTexture(nc);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const norenRed = makeNoren('#a62622', '#fff1d9', '麺屋茜');
  const norenIndigo = makeNoren('#1f3258', '#f0ece1', '酒処月');

  // 14. Japanese license plate
  const [lpc, lpctx] = makeCanvas(256, 128);
  lpctx.fillStyle = '#f2f0e8';
  lpctx.fillRect(0, 0, 256, 128);
  lpctx.strokeStyle = '#1b5d3a';
  lpctx.lineWidth = 6;
  lpctx.strokeRect(4, 4, 248, 120);
  lpctx.fillStyle = '#175434';
  lpctx.font = 'bold 28px "Segoe UI", sans-serif';
  lpctx.textAlign = 'center';
  lpctx.fillText('横浜 301', 128, 38);
  lpctx.font = 'bold 54px "Segoe UI", sans-serif';
  lpctx.fillText('あ 88-08', 128, 96);
  const licensePlate = finalizeTexture(lpc, 1, 1, true);

  // 15. Bus stop sign
  const [bsc, bsctx] = makeCanvas(128, 128);
  bsctx.fillStyle = '#1e5aa8';
  bsctx.beginPath();
  bsctx.arc(64, 64, 58, 0, Math.PI * 2);
  bsctx.fill();
  bsctx.strokeStyle = '#ffffff';
  bsctx.lineWidth = 6;
  bsctx.stroke();
  bsctx.fillStyle = '#ffffff';
  bsctx.font = 'bold 22px "Segoe UI", sans-serif';
  bsctx.textAlign = 'center';
  bsctx.fillText('バス停', 64, 56);
  bsctx.font = 'bold 18px "Segoe UI", sans-serif';
  bsctx.fillText('茜町', 64, 86);
  const busStopSign = finalizeTexture(bsc, 1, 1, true);

  // 16. Speed limit sign (Japanese 40)
  const [spc, spctx] = makeCanvas(128, 128);
  spctx.fillStyle = '#ffffff';
  spctx.beginPath();
  spctx.arc(64, 64, 58, 0, Math.PI * 2);
  spctx.fill();
  spctx.strokeStyle = '#d42c28';
  spctx.lineWidth = 14;
  spctx.stroke();
  spctx.fillStyle = '#183568';
  spctx.font = 'bold 54px "Segoe UI", sans-serif';
  spctx.textAlign = 'center';
  spctx.textBaseline = 'middle';
  spctx.fillText('40', 64, 68);
  const speedSign = finalizeTexture(spc, 1, 1, true);

  // 17. Vending machine glowing fronts
  const makeVending = (accent: string, topText: string) => {
    const [vc, vctx] = makeCanvas(192, 320);
    vctx.fillStyle = '#f2f2ee';
    vctx.fillRect(0, 0, 192, 320);
    vctx.fillStyle = accent;
    vctx.fillRect(0, 0, 192, 40);
    vctx.fillRect(0, 210, 192, 110);
    vctx.fillStyle = '#ffffff';
    vctx.font = 'bold 18px "Segoe UI", sans-serif';
    vctx.textAlign = 'center';
    vctx.fillText(topText, 96, 26);

    // Display window with rows of colorful cans
    vctx.fillStyle = '#e7f2ff';
    vctx.fillRect(14, 50, 164, 148);
    const colors = ['#e63946', '#457b9d', '#2a9d8f', '#f4a261', '#e9c46a', '#6d597a', '#3b82f6'];
    for (let row = 0; row < 3; row++) {
      const y = 62 + row * 46;
      vctx.fillStyle = '#cad8e6';
      vctx.fillRect(14, y + 32, 164, 5);
      for (let col = 0; col < 6; col++) {
        const x = 22 + col * 25;
        vctx.fillStyle = colors[(row * 3 + col) % colors.length];
        vctx.fillRect(x, y + 6, 16, 26);
        vctx.fillStyle = 'rgba(255,255,255,0.45)';
        vctx.fillRect(x + 2, y + 8, 4, 20);
      }
      // Red/Blue hot/cold strip
      vctx.fillStyle = row === 0 ? '#e03131' : '#1c7ed6';
      vctx.fillRect(14, y + 33, 164, 4);
    }
    // Dispenser bay & coin panel
    vctx.fillStyle = '#1f2328';
    vctx.fillRect(26, 248, 140, 44);
    vctx.fillStyle = '#0e1013';
    vctx.fillRect(32, 254, 128, 32);
    vctx.fillStyle = '#fff3b0';
    vctx.fillRect(128, 222, 42, 16);
    const tex = new THREE.CanvasTexture(vc);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };
  const vendingRed = makeVending('#c9302c', 'あったか〜い');
  const vendingBlue = makeVending('#1e69b8', 'つめたい');
  const vendingGreen = makeVending('#218559', 'お茶・珈琲');
  const vendingAmber = makeVending('#cf7a1f', '茜ドリンク');

  // 18. Sakura petal soft alpha sprite
  const [pc, pctx] = makeCanvas(64, 64);
  pctx.clearRect(0, 0, 64, 64);
  pctx.save();
  pctx.translate(32, 32);
  pctx.fillStyle = '#ffdae5';
  pctx.beginPath();
  pctx.moveTo(0, 22);
  pctx.bezierCurveTo(-24, 10, -24, -18, -6, -24);
  pctx.lineTo(0, -14);
  pctx.lineTo(6, -24);
  pctx.bezierCurveTo(24, -18, 24, 10, 0, 22);
  pctx.closePath();
  pctx.fill();
  pctx.restore();
  const petalAlpha = new THREE.CanvasTexture(pc);
  petalAlpha.colorSpace = THREE.SRGBColorSpace;

  // 19. Soft radial smoke puff
  const [smc, smctx] = makeCanvas(64, 64);
  const smg = smctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  smg.addColorStop(0, 'rgba(255,255,255,0.85)');
  smg.addColorStop(0.55, 'rgba(240,240,245,0.35)');
  smg.addColorStop(1, 'rgba(240,240,245,0)');
  smctx.fillStyle = smg;
  smctx.fillRect(0, 0, 64, 64);
  const smokeTex = new THREE.CanvasTexture(smc);
  smokeTex.colorSpace = THREE.SRGBColorSpace;

  return {
    asphaltMap,
    asphaltRough,
    kawaraMap,
    kawaraBump,
    cedarMap,
    shikkuiMap,
    shojiMap,
    stoneMap,
    grassMap,
    waterNormal,
    konbiniSign,
    ramenSign,
    izakayaSign,
    shopSign,
    norenRed,
    norenIndigo,
    licensePlate,
    busStopSign,
    speedSign,
    vendingRed,
    vendingBlue,
    vendingGreen,
    vendingAmber,
    petalAlpha,
    smokeTex,
  };
}
