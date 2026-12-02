"""Speech-to-text transcription using faster-whisper."""

from __future__ import annotations

from functools import lru_cache
import inspect
import os
from pathlib import Path
import sys
from typing import Any

import numpy as np

from pipeline.audio import load_pcm16_mono_wav
from pipeline.device import resolve_ctranslate2_device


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


def _run_whisper_transcribe(
    model_size: str,
    audio_input: np.ndarray | str,
    language: str | None,
    device: str,
    compute_type: str,
) -> tuple[list[Any], Any]:
    """Load WhisperModel on the target device and run transcription."""
    print(
        f"[asr] Loading Whisper '{model_size}' on {device} ({compute_type})...",
        file=sys.stderr,
        flush=True,
    )
    model = _create_whisper_model(
        model_size=model_size,
        device=device,
        compute_type=compute_type,
    )
    print(
        f"[asr] Whisper '{model_size}' ready on {device}. Detecting speech...",
        file=sys.stderr,
        flush=True,
    )
    transcribe_kwargs: dict[str, Any] = {
        "language": language,
        "vad_filter": True,
    }
    try:
        sig_params = inspect.signature(model.transcribe).parameters
        if "beam_size" in sig_params:
            transcribe_kwargs["beam_size"] = 2
        if "word_timestamps" in sig_params:
            transcribe_kwargs["word_timestamps"] = True
    except (TypeError, ValueError):
        pass

    raw_segments, info = model.transcribe(audio_input, **transcribe_kwargs)
    duration_total = float(getattr(info, "duration", 0.0) or 0.0)
    detected_lang = getattr(info, "language", language) or (language or "auto")
    print(
        f"[asr] Language={detected_lang}, duration={duration_total:.1f}s. Transcribing segments...",
        file=sys.stderr,
        flush=True,
    )
    raw_segment_list: list[Any] = []
    for seg in raw_segments:
        raw_segment_list.append(seg)
        count = len(raw_segment_list)
        if count == 1 or count % 5 == 0:
            preview = str(getattr(seg, "text", "")).strip().replace("\n", " ")[:48]
            print(
                f"[asr] Segment {count} ({float(seg.start):.1f}s-{float(seg.end):.1f}s): {preview}",
                file=sys.stderr,
                flush=True,
            )
    return raw_segment_list, info


def transcribe_audio(
    audio_path: Path,
    model_size: str = "base",
    language: str | None = None,
    device: str = "auto",
    compute_type: str = "auto",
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

    resolved_device, resolved_compute = resolve_ctranslate2_device(
        device, compute_type
    )
    try:
        raw_segment_list, info = _run_whisper_transcribe(
            model_size=model_size,
            audio_input=audio_input,
            language=language,
            device=resolved_device,
            compute_type=resolved_compute,
        )
    except Exception as exc:
        if resolved_device == "cuda":
            print(
                f"[asr] CUDA transcription unavailable ({exc}); falling back to CPU (int8)...",
                file=sys.stderr,
                flush=True,
            )
            raw_segment_list, info = _run_whisper_transcribe(
                model_size=model_size,
                audio_input=audio_input,
                language=language,
                device="cpu",
                compute_type="int8",
            )
        else:
            raise

    duration = float(getattr(info, "duration", 0.0))
    segments: list[dict[str, Any]] = []
    for seg in raw_segment_list:
        text = seg.text.strip()
        if not text:
            continue
        words = getattr(seg, "words", None) or []
        word_starts = [
            float(w.start) for w in words if getattr(w, "start", None) is not None
        ]
        word_ends = [
            float(w.end) for w in words if getattr(w, "end", None) is not None
        ]
        start = max(0.0, min(word_starts) if word_starts else float(seg.start))
        end = max(word_ends) if word_ends else float(seg.end)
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

    detected_language = getattr(info, "language", language)
    print(
        f"[asr] Transcription finished: {len(segments)} segment(s) "
        f"(language={detected_language}, duration={duration:.1f}s).",
        file=sys.stderr,
        flush=True,
    )
    return {
        "language": detected_language,
        "language_probability": round(
            float(getattr(info, "language_probability", 0.0)), 4
        ),
        "duration": round(duration, 3),
        "model": model_size,
        "segments": segments,
    }
