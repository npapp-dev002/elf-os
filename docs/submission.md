# ElfOS submission guide

**Recipient:** zsofia.stepanne.kolozsvari@sap.com  
**Deadline:** 5:00 PM on the challenge submission day; confirm the organizer's timezone.  
**Required:** a publicly accessible interactive prototype and a publicly viewable video pitch under three minutes, including an AI-tools introduction.

**Only the last submission counts.** If you resubmit, send a complete replacement email containing both final URLs; do not rely on links in an earlier email.

This guide does not deploy the app, publish a video, or send email. Replace every placeholder below only after verifying the real links.

## Current submission status

- **Prototype URL — ready:** https://npapp-dev002.github.io/elf-os/ . Deployed and verified in fresh unauthenticated browsers.
- **Video URL — ready:** https://npapp-dev002.github.io/elf-os/pitch/ . Exactly 2:40, with Andrew narration, English captions, and transcript; public playback was verified without authentication. Full human playback review remains outstanding.
- **Email — not sent.** Use both final verified links in the last submission before the deadline.

## Preflight checklist

### Product

- [ ] The ElfOS name, North Pole concept, and “Less admin. More Christmas.” identity are clear.
- [ ] The dashboard and functional workshop module are reachable in the browser.
- [ ] A checklist task changes state when selected.
- [ ] Board/list switching, search, filters, and clearing filters work; empty results are understandable.
- [ ] A valid new batch appears in Queued; invalid required fields show useful feedback.
- [ ] Batch inspection opens and closes correctly; stage changes follow Queued → Crafting → Quality → Ready.
- [ ] Ready is a final stage. A reload preserves the reviewer's batch edits.
- [ ] Desktop and narrow mobile layouts remain usable; keyboard focus, form labels, and dialog dismissal have been checked.
- [ ] The available unit/browser tests have been run, and `npm run build` succeeds. Record any unresolved limitation honestly.

### Access and video

- [ ] The prototype loads over HTTPS in a signed-out/private browser, without login, a password, or deployment protection.
- [ ] Navigation, assets, and refreshing work at the final hosted URL, not just on localhost.
- [ ] A fresh reviewer can complete the workflow using the default sample data. Your localStorage edits are not shared with them.
- [ ] The exported video is strictly under 3:00, including titles and the closing.
- [ ] The video introduces OpenCode and GPT-6.1 Sol and shows real interactions, not only static screens.
- [ ] The published video plays without login or an access-request flow. Public or unlisted is acceptable only if anyone with the link can watch.
- [ ] Both final links have been opened from the email draft in a private window, with no unresolved placeholders.

## Publish the static prototype

Build the app from the repository root:

```sh
npm install
npm run build
```

Vite writes the production site to `dist/`. Publish that output, not the source directory or a localhost address.

### Fast option: Netlify manual deployment

Use Netlify's manual/drag-and-drop deployment flow and upload the **`dist` folder**. Open the resulting HTTPS site and test the complete workflow. Make sure the site is public and keep its actual URL for the email.

### Git-backed Vercel or Netlify

Import the repository into the provider and select the Vite preset, or set:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Output / publish directory | `dist` |
| App backend / environment secrets | None required for this client-side prototype |

Disable any access restriction on the submission deployment. Test the production URL rather than a protected preview link.

### GitHub Pages alternative

The working prototype is already published at https://npapp-dev002.github.io/elf-os/ . `npm run build:pages` builds for `/elf-os/`, and illustrations, logos, fonts, and metadata follow that base. The normal development/root-domain build remains supported. See [github-pages.md](github-pages.md) for future publication and verification. Navigation uses URL hashes, so static hosting does not need an SPA fallback.

Deployment providers and browser origins each have separate localStorage. No hosted service is required for the prototype's demonstration data, and there is no shared multi-user state.

## Publish the video

1. Record and export using [`pitch.md`](pitch.md).
2. Upload the finished MP4 to a video host with public or unlisted viewing, such as YouTube or Vimeo. A file-sharing link is usable only if its permissions allow anyone with the link to view/play it without signing in.
3. Wait for processing to finish. Verify playback, audio, and the complete duration in a private browser.
4. Copy the stable viewing URL, not an editor, upload, local-file, or access-request URL.

## Copy-paste email draft

**To:** zsofia.stepanne.kolozsvari@sap.com  
**Subject:** ElfOS — North Pole platform challenge submission

```text
Hi Zsófia,

Please find my ElfOS submission below.

ElfOS — Less admin. More Christmas.
A warm North Pole workspace connecting a daily dashboard with an interactive
toy-production workshop: search and filters, batch creation, inspection, and
progression from Queued to Crafting to Quality to Ready.

Interactive prototype: https://npapp-dev002.github.io/elf-os/
Video pitch (under 3 minutes): https://npapp-dev002.github.io/elf-os/pitch/

AI tools used: OpenCode, powered by GPT-6.1 Sol, coordinating parallel coding
agents for interface development, interactions, tests, and documentation.

The prototype uses demonstration data and browser-local persistence;
it does not require an account or connect to a live logistics backend.

This email contains my final submission and replaces any earlier submission.

Best regards,
<YOUR_NAME>
```

Before sending, replace the name placeholder, watch/listen to the full pitch, verify both links again, and send before 5:00 PM in the confirmed timezone. **Only the last submission counts.**
