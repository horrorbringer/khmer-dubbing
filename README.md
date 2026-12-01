# Khmer Video Dubbing

A local-first CLI pipeline and **Tauri + React** desktop application for dubbing foreign-language videos into natural Khmer audio.

> **Status:** Milestones **M1–M6** are implemented and tested (see [SPEC.md](SPEC.md) and [AGENTS.md](AGENTS.md)).

## Pipeline Overview

| Milestone | Stage | Input | Output | Status |
| :--- | :--- | :--- | :--- | :--- |
| **M1** | Video → Audio → Transcript (+ optional Diarization) | `video.mp4` | `transcript.json` | Implemented |
| **M2** | Transcript → Khmer Translation | `transcript.json` | `translated_km.json` | Implemented |
| **M3** | Khmer Text → Khmer Speech (TTS) | `translated_km.json` | Segment `.wav` + `dubbed_audio.wav` | Implemented |
| **M4** | Merge Dubbed Audio into Video | `video.mp4` + `dubbed_audio.wav` | `dubbed_video.mp4` | Implemented |
| **M5** | Desktop UI (Tauri + React) | — | Desktop app | Implemented |
| **M6** | Speaker Diarization, Segment Editor & Windows Installer | — | Multi-speaker dubbing + NSIS `.exe` | Implemented |

## Repository Structure

```text
khmer-dubbing/
├── SPEC.md                 # Product and pipeline specification
├── AGENTS.md               # Rules for AI coding assistants
├── requirements.txt        # Python dependencies
├── pipeline/               # Python CLI and pipeline modules (M1–M4 + diarization)
│   ├── audio.py            # FFmpeg WAV extraction, conversion, and timeline assembly
│   ├── diarize.py          # sherpa-onnx CPU speaker diarization + overlap assignment
│   ├── transcribe.py       # faster-whisper CPU int8 speech-to-text
│   ├── translate.py        # Khmer translation backends (mymemory, nllb, google)
│   ├── tts.py              # Khmer TTS backends (edge, gtts, mms) + speaker voice map
│   ├── merge.py            # FFmpeg audio replacement, mixing, and sidechain ducking
│   ├── m1_transcribe.py    # M1 CLI entry point
│   ├── m2_translate.py     # M2 CLI entry point
│   ├── m3_tts.py           # M3 CLI + 3-model benchmark entry point
│   ├── m4_merge.py         # M4 CLI entry point
│   └── run_all.py          # End-to-end orchestrator (full, prepare, render modes)
├── app/                    # Tauri v2 + React (TypeScript) desktop app
├── tests/                  # Pytest suite for pipeline stages and orchestrator
└── samples/                # Local test clips and outputs (media gitignored)
```

## Prerequisites

- **Python 3.12**
- **FFmpeg** (and `ffprobe`) available on `PATH`
- **Node.js 22+** and **Rust / Cargo** (only required to run or build the Tauri desktop app)

## Setup

Create a virtual environment and install the Python dependencies:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## CLI Usage

### One-Command Full Pipeline (`M1 -> M4`)

```powershell
python -m pipeline.run_all samples\clip.mp4 -o samples\clip_dubbed_km.mp4
```

With automatic 2-speaker detection (`sherpa-onnx`), per-speaker Khmer Edge voices, and background audio ducking:

```powershell
python -m pipeline.run_all samples\two_speakers.mp4 `
  -o samples\two_speakers_dubbed_km.mp4 `
  --diarize --num-speakers 2 `
  --speaker-voices '{"SPEAKER_00":"km-KH-PisethNeural","SPEAKER_01":"km-KH-SreymomNeural"}' `
  --bg-volume 0.15 --duck
```

### Individual Stage CLIs

- **M1 (`video -> transcript.json`):**
  ```powershell
  python -m pipeline.m1_transcribe samples\clip.mp4 --model base --diarize
  ```
- **M2 (`transcript.json -> translated_km.json`):**
  ```powershell
  python -m pipeline.m2_translate samples\transcript.json --backend mymemory
  # Or offline CPU NLLB-200:
  python -m pipeline.m2_translate samples\transcript.json --source-lang en --backend nllb
  ```
- **M3 (`translated_km.json -> dubbed_audio.wav` or 3-model benchmark):**
  ```powershell
  python -m pipeline.m3_tts samples\translated_km.json --backend edge --voice km-KH-SreymomNeural
  # Or benchmark edge, gtts, and offline facebook/mms-tts-khm side by side:
  python -m pipeline.m3_tts samples\translated_km.json --backend all
  ```
- **M4 (`video + dubbed_audio.wav -> dubbed_video.mp4`):**
  ```powershell
  python -m pipeline.m4_merge samples\clip.mp4 samples\dubbed_audio.wav -o samples\dubbed_video.mp4
  ```
- **Subtitles (`translated_km.json -> .srt / .vtt` + optional burn-in):**
  ```powershell
  python -m pipeline.subtitles samples\translated_km.json --format srt --dual
  python -m pipeline.run_all samples\clip.mp4 --export-subtitles srt --dual-subtitles --burn-subtitles
  ```

## Desktop App (Tauri + React)

Run in development mode:

```powershell
cd app
npm install
npm run tauri dev
```

Build the standalone Windows NSIS installer (bundles embeddable Python 3.12, all `pipeline/` modules & packages, and FFmpeg):

```powershell
.\.venv\Scripts\python.exe scripts\prepare_bundle.py
cd app
npm run tauri build
```

The installer is output to `app/src-tauri/target/release/bundle/nsis/`.

## Running Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
