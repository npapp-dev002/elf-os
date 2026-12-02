# GitHub Pages deployment

**Live prototype:** https://npapp-dev002.github.io/elf-os/

This deployment publishes the working prototype—not the unrelated brainstorming proposals. Snowline Chase’s five arcade upgrades were published on December 2, 2026 after local verification and passed public checks in five browser contexts. The ordinary workspace and video/player remain unchanged.

## Build and verify

```sh
npm ci
npm run lint
npm test
npm run test:pages
npm run test:hosted
```

`build:pages` builds for the repository subpath `/elf-os/`. Public artwork uses Vite’s `BASE_URL`, and the HTML favicon/social image follow the same base. The normal `npm run dev` and `npm run build` commands still use `/` for local or root-domain hosting.

The Pages-specific smoke check serves the real build under `/elf-os/`, then verifies all six pages, accessibility, batch creation/advancement, persistence, global search, fonts, and missing-asset errors. It also verifies lazy loading and the real WebGL 2 minigame: driving, gifts, goblin tags, frozen pause, overlay behavior, restart, workspace isolation, and canvas removal.

## Publication method

Publish the contents of `dist/` plus an empty `.nojekyll` file to a separate `gh-pages` branch. Set **Settings → Pages → Deploy from a branch → gh-pages → / (root)**. This preserves the decision to remove repository workflows; no custom Actions workflow is restored.

For future releases, rebuild, verify, and commit the generated output on `gh-pages` without rewriting its history. **Retain the existing independent `pitch/` directory unchanged** when replacing app output. Do not publish `node_modules`, source secrets, or local recording artifacts. The pitch video remains a separate publication task.

## Acceptance before calling it deployed

- GitHub reports a successful Pages build.
- The HTTPS site opens in a fresh browser without authentication.
- Logos, illustrations, fonts, and all navigation work under `/elf-os/`.
- A reviewer can create a batch, advance it, and reload without losing it.

## Verified publication

### Latest published release — five arcade upgrades

- Source commit: `862c00ca1ae04a325c54feeea98ae8b34dfe7a9a`.
- Static `gh-pages` commit: `8cfc2ca217b210e619c9953a1c371cebb3433c95`, appended normally after `91fdb66`.
- GitHub Pages API reports `built` for that exact commit, with no error, updated `2026-12-02T16:12:18Z`. Public `deployment.json` identifies the tested source above.
- Live radar/targeting, separate local scores/achievements/unlocked paint, adjustable HUD/touch and standard gamepad support, Low/Medium/High graphics and genuine shader loading, and eight defeat-driven neighborhoods with lights/decorations and default-off opt-in chimes.
- Local verification: 656 unit tests, all 664 browser cases covered after affected-case rechecks with six expected desktop skips of mobile-only checks, 85 flow-study tests, root/Pages checks, and a five-browser built upgrade sweep. The original broad commands did not all pass cleanly; see the explicit correction/recheck record in `docs/arcade-upgrades.md`.
- Public verification passed in Chromium, Firefox, WebKit, mobile Chromium, and mobile WebKit: actual WebGL, native level/gift/candy actions, radar and neighborhood clears, unlocked paint/quality changes without resets, reload persistence, 320px settings, zero axe violations, and no browser/asset/third-party-request errors. Evidence: `artifacts/public-upgrades-check.json`.
- Every app file was copied from the tested Pages build. Older hashed assets were retained. All ten video/player files and pitch subtree `e2a208a7fd21b5488f4f1e3d918ff1df7367dc95` remain byte-identical; no video/player edits or regeneration were made.

### Previous published release — Easy, Medium, and Hard levels

- Source commit: `b6f9bd7f8c52c84e254efc97e593f9b75e3a2a63`.
- Static `gh-pages` commit: `91fdb66b187c9c31abf8b749bdb2387afceba80e`, appended after `bb5698a`.
- [Successful Pages deployment](https://github.com/npapp-dev002/elf-os/actions/runs/46883866973).
- Easy preserves the current eight-goblin game. Medium/Hard have 16/24 actual goblins and matching clear/restoration goals; HP, time, gifts, and controls are unchanged. Changing level deliberately resets only the arcade; restart keeps the selected level.
- Local verification: 535 unit tests, 20 dedicated five-project level cases, all 609 browser cases after affected-case rechecks, 85 flow-study cases, and root/Pages build checks. The initial broad browser command had loading/timing failures; see the explicit recheck record in `docs/minigame.md`, not a claim that it passed cleanly.
- Live five-browser verification passed: native level selection, real WebGL with actual 8/16/24 mounted goblins, Hard restoration ratio, retained restart, reset-to-intro, accessibility, and no asset/browser/third-party-request errors. Evidence: `artifacts/public-levels-check.json`.
- All ten video/player files remain unchanged, with the same pitch subtree `e2a208a7fd21b5488f4f1e3d918ff1df7367dc95`.

### Previous published release — candy clears protesters too

- Source commit: `b22e57c2f53fe311723b1ede84d167e5dd08e3f7`.
- Static `gh-pages` commit: `bb5698af6f72a6b43a8eb526ff0d363e7723f60d`, appended normally after `e9c1392`.
- [Successful Pages deployment](https://github.com/npapp-dev002/elf-os/actions/runs/46866464408).
- Candy bullets now clear protester goblins as well as car bumper hits. Both methods score once and restore city cheer; horn immunity, giant HP, car HP, and child protection remain intact.
- Latest-delta verification: **518 unit tests**, ten changed native-WebGL browser cases across all five projects, ESLint/TypeScript, and both six-page root/Pages production checks passed. The complete preceding combat-release suite remains the 1,183-test record below.
- All published assets match the tested build; the video/player’s ten files and subtree `e2a208a7fd21b5488f4f1e3d918ff1df7367dc95` remain unchanged.
- Live verification then passed in all five fresh unauthenticated browser contexts. A native Chromium approach and candy shot directly cleared a live placard protester without bumper contact, counted the goal, and increased city restoration. See `protesterCandyVerified: true` in `artifacts/public-minigame-check.json`; no browser/asset/third-party errors were recorded.

### Previous published release — candy combat and city liberation

- Source commit: `d08eb0afe4cee264ecf0221ce28ec356a4f1244f`.
- Static `gh-pages` commit: `e9c1392abaef98ea1001674cc1d87ce2614c2fd6`, appended normally after `8dae3ba`.
- [Successful Pages deployment](https://github.com/npapp-dev002/elf-os/actions/runs/46858763394).
- Full local run: **1,183 passed, zero failed, six expected skips** (514 unit, 584 browser, 85 flow-study tests). Both root and `/elf-os/` builds passed.
- Published features: twin candy guns, five-hit giant snowball guards, 100 car HP/zero-HP game over, bumper-only protesters, and defeat-driven restoration from a grinchy city to full Christmas after all eight goblins are cleared.
- Public hosted checks passed without authentication: all six pages, real candy fire, WebGL sky changes, snowball damage, game over/full-HP restart, ordinary workflow, saved workspace, local assets, and accessibility.
- The live combat game then passed in **five fresh browser contexts** (Chromium, Firefox, desktop WebKit, mobile Chromium, mobile WebKit), including native mobile gift/candy taps, real HP/game-over, restoration, and zero live-page axe violations or external requests.
- Every prepared app asset matches the tested build byte-for-byte. All ten `pitch/` files and subtree `e2a208a7fd21b5488f4f1e3d918ff1df7367dc95` are unchanged; no video or player edits/regeneration were made.
- Evidence: `artifacts/hosted-check.json`, `artifacts/minigame-pages-preparation.json`, and `artifacts/public-minigame-check.json`.

### Previous published release — Snowline Chase base game

- Source commit: `53379d1a0cfb457217c76d4965039d5a4f8c633e`.
- Static `gh-pages` commit: `8dae3baf499b2332cf7b2ff8a48f3c38a8297ef6`, appended normally to the existing deployment history.
- [Successful Pages deployment](https://github.com/npapp-dev002/elf-os/actions/runs/46761619871); GitHub reports `built` for that exact commit.
- Complete local verification: **1,050 passed, zero failed, six expected skips**; root and repository-subpath builds and all six page audits passed.
- Public real WebGL 2 gameplay, gifts, goblin tags, pause, restart, workspace preservation, and live-page accessibility passed in five fresh unauthenticated browser contexts.
- The existing workspace, hero, and **all ten independent `pitch/` files** were preserved. The pitch subtree remains `e2a208a7fd21b5488f4f1e3d918ff1df7367dc95`; video and player code were not edited or regenerated.
- Evidence: `artifacts/hosted-check.json`, `artifacts/public-minigame-check.json`, and `artifacts/minigame-pages-preparation.json`. Old hashed assets are retained for cached pages.

The subsequent candy guns, hostile giants, car HP, protesters, and city-restoration work is included in the latest release above, not in this historical base build.

### Previous tested release — sleigh arrival

- Source commit: `9b2f891a9f2ec375fd86aef99efd3d087e6dc82f`.
- Static `gh-pages` commit: `f5c45e2fb4c5918be97f8adb5a909600eebf0bf1`.
- [Successful Pages deployment](https://github.com/npapp-dev002/elf-os/actions/runs/46443658825).
- `npm run test:all`: 836 passed, zero failed, six expected skips.
- Public-site verification passed again without authentication, including all five pages and the production workflow.
- A separate fresh-browser check confirmed the deployed one-shot sleigh, correct `/elf-os/` artwork URL, no replay after navigation, and static reduced-motion alternative with no trail.
- The flow-diagram study is committed in the repository but is not installed in the production Workshop or included in this Pages build.

App-release evidence: `artifacts/hosted-check.json`, `artifacts/hosted-hero-check.json`, and `artifacts/pages-publication-latest.json`. The subsequent independent video publication is recorded below.

### Independent video watch page

The Andrew pitch is now public at https://npapp-dev002.github.io/elf-os/pitch/ . Only the new `pitch/` directory was added on `gh-pages` commit `53f456b`; all existing application paths/blobs remain unchanged. [The Pages deployment succeeded](https://github.com/npapp-dev002/elf-os/actions/runs/46449364486), public playback/captions passed in five browser contexts, and the app was verified again. The page has no autoplay and no browser-storage access. See [the watch-page documentation](../website/pitch/README.md).

### Initial publication

- Source commit: `7984c6f7ef7fdc6b958b5dea43ee72b6fb325cdb`.
- Static `gh-pages` commit: `cad2adf971132edaaa21e7fc762df8ad2ce4d4ef`.
- [Successful Pages build/deployment](https://github.com/npapp-dev002/elf-os/actions/runs/46421739133).
- GitHub reports `built`, with a public site and HTTPS enforced.
- Fresh unauthenticated desktop and 390px browser contexts verified the public site.
- All five pages passed the hosted axe scan; artwork and fonts loaded without missing assets or third-party requests.
- Batch creation, all stage transitions, task and batch reload persistence, global search, detail artwork, dashboard totals, and mobile navigation passed.

Local verification evidence is in `artifacts/hosted-check.json`, `artifacts/production-pages-check.json`, and `artifacts/public-pages-overview.png`. The public `deployment.json` identifies the published source commit. These results do not claim a successful run of the removed full quality workflow or publication of the video.
