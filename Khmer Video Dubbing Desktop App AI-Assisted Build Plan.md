# Khmer Video Dubbing Desktop App: AI-Assisted Build Plan

Prepared for Meas Vanny. This plan assumes the code is written by AI coding assistants (Codex, OpenCode), so it focuses on picking an AI-friendly stack and on how to direct the AI.

## 1. Pick a stack that AI handles reliably

- **Fewer languages means fewer AI mistakes.** Rust is the weak point: AI writes it well but fixes compile errors slowly.
- **Chosen: Tauri + React + Python.** Smaller app and faster, but keep the Rust part tiny (just launch Python and FFmpeg).
- **Fallback: Electron + React + Python.** Heavier, but AI is very reliable with it and debugging is easier. Switch to it if you want the least friction.
- Keep all AI and ML work in **Python**, the language those models are made for.

## 2. Work in this order

1. **Write a spec first (one page).** What the app does, the pipeline, the stack, and what is out of scope. Save it in the project as `SPEC.md`.
2. **Write an `AGENTS.md`** with rules for the AI: the stack, folder structure, "one small task at a time", "run and test before saying done", "never change unrelated files".
3. **Build in small milestones.** Give the AI one milestone per session and test it yourself before moving on:
   - M1: video → audio → transcript (command line)
   - M2: transcript → Khmer translation
   - M3: Khmer text → Khmer speech (compare 2-3 TTS models)
   - M4: merge the dubbed audio into the video
   - M5: desktop UI around the working pipeline
   - M6: speakers, voice cloning, editor, installers
4. **Prove the pipeline works before building the UI.** If Khmer TTS quality is bad, you want to find out in M3, not after weeks of UI work.
5. **Commit to Git after every working milestone** so you can roll back when the AI breaks something.

## 3. How to prompt well for this project

- Give one goal, the exact input and output, and how to test it. For example: "Take `video.mp4`, output `transcript.json` with start, end, speaker, text. Show me the command to run and test."
- Ask the AI to **explain errors in plain words** and propose the fix before changing code.
- Paste real error messages and test files instead of describing them.
- Ask it to **compare options with a short table** before choosing a library, especially for Khmer TTS.
- Test with a real **30-60 second Khmer or English clip** at every step, and have a Khmer speaker judge the dubbing quality.

## 4. What the AI can't decide for you

- Which Khmer TTS and cloning model sounds good enough (you must listen)
- Model licenses (non-commercial or commercial)
- Voice-cloning consent and misuse rules
