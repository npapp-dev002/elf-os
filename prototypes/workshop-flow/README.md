# Workshop flow · concept preview

An isolated interactive design study, **not a production feature or deployment**. It explores four clickable Christmas stations: Queued / Wish intake, In production / Maker’s bench, Quality check / Care corner, and Ready to go / Sleigh dock.

## Open locally

From the repository root:

```sh
npm run dev -- --port 5180
```

Open **http://localhost:5180/prototypes/workshop-flow/**. No separate installation or root Vite configuration change is needed.

## Try the study

- Choose any station to update the same batch panel below the diagram. In production is selected initially.
- Search by toy name, batch ID, destination, or assigned elf, or choose a toy category. Filters apply across all stations; station batch and toy counts match the filtered collection.
- Select a batch’s name to inspect it in the existing `BatchDetail` dialog. The dialog receives the current batch by ID, so its stage and progress stay live as the sample batch advances.
- Use the existing stage action labels to move a batch. Counts update, but the selected station does not change. Feedback offers an explicit **View next station** action.
- Moving a card restores focus to the neighboring card action, or the current panel heading when the station becomes empty. Closing an inspector restores its launcher, with the same logical fallback if the batch has moved.
- **Reset preview** restores the eight starting batches, clears filters, and selects In production. Reloading also starts fresh.

## Isolation and accessibility

`FlowStudy.tsx` clones `INITIAL_BATCHES` into component state and uses only the pure `advanceBatch`, `batchProgress`, and `initials` helpers. It does not import the workspace hook or access browser storage. No existing app, workspace store, public asset, package manifest, or deployment configuration is changed.

The inspector is reused without changing its source. A scoped preview notice explicitly says that sample moves do not verify quality, schedule delivery, or update the live workshop. Production-specific quality/ready confirmation notices are hidden only within this study.

Stations are native buttons in the **Production stations** group, with `aria-pressed` selection and visible canonical phase names. Artwork and the gold wooden conveyor are decorative. Mobile uses a compact vertical rail with 64px artwork; batch inspection and actions retain 44px targets. Native dialog behavior, labeled filters, live preview feedback, clear empty states, and reduced-motion preferences are preserved.

All study styles are scoped with the `flow-` prefix. `main.tsx` loads the existing shared dialog styles and the Latin DM Sans / Manrope font files. Station illustrations are local SVGs in `assets/`: `wish-intake.svg`, `maker-bench.svg`, `care-corner.svg`, and `sleigh-dock.svg`.

## Check the study sources

```sh
npx tsc -p prototypes/workshop-flow/tsconfig.json --noEmit
npx eslint prototypes/workshop-flow/FlowStudy.tsx prototypes/workshop-flow/main.tsx
npm run test:flow
```

The separate prototype TypeScript configuration does not add the study to the production build. The optional live Elf OS link opens the existing deployed site in a new tab; this study itself is local only.

## Verified study

All **85 browser tests passed** across desktop Chromium, Firefox, WebKit, and mobile Chromium/WebKit. This covers every station, filtering, advancement/counts, detail/Escape behavior, keyboard operation, 320/390/1440px layouts, reset/reload, and preservation of sentinel workspace storage. Full-study axe checks retain contrast rules and require incomplete contrast results to be resolved; mobile rail/number layering and text backgrounds were corrected without removing the Christmas artwork.

`npm run test:all` also runs this study suite. It does not make the study a production view or deploy it to Pages.
