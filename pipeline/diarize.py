"""Local CPU speaker diarization backed by sherpa-onnx."""

from __future__ import annotations

import os
import tarfile
from pathlib import Path
from typing import Any

import numpy as np
import requests

from pipeline.audio import load_pcm16_mono_wav

DEFAULT_GENDER_PITCH_THRESHOLD_HZ = 165.0

SEGMENTATION_URL = (
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/"
    "speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2"
)
EMBEDDING_URL = (
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/"
    "speaker-recongition-models/3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx"
)
DEFAULT_MODELS_DIR = (
    Path(os.environ["KHMER_DUBBING_MODELS_DIR"])
    if os.environ.get("KHMER_DUBBING_MODELS_DIR")
    else Path(__file__).resolve().parent.parent / "models" / "diarization"
)


def _download_file(url: str, dest: Path) -> Path:
    """Download a file atomically via a temporary .part file."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest.with_suffix(dest.suffix + ".part")
    with requests.get(url, stream=True, timeout=120) as resp:
        resp.raise_for_status()
        with tmp_path.open("wb") as fh:
            for chunk in resp.iter_content(chunk_size=65536):
                if chunk:
                    fh.write(chunk)
    tmp_path.replace(dest)
    return dest


def ensure_diarization_models(
    models_dir: Path = DEFAULT_MODELS_DIR,
) -> tuple[Path, Path]:
    """Ensure Pyannote segmentation and 3D-Speaker embedding ONNX models exist locally."""
    models_dir.mkdir(parents=True, exist_ok=True)
    seg_dir = models_dir / "sherpa-onnx-pyannote-segmentation-3-0"
    seg_int8 = seg_dir / "model.int8.onnx"
    seg_fp32 = seg_dir / "model.onnx"

    if not seg_int8.is_file() and not seg_fp32.is_file():
        archive_path = models_dir / "sherpa-onnx-pyannote-segmentation-3-0.tar.bz2"
        _download_file(SEGMENTATION_URL, archive_path)
        with tarfile.open(archive_path, "r:bz2") as tar:
            tar.extractall(path=models_dir, filter="data")
        archive_path.unlink(missing_ok=True)

    seg_model = seg_int8 if seg_int8.is_file() else seg_fp32
    if not seg_model.is_file():
        raise FileNotFoundError(
            f"Segmentation ONNX model not found after extraction in {seg_dir}"
        )

    emb_model = (
        models_dir / "3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx"
    )
    if not emb_model.is_file():
        _download_file(EMBEDDING_URL, emb_model)

    return seg_model, emb_model


def _create_diarizer(
    seg_model: Path,
    emb_model: Path,
    num_speakers: int | None,
    threshold: float,
) -> Any:
    """Create a configured sherpa_onnx OfflineSpeakerDiarization instance."""
    import sherpa_onnx

    clustering = sherpa_onnx.FastClusteringConfig(
        num_clusters=num_speakers if num_speakers and num_speakers > 0 else -1,
        threshold=threshold,
    )
    config = sherpa_onnx.OfflineSpeakerDiarizationConfig(
        segmentation=sherpa_onnx.OfflineSpeakerSegmentationModelConfig(
            pyannote=sherpa_onnx.OfflineSpeakerSegmentationPyannoteModelConfig(
                model=str(seg_model)
            )
        ),
        embedding=sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=str(emb_model)),
        clustering=clustering,
        min_duration_on=0.2,
        min_duration_off=0.5,
    )
    if not config.validate():
        raise ValueError("Invalid sherpa-onnx speaker diarization configuration.")
    return sherpa_onnx.OfflineSpeakerDiarization(config)


def diarize_audio(
    audio_path: Path,
    num_speakers: int | None = None,
    threshold: float = 0.5,
    models_dir: Path = DEFAULT_MODELS_DIR,
) -> list[dict[str, Any]]:
    """Run local speaker diarization on a 16 kHz mono WAV file."""
    if not audio_path.is_file():
        raise FileNotFoundError(f"Input audio file not found: {audio_path}")

    seg_model, emb_model = ensure_diarization_models(models_dir=models_dir)
    samples = load_pcm16_mono_wav(audio_path, expected_rate=16000)
    diarizer = _create_diarizer(
        seg_model=seg_model,
        emb_model=emb_model,
        num_speakers=num_speakers,
        threshold=threshold,
    )
    result = diarizer.process(samples).sort_by_start_time()
    return [
        {
            "start": round(float(seg.start), 3),
            "end": round(float(seg.end), 3),
            "speaker": f"SPEAKER_{int(seg.speaker):02d}",
        }
        for seg in result
    ]


def assign_speakers(
    transcript_segments: list[dict[str, Any]],
    speaker_turns: list[dict[str, Any]],
    default_speaker: str = "SPEAKER_00",
) -> list[dict[str, Any]]:
    """Assign speaker labels to transcript segments by maximum time overlap."""
    if not speaker_turns:
        return [
            {**seg, "speaker": seg.get("speaker", default_speaker)}
            for seg in transcript_segments
        ]

    updated: list[dict[str, Any]] = []
    for seg in transcript_segments:
        t_start = float(seg["start"])
        t_end = float(seg["end"])
        overlap_by_speaker: dict[str, float] = {}

        for turn in speaker_turns:
            overlap = min(t_end, float(turn["end"])) - max(t_start, float(turn["start"]))
            if overlap > 0:
                spk = str(turn["speaker"])
                overlap_by_speaker[spk] = overlap_by_speaker.get(spk, 0.0) + overlap

        if overlap_by_speaker:
            chosen = max(overlap_by_speaker, key=overlap_by_speaker.__getitem__)
        else:
            midpoint = 0.5 * (t_start + t_end)
            nearest = min(
                speaker_turns,
                key=lambda turn: abs(
                    0.5 * (float(turn["start"]) + float(turn["end"])) - midpoint
                ),
            )
            chosen = str(nearest["speaker"])

        updated.append({**seg, "speaker": chosen})
    return updated


def estimate_pitch_hz(
    samples: np.ndarray,
    sample_rate: int = 16000,
    fmin: float = 75.0,
    fmax: float = 350.0,
) -> float | None:
    """Estimate median fundamental pitch (F0 in Hz) of voiced speech via YIN."""
    if samples.size < 1024 or sample_rate <= 0:
        return None
    clipped = samples[: int(15 * sample_rate)].astype(np.float32, copy=False)
    peak = float(np.max(np.abs(clipped)))
    if peak < 1e-4:
        return None

    rms_thresh = max(0.008, peak * 0.08)
    window = 512
    min_lag = max(2, int(sample_rate / fmax))
    max_lag = min(window - 2, int(sample_rate / fmin))
    frame_len = window + max_lag
    hop = 256
    if clipped.size < frame_len or min_lag >= max_lag:
        return None

    f0_values: list[float] = []
    idx = np.arange(1, max_lag + 1, dtype=np.float64)
    for start in range(0, clipped.size - frame_len + 1, hop):
        frame = clipped[start : start + frame_len]
        frame = frame - float(np.mean(frame))
        a = frame[:window]
        if float(np.sqrt(np.mean(a * a))) < rms_thresh:
            continue

        a_sq = float(np.dot(a, a))
        cs = np.concatenate(([0.0], np.cumsum(frame * frame, dtype=np.float64)))
        b_sq = cs[window:] - cs[:-window]
        xcorr = np.correlate(frame, a, mode="valid")
        d = np.maximum(0.0, a_sq + b_sq - 2.0 * xcorr)
        d[0] = 0.0

        cmndf = np.ones_like(d)
        rsum = np.cumsum(d[1:])
        valid = rsum > 1e-12
        cmndf[1:][valid] = d[1:][valid] * idx[valid] / rsum[valid]

        search = cmndf[min_lag : max_lag + 1]
        below = np.flatnonzero(search < 0.22)
        if below.size > 0:
            tau = int(below[0]) + min_lag
            while tau + 1 <= max_lag and cmndf[tau + 1] < cmndf[tau]:
                tau += 1
        else:
            best = int(np.argmin(search))
            if search[best] >= 0.35:
                continue
            tau = best + min_lag

        if min_lag < tau < max_lag:
            denom = 2.0 * (2.0 * cmndf[tau] - cmndf[tau - 1] - cmndf[tau + 1])
            if abs(denom) > 1e-12:
                tau = tau + (cmndf[tau - 1] - cmndf[tau + 1]) / denom

        f0 = sample_rate / float(tau)
        if fmin <= f0 <= fmax:
            f0_values.append(f0)

    if len(f0_values) < 5:
        return None
    return float(np.median(f0_values))


def classify_gender_from_pitch(
    pitch_hz: float | None,
    threshold_hz: float = DEFAULT_GENDER_PITCH_THRESHOLD_HZ,
) -> str | None:
    """Classify speaker voice gender ('male' or 'female') from median F0 Hz."""
    if pitch_hz is None or pitch_hz <= 0:
        return None
    return "male" if pitch_hz < threshold_hz else "female"


def detect_speaker_pitches(
    audio_path: Path,
    segments: list[dict[str, Any]],
    sample_rate: int = 16000,
) -> dict[str, float]:
    """Estimate median pitch (Hz) per speaker label from a 16 kHz mono WAV."""
    if not audio_path.is_file() or not segments:
        return {}
    samples = load_pcm16_mono_wav(audio_path, expected_rate=sample_rate)
    if samples.size == 0:
        return {}

    slices_by_speaker: dict[str, list[np.ndarray]] = {}
    for seg in segments:
        spk = str(seg.get("speaker") or "SPEAKER_00")
        start_idx = max(0, int(round(float(seg.get("start", 0.0)) * sample_rate)))
        end_idx = min(samples.size, int(round(float(seg.get("end", 0.0)) * sample_rate)))
        if end_idx > start_idx:
            slices_by_speaker.setdefault(spk, []).append(samples[start_idx:end_idx])

    pitches: dict[str, float] = {}
    for spk, chunks in slices_by_speaker.items():
        if not chunks:
            continue
        combined = np.concatenate(chunks)
        pitch_hz = estimate_pitch_hz(combined, sample_rate=sample_rate)
        if pitch_hz is not None:
            pitches[spk] = round(pitch_hz, 1)
    return pitches


def detect_speaker_genders(
    audio_path: Path,
    segments: list[dict[str, Any]],
    threshold_hz: float = DEFAULT_GENDER_PITCH_THRESHOLD_HZ,
) -> dict[str, str]:
    """Infer 'male'/'female' per speaker from acoustic F0 pitch."""
    pitches = detect_speaker_pitches(audio_path, segments)
    genders: dict[str, str] = {}
    for spk, pitch_hz in pitches.items():
        gender = classify_gender_from_pitch(pitch_hz, threshold_hz=threshold_hz)
        if gender is not None:
            genders[spk] = gender
    return genders
