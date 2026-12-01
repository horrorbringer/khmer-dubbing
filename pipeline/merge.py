"""Merge dubbed Khmer audio back into a source video using FFmpeg."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from pipeline.audio import run_ffmpeg


def has_audio_stream(video_path: Path) -> bool:
    """Return True if the video file contains at least one audio stream."""
    ffprobe = shutil.which("ffprobe")
    if ffprobe is None:
        return True
    result = subprocess.run(
        [
            ffprobe,
            "-v",
            "error",
            "-select_streams",
            "a",
            "-show_entries",
            "stream=index",
            "-of",
            "csv=p=0",
            str(video_path),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        return False
    return bool(result.stdout.strip())


def build_merge_cmd(
    video_path: Path,
    dubbed_audio_path: Path,
    output_video_path: Path,
    bg_volume: float = 0.0,
    duck: bool = False,
    video_has_audio: bool = True,
) -> list[str]:
    """Build the FFmpeg command to mux or mix dubbed audio into the source video."""
    if not 0.0 <= bg_volume <= 2.0:
        raise ValueError(f"bg_volume must be between 0.0 and 2.0, got {bg_volume}.")

    base = [
        "ffmpeg",
        "-y",
        "-i",
        str(video_path),
        "-i",
        str(dubbed_audio_path),
    ]

    if bg_volume == 0.0 or not video_has_audio:
        return [
            *base,
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            str(output_video_path),
        ]

    if duck:
        filter_complex = (
            f"[0:a:0]volume={bg_volume:.3f}[bg];"
            "[1:a:0]asplit=2[fg1][fg2];"
            "[bg][fg1]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=250[ducked];"
            "[ducked][fg2]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0[aout]"
        )
    else:
        filter_complex = (
            f"[0:a:0]volume={bg_volume:.3f}[bg];"
            "[1:a:0]aresample=async=1[fg];"
            "[bg][fg]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0[aout]"
        )

    return [
        *base,
        "-filter_complex",
        filter_complex,
        "-map",
        "0:v:0",
        "-map",
        "[aout]",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        str(output_video_path),
    ]


def merge_dubbed_audio(
    video_path: Path,
    dubbed_audio_path: Path,
    output_video_path: Path,
    bg_volume: float = 0.0,
    duck: bool = False,
) -> Path:
    """Mux or mix dubbed Khmer audio into a video file and return output path."""
    if not video_path.is_file():
        raise FileNotFoundError(f"Input video not found: {video_path}")
    if not dubbed_audio_path.is_file():
        raise FileNotFoundError(f"Dubbed audio file not found: {dubbed_audio_path}")

    video_has_audio = has_audio_stream(video_path) if bg_volume > 0.0 else False
    output_video_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = build_merge_cmd(
        video_path=video_path,
        dubbed_audio_path=dubbed_audio_path,
        output_video_path=output_video_path,
        bg_volume=bg_volume,
        duck=duck,
        video_has_audio=video_has_audio,
    )
    run_ffmpeg(cmd, f"merging '{dubbed_audio_path.name}' into '{video_path.name}'")

    if not output_video_path.is_file() or output_video_path.stat().st_size == 0:
        raise RuntimeError(
            f"FFmpeg finished without producing a valid video at: {output_video_path}"
        )
    return output_video_path
