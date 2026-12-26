import * as THREE from 'three';
import type { TimeOfDay, WeatherMode } from './types';

export interface AtmospherePreset {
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
  lampFactor: number; // 0 in bright day, 1 at night
  bloomStrength: number;
  bloomThreshold: number;
}

export const ATMOSPHERE_PRESETS: Record<TimeOfDay, AtmospherePreset> = {
  dawn: {
    topColor: 0x2a4578,
    midColor: 0x9b7aa0,
    horizonColor: 0xffc6a8,
    bottomColor: 0x5c4b5d,
    sunColor: 0xffbe98,
    sunIntensity: 1.8,
    sunDir: [0.68, 0.22, -0.7],
    hemiSky: 0xd0a8d8,
    hemiGround: 0x4b4250,
    hemiIntensity: 0.72,
    fogColor: 0xe6b6a5,
    fogDensity: 0.0022,
    exposure: 1.05,
    starOpacity: 0.18,
    moonOpacity: 0.25,
    lampFactor: 0.45,
    bloomStrength: 0.32,
    bloomThreshold: 0.88,
  },
  golden: {
    topColor: 0x2d4d82,
    midColor: 0xb76a74,
    horizonColor: 0xffae66,
    bottomColor: 0x62444d,
    sunColor: 0xffb36b,
    sunIntensity: 2.85,
    sunDir: [-0.62, 0.27, -0.74],
    hemiSky: 0xe3b4d0,
    hemiGround: 0x523f48,
    hemiIntensity: 0.76,
    fogColor: 0xdc9a76,
    fogDensity: 0.0019,
    exposure: 1.08,
    starOpacity: 0.0,
    moonOpacity: 0.12,
    lampFactor: 0.35,
    bloomStrength: 0.34,
    bloomThreshold: 0.9,
  },
  dusk: {
    topColor: 0x0d1b3d,
    midColor: 0x2a3b6e,
    horizonColor: 0x9c5a75,
    bottomColor: 0x16192c,
    sunColor: 0xff8a7a,
    sunIntensity: 0.95,
    sunDir: [-0.72, 0.09, -0.68],
    hemiSky: 0x5366a4,
    hemiGround: 0x1e2033,
    hemiIntensity: 0.56,
    fogColor: 0x4c4062,
    fogDensity: 0.0026,
    exposure: 1.08,
    starOpacity: 0.65,
    moonOpacity: 0.75,
    lampFactor: 0.92,
    bloomStrength: 0.48,
    bloomThreshold: 0.82,
  },
  night: {
    topColor: 0x04091a,
    midColor: 0x0b1633,
    horizonColor: 0x1d2b52,
    bottomColor: 0x070a16,
    sunColor: 0x9ab8ff, // crisp moonlight key
    sunIntensity: 0.78,
    sunDir: [0.45, 0.48, -0.75],
    hemiSky: 0x2c4278,
    hemiGround: 0x121520,
    hemiIntensity: 0.42,
    fogColor: 0x121c38,
    fogDensity: 0.0028,
    exposure: 1.02,
    starOpacity: 1.0,
    moonOpacity: 1.0,
    lampFactor: 1.25,
    bloomStrength: 0.58,
    bloomThreshold: 0.78,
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

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    const makeSkyMaterial = () => {
      const uniforms: Record<string, THREE.IUniform> = {
        uTopColor: { value: new THREE.Color(0x2d4d82) },
        uMidColor: { value: new THREE.Color(0xb76a74) },
        uHorizonColor: { value: new THREE.Color(0xffae66) },
        uBottomColor: { value: new THREE.Color(0x62444d) },
        uSunDir: { value: new THREE.Vector3(-0.62, 0.27, -0.74).normalize() },
        uSunColor: { value: new THREE.Color(0xffb36b) },
        uSunGlow: { value: 1.0 },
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
              float t1 = smoothstep(0.0, 0.26, h);
              float t2 = smoothstep(0.18, 0.85, h);
              col = mix(uHorizonColor, uMidColor, t1);
              col = mix(col, uTopColor, t2);
            } else {
              col = mix(uHorizonColor, uBottomColor, smoothstep(0.0, -0.35, h));
            }

            // Soft painted clouds drifting gently
            if (h > 0.04) {
              vec2 cuv = dir.xz / (h + 0.18) * 1.4 + vec2(uTime * 0.008, uTime * 0.003);
              float c = noise(cuv) * 0.6 + noise(cuv * 2.3 + 4.1) * 0.4;
              float mask = smoothstep(0.54, 0.82, c) * smoothstep(0.04, 0.22, h) * (1.0 - smoothstep(0.55, 0.95, h));
              vec3 cloudCol = mix(uMidColor, uHorizonColor * 1.18, 0.62);
              float sunSide = pow(max(dot(dir, normalize(uSunDir)), 0.0), 3.0);
              cloudCol += uSunColor * sunSide * 0.45 * uSunGlow;
              col = mix(col, cloudCol, mask * 0.55);
            }

            // Atmospheric sun scatter + crisp solar disc
            float sDot = max(dot(dir, normalize(uSunDir)), 0.0);
            float mie = pow(sDot, 10.0) * 0.42 + pow(sDot, 64.0) * 0.55;
            float disc = smoothstep(0.9985, 0.9994, sDot);
            col += uSunColor * (mie + disc * 1.8) * uSunGlow;

            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      return { mat, uniforms };
    };

    const mainSky = makeSkyMaterial();
    this.skyUniforms = mainSky.uniforms;
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(720, 32, 20), mainSky.mat);
    scene.add(this.skyMesh);

    // Mirror sky for PMREM environment generation
    const envSky = makeSkyMaterial();
    this.envSkyUniforms = envSky.uniforms;
    this.envScene = new THREE.Scene();
    this.envSkyMesh = new THREE.Mesh(new THREE.SphereGeometry(60, 20, 12), envSky.mat);
    this.envScene.add(this.envSkyMesh);

    // Starfield
    const starCount = 900;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.14 + Math.random() * 0.86);
      const r = 640;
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
        size: 2.2,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    scene.add(this.stars);

    // Glowing moon disc positioned high above Fuji region
    this.moonMesh = new THREE.Mesh(
      new THREE.CircleGeometry(22, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfff5db,
        transparent: true,
        opacity: 0.12,
        fog: false,
        depthWrite: false,
      })
    );
    this.moonMesh.position.set(220, 250, -520);
    this.moonMesh.lookAt(0, 0, 0);
    scene.add(this.moonMesh);

    // Sun / Moon Directional Key Light with soft shadows
    this.sunLight = new THREE.DirectionalLight(0xffb36b, 2.85);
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

    this.hemiLight = new THREE.HemisphereLight(0xe3b4d0, 0x523f48, 0.76);
    scene.add(this.hemiLight);
  }

  public apply(
    timeOfDay: TimeOfDay,
    weather: WeatherMode,
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer
  ): AtmospherePreset {
    const p = ATMOSPHERE_PRESETS[timeOfDay];
    this.currentPreset = p;

    const isRain = weather === 'rain';
    const rainDim = isRain ? 0.62 : 1.0;

    const top = new THREE.Color(p.topColor);
    const mid = new THREE.Color(p.midColor);
    const hor = new THREE.Color(p.horizonColor);
    const bot = new THREE.Color(p.bottomColor);
    const fogCol = new THREE.Color(p.fogColor);

    if (isRain) {
      const grey = new THREE.Color(timeOfDay === 'night' ? 0x101828 : 0x525d70);
      top.lerp(grey, 0.55);
      mid.lerp(grey, 0.55);
      hor.lerp(grey, 0.5);
      fogCol.lerp(grey, 0.55);
    }

    const dir = new THREE.Vector3(...p.sunDir).normalize();
    const sunGlow = timeOfDay === 'night' ? 0.12 : isRain ? 0.35 : 1.0;

    for (const u of [this.skyUniforms, this.envSkyUniforms]) {
      u.uTopColor.value.copy(top);
      u.uMidColor.value.copy(mid);
      u.uHorizonColor.value.copy(hor);
      u.uBottomColor.value.copy(bot);
      u.uSunDir.value.copy(dir);
      u.uSunColor.value.setHex(p.sunColor);
      u.uSunGlow.value = sunGlow;
    }

    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity * rainDim;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity * (isRain ? 0.85 : 1.0);

    scene.fog = new THREE.FogExp2(fogCol.getHex(), p.fogDensity * (isRain ? 1.55 : 1.0));
    renderer.toneMappingExposure = p.exposure * (isRain ? 0.94 : 1.0);

    (this.stars.material as THREE.PointsMaterial).opacity = isRain ? p.starOpacity * 0.15 : p.starOpacity;
    (this.moonMesh.material as THREE.MeshBasicMaterial).opacity = isRain ? p.moonOpacity * 0.25 : p.moonOpacity;
    this.lampFactor = isRain ? Math.max(p.lampFactor, 0.95) : p.lampFactor;

    // Regenerate live PMREM environment map from the procedural sky dome
    const newRT = this.pmrem.fromScene(this.envScene, 0.035);
    if (this.envRT) this.envRT.dispose();
    this.envRT = newRT;
    scene.environment = newRT.texture;
    scene.environmentIntensity = timeOfDay === 'night' ? 0.72 : 1.0;

    return p;
  }

  public update(elapsed: number, focusX: number, focusY: number, focusZ: number): void {
    this.skyUniforms.uTime.value = elapsed;
    const d = this.currentPreset.sunDir;
    // Keep shadow frustum anchored tightly around the player/car for crisp shadows
    this.sunLight.target.position.set(focusX, focusY, focusZ);
    this.sunLight.position.set(focusX + d[0] * 140, focusY + d[1] * 140, focusZ + d[2] * 140);
    this.skyMesh.position.set(focusX, 0, focusZ);
  }
}
