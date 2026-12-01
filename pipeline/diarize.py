"""Local CPU speaker diarization backed by sherpa-onnx."""

from __future__ import annotations

import os
import tarfile
from pathlib import Path
from typing import Any

import requests

from pipeline.audio import load_pcm16_mono_wav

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
