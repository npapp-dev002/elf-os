# ElfOS local validation

Verified locally on November 30, 2026. These are actual local runs, not a claim of CI execution, deployment, or jury submission.

| Check | Latest result |
| --- | --- |
| TypeScript and production build | Passed |
| ESLint | Passed |
| Workspace and persistence unit tests | 293 passed |
| Browser acceptance tests | 70 passed across all five projects |
| Reliability and edge-case tests | 130 core tests plus five compact-width regressions passed across all five projects |
| Accessibility suite | 198 passed, one Firefox automation crash, six expected desktop skips; compatibility investigation in progress |
| Built-site verification | Passed: five pages with zero axe WCAG 2.1 A/AA violations; creation, all stage transitions, reload persistence, tasks, global search, and local fonts verified |
| Dependency audit | Zero reported vulnerabilities |
| Pitch rehearsal | All 10 real interaction checkpoints passed |
| Narrated video | Generated and stream-verified: 160 seconds, H.264/AAC, English captions, zero recording errors |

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

## Artifacts and remaining handoff

- Local prototype: currently served at `http://localhost:5173`; restart with `npm run dev` and use the URL printed by Vite. This is not a public deployment.
- Local video: `artifacts/elfos-pitch.mp4`; captions: `artifacts/elfos-pitch.srt`.
- Browser traces/reports: `test-results/` and the documentation for each suite.
- Production result: `artifacts/production-check.json`.
- Video timing/interactions: `artifacts/pitch-recording-report.json`; automated review: `artifacts/pitch-review.json`.

The remaining Firefox failure occurs during an axe audit after enabling compact navigation, not during the tested application workflows. It is not counted as a passing test.

**Not completed:** full human video playback review, public prototype deployment, video publication, and email submission. Publishing instructions and the email draft are in [submission.md](submission.md). Public URLs must be created and checked without authentication before submitting.
