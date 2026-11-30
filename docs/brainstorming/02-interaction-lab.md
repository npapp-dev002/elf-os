# Interaction lab — proposals, not shipped

**North star:** an elf’s decision should travel across the OS. Everything below uses fictional letters, colleague availability, inventory, and rehearsal data. No runtime AI, backend, actual delivery, or children’s personal data.

**Shared accessibility:** all six offer named keyboard/touch buttons; dragging is optional. Reduced motion uses static before/after states and polite status announcements. No timers, sound-dependent clues, or color-only outcomes.

## Six distinctive mechanics

### 1. Wish-to-proof workbench — SELECT
**Trigger → choice → change → payoff:** open a quality-check letter requesting a quiet travelling train → choose assembled (two cargo slots, no recipient setup) or fold-flat (one slot, recipient setup) → approve the fictional sample recipe and ready its one-unit demo batch → layered toy illustration resolves; Workshop and Overview reflect readiness, and Wish Map inherits its cargo footprint.

**Need:** preserve the request’s intent while making an explicit convenience/space tradeoff. **Access:** radio recipes and an Approve button. **Mock/risk:** two SVG variants, fixed recipe metadata, shared batch state; label sample approval, not real manufacturing certification.

### 2. Tabletop sleigh rehearsal — SELECT
**Trigger → choice → change → payoff:** load the approved train into a ten-slot manifest → eleven slots required → consolidate an existing artist-kit crate or return to the bench for fold-flat → commit packing allocations → visible crate footprints fit; Wish Map reports “Rehearsal fits,” Overview updates, and the artist-kit batch gains its packing instruction.

**Need:** discover conflicts before departure without sacrificing a wish. **Access:** select crate, then choose a packing action. **Mock/risk:** CSS slot grid, nine seeded slots, deterministic sums; no physics engine. Bench edits invalidate rehearsal approval so stale readiness cannot survive.

### 3. Mend, don’t discard
**Flow:** inspect a seeded quality fault → replace the axle or repair it with a sleeve → deduct different materials and assign a repair task → toy preview changes, Team gains work, Overview shows the material balance.

**Need:** balance craftsmanship against scarcity. **Access:** inspect/repair buttons. **Mock/risk:** one defect fixture and two recipes; avoid implying that clicking an illustration performs a genuine safety test.

### 4. Borrow a pair of hands
**Flow:** blocked batch requests help → reserve an available specialist or split work with a generalist → change local assignments and task capacity → Team shows the reservation, Workshop loses the blocker, Overview explains the changed queue.

**Need:** coordinate help without a productivity leaderboard. **Access:** selectable colleague cards and confirmation. **Mock/risk:** seeded capacity buckets and reversible assignments; clearly a local planning exercise, not a message sent to coworkers.

### 5. The material commons
**Flow:** open a low-fabric warning → reserve fresh cloth or use compatible offcuts → change inventory reservations and recipe → swatch preview changes; another batch shows exactly what material remains available.

**Need:** expose opportunity cost instead of silently prioritizing one batch. **Access:** swatch radio buttons with text labels. **Mock/risk:** tiny inventory ledger; validate compatibility and never offer an unsuitable substitute simply because it looks festive.

### 6. Set down the work safely
**Flow:** enter Cocoa Corner with unfinished work → park it with a return note or request seeded coverage → save handoff state and a resume bookmark → Team shows the covering task, Dashboard preserves the next step, Cocoa offers “Return to your bench.”

**Need:** make breaks genuinely safe, not another achievement to earn. **Access:** form plus buttons. **Mock/risk:** existing task IDs and one fictional helper; no break penalties, surveillance, or automatic reassignment.

## One coherent 45-second demonstration

- **0–8s:** open the fictional train letter; show why both recipes are valid.
- **8–18s:** select assembled and approve the sample; Workshop moves to Ready.
- **18–30s:** open Wish Map rehearsal; the same train causes **11/10 slots**.
- **30–38s:** consolidate the artist-kit crate; approve **10/10**, no wish removed.
- **38–45s:** Overview shows rehearsal readiness; reopen the artist kit’s new packing note. State: “Your making decision changed the departure plan.”

## Deadline cut

Propose only 1+2 for 5 PM. Extend `WorkspaceState` through `useWorkspace`; derive totals, version persistence, preserve storage fallback. Test cross-screen consistency, invalidation, refresh, and keyboard completion. Premium paper, ink, brass, restrained SVG—not XP or confetti. **30 UX:** reversible choices; **30 creativity:** letter→toy→cargo causality; **30 implementation/AI:** AI-assisted typed rules, assets, tests—not fake live intelligence; **10 presentation:** repeatable conflict and resolution.
