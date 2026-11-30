# Automated ElfOS pitch recording

The recorder captures **the running, interactive app**, not a storyboard. Its final export is **2:40 (160 seconds)**, with H.264 video, AAC narration, and selectable English captions. Nothing is uploaded and no public video URL is created.

## Generated local deliverable

The current workspace contains `artifacts/elfos-pitch.mp4` (5.76 MiB) and `artifacts/elfos-pitch.srt`. The original run is preserved at `artifacts/pitch-2026-11-30T10-48-25-639Z-0U1CwX/`.

Verified: 160-second H.264/AAC export, 10 successful UI checkpoints, zero recording/runtime errors, and non-silent narration (mean −16.2 dB, peak −1.3 dB). Twenty sampled frames were visually reviewed in `artifacts/pitch-contact-sheet.png`. This is not a claim that a human watched and listened to the entire pitch; complete that final review before publishing. No upload, public URL, or email submission has occurred.

**Successful output:** `artifacts/pitch-<timestamp>-<unique>/elfos-pitch.mp4`, with `pitch-narration.aiff`, `pitch-captions.srt`, and `recording-report.json` in the same directory. **Incomplete output:** `pitch-silent.webm` plus the available narration assets; a silent capture is not the final narrated video.

## Run

From the repository root, after installing the project's dependencies:

```sh
npm run pitch:record
```

Chrome must be installed. The script uses installed Chrome first, then Playwright's Chromium if available. If needed, install a browser with `npx playwright install chromium`, or set `CHROME_BIN` to an existing Chrome/Chromium executable. Set `PITCH_HEADLESS=0` to watch the browser while it records.

For a narrated MP4, provide a **full FFmpeg executable with H.264/libx264 and AAC support**:

```sh
FFMPEG_BIN="/absolute/path/to/ffmpeg" npm run pitch:record
```

The script also discovers an already-installed `ffmpeg-static` package or `ffmpeg` on `PATH`. It does **not** install packages or binaries itself. Playwright's own small video-capture helper is not a full replacement for this encoder.

The recorder starts Vite on `127.0.0.1:4173`, or reuses an existing ElfOS server there. It stops **only its own Vite child**, never a server it reused. A server for another app on that port is a clear error, not a reason to kill a process. A fresh, non-persistent browser context gives predictable demo data without clearing anybody's browser storage.

Allow roughly three to four minutes for narration generation, the real-time 160-second capture, and encoding. The **video** is capped at 2:40; script execution time is not video runtime.

## Quick verification and later export

```sh
# Exercise every real UI action without the long reading pauses or TTS.
# Produces a short diagnostic capture, NOT a submission pitch.
npm run pitch:record -- --fast

# --check is an alias for --fast.
# Finish a successful silent recording after FFmpeg becomes available.
# Does not re-record or start Vite; use the directory printed by the first run.
FFMPEG_BIN="/absolute/path/to/ffmpeg" npm run pitch:record -- --export "artifacts/pitch-<timestamp>-<unique>"
```

The quick mode writes `check-capture.webm` and `recording-report.json` into `artifacts/pitch-check-<timestamp>-<unique>/`. An interrupted or failed recording retains `failed-capture.webm` when a browser video was started. These are diagnostic artifacts, not the narrated MP4.

Every run atomically creates a fresh, timestamped directory with a unique suffix under `artifacts/`, so previous recordings are preserved even during concurrent runs or a frozen system clock. `PITCH_OUTPUT_DIR` changes that parent directory, not the per-run naming. A full run contains:

- `elfos-pitch.mp4` — **only when narrated MP4 export succeeds**.
- `pitch-silent.webm` — the actual 1440 × 1000 browser recording, including a few startup frames before trimming.
- `pitch-narration.aiff` — local synthesized speech; chapter-aligned when FFmpeg is available, an untimed standalone reading otherwise.
- `narration-parts/` — eight speech clips and their text, retained for later aligned export.
- `pitch-narration.txt` and `pitch-captions.srt` — portable narration and full-caption sidecars.
- `recording-report.json` — real interaction checkpoints, runtime/asset errors, timing, warnings, and export metadata.

Without FFmpeg, the recorder explicitly reports **SILENT CAPTURE ONLY**. Without macOS `say` or an available voice, it still saves the silent UI capture, narration text, and captions; it does not claim to have made a narrated video. A failed action saves diagnostic footage/report and exits unsuccessfully instead of exporting a misleading final pitch.

## Narration, framing, and scope

`scripts/pitch-narration.txt` is the canonical **318-word, eight-paragraph recording narration**; keep the presentation version in [`pitch.md`](pitch.md) synchronized with it. Its introduction names **OpenCode + GPT-6.1 Sol**, **React, TypeScript, and Vite**, and **Vitest and Playwright**. The default voice is **macOS Samantha, an AI-generated local TTS voice**, not a human recording. The opening on-screen credit also names the development tools, implementation stack, test tools, and AI narration. This is not a claim that ElfOS has a live AI backend.

Speech is generated at 120 words per minute. FFmpeg speeds up a chapter only when necessary, preserves its spoken words, and pads to the shot timings in `pitch.md`. `PITCH_SPEECH_RATE` accepts 100–200; `PITCH_VOICE` selects another already-installed macOS voice and updates its on-screen credit. The SRT's phrase timings are editing estimates within those chapters: review them against the final speech, especially if changing voice or wording.

The desktop capture is fixed at **1440 × 1000**, not falsely labeled 1080p. In the mobile chapter, a production-only phone frame contains a **real, same-origin 390 × 844 iframe running the app**. It shows responsive navigation and the saved batch detail without resizing the recorded canvas into a tiny, left-aligned image. This demonstrates a narrow layout; it is not a claim of touch-device testing. Caption/title and cursor overlays are injected only into the recording's DOM, outside React. They do not alter app source or demo fixtures. Toasts are lifted above the caption for readability.

Actual recorded actions include completing a task, switching board/list, searching and filtering, creating Aurora music box, advancing it through all three stages, reloading to verify persistence, simulated route optimization, and opening the saved batch on a narrow screen. Native dialogs are closed before the next navigation. Checkpoints are written only after the visible outcomes are asserted. Browser exceptions, console errors, and failed local asset responses prevent a final export. The raw capture has a separate 171-second hard cap; final encoding trims startup frames and caps the MP4 at 160 seconds.

## Before submission

1. Watch the **entire exported MP4**, with sound. Automated stream/timing checks are not human visual or audio review.
2. Confirm the AI-tools **and implementation-technologies** introduction, clearly intelligible narration, readable interactions, accurate caption timing, and runtime **strictly under 3:00**. English full captions are selectable, not automatically burned over the production title footer.
3. Keep the demonstration-data, local-storage, and illustrative-route qualifications intact. No account, live backend, or delivery routing is being promised.
4. Upload the final file manually to the chosen public/unlisted hosting service, then verify the link signed out. See [`submission.md`](submission.md). A local artifact path is **not** a submission URL.
