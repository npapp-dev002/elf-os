# Accessibility testing

Run the dedicated suite with the installed Playwright browsers:

```sh
npx playwright test tests/e2e/accessibility.spec.ts --reporter=list --output=test-results/accessibility-verified --workers=2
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

The December 2 Snowline Chase combat release passes **30 arcade accessibility tests**
in `tests/e2e/minigame-accessibility.spec.ts`: full-document intro/live HUD/pause/
reduced-motion/fallback scans, real canvas instructions, native keyboard activation,
and 44px touch controls at 320px across all five projects, including the real
zero-HP game-over result and explicit restart focus. Its 105 gameplay tests require
actual WebGL 2. The complete application verification passes 1,183
tests with the same six expected mobile-only desktop skips. These results do not
claim screen-reader certification or a fully nonvisual version of the driving game.

The verified November 30, 2026 five-project run completed with **199 passed, 0
failed, and 6 expected desktop skips of mobile-only tests**, in 1.3 minutes.
Firefox compact navigation also passed three consecutive single-worker runs
before the full suite. Results are isolated under
`test-results/accessibility-verified`. This verifies the automated scope, not
complete WCAG conformance.

### Firefox 159 compatibility

On macOS, Playwright-managed Firefox **159.0** crashes on the native
`ariaLabelledByElements` reflection path for preference switches after compact
mode is enabled. This was reproduced without injecting axe; browser logs show
the content process exiting with
**SIGSEGV (signal 11)**. Sidebar width was 88px, fonts were loaded, paint was
stable, and the app had no frames. Legacy/direct audits and a fresh page with
persisted compact state also crashed. Installed versions: Playwright **1.65.1**,
`@axe-core/playwright` / `axe-core` **4.14.1**.

The test-only fallback is restricted to macOS Firefox 159. It tells axe to resolve
authored `aria-labelledby` IDs through its existing DOM lookup instead of the
broken optional reflection getter. All rules, tags, document scope, and assertions
remain intact; no app attributes or production files are changed. A diagnostic
negative control still detects a wrong visible-label name and a missing label ID.

The native-path diagnostic reproduces the crash independently of the fixed suite:

```sh
DEBUG=pw:browser node test-results/accessibility-final/diagnostics/compact-firefox-axe.mjs pipeline --paint --probe=ariaLabelledByElements
```

Original failure traces remain under `test-results/accessibility-final/`.
Diagnostic scripts, complete results, native crash logs, negative controls, and
the three-run verification log are in
`test-results/accessibility-final/diagnostics/`. No assertions or axe rules were
weakened, and no production files were edited.

Automated checks do not replace manual review of
screen-reader announcements, focus visibility/contrast, zoom/reflow, touch
targets, or browser/assistive-technology combinations. Mobile Chromium emulation
is not an iOS Safari test.
