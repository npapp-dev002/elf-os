# ElfOS video pitch

**Target:** 2:40 total, including introduction and closing. **Maximum:** strictly under 3:00. The narration below contains 318 spoken words; rehearse at about 120 words per minute and use the timestamps as editing targets.

The eight paragraphs match the canonical [`scripts/pitch-narration.txt`](../scripts/pitch-narration.txt). Timed subtitles are in [`scripts/pitch-captions.srt`](../scripts/pitch-captions.srt); keep these sources and the narration below synchronized.

## Timed narration

### 0:00–0:22 · Product and AI-tools introduction

Meet ElfOS: less admin, more Christmas. OpenCode, powered by GPT-6.1 Sol, coordinated parallel coding agents. React, TypeScript, and Vite bring it to the browser. Vitest and Playwright check the workflows. AI accelerated development; our product direction stayed focused on clarity, usefulness, and Christmas character.

### 0:22–0:43 · Dashboard

The dashboard gives Santa and the head elves a calm starting point: a personal greeting, a workshop scene, useful metrics, production progress, a sleigh plan, and a short briefing. Evergreen, cream, mint, and gold make it feel like a workshop, not a spreadsheet.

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
| 0:00–0:22 | Start on the dashboard. Add a simple title overlay: **ElfOS — Less admin. More Christmas.** Credit **OpenCode + GPT-6.1 Sol** and show the React/TypeScript/Vite and Vitest/Playwright stack. The automated recorder also identifies its synthetic voice. |
| 0:22–0:43 | Hold the desktop overview, then move slowly toward the metrics, production glimpse, route plan, and briefing. Avoid frantic scrolling. |
| 0:43–1:00 | Show the checklist clearly and complete one unfinished task. Pause so its changed state is visible. |
| 1:00–1:23 | Open the workshop. Show the board, switch to list, apply a search or filter with a matching result, then clear it. |
| 1:23–1:47 | Open the batch-creation form. Enter valid details, submit, and show the new queued batch. The automated recorder creates “Aurora music box.” |
| 1:47–2:10 | Inspect that batch and advance it through the three transitions to Ready. Close the dialog and reload once to demonstrate persistence. |
| 2:10–2:29 | Show the app in a real 390-pixel viewport, using a narrow browser window or the recorder's framed mobile view. Show readable navigation and open a workshop action; keep developer tools out of the shot. |
| 2:29–2:40 | Return to the dashboard or a clean brand frame. End on the tagline without adding a long outro. |

## Record and export

### Automated local recording

With project dependencies installed, run:

```sh
npm run pitch:record
```

The recorder captures the actual local interface, follows the eight-chapter timeline, and uses the canonical narration and captions above. It requires Chrome/Chromium, macOS `say` for synthetic narration, and FFmpeg for the final encode. A successful full run exports a **local narrated MP4** at `artifacts/pitch-*/elfos-pitch.mp4`, targeting 160 seconds, with a recording report in the same printed run directory.

Review the report and watch the whole exported file before using it. A `--check` diagnostic run or a silent fallback is **not** the finished narrated pitch. Running the recorder does not deploy the prototype, upload the video, generate a public URL, or send the submission email; publishing remains a separate step.

### Manual recording and export

1. Finish the implementation and check the actual controls against this script. Adjust any wording that the final interface does not support; never narrate nonexistent functionality.
2. Prefer recording the final deployed prototype. For a local rehearsal, install dependencies with `npm install` and start Vite with `npm run dev`.
3. Use a fresh browser profile for predictable demonstration data. Do not erase unrelated browser storage. Rehearse the batch name, required fields, filters, and three stage transitions before recording.
4. Capture a clean browser window with a screen recorder such as the operating system's recorder or OBS. Aim for readable desktop framing, a quiet microphone, and deliberate pointer movement. Record the mobile segment separately if resizing interrupts the flow.
5. Trim pauses and combine the shots. Export an MP4 using H.264 video and AAC audio, ideally 1080p at 30 fps. Avoid tiny text, distracting music, and unnecessary transitions.
6. Watch the exported file from start to finish. Confirm the full runtime is **under 3:00**, audio is intelligible, and the AI-tools introduction is included.
7. Publish the finished video as public or unlisted, then verify its link in a signed-out/private browser. See [`submission.md`](submission.md) for the final handoff.

**Honest AI credit:** OpenCode, powered by GPT-6.1 Sol, coordinated parallel coding agents for the build. This is a development-tool credit, not a claim that ElfOS has a live AI backend. The automated recorder's voiceover is synthetic macOS speech, not a human-recorded performance. This document itself creates no video file, deployment, public URL, or email submission.
