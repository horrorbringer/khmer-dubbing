"""Speech-to-text transcription using faster-whisper."""

from __future__ import annotations

from functools import lru_cache
import inspect
import os
from pathlib import Path
from typing import Any

import numpy as np

from pipeline.audio import load_pcm16_mono_wav


@lru_cache(maxsize=2)
def _load_whisper_model(
    model_size: str,
    device: str,
    compute_type: str,
    cpu_threads: int,
) -> Any:
    from faster_whisper import WhisperModel

    return WhisperModel(
        model_size,
        device=device,
        compute_type=compute_type,
        cpu_threads=cpu_threads,
    )


def _create_whisper_model(
    model_size: str,
    device: str,
    compute_type: str,
) -> Any:
    """Instantiate a faster-whisper WhisperModel lazily with tuned CPU threads."""
    cpu_threads = max(4, min(8, os.cpu_count() or 4)) if device == "cpu" else 0
    return _load_whisper_model(model_size, device, compute_type, cpu_threads)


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
        audio_input = load_pcm16_mono_wav(audio_path)
    else:
        audio_input = str(audio_path)

    model = _create_whisper_model(
        model_size=model_size,
        device=device,
        compute_type=compute_type,
    )
    transcribe_kwargs: dict[str, Any] = {
        "language": language,
        "vad_filter": True,
    }
    try:
        if "beam_size" in inspect.signature(model.transcribe).parameters:
            transcribe_kwargs["beam_size"] = 2
    except (TypeError, ValueError):
        pass

    raw_segments, info = model.transcribe(audio_input, **transcribe_kwargs)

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
