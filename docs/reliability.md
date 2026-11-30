# ElfOS reliability review

The independent browser review lives in `tests/e2e/resilience.spec.ts`. No app
code, existing tests, configuration, or dependencies were changed by this review.

## Run

```sh
npx playwright test tests/e2e/resilience.spec.ts --reporter=list --output=test-results/resilience-final --workers=2
```

The final validation selects all five configured projects: Chromium, mobile
Chromium, Firefox, WebKit, and mobile WebKit. Screenshots, traces, request audits,
and per-surface layout measurements go to `test-results/resilience-final/`.

Full-suite baseline validation: **130 passed in 1.7 minutes**, with **26 passed in each** of
Chromium, mobile Chromium, Firefox, WebKit, and mobile WebKit. There were no
failures, skipped tests, uncaught browser page errors, or Firefox automation
crashes. No Firefox workarounds were needed. Both original application-defect
regressions pass unchanged across all five projects.

The subsequently added compact-sidebar regression also passed on all five
projects: **5 passed in 4.7 seconds**, with no failures or browser page errors.
Only that new test was run; the existing 130 functional checks were unchanged
and were not rerun during this extra validation.

```sh
npx playwright test tests/e2e/resilience.spec.ts --grep "compact sidebar stays 88px" --reporter=list --output=test-results/compact-widths --workers=2
```

This regression checks an actual **88px** sidebar at **1024, 1100, 1200, 1440,
and 1800px** desktop widths. The compact preference survives reload, and at
**390px** the sidebar is hidden, Open navigation is visible with
`aria-expanded="false"`, and the preference remains enabled before and after a
mobile reload. Every measured viewport has no horizontal overflow. Per-project
measurements are preserved as `compact-widths.json` under
`test-results/compact-widths/`. No fixed sleeps or application changes were used.

The review's test file also passes `npx eslint tests/e2e/resilience.spec.ts` and a
standalone TypeScript check with ES2022, DOM/DOM.Iterable, Node types, and bundler
module resolution.

For comparison, the pre-fix Chromium/mobile Chromium run was **44 passed,
8 failed in 37.8s**: six stale-dialog history failures and two long-text reflow
failures. Those original artifacts remain under `test-results/resilience/`.

The initial run exposed an ambiguous test selector because Wish Map has a
separate map footer. That selector was corrected before the reported rerun;
the storage tests now all pass. No application expectations were weakened.

## Coverage and isolation

The suite now has 27 cases (135 executions for a full five-project run), run in a fresh
Playwright browser context per case. It does not use shared storage state,
clear unrelated browser data, or modify the
running app. Failure injections exist only inside their isolated contexts.

- **Unavailable storage:** a throwing `window.localStorage` getter, denied
  `getItem`/`setItem` operations, and `QuotaExceededError` writes. The app must
  keep working in memory and display **Changes kept for this session**, not
  claim a successful device save. Changes survive hash navigation but are not
  claimed to survive reload.
- **Existing data and recovery:** full storage still loads the previous valid
  workspace without overwriting it; a transient quota failure changes the save
  indicator and successful subsequent writes persist all in-memory work.
- **Eight corrupt payloads:** truncated JSON, JSON `null`, legacy array-only
  data, unsupported version, duplicate batch IDs, invalid progress, nonboolean
  checklist data, and nonboolean preferences. Recovery restores the demo,
  preserves another product's key, and allows a new preference to persist.
  Corruption is seeded only when the ElfOS key is absent, not on every reload.
- **Reset:** opening confirmation has no side effects; Keep my magic, Escape,
  and the close button retain batches, progress, checklist, preferences, and
  every stored byte. Confirming resets only `elfos-workspace-v1`; unrelated
  local/session storage remains intact. Reset also works with blocked storage.
- **Routes/history:** all five direct hashes and reloads; safe unknown-hash
  fallback, including prototype-property names; real sidebar navigation with
  Back/Forward and no document reload or loss of workspace state; Back while
  creation, batch detail, or search is modal.
- **Local-only resources:** all five pages and all eight native modal surfaces
  are exercised. Cross-origin network attempts fail the audit. Both DM Sans
  and Manrope must actually be requested locally and finish loading. The local
  Vite development websocket is allowed; third-party sockets are not.
- **320px reflow:** actual `window.innerWidth` must be 320, avoiding a false pass
  from a scaled desktop canvas. Every main page, workshop board/list, the open
  navigation drawer, and all eight dialogs must fit. Dialog content is checked
  for internal horizontal scrolling too, not merely document overflow.
- **Long input:** accepted maximum-length toy name (80), destination (100), and
  note (500), including unbroken strings, must not break the batch detail view.
- **Compact sidebar:** the persisted preference keeps an actual 88px desktop
  sidebar across responsive breakpoints without leaking desktop navigation or
  horizontal overflow into the closed 390px mobile layout.
- **Sound:** default notifications never construct `AudioContext`; an opt-in
  positive control proves the probe detects a chime attempt. An unavailable
  audio implementation must be caught without breaking the app, and switching
  sound off must stop new attempts.
- **Runtime errors:** an automatic fixture rejects any browser `pageerror`
  during navigation, mutation, modal opening/closing, storage failures, or sound
  fallback.

The existing acceptance suite already checks creation with stale filters and
the accessibility suite checks actual reduced-motion behavior. Those assertions
were not duplicated. This suite requests reduced motion only to stabilize layout
measurements; it does not substitute that setting for accessibility coverage.

## Previously confirmed application defects

The parent fixed both defects below. Their original regression assertions are
retained unchanged, and the final five-browser run verifies both fixes. Fixture
selectors now match the deliberately expanded accessible launcher names:
`JE · Juniper’s profile` and `Cocoa corner. A moment for yourself.`.

### 1. Browser Back leaves stale native dialogs open

Reproduced on desktop Chromium and mobile Chromium for creation, batch detail,
and the command palette:

1. Load `/#overview` and navigate to `#workshop`.
2. Open Create batch, a batch detail, or Search ElfOS.
3. Use browser Back.
4. The URL and document title become Overview, but the old modal remains open
   and the newly selected page stays inert behind its backdrop.

The regression deliberately requires the modal to disappear; it is not skipped
or weakened to accept this behavior. Before the fix, `src/App.tsx`'s
`navigate()` cleared `modal`, `commandOpen`, and `selectedBatchId`, but
`syncPage()` in the hash-change listener cleared only the mobile menu.

Parent fix: hash-change synchronization now closes the transient panels and
resets scrolling without changing workspace data or pushing a history entry.

### 2. Valid maximum-length batch text breaks dialog reflow

Reproduced on both Chromium projects at 320 × 740:

1. Create a batch named `Snowdrop` repeated ten times (80 characters).
2. Use a 100-character unbroken destination and a 500-character unbroken note.
3. Open the resulting batch's details.
4. The workshop still fits, and the dialog's outer edges fit, but its content
   creates **4,041px of internal horizontal overflow**. Text and layout are
   cropped/pushed out of the useful viewing area.

All input lengths are accepted by the existing form; this is not invalid data.
Checking only `document.scrollWidth` would miss the defect because the native
dialog becomes its own horizontal scrolling container.

The affected styles in `src/shell.css` were `.dialog-heading`,
`.detail-intro-copy`, and `.detail-facts`, which lacked sufficient shrink/wrap
rules for unbroken user content before the fix.
Parent fix: dialog headers, detail copy, and facts now use shrinkable children,
zero-minimum grid tracks, and wrapping for long user-entered text rather than
simply hiding overflow.

Final measurements in all five projects show a 320px document and matching
280px dialog `clientWidth`/`scrollWidth`: **0px internal horizontal overflow**,
down from 4,041px. The file-backed measurements are preserved in
`test-results/resilience-final/`.

## Persistence-copy advisory addressed by parent

The original source-review advisory noted unconditional persistence promises
despite a session-only footer. The parent now passes the save status to Settings,
shows session-only preference copy when storage is blocked, makes the profile's
storage explanation conditional, and removes the creation form's unconditional
save promise. This remains source-review context rather than a newly added
functional assertion.
