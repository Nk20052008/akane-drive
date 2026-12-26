# AKANE DRIVE (茜ドライブ)

A realistic, atmospheric 3D Japanese open-world driving simulator built with **Vite + TypeScript + Three.js**. Every 3D mesh, PBR texture, sky shader, AI vehicle, pedestrian, particle system, and Web Audio sound is generated procedurally in-browser with **zero external asset URLs**.

- **Play live:** https://nk20052008.github.io/akane-drive/
- **Source code:** https://github.com/Nk20052008/akane-drive

## What's New (Next-Gen Simulator Upgrade)
- **3 Selectable Japanese Vehicles** with distinct physics & silhouettes:
  - **Akane GT-R** (茜 GT-R) — Twin-turbo widebody coupe with GT wing
  - **Fuji Touge 86** (富士峠 86) — Lightweight drift specialist with ducktail spoiler
  - **Kuroda Executive V8** (黒田 V8) — Flagship grand tourer sedan with softer suspension
- **Realistic Driving Physics & Cockpit:** Speed-sensitive steering, inertia/mass scaling, surface-dependent grip (`asphalt`, `wood`, `gravel`, `grass`), rain wetness grip loss, body roll/pitch/squat/dive, fading skid marks, ventilated brake discs, functional **turn indicators** with auto-cancel, **odometer**, collision audio, and a **first-person cockpit** with animated steering wheel & live digital gauge cluster.
- **Living Japanese Open World:** Pooled **AI road traffic** respecting a working **Main Street traffic signal** (Green / Yellow / Red), safe spacing, and obstacle avoidance; sidewalk **pedestrians** and soaring valley **birds**; touge **road reflectors**, rural wooden fences, and lakeside timber pier alongside the *konbini*, *ramen*/*izakaya* alley, rice paddies, bamboo grove, crimson arched bridge, hillside Shinto shrine, and snow-capped Mt. Fuji.
- **7 Times of Day & 6 Weather Modes:** *Sunrise*, *Morning*, *Afternoon*, *Golden Hour*, *Sunset*, *Blue Hour*, *Night* (with optional Auto Time-of-Day Cycle) × *Clear*, *Cloudy*, *Sakura Breeze*, *Light Rain*, *Heavy Rain*, *Fog*.
- **6 Camera Modes (`C`):** Chase, Close Rear, Hood, First-Person Cockpit, Cinematic, and Free Orbit.
- **AAA Automotive UI & Menus:** Loading screen, Main Menu (*Continue*, *Start Driving*, *Vehicle Selection*, *Settings*, *Credits*), Pause Menu (`Esc`/`P`) with Quick Spawn selector, 4-tab Settings (*World*, *Graphics Low→Ultra*, *Audio volume buses*, *Remappable Key Bindings*), optional **Touge Loop Checkpoint Trial**, Gamepad support, Fullscreen (`F`), Photo Mode (`V`), and `localStorage` progress saving.

## Controls (Remappable in Settings)
| Key | Action |
|---|---|
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / Reverse |
| `A` / `D` or `←` / `→` | Steer |
| `Space` | Handbrake Drift / Jump (on foot) |
| `Shift` | Turbo Boost / Sprint |
| `C` | Cycle Camera (Chase / Close / Hood / Cockpit / Cinematic / Orbit) |
| `Q` / `Z` | Left / Right Turn Indicator |
| `E` / `F` | Exit / Enter Vehicle, Ring Shrine Bell, Vending Coffee, Sit on Bench |
| `R` | Reset Vehicle |
| `V` | Postcard Photo Mode (Save PNG) |
| `M` | Lo-Fi / City-Pop Radio |
| `F` | Toggle Fullscreen |
| `Esc` / `P` | Pause Menu |

## Installation & Build
```bash
npm install
npm run dev      # local development server
npm run build    # TypeScript check + production build in dist/
```

## GitHub Pages Deployment
Pushing to `main` automatically runs [`.github/workflows/pages.yml`](.github/workflows/pages.yml), executing `npm ci && npm run build` and deploying `./dist` to GitHub Pages.

## Known Limitations
- Because all assets are procedural for zero-404 reliability and fast browser loading, building architecture and vehicle interiors use stylized high-contrast PBR geometry rather than heavy imported photogrammetry/GLTF meshes.
- Screen-space reflections (SSR) are approximated via live sky-derived `PMREMGenerator` environment maps plus rain-driven roughness/metalness modulation for smooth 60 FPS across ordinary desktop GPUs.
