# elfOS — Less admin. More Christmas.

**Public prototype:** [npapp-dev002.github.io/elf-os](https://npapp-dev002.github.io/elf-os/) — no sign-in required.

**Watch the 2:40 Andrew pitch:** [npapp-dev002.github.io/elf-os/pitch](https://npapp-dev002.github.io/elf-os/pitch/) — English captions and transcript, no sign-in.

**Play Snowline Chase:** [open Minigame](https://npapp-dev002.github.io/elf-os/#minigame) — original 3D driving and candy combat, no sign-in.

A warm, modern operating system for Santa’s workshop. Original Christmas illustrations, a calm dashboard, and a genuinely interactive toy-production workflow. No accounts, backend, database, or external API keys.

## Run locally

**Requirements:** Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

Open **http://localhost:5173**. Fonts and illustrations are bundled locally; the application makes no third-party network requests.

For a production build:

```sh
npm run build
npm run preview
```

## Explore the magic

- **Overview:** production metrics, batch details, a persistent task checklist, sleigh readiness, and the daily briefing. A single gentle sleigh arrival has a static reduced-motion alternative.
- **Toy workshop:** create a batch, search/filter, switch board/list views, inspect details, and move toys from **Queued → In production → Quality check → Ready to go**.
- **Wish map:** explore destinations and optimize a simulated Christmas Eve route.
- **Elf team:** find a maker and send a little cheer.
- **Minigame:** **Snowline Chase**, a fully 3D city-liberation arcade. Drive an elf’s red Lamborghini-inspired supercar with twin candy guns, fight snowball-firing giants, clear anti-Christmas goblin protesters with candy or the bumper, and deliver safe Rolex-style watch gifts. Choose **Easy (current 8 goblins), Medium (16), or Hard (24)**. The car has 100 HP; zero means game over. Clear the level and watch the gloomy city become Christmas again. Keyboard and touch controls; see [controls and technical notes](docs/minigame.md).
- **Settings:** optional gentle snow, opt-in sound, compact navigation, and a confirmed demo reset.
- **Everywhere:** search with **⌘K / Ctrl+K**, notifications, keyboard-friendly dialogs, and a Cocoa Corner breathing break.

Batches, tasks, and preferences are saved in this browser’s `localStorage`. Storage failures fall back to a working in-memory session. The seasonal date, metrics, wishes, and routing are explicitly demonstration data—not live operations or a live AI service.

The minigame is lazy-loaded and uses separate in-memory game state, never the workshop’s saved data. It requires WebGL 2; unsupported browsers receive an explanation while the rest of ElfOS remains available. No downloaded models, copied game assets, official brand logos, or autoplaying audio are used.

## Test

```sh
npx playwright install chromium firefox webkit
npm run lint
npm test
npm run test:e2e
npm run test:production
```

`npm run test:all` runs lint, unit tests, desktop/mobile browser tests across Chromium, Firefox, and WebKit, the isolated flow-study suite, and root/GitHub Pages build verification. The level release verifies **535 unit tests, 609 browser cases after affected-case rechecks, and 85 flow-study cases**, plus root/Pages builds. The initial monolithic browser run had timing/loading failures; see [validation](docs/minigame.md#difficulty-update-checks) rather than treating it as a single clean run. For a smaller smoke run, use `npm run test:e2e -- --project=chromium`. See [tests/e2e/README.md](tests/e2e/README.md).

Actual results and any remaining limitations are recorded in [docs/validation.md](docs/validation.md).

## Pitch and submission

- [Product concept](docs/product-concept.md)
- [Visual identity / brand guide](docs/brand-guide.md)
- [2:40 pitch script and shot list](docs/pitch.md)
- [Video recording guide](docs/video-production.md)
- [Deployment, submission checklist, and email draft](docs/submission.md)

```sh
npm run pitch:record
```

The recorder demonstrates the real application in a fresh browser profile, using Microsoft Andrew Multilingual Neural narration through the user's approved Edge Read Aloud/edge-tts workflow. See the recording guide for Python and FFmpeg prerequisites. Generated media goes in `artifacts/` and is not committed automatically.

**Latest 2:40 pitch:** `artifacts/elfos-pitch-andrew-animated.mp4`, with word-aligned English captions in `artifacts/elfos-pitch-andrew-animated.srt`. Fresh footage includes the single sleigh arrival and static fallback. All 13 capture checkpoints and full video/audio decoding passed. The earlier Samantha and Andrew videos are preserved unchanged. On another checkout, run the recorder to regenerate the media.

**The working prototype is published on GitHub Pages.** See [docs/github-pages.md](docs/github-pages.md) for the branch-based deployment and `npm run test:pages` / `npm run test:hosted` verification commands. Deployment uses a static `gh-pages` branch; no custom Actions workflow was added.

**The video is published on a separate watch page.** Its player does not autoplay, has English captions and a transcript, and loads no video resources in the app. Playback was verified in five fresh browser contexts; the existing deployed app files were unchanged. Full human playback review and email submission remain separate steps. See [website/pitch/README.md](website/pitch/README.md).

## Workshop-flow investigation

The [isolated station-flow study](prototypes/workshop-flow/README.md) explores four Christmas workshop stations with clickable phase contents, live preview counts, filters, and sample batch advancement. Run `npm run dev -- --port 5180` and open `http://localhost:5180/prototypes/workshop-flow/`. It never changes saved ElfOS data and is not installed in the production app. See [the investigation](docs/workshop-flow-investigation.md) and [brainstorm shortlist](docs/brainstorm.md).

## Technology and AI usage

React 19 · TypeScript · Vite · lazy-loaded Three.js/WebGL 2 · locally bundled DM Sans + Manrope · Lucide icons · CSS · Vitest · Testing Library · Playwright · axe.

Built with OpenCode, powered by GPT-6.1 Sol, coordinating parallel agents for identity, original vector illustrations, modules, documentation, recording, and tests. AI assisted development; the prototype itself does not call an AI backend.

## Repository layout

```text
src/                 Application, mock data, local state, and unit tests
src/game/            Original 3D models, deterministic arcade simulation, and renderer
public/brand/        Original logo and social artwork
public/illustrations/ Original North Pole, sleigh, toy, and world-map vectors
tests/e2e/           Browser acceptance and accessibility tests
scripts/             Reproducible prototype video recorder
docs/                Concept, identity, pitch, and submission materials
```

Third-party fonts, icons, and the 3D renderer retain their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
