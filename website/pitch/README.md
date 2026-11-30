# Independent pitch watch page

This is a separate static page, not an application route or bundle import. It adds no code, video requests, storage access, or UI changes to the ElfOS app.

## Prepare and verify

```sh
npm run test:pitch-page
```

The preparation script verifies the existing Andrew video’s SHA-256 and export review, then creates a fresh directory under `artifacts/pitch-watch-site-*`. It copies the video, converts the real SRT captions to WebVTT, renders a poster, supplies local fonts, and inserts the transcript from the matching recording—not from a potentially newer script.

The verification script checks five fresh browser contexts: playback, 160-second duration, no autoplay, 39 English caption cues, pause, transcript, download, responsive layout, and axe WCAG 2.1 A/AA. Safari receives the same external WebVTT captions rather than an inconsistent in-band track.

## Publish without changing the app

Copy **only the prepared `pitch/` directory** into the existing `gh-pages` branch. Keep the root index, assets, illustrations, metadata, and licenses untouched. Commit normally; never replace or reset the branch. Existing app publications must retain the independent `pitch/` directory.

The intended public route is `/elf-os/pitch/`; the app remains `/elf-os/`. Video requests happen only when someone visits the watch page. Playback is user-initiated, with native fullscreen/caption controls and a readable transcript. Publishing this page does not send the submission email or claim a full human playback review.
