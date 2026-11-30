# Automated ElfOS pitch recording

The recorder captures **the running production app**, not a storyboard or old footage. The refreshed **2:40 (160-second)** video is generated at `artifacts/elfos-pitch-andrew-animated.mp4`, with the actual one-shot sleigh flight, static reduced-motion fallback, **Microsoft Andrew (Neural)** narration, H.264/AAC, and word-aligned English captions. Nothing is uploaded or deployed by these scripts.

## Verified animation refresh

- Original new run: `artifacts/pitch-andrew-animated-2026-11-30T14-37-05-454Z-Biow0o/`.
- Stable video/captions: `artifacts/elfos-pitch-andrew-animated.mp4` and `.srt`.
- Exactly 160 seconds, with 13 successful UI/animation checkpoints and zero recording errors.
- Andrew uses the warm −5% native rate in seven chapters, including the shorter introduction; the mobile chapter uses +2%. No generated audio is sped up or truncated.
- 39 word-aligned English caption cues preserve all 307 narration words.
- Full video/audio decoding passed; audio mean −17.3 dB and peak −1.2 dB.
- Twenty sampled frames were visually reviewed in `artifacts/andrew-animated-contact-sheet.png`.
- Earlier Samantha and Andrew exports remain byte-for-byte unchanged.

Reports: `artifacts/pitch-andrew-animated-report.json` and `artifacts/pitch-andrew-animated-review.json`. The separate public watch page is now https://npapp-dev002.github.io/elf-os/pitch/ , with verified playback, English captions, and transcript. The recorder itself does not publish; [the watch-page publication](../website/pitch/README.md) adds only an independent `pitch/` directory. Full human playback review and email submission remain outstanding.

## Preserved historical deliverables — not the animation refresh

The current workspace contains `artifacts/elfos-pitch.mp4` (5.76 MiB) and `artifacts/elfos-pitch.srt`. The original run is preserved at `artifacts/pitch-2026-11-30T10-48-25-639Z-0U1CwX/`.

That **prior version** was verified as a 160-second H.264/AAC export, with 10 successful UI checkpoints, zero recording/runtime errors, and non-silent narration (mean −16.2 dB, peak −1.3 dB). Twenty sampled frames were visually reviewed in `artifacts/pitch-contact-sheet.png`. That historical export was not published. The public watch page uses the newer Andrew animation refresh, and still requires a full human watch/listen review before email submission.

The separately generated **prior Andrew version** is `artifacts/elfos-pitch-andrew.mp4` and `artifacts/elfos-pitch-andrew.srt`. Its retained helper/report/README/credit renderer are in `artifacts/pitch-andrew-2026-11-30T13-24-34Z-trlr1a4t/`. That helper reused old UI footage; it is **not** the new animation recording. These files and the voice-preview approval README are read-only and remain unchanged.

**New successful output, after recording:** `artifacts/pitch-andrew-animated-<timestamp>-<unique>/elfos-pitch-andrew-animated.mp4` and `elfos-pitch-andrew-animated.srt`. The parent may make the stable copy `artifacts/elfos-pitch-andrew-animated.mp4` only after verification, without clobbering earlier exports. The recorder itself writes only fresh run directories. **Incomplete output:** `pitch-silent.webm`, text, draft captions, and any partial Andrew assets — not a final narrated video.

## Run

Run the short UI smoke **after ArrivalSleigh is integrated and project tests pass**. Run the full recording only when requested; the parent handles app tests, commits, stable-file backups/copies, and Pages deployment.

```sh
npm run pitch:record -- --fast
```

Chrome must be installed. The script uses installed Chrome first, then Playwright's Chromium if available. If needed, install a browser with `npx playwright install chromium`, or set `CHROME_BIN` to an existing Chrome/Chromium executable. Set `PITCH_HEADLESS=0` to watch the browser while it records.

Andrew requires the isolated **edge-tts 7.4.1** Python environment and a **full FFmpeg executable with H.264/libx264 and AAC support**. The already verified interpreter is:

```sh
export PITCH_PYTHON="/private/var/folders/wp/46c3gkdx4v128ccxlb9d53280000gn/T/opencode/elfos-neural-voice-pxayu0q3/bin/python"

# Offline preflight only: no text is sent to Microsoft.
"$PITCH_PYTHON" scripts/generate-andrew-narration.py --check

# When the parent requests the full refreshed capture:
npm run pitch:record

# If a full FFmpeg executable is not otherwise discovered:
FFMPEG_BIN="/absolute/path/to/ffmpeg" npm run pitch:record
```

The script discovers an already-installed `ffmpeg-static` package or `ffmpeg` on `PATH`. `PITCH_PYTHON` selects the retained interpreter; otherwise the recorder checks that known interpreter, then an existing `python3` with exactly `edge-tts 7.4.1`. It does **not** install packages or binaries itself, and adds no frontend dependencies. Playwright's small video-capture helper is not a full replacement for the encoder.

If the temporary Python environment has been cleaned up, recreate it separately in a new isolated directory:

```sh
VENV="$(mktemp -d "/private/var/folders/wp/46c3gkdx4v128ccxlb9d53280000gn/T/opencode/elfos-andrew-tts-XXXXXX")"
python3 -m venv "$VENV"
"$VENV/bin/python" -m pip install "edge-tts==7.4.1"
export PITCH_PYTHON="$VENV/bin/python"
```

The recorder starts Vite on `127.0.0.1:4173`, or preferably reuses an existing ElfOS server there. Its own child gets `ELFOS_VITE_CACHE_DIR=node_modules/.vite-recording` to avoid optimizer-cache collisions with the isolated study server. It stops **only its own Vite child**, never a server it reused. Another app on that port is an error, not a reason to kill a process. A fresh, non-persistent browser context gives predictable demo data without clearing anybody's browser storage.

Allow several minutes for online neural generation, the real-time 160-second capture, and encoding. The **video** is capped at 2:40; script execution time is not video runtime.

## Quick verification and later export

```sh
# Exercise every real UI action without the long reading pauses or TTS.
# Produces a short diagnostic capture, NOT a submission pitch.
npm run pitch:record -- --fast

# --check is an alias for --fast.
# Finish only a successfully verified NEW animated capture.
# Does not re-record/start Vite; an Andrew retry gets a fresh narration subdirectory.
PITCH_PYTHON="$PITCH_PYTHON" npm run pitch:record -- --export "artifacts/pitch-andrew-animated-<timestamp>-<unique>"
```

Quick mode writes `check-capture.webm` and `recording-report.json` into `artifacts/pitch-check-<timestamp>-<unique>/`. It sends no narration text and uses no TTS. It waits for the real flight's completion event, not 160 seconds of shot holds. Missing hero integration is explicitly incomplete (exit code 2), never a passing refreshed-video claim. A failed recording retains `failed-capture.webm` when video started. These are diagnostics, not the narrated MP4. `--export` refuses historical/unrelated directories and refuses to overwrite existing MP4/SRT outputs.

Every run atomically creates a fresh, timestamped directory with a unique suffix under `artifacts/`, so previous recordings are preserved even during concurrent runs or a frozen system clock. `PITCH_OUTPUT_DIR` changes that parent directory, not the per-run naming. A full run contains:

- `elfos-pitch-andrew-animated.mp4` and `elfos-pitch-andrew-animated.srt` — **only when the refreshed export succeeds**.
- `pitch-silent.webm` — the actual 1440 × 1000 browser recording, including a few startup frames before trimming.
- `pitch-narration-andrew.wav` — exactly 160 seconds of chapter-aligned, loudness-normalized Andrew speech at 48 kHz mono.
- `narration-parts/` — eight chapter texts, raw MP3/WAV attempts, and real WordBoundary JSONL metadata.
- `pitch-narration.txt`, `pitch-captions.srt`, and `caption-timings.json` — canonical text and **actual word-aligned** captions.
- `pitch-captions-draft.srt` — copy of the source editing estimates; **not** used as the final Andrew caption track.
- `generation-report.json` — provider/version, exact voice, native synthesis rates, non-silent chapter checks, and caption provenance.
- `recording-report.json` — real interaction checkpoints, runtime/asset errors, timing, warnings, and export metadata.

If Andrew, its network service, Python, or FFmpeg fails, the recorder reports **SILENT CAPTURE ONLY** and retains available assets. There is **no Samantha or different-voice fallback** and no false narrated-video claim. A later `--export` retries the same Andrew voice in a new subdirectory, preserving partial attempts. Failed UI/animation checks prevent export.

## Narration, framing, and scope

`scripts/pitch-narration.txt` is the canonical **307-word, eight-paragraph recording narration**, with a shorter **33-word introduction**; keep [`pitch.md`](pitch.md) synchronized. It retains **OpenCode + GPT-6.1 Sol**, **React, TypeScript, and Vite**, and **Vitest and Playwright**. The selected voice is exactly **`en-US-AndrewMultilingualNeural`**, credited on screen as **Microsoft Andrew (Neural)**. It is provider-generated AI speech, not a human recording or impersonation of a real person. No live AI backend is being claimed for ElfOS.

The public app-concept narration text is sent to **Microsoft Edge online Read Aloud via the unofficial `edge-tts 7.4.1` client**, following the user's existing approval and Andrew voice selection. This is a video-production workflow, **not an app integration**. No child data, browser storage, private workshop records, or old video is sent. The unofficial service's future availability is not guaranteed.

`scripts/generate-andrew-narration.py` reuses the preserved helper's native-rate fitting and real word-boundary alignment logic, not its old footage. Andrew starts at the approved warm **−5%** native rate. A chapter is re-synthesized only if necessary, up to +20%, to retain all spoken words and 400 ms of tail space. No waveform speed-up is applied. Eight chapters are padded with 180 ms leading delays and composed to exactly 160 seconds. Final captions come from their actual WordBoundary offsets, preserve every source word, and use at most two 42-character lines. The shorter intro avoids the old 44-word introduction's unnecessarily brisk pacing; inspect the reported actual rates after generation.

The desktop capture is fixed at **1440 × 1000**, not falsely labeled 1080p. In the mobile chapter, a production-only phone frame contains a **real, same-origin 390 × 844 iframe running the app**. It shows responsive navigation and the saved batch detail without resizing the recorded canvas into a tiny, left-aligned image. This demonstrates a narrow layout; it is not a claim of touch-device testing. Caption/title and cursor overlays are injected only into the recording's DOM, outside React. They do not alter app source or demo fixtures. Toasts are lifted above the caption for readability.

The opening starts at a clean hero paint **while the real flight is active**. It never restarts/cancels that greeting for a shot. Normal motion plays the 4.8-second arrival once per document with a golden trail, then removes it. The recorder observes native `animationstart`/`animationend` events, verifies one completion with zero loops, and checks the real gold trail. At 23–27 seconds it switches the browser's real reduced-motion preference and verifies the static sleigh/no moving trail. Motion is re-enabled without replay, held briefly, and checked again before the metrics scroll. New-document mobile/closing frames use the static preference so the pitch does not repeat the greeting in each document.

All prior workflow checkpoints remain: task completion, board/list, search/category filter, valid Aurora music box creation, all three stage advances, reload persistence, simulated route optimization, and saved detail in a narrow viewport. Together with the three hero checks, a complete smoke has **13 successful checkpoints**. Native dialogs close before navigation. Missing animation, broken UI, console/runtime/asset errors, or narration/caption failures prevent a final export. The raw capture has a separate 171-second cap; the MP4 is capped at 160 seconds, fully decoded, and checked for H.264/AAC/captions and non-silent, non-clipping speech. These checks are not full human review.

The workshop-flow prototype is an **isolated design study**; Promise Thread remains a brainstorm proposal. Neither is a production feature. The recorder never navigates to the study, demonstrates it, or claims either is deployed/integrated. It stays on the production dashboard/workshop/map experience.

## Before submission

1. Watch the **entire exported MP4**, with sound. Automated stream/timing checks are not human visual or audio review.
2. Confirm the actual one-shot flight/golden trail, readable static fallback, **Microsoft Andrew (Neural)** credit, AI-tools/technologies introduction, intelligible speech, actual caption timing, and runtime **strictly under 3:00**. Full captions are selectable, not burned over the production footer.
3. Keep the demonstration-data, local-storage, and illustrative-route qualifications intact. No account, live backend, or delivery routing is being promised.
4. Open https://npapp-dev002.github.io/elf-os/pitch/ signed out and review the published playback/captions. Both submission URLs are now ready; see [`submission.md`](submission.md). A future regenerated export needs a separately verified watch-page update—recording alone does not replace the published video.
