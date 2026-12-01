"""Speech-to-text transcription using faster-whisper."""

from __future__ import annotations

import wave
from pathlib import Path
from typing import Any

import numpy as np


def _load_pcm16_mono_wav(audio_path: Path, expected_rate: int = 16000) -> np.ndarray:
    """Read a 16 kHz mono 16-bit PCM WAV file into a float32 array in [-1.0, 1.0]."""
    with wave.open(str(audio_path), "rb") as wf:
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        framerate = wf.getframerate()
        if channels != 1 or sampwidth != 2 or framerate != expected_rate:
            raise ValueError(
                f"Expected {expected_rate} Hz mono 16-bit PCM WAV, got "
                f"{framerate} Hz, {channels} channel(s), {sampwidth * 8}-bit."
            )
        raw_frames = wf.readframes(wf.getnframes())

    return np.frombuffer(raw_frames, dtype=np.int16).astype(np.float32) / 32768.0


def _create_whisper_model(
    model_size: str,
    device: str,
    compute_type: str,
) -> Any:
    """Instantiate a faster-whisper WhisperModel lazily."""
    from faster_whisper import WhisperModel

    return WhisperModel(model_size, device=device, compute_type=compute_type)


def transcribe_audio(
    audio_path: Path,
    model_size: str = "base",
    language: str | None = None,
    device: str = "cpu",
    compute_type: str = "int8",
    speaker_label: str = "SPEAKER_00",
) -> dict[str, Any]:
    """Transcribe an audio file into timestamped segments with speaker placeholders."""
    if not audio_path.is_file():
        raise FileNotFoundError(f"Input audio file not found: {audio_path}")

    audio_input: np.ndarray | str
    if audio_path.suffix.lower() == ".wav":
        audio_input = _load_pcm16_mono_wav(audio_path)
    else:
        audio_input = str(audio_path)

    model = _create_whisper_model(
        model_size=model_size,
        device=device,
        compute_type=compute_type,
    )
    raw_segments, info = model.transcribe(
        audio_input,
        language=language,
        vad_filter=True,
    )

    duration = float(getattr(info, "duration", 0.0))
    segments: list[dict[str, Any]] = []
    for seg in raw_segments:
        text = seg.text.strip()
        if not text:
            continue
        start = max(0.0, float(seg.start))
        end = float(seg.end)
        if duration > 0:
            end = min(end, duration)
        segments.append(
            {
                "start": round(start, 3),
                "end": round(max(start, end), 3),
                "speaker": speaker_label,
                "text": text,
            }
        )

    return {
        "language": getattr(info, "language", language),
        "language_probability": round(
            float(getattr(info, "language_probability", 0.0)), 4
        ),
        "duration": round(duration, 3),
        "model": model_size,
        "segments": segments,
    }
