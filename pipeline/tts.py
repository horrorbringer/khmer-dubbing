"""Khmer text-to-speech backends and segment-aligned dubbing synthesis."""

from __future__ import annotations

import asyncio
import tempfile
import time
from collections.abc import Callable
from functools import lru_cache
from pathlib import Path
from typing import Any

from pipeline.audio import (
    assemble_timeline_wav,
    convert_to_wav,
    get_wav_duration,
    trim_wav_silence,
    write_pcm16_mono_wav,
)

DEFAULT_EDGE_VOICE = "km-KH-SreymomNeural"
DEFAULT_MMS_MODEL = "facebook/mms-tts-khm"
DEFAULT_SAMPLE_RATE = 24000


def _format_edge_delta(value: int | float, unit: str) -> str:
    """Format signed Edge TTS prosody delta string (e.g. '+15%', '-5Hz')."""
    rounded = int(round(float(value or 0)))
    return f"{rounded:+d}{unit}"


async def _edge_save_async(
    text: str,
    voice: str,
    out_mp3: Path,
    rate_pct: int = 0,
    pitch_hz: int = 0,
) -> None:
    import edge_tts

    communicate = edge_tts.Communicate(
        text,
        voice,
        rate=_format_edge_delta(rate_pct, "%"),
        pitch=_format_edge_delta(pitch_hz, "Hz"),
    )
    await communicate.save(str(out_mp3))


def _synthesize_edge(
    text: str,
    out_wav: Path,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    voice: str = DEFAULT_EDGE_VOICE,
    rate_pct: int = 0,
    pitch_hz: int = 0,
    **_kwargs: Any,
) -> Path:
    with tempfile.TemporaryDirectory(prefix="khmer_edge_") as tmp_dir:
        mp3_path = Path(tmp_dir) / "seg.mp3"
        asyncio.run(
            _edge_save_async(
                text,
                voice,
                mp3_path,
                rate_pct=rate_pct,
                pitch_hz=pitch_hz,
            )
        )
        return convert_to_wav(mp3_path, out_wav, sample_rate=sample_rate)


def _synthesize_gtts(
    text: str,
    out_wav: Path,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    **_kwargs: Any,
) -> Path:
    from gtts import gTTS

    with tempfile.TemporaryDirectory(prefix="khmer_gtts_") as tmp_dir:
        mp3_path = Path(tmp_dir) / "seg.mp3"
        tts = gTTS(text=text, lang="km", slow=False)
        tts.save(str(mp3_path))
        return convert_to_wav(mp3_path, out_wav, sample_rate=sample_rate)


@lru_cache(maxsize=2)
def _load_mms_model(repo_id: str) -> tuple[Any, Any]:
    """Load and cache a Hugging Face VITS Khmer TTS model and tokenizer."""
    from transformers import AutoTokenizer, VitsModel

    tokenizer = AutoTokenizer.from_pretrained(repo_id)
    model = VitsModel.from_pretrained(repo_id)
    model.eval()
    return tokenizer, model


def _synthesize_mms(
    text: str,
    out_wav: Path,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    mms_model: str = DEFAULT_MMS_MODEL,
    **_kwargs: Any,
) -> Path:
    import torch

    tokenizer, model = _load_mms_model(mms_model)
    inputs = tokenizer(text, return_tensors="pt")
    with torch.no_grad():
        waveform = model(**inputs).waveform.squeeze().cpu().numpy()

    native_rate = int(getattr(model.config, "sampling_rate", 16000))
    with tempfile.TemporaryDirectory(prefix="khmer_mms_") as tmp_dir:
        raw_wav = Path(tmp_dir) / "raw.wav"
        write_pcm16_mono_wav(waveform, raw_wav, sample_rate=native_rate)
        return convert_to_wav(raw_wav, out_wav, sample_rate=sample_rate)


TTS_BACKENDS: dict[str, Callable[..., Path]] = {
    "edge": _synthesize_edge,
    "gtts": _synthesize_gtts,
    "mms": _synthesize_mms,
}


def get_tts_synthesizer(backend: str) -> Callable[..., Path]:
    """Return the synthesis function for a supported TTS backend."""
    fn = TTS_BACKENDS.get(backend)
    if fn is None:
        supported = ", ".join(sorted(TTS_BACKENDS))
        raise ValueError(
            f"Unsupported TTS backend '{backend}'. Supported: {supported}."
        )
    return fn


def _compute_gap_aware_max_slot(
    segments: list[dict[str, Any]],
    index: int,
    start_sec: float,
    end_sec: float,
    total_duration: float,
    min_pause: float = 0.12,
) -> float:
    """Compute max available slot duration by borrowing trailing silence safely."""
    next_spoken_start: float | None = None
    for later in segments[index + 1 :]:
        if str(later.get("km_text", "")).strip():
            next_spoken_start = max(start_sec, float(later.get("start", end_sec)))
            break

    if next_spoken_start is not None:
        available_end = max(end_sec, next_spoken_start - min_pause)
    elif total_duration > end_sec:
        available_end = max(end_sec, total_duration - 0.05)
    else:
        available_end = end_sec

    return max(0.0, available_end - start_sec)


def _synthesize_fitted_segment(
    km_text: str,
    out_wav: Path,
    slot_duration: float,
    synth: Callable[..., Path],
    voice: str,
    mms_model: str,
    max_speed: float,
    sample_rate: int,
    max_slot_duration: float | None = None,
    backend: str = "edge",
    rate_pct: int = 0,
    pitch_hz: int = 0,
) -> tuple[float, float, float, float]:
    """Synthesize one segment, trim silence, and optionally speed-fit to slot_duration."""
    with tempfile.TemporaryDirectory(prefix="khmer_seg_") as tmp_dir:
        raw_seg_wav = Path(tmp_dir) / "raw.wav"
        synth(
            km_text,
            raw_seg_wav,
            sample_rate=sample_rate,
            voice=voice,
            mms_model=mms_model,
            rate_pct=rate_pct,
            pitch_hz=pitch_hz,
        )
        trim_wav_silence(raw_seg_wav)
        raw_duration = get_wav_duration(raw_seg_wav)
        max_slot = max(slot_duration, max_slot_duration or slot_duration)
        effective_slot = slot_duration
        if (
            max_slot > slot_duration
            and raw_duration > slot_duration * 1.05
        ):
            comfortable_slot = raw_duration / 1.08
            effective_slot = min(max_slot, max(slot_duration, comfortable_slot))

        base_tempo = 1.0
        if backend != "edge" and rate_pct != 0:
            base_tempo = max(0.65, min(1.6, 1.0 + (rate_pct / 100.0)))

        applied_tempo = base_tempo
        expected_duration = raw_duration / base_tempo if base_tempo > 0 else raw_duration
        if (
            max_speed > 1.0
            and effective_slot > 0.0
            and expected_duration > effective_slot * 1.05
        ):
            fit_tempo = raw_duration / effective_slot
            applied_tempo = min(max(max_speed, base_tempo), max(base_tempo, fit_tempo))
        convert_to_wav(
            raw_seg_wav,
            out_wav,
            sample_rate=sample_rate,
            tempo=applied_tempo,
        )
    final_duration = get_wav_duration(out_wav)
    return raw_duration, final_duration, applied_tempo, effective_slot


def synthesize_preview(
    text: str,
    output_wav_path: Path,
    slot_duration: float = 0.0,
    backend: str = "edge",
    voice: str = DEFAULT_EDGE_VOICE,
    mms_model: str = DEFAULT_MMS_MODEL,
    max_speed: float = 1.35,
    rate_pct: int = 0,
    pitch_hz: int = 0,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    synthesizer_fn: Callable[..., Path] | None = None,
) -> dict[str, Any]:
    """Synthesize a single Khmer text line to a WAV file for UI/CLI preview."""
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Preview text cannot be empty.")

    synth = synthesizer_fn or get_tts_synthesizer(backend)
    output_wav_path.parent.mkdir(parents=True, exist_ok=True)
    raw_duration, final_duration, applied_tempo, _ = _synthesize_fitted_segment(
        km_text=cleaned,
        out_wav=output_wav_path,
        slot_duration=max(0.0, float(slot_duration)),
        synth=synth,
        voice=voice,
        mms_model=mms_model,
        max_speed=max_speed,
        sample_rate=sample_rate,
        backend=backend,
        rate_pct=int(round(rate_pct)),
        pitch_hz=int(round(pitch_hz)),
    )
    return {
        "backend": backend,
        "voice": voice,
        "output_wav": str(output_wav_path),
        "raw_tts_duration": round(raw_duration, 3),
        "final_tts_duration": round(final_duration, 3),
        "tempo": round(applied_tempo, 3),
    }


def synthesize_segments(
    segments: list[dict[str, Any]],
    output_wav_path: Path,
    segments_dir: Path,
    total_duration: float = 0.0,
    backend: str = "edge",
    voice: str = DEFAULT_EDGE_VOICE,
    speaker_voices: dict[str, str] | None = None,
    mms_model: str = DEFAULT_MMS_MODEL,
    max_speed: float = 1.35,
    fit_gaps: bool = False,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    synthesizer_fn: Callable[..., Path] | None = None,
) -> dict[str, Any]:
    """Synthesize translated Khmer segments and assemble dubbed_audio.wav."""
    synth = synthesizer_fn or get_tts_synthesizer(backend)
    segments_dir.mkdir(parents=True, exist_ok=True)
    started_at = time.perf_counter()

    timeline_entries: list[tuple[float, Path]] = []
    segment_reports: list[dict[str, Any]] = []

    for idx, seg in enumerate(segments):
        km_text = str(seg.get("km_text", "")).strip()
        if not km_text:
            continue

        start_sec = max(0.0, float(seg.get("start", 0.0)))
        end_sec = max(start_sec, float(seg.get("end", start_sec)))
        slot_duration = end_sec - start_sec
        max_slot = (
            _compute_gap_aware_max_slot(
                segments, idx, start_sec, end_sec, total_duration
            )
            if fit_gaps
            else slot_duration
        )
        speaker = str(seg.get("speaker", "SPEAKER_00"))
        seg_voice = str(
            seg.get("voice")
            or (speaker_voices or {}).get(speaker)
            or voice
        )

        seg_rate = int(round(float(seg.get("rate", 0) or 0)))
        seg_pitch = int(round(float(seg.get("pitch", 0) or 0)))
        seg_wav = segments_dir / f"seg_{idx:04d}.wav"
        raw_duration, final_seg_duration, applied_tempo, effective_slot = (
            _synthesize_fitted_segment(
                km_text=km_text,
                out_wav=seg_wav,
                slot_duration=slot_duration,
                synth=synth,
                voice=seg_voice,
                mms_model=mms_model,
                max_speed=max_speed,
                sample_rate=sample_rate,
                max_slot_duration=max_slot,
                backend=backend,
                rate_pct=seg_rate,
                pitch_hz=seg_pitch,
            )
        )
        overflow_sec = max(0.0, round(final_seg_duration - max_slot, 3)) if max_slot > 0 else 0.0
        timeline_entries.append((start_sec, seg_wav))
        segment_reports.append(
            {
                "index": idx,
                "start": start_sec,
                "end": end_sec,
                "speaker": speaker,
                "voice": seg_voice,
                "effective_slot": round(effective_slot, 3),
                "raw_tts_duration": round(raw_duration, 3),
                "final_tts_duration": round(final_seg_duration, 3),
                "tempo": round(applied_tempo, 3),
                "overflow_sec": overflow_sec,
                "wav": str(seg_wav),
            }
        )

    assemble_timeline_wav(
        timeline_entries,
        output_wav_path,
        total_duration=total_duration,
        sample_rate=sample_rate,
    )
    elapsed_sec = time.perf_counter() - started_at

    return {
        "backend": backend,
        "output_wav": str(output_wav_path),
        "segments_dir": str(segments_dir),
        "segment_count": len(segment_reports),
        "duration": round(get_wav_duration(output_wav_path), 3),
        "elapsed_sec": round(elapsed_sec, 2),
        "segments": segment_reports,
    }
