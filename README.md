# AKANE DRIVE (茜ドライブ)

A cozy, atmospheric 3D Japanese supercar driving and exploration browser game built with **Vite + TypeScript + Three.js**. Every texture, sky shader, particle, mesh, and Web Audio sound is generated procedurally with **zero external asset URLs**.

- **Play live:** https://nk20052008.github.io/akane-drive/
- **Source code:** https://github.com/Nk20052008/akane-drive

## Features
- **Interconnected Japanese world** (~500m × 500m): Town Main Street (*Konbini*, *ramen*/*izakaya* alley with hanging lanterns & fluttering *noren*, bus stop, utility cables, convex mirrors), rural *minka* village with terraced rice paddies & bamboo grove, crimson arched bridge over an animated stream, hillside Shinto shrine (*torii* gates, *tōrō* lanterns, interactive *suzu* bell), and sakura-lined touge S-curves leading to a Mt. Fuji overlook.
- **Sculpted JDM supercar:** Clearcoat metallic paint presets, beveled wedge body, GT wing, LED DRLs, continuous rear LED lightbar, multi-spoke wheels, dynamic headlights, arcade-sim drift physics, boost, exhaust flames, fading skid marks, tire smoke, and sakura wake vortex.
- **Seamless On-Foot Mode:** Step out as **Ren** (with flowing 4-segment crimson scarf and procedural walk/sprint/jump/sit animations) to ring the Shrine Bell, buy hot coffee from glowing vending machines (refills boost), sit on scenic benches, or collect all 5 Japan Drive Passport stamps.
- **Dynamic Atmosphere:** Switch live between *Dawn*, *Golden Hour*, *Dusk*, and *Lantern Night*, plus *Clear*, *Sakura Breeze*, and *Light Evening Rain* (wet reflective asphalt + rain streaks).
- **Procedural Web Audio:** RPM-mapped engine synth, shift pop, turbo whine, tire screech, wind/rain/stream ambiance, cicadas/crickets, shrine bell harmonics, vending chime, camera shutter, and optional Lo-Fi / City-Pop radio.
- **Postcard Photo Mode (`P`):** Free orbit/zoom/roll, Natural/Warm/Film/Noir filters, cinema bars, vignette, and Save PNG capture.

## Controls
| Key | Action |
|---|---|
| `WASD` / Arrows | Drive / Walk |
| `Shift` | Turbo Boost / Sprint |
| `Space` | Handbrake Drift / Jump |
| `E` / `F` | Exit / Enter Car, Ring Bell, Vending Machine, Sit |
| `C` | Cycle Camera (Chase / Hood / Orbit) |
| `P` | Photo Mode |
| `M` | Toggle Lo-Fi / City-Pop Radio |
| `R` | Reset Car |
| `Tab` | Quick Settings Drawer |

## Run Locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
```

## Project Layout
```
src/
├── main.ts                # Entry point
├── styles/main.css        # Translucent dark-glass / washi UI
└── game/
    ├── types.ts           # Shared state & car paint definitions
    ├── worldData.ts       # Single source of truth: road spline, getHeightAt, colliders, POIs
    ├── textures.ts        # Procedural PBR CanvasTextures & Japanese signage
    ├── sky.ts             # Sky dome shader, PMREM env map, lighting & weather presets
    ├── worldBuilder.ts    # Terrain, road, bridge, buildings, shrine, instanced flora
    ├── car.ts             # Sculpted supercar mesh, lights & arcade-sim physics
    ├── character.ts       # Articulated Ren character & flowing scarf physics
    ├── particles.ts       # Sakura petals, shrine burst, rain streaks & smoke pool
    ├── audio.ts           # Procedural Web Audio synthesizer & city-pop radio
    ├── ui.ts              # Minimalist HUD, minimap, drawer & Photo Mode bar
    └── engine.ts          # Renderer, EffectComposer, game loop & camera rig
```
