# Engineering feasibility — connect what already works

**Proposals only. No application changes were made.** This lens inspected the actual `App`, types, workspace store, production, dashboard, and map. Unit tests cover workspace logic and persistence; browser tests already cover the UI. New features still need dedicated regression cases.

## 1. Wish-to-workshop story trail

Choose one fictional wish brief, hand it to the existing production flow, and reflect its linked batch’s progress back in the wish view. This connects screens that currently have partly independent demonstration data.

- **Reuse:** `src/App.tsx` — `submitBatch`, `inspect`, `progressBatch`; `src/lib/workspace.ts` — `createBatch`; `CreateBatch`, `Workshop`, `Dashboard`, and `WishMap`.
- **Needed:** curated wish briefs, an explicit batch link, a prefilled handoff, and status derived from the linked batch. Say **ready for Santa**, not delivered.
- **Preserve:** keep existing workspace v1 records and edits intact. A fixed, read-only sample-to-batch relationship is the lowest-risk cut. Durable new relationships require either a separately validated demo-state key or a tested schema migration; do not hide machine state in free-text notes.
- **Test:** brief-to-input mapping, correct linked batch, creation/navigation, readiness reflection, refresh, missing links after reset, and unchanged customized v1 data.
- **Cut:** one authored wish, not a general inbox, recipient database, free-text AI matching, or multiple plans competing for shared resources.
- **Scope:** the fuller durable version deserves a 1–2 day planning window. That is a suggested timebox, not a guaranteed estimate; do not assume it fits the submission afternoon.

## 2. Explainable exception rescue

Derive a small attention queue from current batch fields. Explain the trigger, open its real detail, and recompute the signal after the existing workflow advances.

- **Reuse:** `Dashboard`, `BatchDetail`, `App.inspect`, `App.progressBatch`; add a pure signal selector in `src/lib/workspace.ts`.
- **Needed:** two transparent rules, such as a high-priority queued batch and a batch waiting for quality review. Use stable ordering; do not invent deadline predictions from display-only `due` strings.
- **Preserve:** derive signals rather than storing duplicate flags. Never silently change priority, dates, other batches, or safety status.
- **Test:** which stages/priorities trigger attention; removal after transition; card → detail → action; cancellation; persistence of unrelated user edits.
- **Cut:** no general planner, automatic reassignment, live AI, or fabricated risk percentages.
- **Scope:** a full polished version deserves a one-day planning window; a tiny derived card is substantially smaller. The thin card alone is useful but less distinctive without the wish story.

## 3. Workshop-aware route rehearsal

Let selected map regions show matching workshop batches and readiness calculated from their actual stage and quantity. Production changes then affect a concrete rehearsal result.

- **Reuse:** pass `batches` and `inspect` from `App` into `WishMap`; keep existing workshop actions and dashboard route entry point.
- **Needed:** a curated destination-to-region lookup and pure ready-quantity calculation. Show empty and unmatched states honestly. Existing map numbers are currently local constants, not a shared operations model.
- **Preserve:** read existing batches; keep region selection and rehearsal order transient. This cut requires no workspace-schema change.
- **Test:** known and unmatched destinations, empty regions, readiness math, and workshop-to-map updates after refresh.
- **Cut:** five existing regions; no geographic optimization, live tracking, or invented new mileage savings.
- **Scope:** allow 1–2 days for the fuller experience. A single linked sample-region panel is the smaller deadline cut.

## Guardrail

Treat storage, cancellation, reset, accessibility, and video matching as part of the feature—not cleanup afterward. One derived causal loop is safer than introducing inventory, cargo, team capacity, and a new persistence schema at once.
