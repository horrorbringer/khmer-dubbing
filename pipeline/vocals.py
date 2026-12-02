"""Vocal removal helpers to isolate background music/SFX before dubbing."""

from __future__ import annotations

import hashlib
import os
import shutil
import tempfile
from pathlib import Path
from typing import Any

from pipeline.audio import run_ffmpeg

DEFAULT_VOCAL_MODEL = "UVR-MDX-NET-Inst_HQ_3.onnx"


def get_cached_instrumental_path(
    video_path: Path,
    cache_dir: Path | None = None,
) -> Path:
    """Return deterministic cache path for a video's separated instrumental track."""
    resolved = video_path.resolve()
    stat = resolved.stat()
    vid_key = hashlib.sha256(
        f"{resolved}|{stat.st_size}|{stat.st_mtime_ns}".encode("utf-8")
    ).hexdigest()[:16]
    base_dir = cache_dir or (Path(tempfile.gettempdir()) / "khmer_dub_mix_cache" / "vocals")
    base_dir.mkdir(parents=True, exist_ok=True)
    return base_dir / f"instrumental_{vid_key}.wav"


def get_vocal_models_dir() -> Path:
    """Return persistent directory for cached vocal separation ONNX models."""
    override = os.environ.get("KHMER_DUBBING_VOCAL_MODELS_DIR", "").strip()
    if override:
        return Path(override)
    base_models = os.environ.get("KHMER_DUBBING_MODELS_DIR", "").strip()
    if base_models:
        return Path(base_models).parent / "vocals"
    return Path.home() / ".cache" / "khmer-dubbing" / "vocals"


def extract_stereo_audio(
    video_path: Path,
    output_wav_path: Path,
    sample_rate: int = 44100,
) -> Path:
    """Extract stereo 16-bit PCM WAV audio from video for vocal separation."""
    if not video_path.is_file():
        raise FileNotFoundError(f"Input video not found: {video_path}")

    output_wav_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(video_path),
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        str(sample_rate),
        "-ac",
        "2",
        str(output_wav_path),
    ]
    run_ffmpeg(cmd, f"extracting stereo audio from '{video_path.name}'")
    return output_wav_path


def separate_instrumental(
    input_audio_path: Path,
    output_wav_path: Path,
    model_filename: str = DEFAULT_VOCAL_MODEL,
    model_dir: Path | None = None,
    separator_cls: Any = None,
) -> Path:
    """Isolate the instrumental/SFX track (vocals removed) into output_wav_path."""
    if not input_audio_path.is_file():
        raise FileNotFoundError(f"Input audio not found: {input_audio_path}")

    if separator_cls is None:
        try:
            from audio_separator.separator import Separator
        except ImportError as exc:
            raise RuntimeError(
                "audio-separator is not installed. Run: pip install audio-separator audioread"
            ) from exc
        separator_cls = Separator

    resolved_model_dir = (model_dir or get_vocal_models_dir()).resolve()
    resolved_model_dir.mkdir(parents=True, exist_ok=True)
    output_wav_path.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="khmer_vocals_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        separator = separator_cls(
            model_file_dir=str(resolved_model_dir),
            output_dir=str(tmp_path),
            output_format="WAV",
            output_single_stem="Instrumental",
            sample_rate=44100,
        )
        separator.load_model(model_filename=model_filename)
        generated = separator.separate(
            str(input_audio_path),
            custom_output_names={"Instrumental": "instrumental"},
        )

        candidate: Path | None = None
        for entry in generated or []:
            p = Path(entry)
            if not p.is_absolute():
                p = tmp_path / p
            if p.is_file():
                candidate = p
                break

        if candidate is None:
            wavs = sorted(tmp_path.glob("*.wav"))
            if wavs:
                candidate = wavs[0]

        if candidate is None or not candidate.is_file():
            raise RuntimeError(
                f"Vocal separation did not produce an instrumental WAV file ({generated})."
            )

        shutil.copy2(candidate, output_wav_path)

    return output_wav_path


def extract_instrumental_from_video(
    video_path: Path,
    output_wav_path: Path,
    model_filename: str = DEFAULT_VOCAL_MODEL,
    model_dir: Path | None = None,
    separator_cls: Any = None,
) -> Path:
    """Extract video audio and separate out vocals, writing instrumental WAV."""
    with tempfile.TemporaryDirectory(prefix="khmer_src_stereo_") as tmp_dir:
        stereo_wav = Path(tmp_dir) / "source_stereo.wav"
        extract_stereo_audio(video_path, stereo_wav, sample_rate=44100)
        return separate_instrumental(
            input_audio_path=stereo_wav,
            output_wav_path=output_wav_path,
            model_filename=model_filename,
            model_dir=model_dir,
            separator_cls=separator_cls,
        )
