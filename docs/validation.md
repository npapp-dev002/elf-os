# ElfOS local validation

The complete local Snowline Chase candy-combat release checks passed on December 2, 2026. The previous base-game publication was verified on December 1; the new publication is recorded separately in [github-pages.md](github-pages.md). The video and player are unchanged. This record does not claim that the removed full quality workflow succeeded or that jury submission occurred.

| Check | Latest result |
| --- | --- |
| TypeScript and production build | Passed |
| ESLint | Passed |
| Workspace, persistence, and asset-base unit tests | 302 passed |
| Arcade simulation, original models, layout, and engine lifecycle | 212 unit tests passed; 514 total unit tests |
| Browser acceptance tests | 70 passed across all five projects |
| Reliability and edge-case tests | 130 core tests plus five compact-width regressions passed across all five projects |
| Accessibility suite | 199 passed, zero failed, six expected desktop skips; browser-specific test compatibility fix verified |
| Sleigh arrival and reduced motion | 45 passed across all five projects |
| Real WebGL 2 arcade gameplay | 105 passed across all five projects; real candy fire, giants, bumper-only protesters, snowball HP/game-over, city palette restoration, and no renderer substitutes |
| Arcade accessibility and native keyboard controls | 30 passed across all five projects; full-document axe, game-over focus/restart, and 320px/44px controls |
| Isolated workshop-flow study | 85 passed across all five projects, including strict contrast review and storage isolation |
| Complete `npm run test:all` | 1,183 passed, zero failed, six expected skips; lint, types, root build, and Pages-subpath verification passed |
| Subsequent protester-candy adjustment | 518 unit tests and 10 changed E2E cases passed across all five projects; candy/car clears, horn immunity, score/cheer, child safety, lint/types, root and Pages builds verified |
| Difficulty levels | Easy retains 8 goblins; Medium/Hard use 16/24. 535 unit tests, 20 dedicated five-project level cases, 85 flow cases, and root/Pages verifiers pass. All 609 browser cases are covered after affected-case rechecks; the original broad command had 42 failures, not a clean pass. See the minigame notes. |
| Built-site verification | Passed: six pages with zero axe WCAG 2.1 A/AA violations; real 3D gameplay, lazy loading, workspace isolation, creation, all stage transitions, reload persistence, tasks, search, and local fonts verified |
| Dependency audit | Zero reported vulnerabilities |
| Pitch rehearsal and capture | All 13 real UI and animation checkpoints passed |
| Narrated video | Fresh Andrew export: 160 seconds, H.264/AAC, 39 word-aligned caption cues, full decoding passed, zero recording errors |
| GitHub Pages | Easy/Medium/Hard published from `b6f9bd7` on static `91fdb66`; successful deployment and live actual 8/16/24-goblin, restart, restoration, and accessibility verification in all five browsers |
| Public watch page | Playback, captions, transcript, no autoplay, and layout verified in five browser contexts; existing app files unchanged |

## Browser coverage

Chromium, Firefox, desktop WebKit, mobile Chromium, and mobile WebKit. Mobile projects emulate an iPhone-sized browser; they are not physical-device or assistive-technology certification.

The reliability suite covers blocked storage, corrupted/legacy data, quota recovery, reset isolation, Back/Forward and deep links, 320px layouts, maximum-length fields, local-only requests, and unavailable sound. The accessibility suite retains all configured axe rules and supplemental native-dialog contrast checks; see [accessibility.md](accessibility.md).

## Fixes verified

- Toy batches preserve unique IDs even beyond JavaScript’s safe integer range; assigned elf names are trimmed.
- Search dialogs close on the first Escape, focus the useful input, and restore their launcher.
- Skip links focus the main content without changing the route.
- Browser Back dismisses stale dialogs without losing saved work.
- Maximum-length batch details have zero horizontal overflow at 320px.
- Supporting text, placeholders, stage pills, and priority badges have improved contrast.
- Native button names include visible labels; metadata is separated from actions where appropriate.
- Storage failures remain usable in memory and report session-only persistence honestly.
- Public artwork and metadata resolve under `/elf-os/` as well as the local `/` base.
- The single 4.8-second sleigh greeting does not replay on state updates or return navigation; reduced motion receives static artwork and stops an active flight.
- The separate flow study keeps phase counts, filters, inspection, and movement consistent without reading or changing the saved ElfOS workspace.
- The arcade uses real WebGL 2, original finite meshes, and an outward-facing red car body; fast gift/horn taps are latched and steering matches the +Z chase camera.
- The game canvas describes its actual keyboard controls, not only a help-section heading; touch controls also work through native keyboard activation.
- Pause, app overlays, graphics interruptions, and navigation stop input/rendering appropriately; restart never resets workshop data.
- Giant guards require five candy hits; protesters can be cleared with candy or bumper contact, but not the horn alone. Seven actual snowball hits take car HP from 100 to zero, stopping the car and ending the run.
- Defeating goblins changes real WebGL sky/fog and reusable city materials/decorations. Watch gifts and time do not fake restoration; all eight defeats restore Christmas fully.

## Artifacts and remaining handoff

- Local prototype: run `npm run dev` and use the URL printed by Vite (normally `http://localhost:5173`).
- Public prototype: `https://npapp-dev002.github.io/elf-os/`; no account or special permissions required.
- Public video: `https://npapp-dev002.github.io/elf-os/pitch/`; no account or special permissions required.
- Latest local video: `artifacts/elfos-pitch-andrew-animated.mp4`; captions: `artifacts/elfos-pitch-andrew-animated.srt`. Earlier videos are unchanged.
- Browser traces/reports: `test-results/` and the documentation for each suite.
- Production result: `artifacts/production-check.json`.
- Arcade browser evidence: `test-results/candy-combat/` and the complete `playwright-report/`; Pages build evidence: `artifacts/production-pages-check.json`.
- Latest video timing/interactions: `artifacts/pitch-andrew-animated-report.json`; automated review: `artifacts/pitch-andrew-animated-review.json`.
- Public-site verification: `artifacts/hosted-check.json` and `docs/github-pages.md`.
- Deployed animation verification: `artifacts/hosted-hero-check.json`.

The Firefox 159/macOS native reflection crash was isolated and handled with a narrowly gated test-only compatibility path. Full document scope, rules, contrast checks, and negative controls remain intact; no production application behavior was changed for it. See `docs/accessibility.md`.

An early regression run hit a roughly nine-minute browser-call stall in two existing mobile WebKit hero tests. Both passed unchanged in an isolated recheck, then passed again in the complete 1,050-test run. No animation assertions, time limits, or production hero code were weakened.

**Not completed:** full human video playback review and email submission. Both public URLs are ready and verified. Instructions and the email draft are in [submission.md](submission.md).
