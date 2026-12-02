# ElfOS acceptance tests

`elfos.spec.ts` exercises the app through accessible names and roles. It does not
depend on seed batch names, task titles, CSS classes, test IDs, or fixed delays.

## Run

With the parent-managed app and Playwright setup:

```sh
npx playwright test tests/e2e/elfos.spec.ts --reporter=list --output=test-results/acceptance --workers=3
npx playwright test tests/e2e/elfos.spec.ts --project=chromium --reporter=list --output=test-results/acceptance --workers=3
npx playwright test tests/e2e/elfos.spec.ts --ui --output=test-results/acceptance
```

The parent-owned configuration uses `http://127.0.0.1:4173` and
`npm run dev -- --host 127.0.0.1 --port 4173` as its web server. Projects are
`chromium`, `mobile-chromium`, `firefox`, `webkit`, and `mobile-webkit`. The suite
runs on all five; the additional mobile-menu assertion uses Playwright's
`isMobile` fixture rather than depending on a project's name. Acceptance output
is isolated from the separate accessibility suite. No installation or
configuration changes are made by these files.

## Coverage

- Initial dashboard greeting, Overview navigation, and task checklist.
- Navigation to Toy workshop, Wish map, Elf team, and Settings.
- Elf department/search filtering, cheer confirmation, and empty-search recovery.
- Settings preference toggling persisted across reloads.
- Task completion and reversal, both persisted across reloads.
- Creation of **Aurora Music Box**, quantity **75**, destination **Oslo, Norway**;
  success toast, filter reset, card details, and persistence.
- Rejection of zero quantity and successful submission after correction.
- Start crafting → Send to quality → Mark ready → View batch, reloading after
  every transition; batch-details dialog dismissal.
- Workshop search, category filtering, empty results, and recovery.
- Board/list switching and preservation of the created batch.
- Global search of the created batch, notifications, and Escape dismissal.
- Dashboard route-planning navigation and Wish map optimization: confirmation
  toast, “Route optimized”, **4,120** miles saved, and **24,520** remaining miles.
- Mobile navigation and no horizontal overflow on every main page (1px tolerance).

## State isolation

Playwright creates a fresh browser context for each test. `beforeEach` additionally
loads `/`, clears local storage, and reloads **once** to restore the initial app
state. There is intentionally no storage-clearing `addInitScript`: that would
erase the changes being tested on subsequent reloads. Each creation test starts
with fresh state, so its sample batch name does not collide with other tests.

## Confirmed component selectors

The tests follow the actual components in `src/components/`, rather than assuming
that page headings match navigation labels:

| Navigation | Exact h1 |
| --- | --- |
| Overview | Good morning, Juniper |
| Toy workshop | Small hands. Big magic. |
| Wish map | Every wish has a destination. |
| Elf team | Good things happen together. |
| Minigame | Snowline Chase |
| Settings | Make yourself at ho-ho-home. |

- `Workshop.tsx`: toy names are **spans**, not headings. Board cards are articles
  named `[toy name], [stage]`; action buttons are named `[action]: [toy name]`.
  Assertions use article names and action-name prefixes. Stages are `Queued`,
  `In production`, `Quality check`, and `Ready to go`; the ready stage is asserted
  through the article's accessible name, not nonexistent text inside the card.
- The named `Toy batch board` region and the table caption
  `Toy batches in the current workshop view` distinguish board/list rendering.
  View buttons expose selection via `aria-pressed`. Search/filter controls are
  labeled `Search toy batches` and `Toy category`; category values are `plush`,
  `wooden`, `tech`, and `creative`, plus `all` in the filter. Empty results have
  the heading `No batches found.` and a `Reset workshop filters` recovery action.
- `WishMap.tsx`: **there is no route-planner modal**. Dashboard's `Plan the route`
  button navigates here. `Optimize sleigh route` updates the flight-plan status,
  summary, and distance, calls `onNotify` with
  `Simulated route optimized — 4,120 stardust miles saved!`, and becomes a disabled
  `Route optimized` button. Optimization is component-local; it is not asserted
  to persist after navigation or reload.
- `ElfTeam.tsx`: member cards are articles named by their h2. Department filters,
  `Search elves`, name-qualified cheer actions, and `Show all elves` are tested
  without hardcoding a member's name. Cheer state survives filter changes within
  the component; persistence after reload is not assumed.
- `Settings.tsx`: preferences are named switches exposing `aria-checked`.
  `Sound effects` is toggled and checked again after reload.
- `Dashboard.tsx`: the test discovers the first native checkbox's `aria-label`
  and reselects that task by its accessible name after reload. No fixed task title
  or ordering assumption is needed.

## App integration contracts retained

- The app exposes one `main` landmark and exact navigation names as links or
  buttons. Hidden mobile navigation is excluded from the accessibility tree.
  Its toggle is named `Open navigation`, `Toggle navigation`, `Open menu`,
  `Toggle menu`, `Open sidebar`, `Toggle sidebar`, `Menu`, or `Navigation`
  (case-insensitive; `navigation menu` variants also work).
- The creation dialog is named `A new little wonder`, with labels `Toy name`,
  `Toy category`, `Quantity`, `Destination`, `Assigned elf`, and `Priority`.
  Category/elf/priority are native selects; helpers keep valid defaults or choose
  an enabled nonempty option. Required fields use textbox/spinbutton role and
  accessible-name selectors because their labels contain aria-hidden `*` marks;
  exact `getByLabel` would include the raw marker text. `Create batch` is scoped
  to the dialog.
- App creation returns to the workshop and remounts it so the new batch appears
  unfiltered. The creation test deliberately starts with search/category filters
  and verifies that both reset after submission.
- Success toasts use `role="status"` and mention the toy name or batch creation.
  Invalid quantity exposes native invalidity, `aria-invalid="true"`, or a
  quantity-related alert in the dialog.
- `Search ElfOS` opens a dialog with a field labeled `Search everything` that
  searches created batches. The notification dialog is named `Notifications`.
  Creation, search, notification, and batch-details dialogs close with Escape.

## Latest validation

```sh
npx playwright test tests/e2e/elfos.spec.ts --reporter=list --output=test-results/acceptance --workers=3
```

Latest full run: **70 passed, 0 failed in 38.9s**, with 14 acceptance tests passing
in each of the five projects. This validates the parent's Dialog Escape fix and
mobile-menu display override, including a **single** Escape press after typing
in global search. No remaining application failures were reproduced.

The first five-project run passed 69 tests but Firefox crashed during the test's
`evaluateAll` discovery of native category options. A single-worker recheck
reproduced that browser/automation failure at the same read operation. Option
discovery now uses `role="option"` locators and attribute/text reads rather than
evaluating an option-node array in the page. The isolated Firefox case then
passed, followed by the successful full 70-test rerun. All filtering assertions
remain unchanged; no skips, extra Escape presses, or sleeps were added.

Only `tests/e2e/elfos.spec.ts` and this README were edited. No app files were
modified. Test output remains isolated under `test-results/acceptance/`.

## Snowline Chase 3D arcade

`minigame.spec.ts` and `combat.spec.ts` have **105 passing gameplay tests** across all five projects. They
require a genuine WebGL 2 context on the actual game canvas, nonzero rendered
geometry, and live frame/vehicle data. A missing renderer is a failure, not a skip
or a fake 2D fallback. Models, simulation, controls, scoring, and storage are not
manufactured by the tests. Coverage includes lazy menu/deep-link/search entry,
driving and steering, watch delivery, goblin tags, pause/restart, 320/390px native
pointer controls, context-loss recovery, workspace isolation, and cleanup.

`combat.spec.ts` checks actual twin-gun inputs, five-hit giants, candy/bumper-cleared
protesters, native WebGL palette changes, and the exact seven-hit snowball HP
history through game over and full-HP restart. No combat state or events are injected.

The latest protester-candy adjustment has ten passing changed browser cases across
all five projects, independently proving candy clears and retained car-bumper clears.

`difficulty.spec.ts` adds 20 passing cases across the five projects: Easy preserves
the current eight-goblin game, Medium/Hard mount 16/24 real actors, goals/restoration
scale correctly, restart retains the level, deliberate changes stop/reset the run,
workshop storage remains identical, and the 320px radio settings support native
arrow keys with full-document WCAG checks.

`minigame-accessibility.spec.ts` adds **30 passing** full-document WCAG and native keyboard
tests for the intro, live HUD, pause, reduced motion, and honest WebGL-unavailable
message. It checks actual canvas instructions and 44px touch targets. Headless
window blur/visibility fault injection is explicitly distinguished from native
tab-switch behavior; WebGL context loss/restoration uses the real browser extension.

```sh
npx playwright test tests/e2e/minigame.spec.ts tests/e2e/combat.spec.ts tests/e2e/minigame-accessibility.spec.ts --reporter=list --workers=2
```

See [the arcade notes](../../docs/minigame.md) for unit-test scope, controls, and
limitations. Earlier suite results above describe their original verified release.

### Five arcade upgrades

`arcade-upgrades.spec.ts` adds 55 five-project checks for real shader loading/retry,
radar/targets/threats and district clears, local achievements/records/unlocked paint,
quality changes without resets, 320px HUD/touch settings and full-document axe,
storage-failure isolation, standard Gamepad API handling, and native opt-in audio.
All cases are covered after the affected-case rechecks recorded in
[`docs/arcade-upgrades.md`](../../docs/arcade-upgrades.md); the initial broad commands
are not claimed to have passed cleanly.

Only `elfos-arcade-profile-v1` may change during arcade play. Workshop and foreign
local/session storage remain byte-identical. Native DOM observation records actual
HP, radar, and incoming-warning events even when braking finishes after game over
has removed the projectiles. Controller/failure API injection is explicit; positive
WebGL, simulation, and native audio implementations are never replaced.
