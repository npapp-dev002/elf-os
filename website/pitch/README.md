# Independent pitch watch page

**Live:** https://npapp-dev002.github.io/elf-os/pitch/

This is a separate static page, not an application route or bundle import. It adds no code, video requests, storage access, or UI changes to the ElfOS app.

## Prepare and verify

```sh
npm run test:pitch-page
```

The preparation script verifies the existing Andrew video’s SHA-256 and export review, then creates a fresh directory under `artifacts/pitch-watch-site-*`. It copies the video, converts the real SRT captions to WebVTT, renders a poster, supplies local fonts, and inserts the transcript from the matching recording—not from a potentially newer script.

The verification script checks five fresh browser contexts: playback, 160-second duration, no autoplay, 39 English caption cues, pause, transcript, download, responsive layout, and axe WCAG 2.1 A/AA. Safari receives the same external WebVTT captions rather than an inconsistent in-band track.

## Publish without changing the app

Copy **only the prepared `pitch/` directory** into the existing `gh-pages` branch. Keep the root index, assets, illustrations, metadata, and licenses untouched. Commit normally; never replace or reset the branch. Existing app publications must retain the independent `pitch/` directory.

The public route is `/elf-os/pitch/`; the app remains `/elf-os/`. Video requests happen only when someone visits the watch page. Playback is user-initiated, with native fullscreen/caption controls and a readable transcript. Publishing this page does not send the submission email or claim a full human playback review.

## Verified publication

- Published only ten new files under `pitch/` on `gh-pages` commit `53f456b4a8608e1b8ff1b0d7ccd2490ad8ec1298`.
- Every existing application blob and path was verified unchanged before pushing.
- [Pages deployment succeeded](https://github.com/npapp-dev002/elf-os/actions/runs/46449364486).
- Five public browser contexts verified actual playback, 160-second duration, 39 English caption cues, pause, download, transcript, no autoplay, and no horizontal overflow; axe reported zero violations.
- Public video range requests return HTTP 206 with `video/mp4`; captions are served as `text/vtt`.
- The existing app’s hosted verification passed again.

Evidence: `artifacts/pitch-watch-hosted-check.json` and `artifacts/pitch-pages-publication.json`.
