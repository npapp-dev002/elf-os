# Snowline Chase — 3D arcade mode

**Play the latest levels:** https://npapp-dev002.github.io/elf-os/#minigame . Choose Easy (current 8 goblins), Medium (16), or Hard (24). Source `b6f9bd7`, static release `91fdb66`; [Pages deployment succeeded](https://github.com/npapp-dev002/elf-os/actions/runs/46883866973). All three levels passed live verification in five browser contexts. Candy still clears protesters, and the video/player remain untouched. Historical combat releases were `b22e57c` / `bb5698a` and `d08eb0a` / `e9c1392`.

## Candy combat and city liberation

### Difficulty levels

Choose the level before starting, or pause before changing it. **Easy is the unchanged current game.** Selecting a different level resets only the arcade run and waits for an explicit Start; Restart/R keeps the selected level. No workspace or video/player data changes.

| Level | Goblins to clear | Giant guards | Protesters |
| --- | ---: | ---: | ---: |
| Easy | 8 | 3 | 2 |
| Medium | 16 | 6 | 4 |
| Hard | 24 | 9 | 6 |

All levels retain 100 car HP, the 120-second clock, eight gift deliveries, 24 starting watches, candy/snowball damage, and the existing controls. The extra goblins have deterministic, safe road spawns; no giant can fire at the initial parked car. Clear every goblin/protester in the selected level to restore Christmas completely. City cheer scales by the actual selected population, not a fixed eight-goblin counter.

- Twin peppermint blasters fire with **Q**, a mouse click on the city, or the touch **Fire candy guns** control. Regular goblins can also be tagged by the car or horn.
- Three larger goblins guard the city with snowball cannons. Each has five candy-hit HP; they fire aimed snowballs within 30 metres. Buildings block projectiles, and children are protected.
- The car starts with **100 HP**. A snowball hit removes 15 HP; zero HP immediately ends the run with **Game over**. Pause freezes attacks and projectiles, and restart restores HP and enemy state without touching saved workshop data.
- Two unarmed goblin protesters carry comic **NO CHRISTMAS / BAH HUMBUG** placards. They can be cleared with **candy bullets or a car bumper hit**; the horn alone is ineffective. Both methods count toward the mission and city restoration. Effects are non-graphic and never target children.
- Clear all goblins and protesters in the selected level, and deliver eight watch gifts within the run. Minimum perfect-goal scores are 2,000 (Easy), 3,200 (Medium), and 4,400 (Hard).
- At the start, the city is gloomy and anti-Christmas: gray-green buildings, cold windows, anti-holiday shop signs, and hidden festive decorations. Every defeated goblin restores its share of the city’s cheer. Color, warm lights, festive signs, wreaths, and ornaments return progressively; clearing the selected population restores Christmas fully.
- City cheer comes from actual defeated goblins—not time, watch deliveries, or a scripted visual. Meshes/materials are reused; the ordinary workspace and the video/player stay unchanged.

## Design contract

An original, browser-based winter-city driving minigame, separate from the North Pole’s operations data. Publication is authorized only after its local checks pass.

- An elf drives a red, angular Lamborghini-inspired supercar in a genuine Three.js/WebGL 3D city.
- Chase and clear eight cartoon goblins; tags use magical, non-graphic effects.
- Toss eight Rolex-style gold watch **gifts** to waiting children. Recipients are protected; gifts are not weapons and there is no child damage or health mechanic.
- A run lasts two minutes. The car, recipients, goblins, watch arcs, roads, snowy buildings, and decorations are procedural 3D models—not GTA assets or a 2D image posing as a game.
- The brand/franchise references are unofficial inspiration, with no copied logos or claimed affiliation.

## Controls

The five arcade upgrades are documented in [the upgrade contract](arcade-upgrades.md): live radar/targeting, separate local records and unlockable paint, HUD/touch/controller settings, graphics/loading controls, and neighborhood-specific decorations with optional sound. Local verification is complete; the link above still identifies the published levels release until the new publication is verified.

| Action | Keyboard |
| --- | --- |
| Accelerate / brake or reverse | W / S or up / down |
| Steer | A / D or left / right |
| Handbrake | Space |
| Fire the twin candy guns | Q / mouse click |
| Throw a watch gift to a nearby recipient | E |
| Horn / tag nearby goblins | F |
| Pause or resume | P |
| Restart | R |

Touch controls expose the same actions with large targets. Keyboard input is scoped to the game canvas; Tab and ElfOS search/navigation remain available.

**Game settings** offers Compact/Standard/Large HUD sizes, left-/right-handed touch placement, larger touch targets, Low/Medium/High graphics, unlocked car finishes, and opt-in festive sound. Opening settings pauses; closing requires a manual resume. A standard gamepad uses left stick/triggers to drive, A for candy, B for gifts, X for horn, LB for handbrake, Start for start/pause/resume, and Y for restart.

Open **Minigame** under “A little extra magic,” use `#minigame`, or search for “Snowline” in the command palette. Press **Start run** to begin. Slow down within 16 metres of a waiting child before throwing; the gift follows a real 3D arc and scores 100 only on arrival. A cleared goblin scores 150; its kind determines whether the candy guns, horn, or bumper can clear it. Restart replenishes 24 watches and resets the run, not your workshop.

## Implementation

- `src/game/world.ts`: deterministic, original 210-metre city layout with 36 buildings, ten protected recipients, eight named territories, and 8/16/24 goblins by difficulty.
- `src/game/models.ts`: procedural meshes for the roadster/elf and twin candy barrels, giant cannon guards, unarmed placard protesters, candy/snowball projectiles, gold watches, and protected recipients. Street details/windows, rooftop lights, and presents are instanced. Cached paint and independent neighborhood palettes/signs/decorations avoid per-frame GPU-resource allocation.
- `src/game/simulation.ts`: isolated deterministic driving, swept car/projectile collisions, protected child zones, five-hit giants, candy/bumper-cleared protesters, snowball damage, HP/game-over priority, watch trajectories, cooldowns, score, and run phases.
- `src/game/GameEngine.ts`: a DOM-free store constructor, real WebGL 2 rendering/async shader loading, projected aiming, immutable radar snapshots, chase camera, scoped/latching keyboard/touch/gamepad inputs, quality tiers, manual-resume locks, and StrictMode-safe resource cleanup.
- `src/game/profile.ts` and `src/hooks/useArcadeProfile.ts`: bounded, validated local records/achievements/cosmetics/preferences in the dedicated `elfos-arcade-profile-v1` key, with effect/event-driven writes and honest storage-failure fallback.
- `src/game/GameAudio.ts`: default-off, gesture-unlocked procedural celebration chimes with bounded voices and pause/hidden/dispose cleanup.
- `src/components/Minigame.tsx` and `src/components/ArcadeMinimap.tsx`: responsive HP/mission/neighborhood HUD, actual actor/threat markers, accessible instructions, local rewards/settings, keyboard/touch shooting and driving, game-over/restart, fullscreen, and an honest unsupported-WebGL message.
- `src/App.tsx`: lazy menu/hash/command-palette integration and overlay pause; no workspace schema change.

## Isolation, performance, and access

The menu loads the game through a lazy module. Three.js, city meshes, and the renderer are not required to open the ordinary dashboard. Game simulation uses its own in-memory state; it does not change toy batches, tasks, preferences, or the workspace v1 schema.

Arcade records and arcade preferences use their own validated local save, not the workshop key. Corrupt/blocked/quota-limited storage cannot stop play; unsaved changes remain in memory only while the arcade is open. Audio is off by default, never starts on module mount or saved-preference restore, and does not alter the pitch video/player.

The scene is still before a run starts and while paused. Opening a system overlay, hiding the tab, or navigating away pauses/disposes the game. Reduced motion removes optional character effects, sparkles, and gift spinning; player-controlled movement and the calm, fixed-FOV chase camera are essential gameplay and start only after an explicit Start action. No audio autoplays.

Waiting children wave to identify safe recipients; after delivery their waiting beacon disappears, their received watch becomes visible, and they briefly wave thanks. Cleared goblins disappear in a short gold sparkle, never a graphic injury animation. Reduced motion suppresses optional sparkles, animated waving, and repeated projectile spinning; restoration changes immediately rather than easing.

If WebGL is unavailable, explain that the real 3D mode cannot start instead of pretending a 2D fallback is equivalent. The rest of ElfOS remains usable. Geometry/material cleanup, a bounded pixel ratio, reusable meshes, and limited lights keep the mode practical on a laptop or phone.

## Verified base-release checks

Current verified arcade checks: **119 unit tests passed** (63 simulation, six world-layout checks, 13 original-model checks, and 37 renderer-store lifecycle tests). The full app has **421 passing unit tests** including its unchanged workspace/persistence tests. **70 gameplay E2E tests passed** across Chromium, Firefox, desktop WebKit, mobile Chromium, and mobile WebKit. The actual game canvas owns WebGL 2 and reports **80,566 desktop / 69,708 mobile triangles** in these tested views.

The lifecycle unit tests replace only the GPU renderer; they do not claim real GPU rendering. Browser gameplay uses the actual renderer, models, simulation, and input events. Native WebGL context loss/restoration is tested through the browser’s real extension. Headless tab activation did not emit native blur/visibility events, so those event-handler fault-injection checks are labeled explicitly rather than claimed as physical tab-switch verification.

The additional accessibility suite passed **25 tests**, covering the full document in intro, playing, paused, reduced-motion, and unsupported-WebGL states, native keyboard activation, associated instructions, and 44px controls at 320px. No WCAG rules or color-contrast checks are excluded. Automated results are not physical-device, screen-reader, or full WCAG-conformance certification.

The December 1, 2026 complete `npm run test:all` run passed **1,050 tests, zero failed, and six expected desktop skips of mobile-only checks**. Lint, TypeScript, root and `/elf-os/` builds, six-page axe scans, the existing app/flow study, and actual built-game smoke checks all passed. The roughly 591KB minified / 152KB gzipped 3D chunk is lazy-loaded; it is not part of the initial workspace download.

- Real WebGL rendering, moving 3D car, camera, and nonzero triangle/frame counts.
- Driving, steering, collisions, protected recipients, watch arcs, cooldowns, scoring, win/timeout, pause, and restart.
- Keyboard/touch operation, menu/search pause behavior, responsive layouts, and unsupported-WebGL recovery.
- No mutation of saved workshop data; no lingering render loop or controls after leaving the mode.
- Existing dashboard/workshop, public-video watch page, root build, and Pages base remain intact.

The existing pitch video and player are deliberately not edited or regenerated. Their ten published files must remain byte-for-byte unchanged during every app deployment.

## Original combat-release verification (`d08eb0a`)

- **131 simulation/combat unit tests passed**: twin rounds/cooldowns, swept collisions and wall-blocked muzzles, five-hit guards, bumper-only protesters, child shielding, seven 15-HP hits, zero-HP priority, terminal zero velocity, and exact 2,000-point goal victory.
- **54 engine, 20 procedural-model, and seven world-layout tests passed**: actual transforms/palettes/decorations, maximum 64 pooled projectiles, event/input scope, HP/restart, full festive victory, resource cleanup, and StrictMode attachment. The engine unit tests mock only the GPU renderer, not models or simulation.
- **105 gameplay E2E checks passed across all five projects**. Combat uses native keyboard/mouse/pointer input, actual WebGL 2, real snowball HP history `[100, 85, 70, 55, 40, 25, 10, 0]`, physical giant/protester approaches, and native renderer clear-color changes. No HP, goblin, projectile, simulation, or renderer events are invented.
- The 30-case arcade accessibility suite covers the larger HUD, all eight 44px controls at 320px, real game-over/restart, live feedback, reduced motion, and honest unavailable-WebGL behavior. The game-over focus issue is fixed; terminal focus never steals focus from a workspace overlay.
- The complete December 2 `npm run test:all` run passed **1,183 tests, zero failed, and six expected skips** (514 unit, 584 browser, 85 flow-study). The real root and `/elf-os/` builds pass six-page accessibility, candy/cheer, snowball damage/game-over, full-HP restart, workspace isolation, and renderer removal. The tested lazy 3D chunk is roughly 610KB minified / 159KB gzipped; it is not part of the initial workspace download.

Test approaches use the handbrake to park: **S also reverses**, and a sampled HUD can miss its brief zero-speed crossing. This does not change the driving rules. Reduced headless/software-GPU frame rates can lengthen real-time test duration; no assertions or renderer requirements are disabled.

Public verification is recorded in `artifacts/public-minigame-check.json` and `artifacts/hosted-check.json`: real WebGL 2 in all five contexts, **76,030 desktop / 63,930 mobile triangles** in the initial grinchy views, candy fire, snowball damage and zero-HP game over, full-HP restart, progressive sky restoration, unchanged workspace, no horizontal overflow, and zero browser/asset/third-party-request errors. The video/player subtree remains byte-identical.

## Latest adjustment — candy also clears protesters

Candy bullets now clear placard protesters as well as regular/giant goblins. Car bumper hits remain effective; the horn alone remains ineffective. A candy clear awards 150 points once, counts toward both goblin/protester goals, and restores the same city cheer as a bumper clear. The HUD and instructions say **Protesters cleared**, not “by car.”

Verification: **518/518 unit tests**, including 134 simulation/combat and 55 engine checks, and **10/10 changed E2E cases across all five projects**. Both candy- and bumper-based protester victory paths, child safety, exact 2,000-point goals, native WebGL palette changes, lint, TypeScript, root, and `/elf-os/` production checks pass. These targeted checks are the latest adjustment’s verification; the complete 1,183-test run above belongs to the preceding combat release.

The deployed update passed all five public browser checks. A real, stationary, out-of-bumper-range candy shot directly cleared the live protester, updated both objectives, and restored more Christmas. The video/player files remain unchanged.

## Difficulty-update checks

The new levels pass **535 unit tests**, including Easy/default equivalence, unique safe higher-level spawns, unchanged combat constants, level-specific victory/protester goals, retained restart settings, and cleanup/subscriptions during level changes. **20 real WebGL level cases pass across all five projects**, including increasing actual mesh counts/triangles, native radio selection and arrow keys, 320px/44px targets, Hard’s restoration ratio, and byte-for-byte workshop preservation. Both root/Pages build paths and the 85-case flow study pass.

The broad browser run passed 567 cases with six expected skips and hit 42 loading/timing failures. A single-worker affected-case recheck passed 41 unchanged. The remaining test had coasted to z=12.08—still in the real nine-metre horn range and outside the 2.7-metre bumper radius, but beyond an arbitrary z=12 parking bound. It now asserts the actual combat ranges, and that case passes in all five projects. All 609 browser cases are covered by these runs/rechecks; the initial monolithic command itself did not pass. No game behavior or renderer requirements were weakened. Traces: `test-results/levels-failed-recheck/` and `test-results/levels-protester-range/`.

The published levels were verified again in Chromium, Firefox, WebKit, mobile Chromium, and mobile WebKit. `artifacts/public-levels-check.json` records actual mounted counts, valid WebGL, native/touch radio selection, Hard’s one-of-24 cheer increase, retained restart setting, deliberate reset, zero axe violations, and no horizontal overflow or browser/asset/external-request errors.
