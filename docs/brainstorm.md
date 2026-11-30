# ElfOS: the competitive edge

**Recommendation: The Promise Thread — rescue one wish without losing what it means.**

The working prototype is now public at **https://npapp-dev002.github.io/elf-os/**. The additions below are **proposals, not implemented or deployed features**. Six independent brainstorming lenses and two pressure tests informed this decision. They are not actual jury feedback or research into competitors. No feature can guarantee a win.

## The insight

Equally capable models can generate attractive dashboards, Kanban boards, snow, and chatbots. The useful advantage is an authored experience with **one meaningful decision and an unmistakable consequence**.

ElfOS already looks good and works. Its bigger opportunity is that a toy batch can move without the reviewer understanding which wish it protects. Make the unit of work a promise—not merely a production count.

> **“ElfOS doesn’t just count toys. It keeps the promise attached.”**

## The signature experience

A small card on the existing dashboard says **“One wish needs a little magic.”** It opens a fictional letter:

> **W-017 · Demo wish**
>
> “A train we can build together.”

The painted DIY train kit is delayed. Two valid alternatives preserve the shared building experience. Neither is a finished substitute, an obviously wrong puzzle, or a moral test.

### A real choice, not two cosmetic buttons

The authored rehearsal has **40 bench-minutes and 3 cargo units**. These are explicitly fictional planning allowances, not live availability or predicted production time.

| Plan | Preparation | Cargo | What remains | What the user protects |
| --- | ---: | ---: | --- | --- |
| Compact flat-pack kit | 30 minutes | 1 unit | 10 minutes + 2 units | Cargo space |
| Reusable assembly-tray kit | 10 minutes | 2 units | 30 minutes + 1 unit | Preparation capacity |

Both deliver parts for the same train to build together. Both fit without overtime. There is no universal “best,” kindness score, or child ranking.

**Preview** changes the parcel sketch and shows the exact before/after balances, but changes no saved work. **Commit** records the chosen plan and creates one real, linked demo batch. The existing production controls then take it through Queued → In production → Quality check → Ready to go.

The outcome is derived from that batch, not from a decorative animation:

- **Wishes with a ready match: 0 → 1.**
- The letter’s ribbon reaches the linked toy and its destination/rehearsal panel.
- A small **“North Pole · Ready for Santa”** postmark appears only after the linked batch actually reaches Ready.
- The original phrase **“build together”** remains visible beside the result.

Say **ready for Santa**, never delivered, magically manufactured, or safety-certified.

## Why this is stronger than more features

- **Design/UX:** one understandable problem, two legible options, preview before commitment, and a clear next step.
- **Creativity:** Christmas-native intent, craft, packing, and a promise become one causal experience—not Christmas decoration on enterprise software.
- **Implementation/AI:** the reviewer makes a real choice; different resources remain; an actual batch is created; its status and link survive reload. AI assists the build, not an invented live intelligence claim.
- **Presentation:** the jury can remember one sentence and one before/after, rather than a tour of five pages.

The practical user benefit is preserving a request’s intent when the original plan changes. It is not merely personalization or a cute success screen.

## A 45-second demo

| Time | What the reviewer sees and does |
| --- | --- |
| 0–7s | Read the fictional wish and see the disrupted plan. |
| 7–20s | Compare both valid kits; inspect the different resource balances. |
| 20–30s | Commit one plan and open its real, newly linked batch. |
| 30–40s | Use the normal mock production/review stages; pause on changed labels. |
| 40–45s | See the Ready postmark and ready-match count; reopen the retained link after reload. |

**Opening hook:** “The sleigh can be full—and one wish can still be missing.”

**Closing image:** a cream letter, the retained words “build together,” a gold thread, a little train kit, and its Ready postmark.

Give the story priority over model-name credits. Briefly credit OpenCode/GPT-6.1 Sol, React, TypeScript, Vite, Vitest, and Playwright after the hook or near the end. Any new pitch must demonstrate the implemented, verified behavior; preserve the existing 2:40 recording until a replacement is ready.

## What the pressure test changed

We rejected **assembled train versus build-together kit** for this specific wish: the finished train removes its central activity. Both selected plans must preserve “build together.”

We also cut the third plan that delays another batch. That creates a shared scheduling engine and potentially manipulative urgency. The two resource tradeoffs are sufficient.

The supporting delight is **Postmark only**. Reactive workshop windows (**Worklight**) are a strong alternative, but do not bundle them into this first slice. A full tabletop cargo rehearsal is a later concept, not another requirement.

## Shortlist against the published criteria

Directional fit from 1–5, not jury grades or win probability. Index = 30% UX + 30% creativity + 30% implementation/AI + 10% presentation. Execution quality can reverse this ranking.

| Addition | UX | Creativity | Implementation/AI | Presentation | Index | Main risk |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Promise Thread + one rescue | 4 | 5 | 3 | 5 | **4.1** | New relationship state and cross-screen consistency |
| Worklight + tiny postmark | 4 | 4 | 4 | 4 | **4.0** | Could remain reactive decoration |
| Tabletop cargo rehearsal | 4 | 5 | 2 | 4 | **3.7** | Packing/invalidation scope and a second storyline |

Other useful ideas are recorded in the [session briefs](brainstorming/README.md): repair without erasing a toy’s history, transparent coordinator priorities, shared materials, and a safe Cocoa Corner handoff. Keep them as a backlog, not simultaneous commitments.

## Smallest worthy implementation

- One fictional letter, two immutable plan recipes, one comparison, one commit, one linked batch, one outcome.
- Reuse `App`, `createBatch`, `progressBatch`, `BatchDetail`, `Workshop`, and existing map/dashboard surfaces. No new navigation module is required.
- Return the generated batch ID from the creation handoff. Never infer the link from a name or embed machine state in `note` or `due`.
- Keep workspace v1 and unrelated edits intact. Persist the small `{scenarioId, planId, batchId}` relationship in a separately validated demo key; derive balances from the chosen recipe and readiness from the actual batch stage.
- Prevent duplicate commits. Missing/orphaned links must show recovery choices, not silently create more batches. Handle partial storage failures honestly.
- Use clear HTML text, radio options, large touch targets, native dialogs, and static reduced-motion outcomes. No dragging, sound, or color is required to complete the journey.

**Release checks:** cancellation changes nothing; plans produce distinct balances; the correct batch is linked; existing data is preserved; reload restores the choice; missing links are safe; blocked storage reports session-only behavior; keyboard/mobile completion and public `/elf-os/` asset paths work; Ready cannot be fabricated by merely completing a task.

## Scope and deadline

Planning budgets, not promised implementation estimates. The fuller engineering versions can take days; the authored thin slice is deliberately smaller.

- **Under 60 minutes remaining:** no new feature build. Review/publish the prepared video and submit the verified prototype.
- **60–120 minutes:** timebox only the thin Promise Thread. Keep at least the final 45 minutes for validation, matching video capture/review, redeployment, public playback, and submission. If that buffer is threatened, retain the verified baseline.
- **Ample time:** polish the same one experience. Do not add a general inventory engine, a full wish inbox, or another game.

Do **not** add a generic Santa chatbot, live API integrations needing secrets, heavier snowfall/confetti, compulsory audio, avatar customization, or more independent dashboards just to increase feature count.

## The falsifiable test

Give three unfamiliar reviewers 60 seconds, without narration. At least two should complete a plan and later explain **what their choice changed and why**. If they remember only “a pretty Christmas dashboard,” cannot distinguish the plans, or need coaching, simplify or drop the addition. This test has been proposed, not performed.

**Next build recommendation:** The Promise Thread MVP + one Ready postmark. The app remains the already verified, deployed baseline until implementation is explicitly requested.
