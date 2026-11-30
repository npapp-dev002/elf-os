"""Generate new Andrew narration/captions only; never read or reuse existing video.

Reuses the proven native-rate fitting and WordBoundary alignment approach from
the user's preserved Andrew helper. That helper and its artifacts stay read-only.
"""

import argparse
import asyncio
from array import array
import hashlib
import html
from importlib.metadata import PackageNotFoundError, version
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import textwrap
import wave


ROOT = Path(__file__).resolve().parents[1]
VOICE = "en-US-AndrewMultilingualNeural"
VOICE_CREDIT = "Microsoft Andrew (Neural)"
CLIENT_VERSION = "7.4.1"
REVISION = "andrew-animated-arrival-v2"
BASE_RATE = -5
LEAD_SECONDS = 0.18
TAIL_SECONDS = 0.4
DURATION = 160
CHAPTERS = [
    {"start": 0, "end": 22, "title": "Product, AI tools, and implementation technologies"},
    {"start": 22, "end": 43, "title": "Sleigh arrival, reduced motion, and dashboard"},
    {"start": 43, "end": 60, "title": "Complete a task"},
    {"start": 60, "end": 83, "title": "Workshop views and filters"},
    {"start": 83, "end": 107, "title": "Create a batch"},
    {"start": 107, "end": 130, "title": "Inspect, advance, and persist"},
    {"start": 130, "end": 149, "title": "Mobile and scope"},
    {"start": 149, "end": 160, "title": "Close"},
]


def write_json(path, data):
    # Every output belongs to a fresh run. Never overwrite an earlier artifact.
    with path.open("x", encoding="utf-8") as stream:
        json.dump(data, stream, indent=2, ensure_ascii=False)
        stream.write("\n")


def run_ffmpeg(ffmpeg, args, timeout=120):
    result = subprocess.run(
        [str(ffmpeg), *args], capture_output=True, text=True, timeout=timeout
    )
    if result.returncode:
        raise RuntimeError(f"FFmpeg failed:\n{result.stderr[-8000:]}")
    return result


def check_dependencies(ffmpeg):
    try:
        installed = version("edge-tts")
    except PackageNotFoundError as error:
        raise RuntimeError(
            "edge-tts is missing. Set PITCH_PYTHON to the retained environment, "
            "or recreate an isolated environment with edge-tts==7.4.1."
        ) from error
    if installed != CLIENT_VERSION:
        raise RuntimeError(f"Expected edge-tts {CLIENT_VERSION}; found {installed}.")
    run_ffmpeg(ffmpeg, ["-version"], timeout=15)
    return installed


def read_paragraphs(source):
    text = source.read_text(encoding="utf-8").strip()
    parts = [part.strip() for part in re.split(r"\n\s*\n", text)]
    if len(parts) != len(CHAPTERS):
        raise ValueError("Expected exactly eight canonical narration paragraphs.")
    required = "React, TypeScript, and Vite bring it to the browser. Vitest and Playwright check the workflows."
    if required not in parts[0] or not all(
        credit in parts[0] for credit in ("OpenCode", "GPT-6.1 Sol")
    ):
        raise ValueError("The introduction must retain AI-tool and technology credits.")
    return text, parts


def wav_info(path):
    with wave.open(str(path), "rb") as audio:
        if (audio.getnchannels(), audio.getframerate(), audio.getsampwidth()) != (1, 48000, 2):
            raise ValueError(f"Expected 48 kHz mono 16-bit PCM WAV: {path}")
        duration = audio.getnframes() / audio.getframerate()
        samples = array("h", audio.readframes(audio.getnframes()))
    if sys.byteorder != "little":
        samples.byteswap()
    if not samples:
        raise ValueError(f"Empty narration audio: {path}")
    rms = math.sqrt(sum(sample * sample for sample in samples) / len(samples))
    mean = 20 * math.log10(max(rms, 1e-12) / 32768)
    if mean <= -45:
        raise ValueError(f"Chapter narration is silent or unintelligibly quiet: {path}")
    return {"durationSeconds": duration, "meanVolumeDb": round(mean, 2)}


async def synthesize(edge_tts, directory, ffmpeg, index, paragraph, chapter, semaphore):
    async with semaphore:
        stem = f"narration-parts/{index + 1:02d}"
        with (directory / f"{stem}.txt").open("x", encoding="utf-8") as stream:
            stream.write(paragraph + "\n")
        rate = BASE_RATE
        attempts = []
        available = chapter["end"] - chapter["start"] - LEAD_SECONDS - TAIL_SECONDS
        for attempt in range(1, 5):
            audio = directory / f"{stem}-attempt-{attempt}.mp3"
            metadata = directory / f"{stem}-attempt-{attempt}.jsonl"
            wav = directory / f"{stem}-attempt-{attempt}.wav"
            if any(path.exists() for path in (audio, metadata, wav)):
                raise RuntimeError("A narration attempt already exists; use a fresh output directory.")
            # This public pitch text goes to Microsoft's online Read Aloud service.
            # No frontend state, child data, browser storage, or old video is sent.
            request = edge_tts.Communicate(
                paragraph, VOICE, rate=f"{rate:+d}%", pitch="+0Hz", boundary="WordBoundary"
            )
            await asyncio.wait_for(request.save(str(audio), str(metadata)), timeout=70)
            run_ffmpeg(ffmpeg, [
                "-hide_banner", "-loglevel", "error", "-n", "-i", str(audio),
                "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", str(wav),
            ])
            info = wav_info(wav)
            duration = info["durationSeconds"]
            attempts.append({"rate": f"{rate:+d}%", "rawDurationSeconds": duration})
            if duration <= available:
                events = [json.loads(line) for line in metadata.read_text().splitlines() if line.strip()]
                if not events or any(event["type"] != "WordBoundary" for event in events):
                    raise RuntimeError(f"Chapter {index + 1} is missing real word-timing metadata.")
                if (events[-1]["offset"] + events[-1]["duration"]) / 10_000_000 > duration + 0.1:
                    raise RuntimeError(f"Chapter {index + 1} has incomplete audio.")
                print(f"Chapter {index + 1}: Andrew {rate:+d}%, {duration:.2f}s in {chapter['end'] - chapter['start']}s", flush=True)
                return {
                    **chapter, "voice": VOICE, "rate": f"{rate:+d}%",
                    "file": wav.relative_to(directory).as_posix(),
                    "rawAudio": audio.relative_to(directory).as_posix(),
                    "wordMetadata": metadata.relative_to(directory).as_posix(),
                    "rawDurationSeconds": duration, "wordBoundaryCount": len(events),
                    "meanVolumeDb": info["meanVolumeDb"],
                    "leadingDelaySeconds": LEAD_SECONDS,
                    "postGenerationSpeedUp": False, "attempts": attempts,
                }
            # Fit by changing Andrew's native synthesis rate, never by speeding audio.
            next_rate = max(rate + 2, math.ceil((100 + rate) * duration / (available - 0.1) - 100))
            if next_rate > 20:
                raise RuntimeError(f"Chapter {index + 1} cannot fit at a native rate of +20% or less.")
            rate = next_rate
        raise RuntimeError(f"Chapter {index + 1} did not fit after four bounded attempts.")


def srt_time(seconds):
    value = round(seconds * 1000)
    hours, value = divmod(value, 3_600_000)
    minutes, value = divmod(value, 60_000)
    secs, millis = divmod(value, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def caption_lines(text):
    return textwrap.wrap(text, width=42, break_long_words=False, break_on_hyphens=False)


def create_captions(directory, segments, paragraphs):
    cues = []
    for chapter, paragraph in zip(segments, paragraphs):
        events = [json.loads(line) for line in (directory / chapter["wordMetadata"]).read_text().splitlines() if line.strip()]
        positions = []
        cursor = 0
        for event in events:
            token = html.unescape(event["text"])
            found = paragraph.casefold().find(token.casefold(), cursor)
            if found < 0 or re.search(r"\w", paragraph[cursor:found]):
                raise ValueError(f"Cannot align caption word {token!r} in chapter {chapter['title']!r}.")
            positions.append(found)
            cursor = found + len(token)
        if re.search(r"\w", paragraph[cursor:]):
            raise ValueError(f"Word metadata misses the end of chapter {chapter['title']!r}.")

        def group_text(first, last):
            stop = positions[last + 1] if last + 1 < len(positions) else len(paragraph)
            return paragraph[positions[first]:stop].strip()

        first = 0
        while first < len(events):
            last = first
            while last + 1 < len(events):
                current = group_text(first, last)
                boundary_allowed = paragraph[positions[last + 1] - 1].isspace()
                if boundary_allowed and current.endswith((".", "!", "?", ";")):
                    break
                candidate = group_text(first, last + 1)
                elapsed = (events[last + 1]["offset"] + events[last + 1]["duration"] - events[first]["offset"]) / 10_000_000
                if boundary_allowed and (len(caption_lines(candidate)) > 2 or elapsed > 5.5):
                    break
                last += 1
            lines = caption_lines(group_text(first, last))
            if len(lines) > 2 or any(len(line) > 42 for line in lines):
                raise ValueError("A caption exceeds the readable two-line limit.")
            offset = chapter["start"] + LEAD_SECONDS
            start = offset + events[first]["offset"] / 10_000_000
            end = offset + (events[last]["offset"] + events[last]["duration"]) / 10_000_000
            next_start = offset + events[last + 1]["offset"] / 10_000_000 if last + 1 < len(events) else chapter["end"] - 0.1
            end = min(end + 0.08, next_start, chapter["end"] - 0.1)
            if not chapter["start"] <= start < end <= chapter["end"]:
                raise ValueError("Caption timing falls outside its matching chapter.")
            cues.append({"start": start, "end": end, "text": "\n".join(lines)})
            first = last + 1

    def normalize(value):
        return re.sub(r"\s+", " ", value).strip()

    if normalize(" ".join(cue["text"] for cue in cues)) != normalize(" ".join(paragraphs)):
        raise ValueError("Captions must preserve every canonical narration word.")
    if any(left["end"] > right["start"] for left, right in zip(cues, cues[1:])):
        raise ValueError("Caption cues overlap.")
    with (directory / "pitch-captions.srt").open("x", encoding="utf-8") as stream:
        stream.write("\n".join(
            f"{index}\n{srt_time(cue['start'])} --> {srt_time(cue['end'])}\n{cue['text']}\n"
            for index, cue in enumerate(cues, 1)
        ))
    write_json(directory / "caption-timings.json", cues)
    return {
        "file": "pitch-captions.srt", "cueCount": len(cues),
        "timingSource": "Actual neural WordBoundary metadata plus per-chapter delay",
        "canonicalTextPreserved": True, "maxLines": 2, "maxCharactersPerLine": 42,
    }


def compose_narration(directory, ffmpeg, segments):
    inputs = []
    filters = []
    for index, segment in enumerate(segments):
        inputs.extend(["-i", str(directory / segment["file"])])
        length = segment["end"] - segment["start"]
        filters.append(
            f"[{index}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=mono,"
            f"adelay=180:all=1,apad,atrim=duration={length},asetpts=PTS-STARTPTS[a{index}]"
        )
    filters.append(
        "".join(f"[a{index}]" for index in range(len(segments)))
        + "concat=n=8:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11[narration]"
    )
    output = directory / "pitch-narration-andrew.wav"
    run_ffmpeg(ffmpeg, [
        "-hide_banner", "-nostats", "-n", *inputs, "-filter_complex", ";".join(filters),
        "-map", "[narration]", "-t", str(DURATION), "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "1", str(output),
    ])
    info = wav_info(output)
    if info["durationSeconds"] != DURATION:
        raise RuntimeError("Composed Andrew narration must be exactly 160 seconds.")
    return output.name


async def generate(directory, source, ffmpeg, installed):
    import edge_tts

    text, paragraphs = read_paragraphs(source)
    # Only source-only directories created for this new run are accepted. Existing
    # videos, READMEs, helpers, raw media, or reports make an output directory unsafe.
    allowed = {"pitch-narration.txt", "pitch-captions-draft.srt"}
    if directory.exists() and any(entry.name not in allowed for entry in directory.iterdir()):
        raise RuntimeError("Output directory contains prior work. Use a fresh narration/run directory.")
    directory.mkdir(parents=True, exist_ok=True)
    saved_source = directory / "pitch-narration.txt"
    if saved_source.exists():
        if saved_source.read_text(encoding="utf-8").strip() != text:
            raise ValueError("Existing narration text differs; it will not be overwritten.")
    else:
        with saved_source.open("x", encoding="utf-8") as stream:
            stream.write(text + "\n")
    (directory / "narration-parts").mkdir()
    semaphore = asyncio.Semaphore(3)
    segments = await asyncio.gather(*(
        synthesize(edge_tts, directory, ffmpeg, index, paragraph, chapter, semaphore)
        for index, (paragraph, chapter) in enumerate(zip(paragraphs, CHAPTERS))
    ))
    captions = create_captions(directory, segments, paragraphs)
    narration_file = compose_narration(directory, ffmpeg, segments)
    report = {
        "kind": "andrew-animated-pitch-narration", "revision": REVISION,
        "targetSeconds": DURATION, "videoProduced": False, "sourceFootageReused": False,
        "provider": "Microsoft Edge online Read Aloud via unofficial edge-tts client",
        "clientVersion": installed, "voiceCredit": VOICE_CREDIT,
        "sourceTextSha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
        "sourceTextWords": len(text.split()),
        "narration": {
            "kind": "AI-generated neural English narration", "voice": VOICE,
            "voiceCredit": VOICE_CREDIT, "baseRate": "-5%", "pitch": "+0Hz",
            "postGenerationSpeedUp": False, "spokenWordsTruncated": False,
            "segments": segments, "file": narration_file,
            "durationSeconds": DURATION, "timed": True,
        },
        "captions": captions, "humanFullPlaybackReviewCompleted": False, "published": False,
    }
    write_json(directory / "generation-report.json", report)
    print(f"Andrew narration: {directory / narration_file}\n{captions['cueCount']} actual word-aligned caption cues. No video was reused or produced by this helper.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Offline dependency/voice check; no text is sent to Microsoft")
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--narration-file", type=Path, default=ROOT / "scripts/pitch-narration.txt")
    binary = ROOT / "node_modules/ffmpeg-static/ffmpeg"
    parser.add_argument("--ffmpeg", default=os.environ.get("FFMPEG_BIN") or (str(binary) if binary.exists() else "ffmpeg"))
    args = parser.parse_args()
    installed = check_dependencies(args.ffmpeg)
    if args.check:
        print(json.dumps({"voice": VOICE, "voiceCredit": VOICE_CREDIT, "clientVersion": installed, "networkUsed": False, "ffmpeg": str(args.ffmpeg)}))
        return
    if args.output_dir is None:
        parser.error("--output-dir is required for generation")
    asyncio.run(generate(args.output_dir.resolve(), args.narration_file.resolve(), args.ffmpeg, installed))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Andrew generation failed; no different-voice fallback: {error}", file=sys.stderr)
        sys.exit(1)
