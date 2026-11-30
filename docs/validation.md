# ElfOS local validation

Local checks and public GitHub Pages deployment were verified on November 30, 2026. This record does not claim that the removed full quality workflow succeeded, or that video publication or jury submission occurred.

| Check | Latest result |
| --- | --- |
| TypeScript and production build | Passed |
| ESLint | Passed |
| Workspace, persistence, and asset-base unit tests | 302 passed |
| Browser acceptance tests | 70 passed across all five projects |
| Reliability and edge-case tests | 130 core tests plus five compact-width regressions passed across all five projects |
| Accessibility suite | 199 passed, zero failed, six expected desktop skips; browser-specific test compatibility fix verified |
| Built-site verification | Passed: five pages with zero axe WCAG 2.1 A/AA violations; creation, all stage transitions, reload persistence, tasks, global search, and local fonts verified |
| Dependency audit | Zero reported vulnerabilities |
| Pitch rehearsal | All 10 real interaction checkpoints passed |
| Narrated video | Generated and stream-verified: 160 seconds, H.264/AAC, English captions, zero recording errors |
| GitHub Pages | Deployed publicly; successful Pages build and unauthenticated hosted verification |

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

## Artifacts and remaining handoff

- Local prototype: currently served at `http://localhost:5173`; restart with `npm run dev` and use the URL printed by Vite. This is not a public deployment.
- Public prototype: `https://npapp-dev002.github.io/elf-os/`; no account or special permissions required.
- Local video: `artifacts/elfos-pitch.mp4`; captions: `artifacts/elfos-pitch.srt`.
- Browser traces/reports: `test-results/` and the documentation for each suite.
- Production result: `artifacts/production-check.json`.
- Video timing/interactions: `artifacts/pitch-recording-report.json`; automated review: `artifacts/pitch-review.json`.
- Public-site verification: `artifacts/hosted-check.json` and `docs/github-pages.md`.

The Firefox 159/macOS native reflection crash was isolated and handled with a narrowly gated test-only compatibility path. Full document scope, rules, contrast checks, and negative controls remain intact; no production application behavior was changed for it. See `docs/accessibility.md`.

**Not completed:** full human video playback review, video publication, and email submission. The prototype URL is ready; the video viewing URL still needs publication and signed-out verification. Instructions and the email draft are in [submission.md](submission.md).
