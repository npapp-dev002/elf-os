# ElfOS

**Less admin. More Christmas.**

## Purpose

ElfOS is a calm operations workspace for the North Pole. It helps Santa and the elves understand what needs attention, turn that overview into action, and move toy batches toward delivery readiness without drowning the workshop in administration.

The product connects two things: **a reassuring daily overview** and **a working toy-production module**. Its character comes from warmth and visible progress, not from decorating an enterprise dashboard with snowflakes.

## People and their jobs

| Persona | What they need | How ElfOS helps |
| --- | --- | --- |
| Head elf / workshop coordinator | See priorities and spot work needing attention | Dashboard metrics, checklist, production glimpse, and a short briefing |
| Crafting lead | Find a batch and move it through the workshop | Search, filters, board/list views, batch inspection, and explicit stage changes |
| Santa / delivery lead | Understand readiness without opening every batch | A readable overview and an illustrative sleigh-route plan |

## Brand and experience

- **Promise:** less administration, more time making wishes come true.
- **Visual language:** warm cream surfaces, evergreen text, mint accents, and restrained gold highlights; a friendly workshop illustration anchors the dashboard.
- **Voice:** short, encouraging, specific. Explain the next action instead of displaying technical jargon.
- **Product principle:** make priorities and progress visible. Do not imply surveillance, real-time logistics, or intelligence the prototype does not provide.

## Screens and meaningful interactions

### Dashboard: start the day with confidence

A greeting, workshop hero, metrics, production glimpse, checklist, sleigh plan, and briefing establish the day's context. The checklist is interactive: completing a task changes its visible state. Navigation into the workshop connects the overview to work rather than leaving the dashboard as a static presentation.

### Workshop: move toys, not paperwork

- **Board and list:** two views of the same batches, suited to stage-based planning or compact scanning.
- **Search and filters:** narrow the collection without changing the underlying work; provide a clear way back to the full collection.
- **Create a batch:** a short form collects required details; a successful submission adds a batch to **Queued**.
- **Inspect a batch:** selecting a card or row opens its details without losing the surrounding context.
- **Advance production:** move one step at a time through **Queued → Crafting → Quality → Ready**. Ready is the final stage; advancement is a deliberate user action, not an automatic certification of toy safety.
- **Local continuity:** batch changes are stored in this browser using localStorage and survive a reload.

## UX and accessibility principles

- Give the overview a clear hierarchy, with important information readable before secondary detail.
- Keep stage names and action labels visible; never use color as the only status signal.
- Use semantic headings, labeled inputs, real buttons, readable contrast, and visible keyboard focus.
- Make dialogs keyboard-operable: move focus inside, close with Escape, and return focus to the trigger.
- Show validation and empty states in plain language; do not leave users guessing whether an action succeeded.
- Adapt cards, navigation, forms, and dialogs to narrow screens without hiding essential actions.
- Respect reduced-motion preferences. Treat accessibility as an acceptance criterion, not an unverified compliance claim.

## Prototype boundaries and success

This is a client-side React prototype with demonstration data, not a connected logistics system. It has no backend, accounts, shared team state, live route optimization, or real delivery guarantees. Local data belongs to the current browser and origin; another reviewer starts with their own sample state. AI tools assisted development; the prototype does not claim an AI service inside the product.

The core demo succeeds when a reviewer can understand the dashboard, complete a task, find a batch, create one, inspect it, advance its stage, and reload without losing their batch edits. The same core journey should remain usable on mobile and by keyboard.
