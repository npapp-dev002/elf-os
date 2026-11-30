# Clickable Christmas workshop: investigation

## Recommendation

Add **Workshop floor** as a third local view, preserving bulk board/list. Recommend **North Star Workshop**: four illustrated Christmas stations along a numbered path. Clicking reveals phase content below; stations navigate, never advance batches.

| Approach | Strength | Tradeoff |
| --- | --- | --- |
| Linear conveyor | Clear sequential phases; simplest layout. | Risks a factory dashboard with festive decoration. |
| **Christmas workshop floor** | Memorable story, purposeful SVG illustrations, clear selection. | Keep it shallow and ordered, not an isometric game map. |
| Rail map | Excellent compact scanning. | Less workshop character; intersections imply unsupported branching. |

Use warm paper, evergreen structure, mint selection, restrained berry/gold, and existing Manrope/DM Sans. Coherent SVG vignettes—wish desk, workbench, inspection lamp, parked sleigh—provide Christmas character. Follow `docs/brand-guide.md`: gold stays decorative, never essential text/focus; avoid novelty fonts and distracting snowfall.

| Station nickname | Visible canonical phase | Existing stage |
| --- | --- | --- |
| Wish Desk | Queued | `queued` |
| Maker’s Bench | In production | `crafting` |
| Care Corner | Quality check | `quality` |
| Sleigh Bay | Ready to go | `ready` |

Nicknames are presentation only, not additional statuses or integrations.

## Recommended interaction flow

1. Choose **Workshop floor**. Keep four stations visible. **All batches** shows the overview and combined list; otherwise retain the selected phase.
2. Click a station to set shared `activeTab`, highlight it, and reveal a named phase panel. Keep search/category controls; hide redundant stage tabs here and provide **All batches** nearby.
3. Open a batch through `onInspect(batch)` to use the existing detail dialog. Station clicks never change progress.
4. Advance explicitly: **Start crafting**, **Send to quality**, then **Mark ready**. Floor quality actions first offer **Review checks** via `onInspect`; preserve safety/quality confirmation before the dialog’s **Mark ready** (`src/components/BatchDetail.tsx:48–54`). No automatic approvals, skipped phases, or bulk safety shortcuts.
5. After advancing, update counts from current batches, announce the existing demo transition, and stay at the selected station. **Ready to go** is terminal: inspect only, never “Delivered.”

## Actual code and integration seams

- `src/components/Workshop.tsx:30–83,332–335`: props provide `batches`, `onAdvance`, `onCreate`, `onInspect`; extend local `'board' | 'list'` view to `'floor'`. `StageFilter` excludes `queued`, and `TABS` omits it: include every `BatchStage` and add Queued for board/list. No separate `selectedStation` state.
- `src/components/Workshop.tsx:129–320`: private `BatchAction`, `BatchCard`, and `BatchList` supply inspection, quantities, assignment, priority, destination, progress, and actions. Reuse `BatchList` within this file: these are not importable exports. Add opt-in floor quality-action handling, retaining board/list defaults. Reuse `STAGE_ORDER`, `STAGES`, helpers and `src/components/Workshop.css`; avoid another canonical dictionary (`src/data.ts` already exports labels/actions).
- `src/App.tsx:146–159,221,235` owns inspection, transitions, creation and details; `src/lib/workspace.ts:7–15` owns sequential demo advancement. Keep callbacks/schema unchanged. Creation increments `workshopKey`, remounting Workshop and resetting local view/filters; MVP retains this behavior.

## Filtering and counts

Reuse `src/components/Workshop.tsx:337–367`: `searchedBatches` applies category and every word from local `search` plus optional `searchQuery`; `filteredBatches` applies the single `activeTab` stage filter. App currently omits `searchQuery`.

Station/tab counts derive from **searchedBatches**, not `batchesByStage` (currently grouping stage-filtered results). Panel/result count uses **filteredBatches**. Count batches, not toys: initial data has eight batches, two per phase. Render nodes from `STAGE_ORDER`, not stage-restricted `visibleStages`. View switching retains filters.

## Empty states, access and risks

Render the floor before the zero-results guard (`src/components/Workshop.tsx:504`); handle emptiness inside its panel. Zero-count stations remain clickable. Distinguish empty phases, filtered-out results, and an empty workspace with **Create first batch**. `clearFilters` resets local filters only; `searchQuery` belongs to its owner.

| Risk | MVP mitigation / validation |
| --- | --- |
| Divergent selection/counts | One `activeTab`; shared search pipeline; verify Queued and category/search combinations. |
| Vanishing action focus | Keep station focus on selection; after advancement, focus the next row or selected station. `src/components/Dialog.tsx:28` restores only connected launchers: provide a station fallback. |
| Mouse-only SVG map | Native buttons in an ordered list; visible labels/counts, `aria-pressed`, `aria-controls`, named panel; Tab/Enter/Space, no focus trap. |
| Tiny mobile hotspots | Four across on desktop, numbered vertical path at narrow container widths; existing list reflows to cards. Check 320px and zoom; target at least 44px controls. |
| Motion/contrast overload | Static MVP; respect reduced motion for later transitions. Use strong focus rings; announce concise result changes, not the entire panel. |

## Scope and validation status

**MVP:** four SVG stations, shared filtering/counts, phase panel, existing inspect/create/advance flow, empty states and keyboard/mobile checks. **Stretch:** restrained connector transitions, priority summaries, optional session-only view retention; no new persistent schema, backend, API, or delivery tracking.

**Try the isolated study:** http://localhost:5180/prototypes/workshop-flow/ . Start it with `npm run dev -- --port 5180` if the local server is no longer running.

The study uses four illustrated stations and cloned `INITIAL_BATCHES`, never workspace storage. Its display names are **Wish intake**, **Maker’s bench**, **Care corner**, and **Sleigh dock**, with canonical production labels always visible. All **85 tests passed** across five browser projects: phase contents, counts, filters, advancement, inspection/Escape, keyboard, 320/390/1440px layouts, reset/reload isolation, and full-study WCAG audits including strict contrast review.

The recommendations above describe a possible integration; the study itself remains separate and **is not deployed or installed in the production Workshop**. The requested hero sleigh animation is a different, production change. Public `https://npapp-dev002.github.io/elf-os/` is not this experiment. No jury feedback or winning guarantee is claimed.
