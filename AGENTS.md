# AGENTS.md

Instructions for AI coding assistants working in this repository.

## 1. Project & Stack Rules
- **Project:** Khmer Video Dubbing Desktop App (see `SPEC.md`).
- **Python** handles all AI/ML work, transcription, translation, TTS, audio processing, and pipeline orchestration.
- **FFmpeg** handles media extraction, audio mixing, and video muxing.
- **Tauri + React (TypeScript)** handles the desktop UI (starting in M5).
  - Keep Rust code minimal: only spawn Python/FFmpeg subprocesses and bridge events/files to the React UI.
  - Do not put ML, audio processing, or complex business logic in Rust.
  - Fallback stack is Electron + React + Python if Tauri/Rust causes persistent friction.

## 2. Repository Structure
Keep the layout simple and predictable:
```text
khmer-dubbing/
├── SPEC.md                 # One-page product and pipeline spec
├── AGENTS.md               # Rules for AI coding assistants
├── pipeline/               # Python CLI and M1–M4 pipeline modules
├── tests/                  # Automated tests for pipeline stages and schemas
├── samples/                # Local 30–60s test clips and outputs (gitignored media)
└── app/                    # Tauri + React desktop app (created in M5)
```

## 3. Milestone Order
Follow the build order strictly—**do not build the desktop UI until the CLI pipeline works**:
- **M1:** Video → audio → `transcript.json` (CLI)
- **M2:** `transcript.json` → Khmer translation JSON (CLI)
- **M3:** Khmer text → Khmer speech (compare 2–3 TTS models first)
- **M4:** Merge dubbed audio into video (CLI)
- **M5:** Desktop UI around the verified CLI pipeline
- **M6:** Speakers, voice cloning, editor, installers

## 4. Working Rules
1. **One small task at a time:** Implement only the requested milestone or sub-step.
2. **Never change unrelated files:** Keep edits strictly scoped to the current task.
3. **Run and test before saying done:** After every code change, run the relevant CLI command or test suite and report the exact command and observed output. Never claim something works without running it.
4. **Explain errors in plain words:** If a command or build fails, explain what went wrong in plain language and propose the fix before editing code.
5. **Compare options before choosing libraries:** Especially for Khmer TTS, ASR, and translation libraries, present a short comparison table (pros, cons, license, local hardware requirements) before installing or committing to one.
6. **Test with real clips:** Verify pipeline stages with a 30–60 second sample clip and clean, inspectable JSON intermediate files (`start`, `end`, `speaker`, `text`).
7. **Git checkpoints:** Commit only after a milestone is verified working so rollbacks stay clean.
