import * as THREE from 'three';
import type { GraphicsPreset, TimeOfDay, WeatherMode } from './types';

export interface AtmospherePreset {
  label: string;
  topColor: number;
  midColor: number;
  horizonColor: number;
  bottomColor: number;
  sunColor: number;
  sunIntensity: number;
  sunDir: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fogColor: number;
  fogDensity: number;
  exposure: number;
  starOpacity: number;
  moonOpacity: number;
  lampFactor: number;
  bloomStrength: number;
  bloomThreshold: number;
  cloudDensity: number;
  headlightsRecommended: boolean;
}

export const TIME_ORDER: TimeOfDay[] = [
  'sunrise',
  'morning',
  'afternoon',
  'golden',
  'sunset',
  'bluehour',
  'night',
];

export const ATMOSPHERE_PRESETS: Record<TimeOfDay, AtmospherePreset> = {
  sunrise: {
    label: 'Sunrise',
    topColor: 0x26447a,
    midColor: 0xa67498,
    horizonColor: 0xffc196,
    bottomColor: 0x5c4755,
    sunColor: 0xffb386,
    sunIntensity: 1.9,
    sunDir: [0.76, 0.16, -0.63],
    hemiSky: 0xd9a8c8,
    hemiGround: 0x4b424c,
    hemiIntensity: 0.72,
    fogColor: 0xe6b2a2,
    fogDensity: 0.0022,
    exposure: 1.04,
    starOpacity: 0.22,
    moonOpacity: 0.25,
    lampFactor: 0.55,
    bloomStrength: 0.24,
    bloomThreshold: 0.92,
    cloudDensity: 0.52,
    headlightsRecommended: true,
  },
  morning: {
    label: 'Morning',
    topColor: 0x2d6cb5,
    midColor: 0x76a8dc,
    horizonColor: 0xdcebf7,
    bottomColor: 0x627380,
    sunColor: 0xfff0d4,
    sunIntensity: 2.65,
    sunDir: [0.58, 0.52, -0.62],
    hemiSky: 0xc2def7,
    hemiGround: 0x59624c,
    hemiIntensity: 0.85,
    fogColor: 0xcbdde9,
    fogDensity: 0.0014,
    exposure: 1.02,
    starOpacity: 0.0,
    moonOpacity: 0.0,
    lampFactor: 0.08,
    bloomStrength: 0.16,
    bloomThreshold: 0.98,
    cloudDensity: 0.45,
    headlightsRecommended: false,
  },
  afternoon: {
    label: 'Afternoon',
    topColor: 0x1f5ca8,
    midColor: 0x6199d4,
    horizonColor: 0xd5e4ef,
    bottomColor: 0x586670,
    sunColor: 0xfff4e0,
    sunIntensity: 2.9,
    sunDir: [-0.36, 0.72, -0.58],
    hemiSky: 0xbedbf4,
    hemiGround: 0x565f48,
    hemiIntensity: 0.88,
    fogColor: 0xc5d6e4,
    fogDensity: 0.0013,
    exposure: 1.0,
    starOpacity: 0.0,
    moonOpacity: 0.0,
    lampFactor: 0.05,
    bloomStrength: 0.14,
    bloomThreshold: 1.0,
    cloudDensity: 0.48,
    headlightsRecommended: false,
  },
  golden: {
    label: 'Golden Hour',
    topColor: 0x2a4b7e,
    midColor: 0xb2686c,
    horizonColor: 0xf7ac64,
    bottomColor: 0x5e4246,
    sunColor: 0xffb368,
    sunIntensity: 2.75,
    sunDir: [-0.62, 0.27, -0.74],
    hemiSky: 0xe0b2c6,
    hemiGround: 0x523f44,
    hemiIntensity: 0.75,
    fogColor: 0xd99b76,
    fogDensity: 0.0018,
    exposure: 1.04,
    starOpacity: 0.0,
    moonOpacity: 0.12,
    lampFactor: 0.35,
    bloomStrength: 0.24,
    bloomThreshold: 0.92,
    cloudDensity: 0.54,
    headlightsRecommended: false,
  },
  sunset: {
    label: 'Sunset',
    topColor: 0x1c2c58,
    midColor: 0x9b4452,
    horizonColor: 0xff7b47,
    bottomColor: 0x3b2632,
    sunColor: 0xff7a42,
    sunIntensity: 1.95,
    sunDir: [-0.78, 0.11, -0.61],
    hemiSky: 0xb56d82,
    hemiGround: 0x332830,
    hemiIntensity: 0.62,
    fogColor: 0x8f525c,
    fogDensity: 0.0023,
    exposure: 1.04,
    starOpacity: 0.28,
    moonOpacity: 0.35,
    lampFactor: 0.78,
    bloomStrength: 0.3,
    bloomThreshold: 0.88,
    cloudDensity: 0.62,
    headlightsRecommended: true,
  },
  bluehour: {
    label: 'Blue Hour',
    topColor: 0x0b1838,
    midColor: 0x243b6d,
    horizonColor: 0x6f5578,
    bottomColor: 0x14182b,
    sunColor: 0x9bb0e8,
    sunIntensity: 0.82,
    sunDir: [-0.68, 0.08, -0.72],
    hemiSky: 0x4b62a0,
    hemiGround: 0x1b2030,
    hemiIntensity: 0.54,
    fogColor: 0x383c5e,
    fogDensity: 0.0025,
    exposure: 1.06,
    starOpacity: 0.68,
    moonOpacity: 0.82,
    lampFactor: 0.98,
    bloomStrength: 0.36,
    bloomThreshold: 0.86,
    cloudDensity: 0.48,
    headlightsRecommended: true,
  },
  night: {
    label: 'Night',
    topColor: 0x040917,
    midColor: 0x0a142e,
    horizonColor: 0x1b294c,
    bottomColor: 0x060a14,
    sunColor: 0x9bb8ff,
    sunIntensity: 0.72,
    sunDir: [0.45, 0.48, -0.75],
    hemiSky: 0x2a4072,
    hemiGround: 0x10141f,
    hemiIntensity: 0.44,
    fogColor: 0x101a34,
    fogDensity: 0.0026,
    exposure: 1.02,
    starOpacity: 1.0,
    moonOpacity: 1.0,
    lampFactor: 1.25,
    bloomStrength: 0.42,
    bloomThreshold: 0.82,
    cloudDensity: 0.38,
    headlightsRecommended: true,
  },
};

export class SkySystem {
  public readonly skyMesh: THREE.Mesh;
  public readonly skyUniforms: Record<string, THREE.IUniform>;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly stars: THREE.Points;
  public readonly moonMesh: THREE.Mesh;

  private readonly pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private readonly envScene: THREE.Scene;
  private readonly envSkyMesh: THREE.Mesh;
  private readonly envSkyUniforms: Record<string, THREE.IUniform>;

  public currentPreset: AtmospherePreset = ATMOSPHERE_PRESETS.golden;
  public lampFactor = 0.35;
  public headlightsOn = false;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    const makeSkyMaterial = () => {
      const uniforms: Record<string, THREE.IUniform> = {
        uTopColor: { value: new THREE.Color(0x2a4b7e) },
        uMidColor: { value: new THREE.Color(0xb2686c) },
        uHorizonColor: { value: new THREE.Color(0xf7ac64) },
        uBottomColor: { value: new THREE.Color(0x5e4246) },
        uSunDir: { value: new THREE.Vector3(-0.62, 0.27, -0.74).normalize() },
        uSunColor: { value: new THREE.Color(0xffb368) },
        uSunGlow: { value: 1.0 },
        uCloudCover: { value: 0.54 },
        uTime: { value: 0 },
      };

      const mat = new THREE.ShaderMaterial({
        uniforms,
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: /* glsl */ `
          varying vec3 vWorldDir;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uTopColor;
          uniform vec3 uMidColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uBottomColor;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uSunGlow;
          uniform float uCloudCover;
          uniform float uTime;
          varying vec3 vWorldDir;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
              mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }

          void main() {
            vec3 dir = normalize(vWorldDir);
            float h = dir.y;
            vec3 col;
            if (h >= 0.0) {
              float t1 = smoothstep(0.0, 0.25, h);
              float t2 = smoothstep(0.18, 0.85, h);
              col = mix(uHorizonColor, uMidColor, t1);
              col = mix(col, uTopColor, t2);
            } else {
              col = mix(uHorizonColor, uBottomColor, smoothstep(0.0, -0.35, h));
            }

            if (h > 0.03) {
              vec2 cuv = dir.xz / (h + 0.16) * 1.45 + vec2(uTime * 0.008, uTime * 0.0025);
              float c = noise(cuv) * 0.58 + noise(cuv * 2.25 + 4.1) * 0.28 + noise(cuv * 4.5 + 9.2) * 0.14;
              float thresh = mix(0.68, 0.34, clamp(uCloudCover, 0.0, 1.0));
              float mask = smoothstep(thresh, thresh + 0.28, c) * smoothstep(0.03, 0.2, h) * (1.0 - smoothstep(0.58, 0.96, h));
              vec3 cloudCol = mix(uMidColor, uHorizonColor * 1.14, 0.58);
              float sunSide = pow(max(dot(dir, normalize(uSunDir)), 0.0), 3.0);
              cloudCol += uSunColor * sunSide * 0.42 * uSunGlow;
              col = mix(col, cloudCol, mask * 0.62);
            }

            // Atmospheric sun scatter + disc
            float sDot = max(dot(dir, normalize(uSunDir)), 0.0);
            float mie = pow(sDot, 10.0) * 0.36 + pow(sDot, 64.0) * 0.48;
            float disc = smoothstep(0.9986, 0.9994, sDot);
            col += uSunColor * (mie + disc * 1.7) * uSunGlow;

            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      return { mat, uniforms };
    };

    const mainSky = makeSkyMaterial();
    this.skyUniforms = mainSky.uniforms;
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(740, 32, 20), mainSky.mat);
    scene.add(this.skyMesh);

    const envSky = makeSkyMaterial();
    this.envSkyUniforms = envSky.uniforms;
    this.envScene = new THREE.Scene();
    this.envSkyMesh = new THREE.Mesh(new THREE.SphereGeometry(60, 20, 12), envSky.mat);
    this.envScene.add(this.envSkyMesh);

    // Starfield
    const starCount = 1100;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.14 + Math.random() * 0.86);
      const r = 650;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        color: 0xeef3ff,
        size: 2.0,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    scene.add(this.stars);

    // Moon disc
    this.moonMesh = new THREE.Mesh(
      new THREE.CircleGeometry(22, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfff5dc,
        transparent: true,
        opacity: 0.12,
        fog: false,
        depthWrite: false,
      })
    );
    this.moonMesh.position.set(220, 250, -520);
    this.moonMesh.lookAt(0, 0, 0);
    scene.add(this.moonMesh);

    // Directional Sun / Moon light with soft PCF shadows
    this.sunLight = new THREE.DirectionalLight(0xffb368, 2.75);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    const d = 115;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xe0b2c6, 0x523f44, 0.75);
    scene.add(this.hemiLight);
  }

  public applyShadowQuality(preset: GraphicsPreset): void {
    if (preset === 'low') {
      this.sunLight.castShadow = false;
    } else if (preset === 'medium') {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
    } else if (preset === 'high') {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
    } else {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(4096, 4096);
    }
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  public apply(
    timeOfDay: TimeOfDay,
    weather: WeatherMode,
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer
  ): AtmospherePreset {
    const p = ATMOSPHERE_PRESETS[timeOfDay];
    this.currentPreset = p;

    const isLightRain = weather === 'light_rain';
    const isHeavyRain = weather === 'heavy_rain';
    const isCloudy = weather === 'cloudy';
    const isFog = weather === 'fog';
    const isRain = isLightRain || isHeavyRain;

    const overcast = isHeavyRain ? 0.72 : isLightRain ? 0.55 : isCloudy ? 0.42 : isFog ? 0.48 : 0.0;
    const dim = isHeavyRain ? 0.46 : isLightRain ? 0.62 : isCloudy ? 0.74 : isFog ? 0.72 : 1.0;
    const fogMult = isFog ? 3.2 : isHeavyRain ? 2.1 : isLightRain ? 1.55 : isCloudy ? 1.2 : 1.0;
    const cloudCover = Math.min(1, p.cloudDensity + overcast * 0.65);

    const top = new THREE.Color(p.topColor);
    const mid = new THREE.Color(p.midColor);
    const hor = new THREE.Color(p.horizonColor);
    const bot = new THREE.Color(p.bottomColor);
    const fogCol = new THREE.Color(p.fogColor);

    if (overcast > 0) {
      const grey = new THREE.Color(
        timeOfDay === 'night' || timeOfDay === 'bluehour' ? 0x101828 : isFog ? 0xb4bfc9 : 0x5c6675
      );
      top.lerp(grey, overcast);
      mid.lerp(grey, overcast);
      hor.lerp(grey, overcast * 0.92);
      fogCol.lerp(grey, overcast * 0.95);
    }

    const dir = new THREE.Vector3(...p.sunDir).normalize();
    const sunGlow = timeOfDay === 'night' ? 0.1 : Math.max(0.18, 1.0 - overcast * 0.9);

    for (const u of [this.skyUniforms, this.envSkyUniforms]) {
      u.uTopColor.value.copy(top);
      u.uMidColor.value.copy(mid);
      u.uHorizonColor.value.copy(hor);
      u.uBottomColor.value.copy(bot);
      u.uSunDir.value.copy(dir);
      u.uSunColor.value.setHex(p.sunColor);
      u.uSunGlow.value = sunGlow;
      u.uCloudCover.value = cloudCover;
    }

    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity * dim;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity * (isRain ? 0.85 : 1.0);

    scene.fog = new THREE.FogExp2(fogCol.getHex(), p.fogDensity * fogMult);
    renderer.toneMappingExposure = p.exposure * (isHeavyRain ? 0.9 : isRain ? 0.95 : 1.0);

    const starMult = overcast > 0.2 ? 0.12 : 1.0;
    (this.stars.material as THREE.PointsMaterial).opacity = p.starOpacity * starMult;
    (this.moonMesh.material as THREE.MeshBasicMaterial).opacity = p.moonOpacity * (overcast > 0.2 ? 0.22 : 1.0);

    this.lampFactor = isRain || isFog ? Math.max(p.lampFactor, 0.95) : p.lampFactor;
    this.headlightsOn = p.headlightsRecommended || isRain || isFog;

    const newRT = this.pmrem.fromScene(this.envScene, 0.035);
    if (this.envRT) this.envRT.dispose();
    this.envRT = newRT;
    scene.environment = newRT.texture;
    scene.environmentIntensity = timeOfDay === 'night' ? 0.68 : 0.96;

    return p;
  }

  public update(elapsed: number, focusX: number, focusY: number, focusZ: number): void {
    this.skyUniforms.uTime.value = elapsed;
    const d = this.currentPreset.sunDir;
    this.sunLight.target.position.set(focusX, focusY, focusZ);
    this.sunLight.position.set(focusX + d[0] * 140, focusY + d[1] * 140, focusZ + d[2] * 140);
    this.skyMesh.position.set(focusX, 0, focusZ);
  }

  public dispose(): void {
    if (this.envRT) this.envRT.dispose();
    this.pmrem.dispose();
  }
}
