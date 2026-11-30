# Accessibility testing

Run the dedicated suite with the installed Playwright browsers:

```sh
npx playwright test tests/e2e/accessibility.spec.ts --reporter=list --output=test-results/accessibility-final --workers=2
```

The configuration includes desktop Chromium (1440 × 1000), iPhone 13–sized
Chromium, desktop Firefox/WebKit, and mobile WebKit against
`http://127.0.0.1:4173`; Playwright starts Vite when needed.
Each test receives a fresh browser context and the default demo workspace.

## Automated scope

- Full-document axe checks for WCAG 2.1 A/AA on `#overview`, `#workshop`,
  `#wishes`, `#team`, and `#settings`, including the workspace shell.
- Creation, validation errors, batch details in all four stages, notifications,
  command search, daily briefing, cocoa, profile, and reset dialogs.
- Workshop list/empty states, team empty results, optimized-route feedback,
  compact navigation, and the open mobile drawer.
- Keyboard-only access, native dialog focus containment, Escape dismissal and
  launcher focus restoration; skip links, command shortcuts/arrows, checkboxes,
  switches, and mobile-menu focus/scroll restoration.
- Reduced-motion behavior on every page, with a positive control proving that
  snowfall animates when motion is allowed and its preference is enabled.

No axe rules are disabled and color contrast is not excluded. Scans wait for
fonts and eagerly loaded images, and use reduced motion for stability. Complete
axe results, including checks requiring manual review, are attached to each scan.
The installed axe version reports native-dialog text contrast as incomplete
(`bgOverlap`). Supplemental checks measure those elements and empty-field
placeholders against their solid computed CSS backgrounds; unresolved image,
blending, or opacity cases fail explicitly rather than becoming silent passes.
Keyboard traversal uses Option+Tab only for macOS WebKit; Chromium, Firefox, and
WebKit on other platforms use Tab. Native modal traversal permits browser chrome, but
not focus on background app controls.

## Limits and status

The previous November 30, 2026 five-project run completed with **198 passed, 1
failed, and 6 expected desktop skips of mobile-only tests**. No accessibility
assertion failed: the sole failure was a Firefox page crash during the compact
navigation axe audit. A single targeted retry with one worker crashed again.
Verification of the narrowly scoped compatibility fix below is in progress.
No updated passing result or WCAG-conformance claim is made yet.

### Reproducible Firefox audit crash

On macOS, Firefox **159.0** crashes reading a preference switch's native
`ariaLabelledByElements` getter after compact mode is enabled. This was reproduced
without injecting axe; browser logs show the content process exiting with
**SIGSEGV (signal 11)**. Sidebar width was 88px, fonts were loaded, paint was
stable, and the app had no frames. Legacy/direct audits and a fresh page with
persisted compact state also crashed. Installed versions: Playwright **1.65.1**,
`@axe-core/playwright` / `axe-core` **4.14.1**.

The test-only fallback is restricted to macOS Firefox 159. It tells axe to resolve
authored `aria-labelledby` IDs through its existing DOM lookup instead of the
broken optional reflection getter. All rules, tags, document scope, and assertions
remain intact; no app attributes or production files are changed. A diagnostic
negative control still detects a wrong visible-label name and a missing label ID.

The one sequential retry used:

```sh
npx playwright test tests/e2e/accessibility.spec.ts --project=firefox --grep="compact navigation keeps accessible names" --reporter=list --output=test-results/accessibility-final/firefox-retry --workers=1
```

Original and retry traces/error contexts are preserved under
`test-results/accessibility-final/*-firefox/` and
`test-results/accessibility-final/firefox-retry/*-firefox/`. The crash is not
treated as an accessibility pass, and no assertions or axe rules were weakened.
Diagnostic scripts, complete results, and browser logs are in
`test-results/accessibility-final/diagnostics/`.

Automated checks do not replace manual review of
screen-reader announcements, focus visibility/contrast, zoom/reflow, touch
targets, or browser/assistive-technology combinations. Mobile Chromium emulation
is not an iOS Safari test.
