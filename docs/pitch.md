# ElfOS video pitch

**Target:** 2:40 total, including introduction and closing. **Maximum:** strictly under 3:00. The narration below contains 307 spoken words, including a 33-word introduction. Preserve the eight chapter timings as editing targets.

The eight paragraphs match the canonical [`scripts/pitch-narration.txt`](../scripts/pitch-narration.txt). [`scripts/pitch-captions.srt`](../scripts/pitch-captions.srt) contains source timing estimates; the final Andrew captions are generated from actual speech word boundaries. Keep the source text and the narration below synchronized. See [`video-production.md`](video-production.md) for generation and verification details.

## Timed narration

### 0:00–0:22 · Product and AI-tools introduction

Meet ElfOS: less admin, more Christmas. We built this North Pole workspace with OpenCode, powered by GPT-6.1 Sol. React, TypeScript, and Vite bring it to the browser. Vitest and Playwright check the workflows.

### 0:22–0:43 · Reduced motion and dashboard

Prefer less motion? The hero becomes a static sleigh. Switching motion back on never replays its single arrival flight and golden trail. Below, the dashboard brings toy production progress, wish metrics, a sleigh plan, and clear daily priorities into one calm workshop overview.

### 0:43–1:00 · Complete a task

The task checklist turns that overview into action. I can mark a priority task complete and see its state change immediately. That small interaction keeps everyday coordination visible, without another meeting or a separate to-do app.

### 1:00–1:23 · Workshop views and filters

Now into the workshop. Batches are organized into Queued, Crafting, Quality, and Ready. I can switch between a visual board and a compact list, then use search and filters to focus on the work that matters. This is a functional module, not just a presentation screen.

### 1:23–1:47 · Create a batch

Let's create a new batch. I enter the required details and submit. The batch appears in the queue, ready for the next step. The workflow makes the next action obvious and keeps the form short, so an elf can return to making toys instead of managing software.

### 1:47–2:10 · Inspect, advance, and persist

Opening the batch reveals its details. I advance it through crafting and quality to ready, watching the status change. These edits are saved locally in this browser, so a reload preserves the work. There is no account or backend pretending to be live.

### 2:10–2:29 · Mobile and scope

On a narrow screen, the same experience adapts for quick checks around the workshop. Clear labels, readable contrast, and keyboard-friendly controls guide the design. The prototype uses demonstration data; sleigh planning is illustrative, not live routing or a delivery promise.

### 2:29–2:40 · Close

ElfOS connects the overview to real actions, while keeping the North Pole warm and human. Less admin. More Christmas.

## Shot list

| Time | Show and do |
| --- | --- |
| 0:00–0:22 | Begin on the actual production dashboard while the single 4.8-second ArrivalSleigh flight is active. Show its short golden trail and completion; do not restart it for the shot. Credit **OpenCode + GPT-6.1 Sol**, the React/TypeScript/Vite and Vitest/Playwright stack, and **Microsoft Andrew (Neural)**. |
| 0:22–0:43 | At **0:23**, enable the browser's real reduced-motion preference and hold the static sleigh/no moving trail through **0:27**. Restore motion without replay; hold briefly until **0:29**, then move to overview metrics, production progress, route plan, and briefing. Close the briefing before continuing. |
| 0:43–1:00 | Show the checklist clearly and complete one unfinished task. Pause so its changed state is visible. |
| 1:00–1:23 | Open the workshop. Show the board, switch to list, apply a search or filter with a matching result, then clear it. |
| 1:23–1:47 | Open the batch-creation form. Enter valid details, submit, and show the new queued batch. The automated recorder creates “Aurora music box.” |
| 1:47–2:10 | Inspect that batch and advance it through the three transitions to Ready. Close the dialog and reload once to demonstrate persistence. |
| 2:10–2:29 | Show the app in a real 390 × 844 viewport inside the recorder's phone frame. Show readable navigation and the saved batch detail. Use the static motion preference for this new document so the arrival does not repeat. |
| 2:29–2:40 | Return to the dashboard with the static motion preference, or a clean brand frame. End on the tagline without repeating the arrival or adding a long outro. |

**Scope guardrail:** the Flow/PromiseThread diagram is a separate local design study, not an integrated or deployed production feature. Keep it out of this pitch and recording.

## Record and export

### Automated local recording

The selected voice is **Microsoft Andrew (Neural)**, exactly **`en-US-AndrewMultilingualNeural`**. Use the existing isolated **edge-tts 7.4.1** environment; do not substitute Samantha or another voice. Set `PITCH_PYTHON` to the retained interpreter documented in [`video-production.md`](video-production.md), which also covers Chrome/Chromium and full FFmpeg prerequisites.

After the complete project test pipeline passes, check the prerequisites and real UI before the requested full recording:

```sh
# Offline narration prerequisite check; sends no text to Microsoft.
"$PITCH_PYTHON" scripts/generate-andrew-narration.py --check

# Short real-UI preflight, without narration or timed chapter holds.
npm run pitch:record -- --fast

# Full refreshed capture and Andrew generation, only when requested.
npm run pitch:record
```

Full narration generation sends the public canonical script to Microsoft Edge online Read Aloud through the unofficial `edge-tts 7.4.1` client, using the user's approved Andrew voice. This is a video-production workflow, not an app integration. The helper fits all eight spoken chapters to their existing timings and creates word-aligned captions; it does not reuse the old footage or switch voices on failure.

The recorder captures fresh production UI at **1440 × 1000**, including the actual arrival, static fallback, no-replay check, and workshop/mobile journey. A complete successful preflight has **13 UI checkpoints**. A successful full export writes a **local narrated H.264/AAC MP4**, targeting 160 seconds, to `artifacts/pitch-andrew-animated-<timestamp>-<unique>/elfos-pitch-andrew-animated.mp4`, with its SRT and recording/generation reports in the same fresh run directory. Previous videos remain preserved.

**Current status:** the refreshed Andrew animated video is available at https://npapp-dev002.github.io/elf-os/pitch/ and locally at `artifacts/elfos-pitch-andrew-animated.mp4`. The 160-second export passed all 13 checkpoints, full decoding, audio-level checks, and word-aligned caption validation. Public playback/captions were verified in five browser contexts. Watch/listen to the whole pitch before submitting it. Earlier exports are preserved; no submission email has been sent.

### Manual recording and export

If assembling the video manually, retain the approved Andrew narration generated by the workflow in [`video-production.md`](video-production.md), the canonical text, and all eight chapter timings.

1. Finish the implementation and check the actual controls against this script. Adjust any wording that the final interface does not support; never narrate nonexistent functionality.
2. Prefer recording the final deployed prototype. For a local rehearsal, install dependencies with `npm install` and start Vite with `npm run dev`.
3. Use a fresh browser profile for predictable demonstration data. Do not erase unrelated browser storage. Rehearse the batch name, required fields, filters, and three stage transitions before recording.
4. Capture a clean browser window with a screen recorder such as the operating system's recorder or OBS. Aim for readable desktop framing, clear Andrew voiceover, and deliberate pointer movement. Capture the real arrival once and the reduced-motion demonstration at the specified times.
5. Trim pauses and combine the shots. Export an MP4 using H.264 video and AAC audio, ideally 1080p at 30 fps. Avoid tiny text, distracting music, and unnecessary transitions.
6. Watch the exported file from start to finish. Confirm the full runtime is **under 3:00**, audio is intelligible, and the AI-tools introduction is included.
7. Publish the finished video as public or unlisted, then verify its link in a signed-out/private browser. See [`submission.md`](submission.md) for the final handoff.

**Honest AI credit:** OpenCode, powered by GPT-6.1 Sol, coordinated parallel coding agents for the build. Microsoft Andrew (Neural), `en-US-AndrewMultilingualNeural`, supplies provider-generated AI speech through `edge-tts 7.4.1`, not a human recording or impersonation. These are development/video-production credits, not a claim that ElfOS has a live AI backend. This document itself creates no video file, deployment, public URL, or email submission.
