"""Audio extraction helpers backed by FFmpeg."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path


def build_extract_audio_cmd(
    video_path: Path,
    output_wav_path: Path,
    sample_rate: int = 16000,
) -> list[str]:
    """Build the FFmpeg command to extract mono 16-bit PCM WAV audio."""
    return [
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
        "1",
        str(output_wav_path),
    ]


def extract_audio(
    video_path: Path,
    output_wav_path: Path,
    sample_rate: int = 16000,
) -> Path:
    """Extract mono PCM WAV audio from a video file using FFmpeg."""
    if not video_path.is_file():
        raise FileNotFoundError(f"Input video not found: {video_path}")
    if shutil.which("ffmpeg") is None:
        raise RuntimeError(
            "FFmpeg executable not found on PATH. Install FFmpeg and retry."
        )

    output_wav_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = build_extract_audio_cmd(video_path, output_wav_path, sample_rate=sample_rate)
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)

    if result.returncode != 0:
        stderr_tail = "\n".join(result.stderr.strip().splitlines()[-10:])
        raise RuntimeError(
            f"FFmpeg failed extracting audio from '{video_path.name}' "
            f"(exit code {result.returncode}):\n{stderr_tail}"
        )

    if not output_wav_path.is_file() or output_wav_path.stat().st_size == 0:
        raise RuntimeError(
            f"FFmpeg finished without producing a valid audio file at: {output_wav_path}"
        )

    return output_wav_path
