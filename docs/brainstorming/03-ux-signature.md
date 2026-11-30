# ElfOS: signatures, not more dashboard

**Proposals only.** Advantage: useful actions visibly change the existing North Pole workshop. Preserve layout, evergreen/cream/mint, restrained gold, and Manrope/DM Sans. Add no mobile hero height: operational content already sits below it.

## 1. The Worklight — recommended focal experience

**First 10 seconds:** four labelled stage counts and one unfinished batch’s name, destination, and next step make the North Pole workshop a working place, not a seasonal poster.

**Action → meaning:** the existing hero CTA opens that batch’s detail. Opening a batch highlights its corresponding room; **Start crafting**, **Send to quality**, and **Mark ready** move the highlight and update the counts after the state transition succeeds. A ready batch gains one parcel at the door, labelled with its real quantity and destination. Say “Ready for the sleigh,” never “Delivered.” Window light means batches are present, not a fabricated production rate. Keep existing metrics unchanged.

**Access/restraint:** use HTML captions and the existing CTA, not tiny SVG hotspots. Keyboard focus stays on the activated control. On mobile, keep the caption beside the CTA and compress the illustration; no pan or zoom. Reduced motion shows the final room/parcel immediately; otherwise one 250 ms transition, never an idle loop. One warm worklight cue, no animated elves.

**Minimum:** four named SVG window groups, one parcel glyph; counts derived from `batches`, one selected/featured batch ID, transient previous stage. No new persistent schema. **Tradeoff:** integrating labels with the illustration takes careful art direction; too many labels turn it into another chart.

## 2. Midnight Thread — alternative, not another module

**First 10 seconds:** the existing Wish map reads as a captain’s flight folio: North Pole origin, a single numbered journey, generous paper margins.

**Action → meaning:** selecting a region highlights its matching stop and existing departure/readiness details. **Optimize sleigh route** briefly compares a dashed “Before” with a solid “After,” then settles on the existing optimized order. Show **28,640 → 24,520 stardust miles · fixed simulation**; do not imply live optimization. The current spokes do not communicate itinerary order—an ordered path would.

**Access/restraint:** native region/itinerary buttons remain authoritative; no drag-to-route. Reduced motion switches paths instantly. Mobile prioritises the itinerary with a compact map; 44 px targets, no hover-only facts. Use evergreen labels and line styles; gold is decorative, never the sole distinction. One route, no flying sleigh or particle trail.

**Minimum:** reuse map coordinates and `selectedRegionId`/`optimized`; generate two ordered SVG paths. **Tradeoff:** the projection cannot substantiate distance savings; retain explicit simulation language and existing fixed values.

## 3. Pole Postmark — tactile operational proof

**First 10 seconds of batch inspection:** a maker’s label shows batch ID, quantity, destination, and responsible elf—not a success banner.

**Action → meaning:** only after **Mark ready** changes the batch to `ready`, a small evergreen “North Pole · Ready for sleigh” seal appears beside the existing quality confirmation. Keep the factual label visible while the dialog stays open. “Saved on this device” versus “This session only” follows actual storage status. This is acknowledgement, not an audit certificate or proof of shipment.

**Access/restraint:** reduced motion uses a static seal; otherwise a single opacity reveal. Existing button/close keyboard behaviour remains; announce readiness once, not both toast and seal. Mobile stacks the label without covering controls. No wax, torn paper, or stamp sound.

**Minimum:** one original seal SVG, existing batch fields/stage and `saved`; no history database. **Tradeoff:** repeating facts can clutter the detail; the seal must remain subordinate to them.

## Scope and judgment

Ship **Worklight + the tiny Postmark seal**; park Midnight Thread. For 5 PM, prove one batch transition, reload, blocked-storage, keyboard, reduced-motion, and 390 px behaviour before polishing. This targets useful UX (30), ownable causal art (30), small testable AI-assisted implementation (30), and one clear before/after demo (10).

**Do not add:** modules, chat/AI claims, auth/backend work, 3D engines, onboarding tours, snowfall escalation, confetti, streaks, compulsory sound, fake live metrics, or task completion that silently advances production.
