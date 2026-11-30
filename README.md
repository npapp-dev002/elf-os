# elfOS — Less admin. More Christmas.

**Public prototype:** [npapp-dev002.github.io/elf-os](https://npapp-dev002.github.io/elf-os/) — no sign-in required.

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

- **Overview:** production metrics, batch details, a persistent task checklist, sleigh readiness, and the daily briefing.
- **Toy workshop:** create a batch, search/filter, switch board/list views, inspect details, and move toys from **Queued → In production → Quality check → Ready to go**.
- **Wish map:** explore destinations and optimize a simulated Christmas Eve route.
- **Elf team:** find a maker and send a little cheer.
- **Settings:** optional gentle snow, opt-in sound, compact navigation, and a confirmed demo reset.
- **Everywhere:** search with **⌘K / Ctrl+K**, notifications, keyboard-friendly dialogs, and a Cocoa Corner breathing break.

Batches, tasks, and preferences are saved in this browser’s `localStorage`. Storage failures fall back to a working in-memory session. The seasonal date, metrics, wishes, and routing are explicitly demonstration data—not live operations or a live AI service.

## Test

```sh
npx playwright install chromium firefox webkit
npm run lint
npm test
npm run test:e2e
npm run test:production
```

`npm run test:all` runs lint, unit tests, desktop/mobile browser tests across Chromium, Firefox, and WebKit, and verification of the actual production build. Browser coverage includes workflow persistence, validation, navigation, search, keyboard interactions, responsive layouts, and axe accessibility checks. For a smaller smoke run, use `npm run test:e2e -- --project=chromium`. See [tests/e2e/README.md](tests/e2e/README.md).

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

The recorder demonstrates the real application in a fresh browser profile. It can produce a narrated MP4 when FFmpeg and a supported narration source are available; consult the recording guide for prerequisites. Generated media goes in `artifacts/` and is not committed automatically.

**This local workspace includes the generated 2:40 pitch:** `artifacts/elfos-pitch.mp4`, with English captions in `artifacts/elfos-pitch.srt`. The original recording and its interaction/timing report are preserved in the timestamped pitch directory. On another checkout, run the recorder to regenerate the media.

**The working prototype is published on GitHub Pages.** See [docs/github-pages.md](docs/github-pages.md) for the branch-based deployment and `npm run test:pages` / `npm run test:hosted` verification commands. Deployment uses a static `gh-pages` branch; no custom Actions workflow was added.

**Video publication and email submission remain separate steps.** Review the final pitch, upload it to a public/unlisted video host, and verify its viewing link without signing in. Do not submit local URLs, placeholder URLs, or an unreviewed video. Netlify and Vercel configurations remain available as alternative prototype hosts.

## Technology and AI usage

React 19 · TypeScript · Vite · locally bundled DM Sans + Manrope · Lucide icons · CSS · Vitest · Testing Library · Playwright · axe.

Built with OpenCode, powered by GPT-6.1 Sol, coordinating parallel agents for identity, original vector illustrations, modules, documentation, recording, and tests. AI assisted development; the prototype itself does not call an AI backend.

## Repository layout

```text
src/                 Application, mock data, local state, and unit tests
public/brand/        Original logo and social artwork
public/illustrations/ Original North Pole, sleigh, toy, and world-map vectors
tests/e2e/           Browser acceptance and accessibility tests
scripts/             Reproducible prototype video recorder
docs/                Concept, identity, pitch, and submission materials
```

Third-party fonts and icons retain their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
