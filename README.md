# Gravity Shift

*The floor is wherever you decide it is.*

A third-person 3D puzzle adventure about changing the direction of gravity. You play an explorer inside floating sci-fi architecture where every floor, wall and ceiling can become the ground. There are 15 levels across five worlds, with crates, pressure plates, energy doors, moving platforms, lasers, crushers, gravity fields, gravity devices, energy cores and checkpoints.

Built with **TypeScript + Three.js + Vite**. Music and sound are synthesised live with the Web Audio API, and every model, texture and level is generated in code. There are no asset files.

## Quick start

```bash
npm install          # three, vite, typescript, tsx, esbuild
npm run dev          # http://localhost:5173
npm test             # 39 tests: maths, physics, save/load, and a replay of every level's solution
npm run build        # type-check + production build into dist/
npm run preview      # serve the production build
npm run build:standalone   # dist-standalone/gravity-shift.html (one file; Three.js from the jsDelivr CDN)
```

Requires Node 18+ and a WebGL-capable browser. Desktop with mouse and keyboard is the primary target; touch controls appear automatically on phones and tablets.

**Debug mode:** open the game with `?debug` (e.g. `http://localhost:5173/?debug`) and press **F3**. It shows the player collider, a gravity vector arrow, the ground-detection probe, FPS, position, velocity, grounded state, active field, signals and current level. Debug mode is unavailable without the URL flag.

## How to play

Reach each level's glowing exit ring. Shift gravity to fall onto walls and ceilings, move crates by changing where "down" is, and keep away from amber hazards.

| Action | Keys |
|---|---|
| Move / run / jump | `W A S D` / `Shift` / `Space` |
| Look | Mouse (click the game to capture it) |
| Shift gravity toward where you are looking | `↑` (`←` `→` `↓` for the other sides) |
| Flip gravity (fall to the "ceiling") | `X` |
| Set gravity directly | `1` Down · `2` Up · `3` Left · `4` Right · `5` Forward · `6` Back |
| Cycle allowed directions | `Q` / `E` |
| Interact (levers, gravity devices) | `F` |
| Recenter camera · Hint · Restart · Pause | `C` · `H` · `R` · `Esc` |

Every key except the fixed ones (digits, arrows, Esc) can be rebound in Settings.

**Rules of gravity**
- You can shift once, then you must touch a surface before shifting again. That includes walking off an edge and shifting in mid-air, which World 5 depends on.
- Each level allows only certain directions; the compass in the lower right greys out the locked ones.
- Violet **gravity fields** override your gravity, and you can't shift while inside one.
- Crates always follow the gravity they are in. Heavy (cyan) plates need a crate; light plates accept you too.

**Colour language:** cyan = interactive, amber = hazard, violet = fields, cores and mystery, green = solved or exit open.

**Modes:** Campaign, Level Select (best time, cores and a 3-star rating per level), **Time Trial** (unlocks after World 3; no hints, gold/silver/bronze against par), **Challenge** (unlocks after the campaign; a strict gravity-shift budget and no checkpoints). Hints come in three escalating steps (`H`). After all three, *Pause → Watch solution* plays the reference solution, which does not count as a completion.

## Worlds and levels

| World | Levels | Teaches |
|---|---|---|
| 1 The Awakening | First Light · The Other Side · Four Walls | walking, wall/ceiling shifts, plates & doors, cores |
| 2 The Shifting Structure | Transit · The Spire · Floating Garden | moving platforms, sequencing shifts, straight-line falls between islands |
| 3 Objects in Motion | Gravity Has Weight · Counterweight · Socket | crates follow gravity, ceiling plates, sockets that hold crates in place |
| 4 The Unstable Zone | Updraft · Laser Corridor · Pistons | gravity fields, lasers, timed gates, levers, crushers, lifts |
| 5 The Impossible | Inversion · Outside In · The Core | gravity devices, mid-air edge wrapping, hidden shortcut, a final level that combines everything |

## Architecture

```
src/
  main.ts                 entry, WebGL check, error screen
  game/Game.ts            state machine, fixed-step loop (120 Hz) with render interpolation, event → feedback
  game/GameConfig.ts      all physics/movement constants (gravity magnitude is configurable)
  sim/                    pure TypeScript simulation — no Three.js, runs in Node for tests
    Simulation.ts         gravity engine, AABB collision, player/crates/platforms/doors/plates/lasers/fields/cores
    Grid.ts               voxel world + DDA raycast (camera collision, lasers, debug ground probe)
    math.ts               six-direction tables, planar projection, quaternion helpers
    Bot.ts                scripted-solution player (tests + "watch solution")
    types.ts              data-driven level schema
  levels/levels.ts        the 15 level definitions (boxes + entities)
  levels/solutions.ts     a reference solution for each level
  render/                 Three.js: Renderer (sky, fog, shadows, bloom, gravity compass), LevelView
                          (face-culled voxel mesh with ambient occlusion), PlayerView (procedural astronaut),
                          CameraRig (gravity-frame orbit camera), Effects (pooled particles), Textures, palette
  audio/AudioEngine.ts    generative score per world + all sound effects, synthesised
  systems/                SaveManager (localStorage, validated), InputManager (keyboard/mouse/touch)
  ui/                     menus, HUD, settings, level select, pause, completion, ending, touch controls
tests/                    node:test suites (run with tsx)
```

## Development notes

- **Gravity engine.** Gravity is always one of six axis directions. The player's collider is 0.7 × 1.5 × 0.7, with its long axis aligned to gravity. On a shift the collider is reshaped and, if that would overlap geometry, nudged to the nearest free spot, or the shift is refused with "No room to turn". Velocity is zeroed on every shift, so there are no spikes. Movement, jumping and grounding all happen on the plane perpendicular to the current gravity axis. Ground detection is the contact result of each fixed step's sweep along gravity.
- **Orientation and camera.** The camera lives in a gravity frame (a quaternion). On a shift the frame is rotated by the shortest arc from the old "up" to the new one and slerped over about 0.4 s. A 180° flip rolls around the view's forward axis, so you keep heading the same way and the camera never ends up upside down by accident. The player's facing is rotated by the same quaternion. The camera ray-casts the voxel grid so it doesn't clip through walls; `C` recenters it.
- **Solvability is tested.** Every level has a scripted solution that the test suite replays in the real simulation. Each must finish with zero deaths, every core collected and under par.

## Known limitations

- **Rapier is not used.** Its whole job here (axis-aligned bodies against a voxel world under axis-aligned gravity) is covered by a small deterministic AABB solver. That keeps every orientation exact, makes physics testable in Node, and avoids a WASM dependency. Rapier would be worth adding for free-tumbling or rotating physics objects.
- **Visual QA gap.** The game's runtime flow was tested in headless Chrome (menus, level loading, shifts, hints, pause, restart, a full solution played through the game loop, completion, saving, unlocking, reload). The 3D rendering itself was not seen during development, because the build environment couldn't reach the Three.js CDN. Lighting, model proportions and camera feel may need a tuning pass after a first real playthrough.
- Touch controls are functional but basic. Desktop is the intended experience.
- The standalone build loads Three.js and the Space Grotesk font from jsDelivr, so it needs a network connection. `npm run build` bundles Three.js locally.
