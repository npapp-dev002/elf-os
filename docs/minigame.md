# Snowline Chase — 3D arcade mode

## Design contract

An original, browser-based winter-city driving minigame, separate from the North Pole’s operations data. Publication is authorized only after its local checks pass.

- An elf drives a red, angular Lamborghini-inspired supercar in a genuine Three.js/WebGL 3D city.
- Chase and tag six cartoon goblins; tags use magical, non-graphic effects.
- Toss eight Rolex-style gold watch **gifts** to waiting children. Recipients are protected; gifts are not weapons and there is no child damage or health mechanic.
- A run lasts two minutes. The car, recipients, goblins, watch arcs, roads, snowy buildings, and decorations are procedural 3D models—not GTA assets or a 2D image posing as a game.
- The brand/franchise references are unofficial inspiration, with no copied logos or claimed affiliation.

## Controls

| Action | Keyboard |
| --- | --- |
| Accelerate / brake or reverse | W / S or up / down |
| Steer | A / D or left / right |
| Handbrake | Space |
| Throw a watch gift to a nearby recipient | E |
| Horn / tag nearby goblins | F |
| Pause or resume | P |
| Restart | R |

Touch controls expose the same actions with large targets. Keyboard input is scoped to the game canvas; Tab and ElfOS search/navigation remain available.

Open **Minigame** under “A little extra magic,” use `#minigame`, or search for “Snowline” in the command palette. Press **Start run** to begin. Slow down within 16 metres of a waiting child before throwing; the gift follows a real 3D arc and scores 100 only on arrival. A frontal horn within nine metres or gentle car contact tags a goblin for 150 points. Restart replenishes 24 watches and resets the run, not your workshop.

## Implementation

- `src/game/world.ts`: deterministic, original 210-metre city layout with 36 buildings, ten protected recipients, and eight roaming goblins.
- `src/game/models.ts`: procedural meshes for the red roadster and visible elf driver, city, articulated characters, gold bracelet/dial/hand watches, and waiting beacons. Street details and windows use GPU instancing.
- `src/game/simulation.ts`: isolated, deterministic driving, swept collisions, protected recipient zones, watch trajectories, cooldowns, tags, score, and run phases.
- `src/game/GameEngine.ts`: a DOM-free store constructor, real WebGL 2 rendering, chase camera, scoped/latching inputs, bounded pixel ratio, manual-resume recovery, and StrictMode-safe resource cleanup.
- `src/components/Minigame.tsx`: responsive game screen, HUD, accessible instructions, keyboard/touch controls, fullscreen, and an honest unsupported-WebGL message.
- `src/App.tsx`: lazy menu/hash/command-palette integration and overlay pause; no workspace schema change.

## Isolation, performance, and access

The menu loads the game through a lazy module. Three.js, city meshes, and the renderer are not required to open the ordinary dashboard. Game simulation uses its own in-memory state; it does not change toy batches, tasks, preferences, or the workspace v1 schema.

The scene is still before a run starts and while paused. Opening a system overlay, hiding the tab, or navigating away pauses/disposes the game. Reduced motion removes optional character effects, sparkles, and gift spinning; player-controlled movement and the calm, fixed-FOV chase camera are essential gameplay and start only after an explicit Start action. No audio autoplays.

Waiting children wave to identify safe recipients; after delivery their waiting beacon disappears, their received watch becomes visible, and they briefly wave thanks. Tagged goblins disappear in a short gold sparkle, never a damage animation. Reduced motion suppresses the optional sparkle and animated waving.

If WebGL is unavailable, explain that the real 3D mode cannot start instead of pretending a 2D fallback is equivalent. The rest of ElfOS remains usable. Geometry/material cleanup, a bounded pixel ratio, reusable meshes, and limited lights keep the mode practical on a laptop or phone.

## Verified checks

Current verified arcade checks: **119 unit tests passed** (63 simulation, six world-layout checks, 13 original-model checks, and 37 renderer-store lifecycle tests). The full app has **421 passing unit tests** including its unchanged workspace/persistence tests. **70 gameplay E2E tests passed** across Chromium, Firefox, desktop WebKit, mobile Chromium, and mobile WebKit. The actual game canvas owns WebGL 2 and reports **80,566 desktop / 69,708 mobile triangles** in these tested views.

The lifecycle unit tests replace only the GPU renderer; they do not claim real GPU rendering. Browser gameplay uses the actual renderer, models, simulation, and input events. Native WebGL context loss/restoration is tested through the browser’s real extension. Headless tab activation did not emit native blur/visibility events, so those event-handler fault-injection checks are labeled explicitly rather than claimed as physical tab-switch verification.

The additional accessibility suite passed **25 tests**, covering the full document in intro, playing, paused, reduced-motion, and unsupported-WebGL states, native keyboard activation, associated instructions, and 44px controls at 320px. No WCAG rules or color-contrast checks are excluded. Automated results are not physical-device, screen-reader, or full WCAG-conformance certification.

The December 1, 2026 complete `npm run test:all` run passed **1,050 tests, zero failed, and six expected desktop skips of mobile-only checks**. Lint, TypeScript, root and `/elf-os/` builds, six-page axe scans, the existing app/flow study, and actual built-game smoke checks all passed. The roughly 591KB minified / 152KB gzipped 3D chunk is lazy-loaded; it is not part of the initial workspace download.

- Real WebGL rendering, moving 3D car, camera, and nonzero triangle/frame counts.
- Driving, steering, collisions, protected recipients, watch arcs, cooldowns, scoring, win/timeout, pause, and restart.
- Keyboard/touch operation, menu/search pause behavior, responsive layouts, and unsupported-WebGL recovery.
- No mutation of saved workshop data; no lingering render loop or controls after leaving the mode.
- Existing dashboard/workshop, public-video watch page, root build, and Pages base remain intact.

The existing pitch video is not regenerated for this feature unless separately requested. Its watch page must remain untouched during the app deployment.
