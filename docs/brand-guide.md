# ElfOS brand guide

## The idea

**North Pole magic, thoughtfully organised.** ElfOS makes a complicated season feel calm, capable, and cared for. The identity should feel like beautiful workshop stationery: warm paper, an evergreen stamp, a little gold, and generous breathing room. Not a corporate dashboard dressed in Christmas clip art.

- **Promise:** Make room for wonder.
- **Supporting line:** Small details. Big magic.
- **Personality:** Thoughtful, quietly playful, reassuring, precise.
- **Name:** Use **ElfOS** in prose. The drawn wordmark is **elfOS**, with lowercase `elf` and uppercase `OS`.

## Assets

| File | Purpose |
| --- | --- |
| `public/brand/elfos-mark.svg` | Transparent, square 64 × 64 mark; designed to remain legible at 24 px. |
| `public/brand/elfos-mark-light.svg` | Dark-background variant with the same 64 × 64 geometry, a fresh mint tree, and the original gold star. |
| `public/brand/elfos-logo.svg` | Transparent 268 × 72 horizontal lockup. The bespoke wordmark is editable vector outlines, not font-dependent text. |
| `public/brand/og-card.svg` | 1200 × 630 pitch/social artwork. Brand lettering is outlined; campaign copy is live, editable SVG text. |
| `public/brand/og-card.png` | Raster export used by the application’s Open Graph metadata. |

Vite serves these at `/brand/elfos-mark.svg`, `/brand/elfos-mark-light.svg`, `/brand/elfos-logo.svg`, and `/brand/og-card.svg`.

## Palette

| Name | Hex | Role |
| --- | --- | --- |
| Workshop paper | `#f7f8f4` | The primary canvas. Warm, light, and never stark blue-white. |
| Evergreen | `#163f35` | Headings, body text, navigation, primary actions, and the logo. |
| Fresh mint | `#c7e7ce` | Gentle highlights, selected states, success surfaces, and supporting illustrations. |
| North Star gold | `#d9b56b` | Small moments of warmth: the star, a fine rule, a special detail. |
| Winter berry | `#ae5056` | A sparing contrast accent; also suitable for important or overdue states. |
| Quiet ink | `#61736a` | Supporting neutral for secondary text on workshop paper. |

Let paper dominate, with evergreen doing the structural work. Mint should feel like a soft welcome, not a neon status light. Gold and berry are finishing touches, not large competing panels.

### Application refinements

The working UI uses `#245c46` for primary buttons, `#21392f` for body ink, `#62715e` for small supporting text, and `#a04c50` for priority-badge ink. These darker supporting shades preserve the identity while improving text contrast on cream and tinted surfaces. The formal SVG artwork retains the core palette above.

### Accessible combinations

- Evergreen on paper: **10.96:1** contrast. Evergreen on mint: **8.77:1**. Both support normal text comfortably.
- Berry on paper: **4.82:1**. Quiet ink on paper: **4.72:1**. Keep these text colours fully opaque.
- Gold on paper is only **1.83:1**: use it decoratively, never for essential text, focus indicators, or the sole boundary of a control.
- Use evergreen text on mint badges and paper text on evergreen actions. Do not use white text on mint.
- Status must have a label and, where helpful, an icon; colour alone must not carry meaning.

## Typography

**Manrope** for headings and expressive display copy. **DM Sans** for body copy, controls, tables, and supporting labels. The application bundles both through Fontsource and serves the fonts locally; it makes no Google Fonts or other third-party requests.

```css
/* Suggested tokens; font loading belongs to the application. */
--font-heading: "Manrope", "Avenir Next", system-ui, sans-serif;
--font-body: "DM Sans", "Avenir Next", system-ui, sans-serif;
```

- Headings: Manrope 600–700; slightly tight tracking (`-0.025em` to `-0.04em`) for large display copy.
- Body and controls: DM Sans 400–600; natural tracking and a comfortable 1.45–1.6 line height.
- Small overlines: DM Sans 600, 11–12 px, uppercase with about `0.12em` tracking. Use sparingly.
- Data: use tabular numerals when comparing quantities. Make primary toy names and summary values prominent; compact supporting labels need verified contrast and comfortable spacing. Touch-screen form inputs use 16 px to avoid browser auto-zoom.
- The formal wordmark is original outline artwork. Use that asset for presentations and formal lockups. The application’s compact display name follows its `elfOS` casing in Manrope alongside the supplied light mark.

## Logo system

The mark is a two-tier evergreen with softly resolved corners and a four-point **North Star**. Its solid silhouette, open spacing, and sturdy trunk keep it recognisable at small sizes. The star is the only flourish; no face, bells, or decorative snowflakes are needed.

- Use the **horizontal lockup** for the application masthead, a landing-page header, and presentations. Minimum width: **120 px**.
- Use the **square mark** for compact navigation, avatars, app icons, and favicon contexts. Minimum display size: **24 × 24 px**; prefer 32 px or larger where space allows.
- Clear space: at least **one quarter of the mark's width** around the visible logo. For the 64 px master mark, this is 16 px.
- Keep the supplied proportions, letter spacing, and star-to-tree relationship. Do not stretch, rotate, add shadows to, or place the logo in a busy photograph.
- Primary artwork belongs on paper, white, or mint. Use **`elfos-mark-light.svg`** directly on the evergreen (`#163f35`) sidebar or other dark surfaces: its mint (`#c7e7ce`) tree has **8.77:1** contrast against evergreen, with the gold star unchanged. The horizontal lockup still needs a paper/mint container or a deliberate inverse version.
- A single-colour production version may use evergreen throughout, including the star. Never apply a blanket CSS inversion filter to the two-colour logo.

## Visual language

- **Paper-first:** generous margins, uncluttered layouts, light separators, and softly rounded cards. Corners should feel crafted rather than bubbly.
- **Christmas, quietly:** a North Star, evergreen silhouettes, a route to the Pole, or a field-note label can provide seasonal character. One motif per area is enough.
- **Warm detail:** small gold rules and the occasional berry dot. Avoid candy-cane borders, bright red/green gradients, heavy snowfall, novelty fonts, and emoji as the main identity.
- **Useful before decorative:** readable work lists, clear action labels, and obvious priorities. Illustration must not distract from the workshop's next step.
- **Motion:** short, gentle transitions; respect reduced-motion preferences. Snow is optional, subtle decoration with an off switch, never mandatory. Avoid distracting, high-frequency sparkle.

## Voice and tone

Sound like a capable workshop partner with good cheer—not a sales deck, a children's cartoon, or a stream of elf puns. Be warm in introductions and exact when someone has work to do.

| Instead of | Use |
| --- | --- |
| “Leverage festive operational synergies” | “Bring the workshop together.” |
| “Ho-ho-hold on, elf!” | “One moment. We’re getting that ready.” |
| “Awesome! Magical task success!” | “Packed and ready.” |
| “Something went wrong!” | “We couldn’t save this change. Please try again.” |
| “Crush your productivity goals” | “A little more room for the big night.” |

Save the whimsy for empty states, helpful encouragement, and campaign headlines. Errors, deadlines, quantities, and action labels should always be plain and clear. Do not claim that a delivery, save, or workflow is complete until the product confirms it.

## SVG and social usage

All supplied SVGs include a `<title>`, a `<desc>`, and an accessible image role. They contain no scripts, external images, or remote font references. Logo geometry is self-contained.

- For an `<img>`, provide the appropriate HTML alternative text: `alt="ElfOS"` for a linked logo. Use `alt=""` for a redundant decorative mark next to an already accessible brand name.
- If inlining an asset more than once in the same document, prefix its IDs and update its `aria-labelledby`, filter, and local `href` references to prevent collisions.
- The social artwork uses editable Manrope/DM Sans text with local sans-serif fallbacks. Load the chosen fonts before exporting if exact campaign typography matters.
- Most social platforms do **not** accept SVG as an Open Graph preview. Export `og-card.svg` to a **1200 × 630 PNG** and point `og:image` at that exported image. The SVG remains the editable master.
