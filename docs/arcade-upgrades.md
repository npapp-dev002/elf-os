# Snowline Chase — arcade upgrade contract

**Live:** https://npapp-dev002.github.io/elf-os/#minigame . All five upgrades are deployed and verified in five public browser contexts. Source `862c00c`, Pages `8cfc2ca`. The ordinary workshop and all ten video/player files remain unchanged. See [the deployment record](github-pages.md).

## Radar and targeting

The supplemental SVG minimap shows actual living goblins, waiting gift recipients, the car’s position/heading, and flying snowballs. It is not a replacement for the genuine WebGL 2 world. Purple diamonds distinguish giant guards, square markers distinguish protesters, gold marks children, and blue marks incoming projectiles.

The candy reticle uses the 3D camera’s real projected enemy position and displays health/distance and alignment. It guides the player but does not add auto-aim or manufacture hits. A gift-ready indicator and incoming-snowball warning use actual range/trajectory facts. Radar updates are bounded and do not expose mutable simulation state.

## Local rewards and settings

The dedicated `elfos-arcade-profile-v1` save stores best scores per difficulty, completed runs, earned achievements, unlocked/selected paint, and arcade preferences. It never reads, overwrites, clears, or changes the workshop’s `elfos-workspace-v1` save.

Achievements reward a first gift, clearing goblins, saving a city, completing Medium/Hard, and a pristine full-HP finish. Original paint options include the default red, emerald, glacier blue, gold, and aurora. Locked cosmetics cannot be selected; no money, cloud account, API, ads, or external assets are required. Profile reads are validated/bounded, writes occur outside rendering, and unavailable/quota-limited storage falls back to clearly labeled memory for the open arcade. Leaving or reloading may discard unsaved changes.

## Controls and access

- HUD sizes: Compact, Standard, and Large.
- Touch controls: right-/left-handed group placement and standard/large targets. All touch driving controls retain at least 44px targets and explicit accessible names.
- Standard gamepad: left stick/triggers drive, A fires candy, B gives watches, X horn, LB handbrake, Start starts/pauses/resumes, Y restarts. Dead zones and button edges prevent drift/repeated pause. Keyboard and touch remain available.
- Opening game settings pauses the run; closing never automatically resumes it. Workspace overlays, blur, hidden tabs, controller disconnection, and navigation stop/clear controls appropriately.

Gamepad API fault-injection tests verify input handling; they are not physical-controller certification. Automated WCAG checks do not certify a fully nonvisual version of the driving game.

## Graphics and genuine loading

Low reduces pixel ratio/shadows/draw distance; Medium retains the balanced current rendering; High offers sharper shadows. A graphics change does not reset health, enemies, goals, or progress. Models remain original procedural Three.js geometry with bounded projectile pools and cleaned-up resources.

| Quality | Shadows | Pixel-ratio ceiling | Draw distance |
| --- | --- | --- | --- |
| Low | Off | 1 | 150 m |
| Medium | 1024px | Desktop 2 / mobile 1.5 | 300 m |
| High | 2048px | 2 | 300 m |

Low caps rendering at 30fps; balanced/sharp modes retain the existing desktop/mobile cadence. Device pixel ratio can be below the ceiling, so Low and High may share a drawing resolution on a 1× display while still rendering different shadows.

The initial module download is indeterminate, not a fake timed percentage. Renderer/city/actor creation and actual asynchronous shader compilation provide loading stages; Start remains disabled until the real scene is ready. Disposing or changing level cancels obsolete mounts/compilation completions safely.

## Neighborhood restoration and optional sound

Eight named territories are tied to initial goblin ownership. A roaming goblin keeps its original territory. Clearing a neighborhood’s assigned enemies restores its real building colors, warm windows, festive signs, wreaths, rooftop lights, and gift decorations; global sky/fog still reflect overall liberation. Gifts/time alone do not free territories.

Festive celebration chimes are **off by default** and require explicit opt-in plus a gameplay gesture. They are generated locally with bounded audio resources, never downloaded or autoplayed. Pause/hidden/dispose stops them. The existing pitch audio and video are not edited or regenerated.

## Release gate

Verify actual WebGL, radar/target/territory facts, progress/reward persistence and isolation, locked paint behavior, HUD/touch layouts at 320px, controller edge handling/blocking, quality changes without resets, loading cancellation, default-off audio, and resource cleanup. Then run the normal app/arcade and root/Pages checks, publish normally on `gh-pages`, and preserve the byte-identical `pitch/` subtree.

## Local verification — December 2, 2026

- **656 unit tests pass**, including 102 engine lifecycle/input/loading checks. GPU doubles are used only in unit tests; models and simulation remain the production implementations.
- **664 browser cases are covered**, with six expected desktop skips of mobile-only checks: 449 workspace cases, 130 gameplay/level cases, 30 arcade accessibility cases, and 55 upgrade cases across Chromium, Firefox, WebKit, mobile Chromium, and mobile WebKit.
- **85 flow-study regressions pass**; the study is not integrated into the production workshop.
- Both root and `/elf-os/` builds pass all six page audits, workflow/persistence, actual WebGL combat, radar/restoration, local rewards/paint, graphics changes, settings/manual resume, and cleanup checks.
- An additional five-browser **built Pages** sweep passes real high-DPI quality changes, projected targets, actual neighborhood clears, cosmetic/preference reload persistence, and large left-handed touch/HUD settings at 320px. No browser, asset, third-party-request, or axe violations were recorded. The lazy game chunk is approximately 653KB minified / 171KB gzipped.

The original broad commands did not all pass cleanly. Corrections addressed a stale memory-warning assertion, Firefox's SVG `evaluateAll` inspection crash (replaced by native per-node attribute reads), and temporal test assumptions. Held candy fire can legitimately clear more than one enemy; the test now checks the actual cheer/count ratio. Snowballs disappear at game over, so the HP/record test observes real radar and warning DOM events from before driving instead of requiring an expired projectile afterward. All changed pointer cases and all five affected threat/record cases pass their rechecks. No simulation outcomes, projectile hits, or positive renderer requirements were fabricated or removed.

Controller tests explicitly inject the standard Gamepad API and exercise the actual engine/simulation/renderer; physical controllers are not certified. Audio tests track native `AudioContext`/oscillator calls without replacing their implementations. Storage, initial graphics failure, and unavailable-audio tests label their browser-API fault injection. No WCAG rules are disabled, and automated axe results are not full accessibility certification.
