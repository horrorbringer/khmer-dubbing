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


def escape_subtitles_filter_path(subtitle_path: Path) -> str:
    """Escape a subtitle file path for FFmpeg's libass subtitles filter."""
    return (
        str(subtitle_path.resolve())
        .replace("\\", "/")
        .replace(":", "\\:")
        .replace("'", "\\'")
    )


def _build_dub_audio_filters(
    dub_volume: float = 1.0,
    normalize_dub: bool = False,
) -> list[str]:
    """Build optional foreground dub loudness/gain filters."""
    if not 0.1 <= dub_volume <= 3.0:
        raise ValueError(f"dub_volume must be between 0.1 and 3.0, got {dub_volume}.")
    filters: list[str] = []
    if normalize_dub:
        filters.append("loudnorm=I=-16:TP=-1.5:LRA=11")
    if abs(dub_volume - 1.0) > 1e-3:
        filters.append(f"volume={dub_volume:.3f}")
    return filters


def build_merge_cmd(
    video_path: Path,
    dubbed_audio_path: Path,
    output_video_path: Path,
    bg_volume: float = 0.0,
    duck: bool = False,
    video_has_audio: bool = True,
    subtitle_path: Path | None = None,
    burn_subtitles: bool = False,
    bg_audio_path: Path | None = None,
    dub_volume: float = 1.0,
    normalize_dub: bool = False,
    subtitle_font_size: int = 20,
    subtitle_margin_v: int = 28,
    subtitle_outline: int = 2,
) -> list[str]:
    """Build the FFmpeg command to mux or mix dubbed audio into the source video."""
    if not 0.0 <= bg_volume <= 2.0:
        raise ValueError(f"bg_volume must be between 0.0 and 2.0, got {bg_volume}.")
    if burn_subtitles and subtitle_path is None:
        raise ValueError("subtitle_path is required when burn_subtitles=True.")

    fg_filters = _build_dub_audio_filters(
        dub_volume=dub_volume,
        normalize_dub=normalize_dub,
    )
    use_external_bg = bg_volume > 0.0 and bg_audio_path is not None
    base = [
        "ffmpeg",
        "-y",
        "-i",
        str(video_path),
        "-i",
        str(dubbed_audio_path),
    ]
    if use_external_bg:
        base.extend(["-i", str(bg_audio_path)])

    if burn_subtitles and subtitle_path is not None:
        sub_filter = f"subtitles='{escape_subtitles_filter_path(subtitle_path)}'"
        if (
            subtitle_font_size != 20
            or subtitle_margin_v != 28
            or subtitle_outline != 2
        ):
            style = (
                f"FontSize={max(10, int(subtitle_font_size))},"
                f"MarginV={max(0, int(subtitle_margin_v))},"
                f"Outline={max(0, int(subtitle_outline))}"
            )
            sub_filter += f":force_style='{style}'"
        video_args = [
            "-vf",
            sub_filter,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
        ]
    else:
        video_args = ["-c:v", "copy"]

    if bg_volume == 0.0 or (not video_has_audio and not use_external_bg):
        audio_filter_args = (
            ["-af", ",".join(fg_filters)] if fg_filters else []
        )
        return [
            *base,
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            *audio_filter_args,
            *video_args,
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            str(output_video_path),
        ]

    bg_input = "2:a:0" if use_external_bg else "0:a:0"
    fg_chain = ",".join(fg_filters) if fg_filters else "anull"
    if duck:
        filter_complex = (
            f"[{bg_input}]volume={bg_volume:.3f}[bg];"
            f"[1:a:0]{fg_chain},asplit=2[fg1][fg2];"
            "[bg][fg1]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=250[ducked];"
            "[ducked][fg2]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0[aout]"
        )
    else:
        filter_complex = (
            f"[{bg_input}]volume={bg_volume:.3f}[bg];"
            f"[1:a:0]{fg_chain},aresample=async=1[fg];"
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
        *video_args,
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
    subtitle_path: Path | None = None,
    burn_subtitles: bool = False,
    bg_audio_path: Path | None = None,
    dub_volume: float = 1.0,
    normalize_dub: bool = False,
    subtitle_font_size: int = 20,
    subtitle_margin_v: int = 28,
    subtitle_outline: int = 2,
) -> Path:
    """Mux or mix dubbed Khmer audio into a video file and return output path."""
    if not video_path.is_file():
        raise FileNotFoundError(f"Input video not found: {video_path}")
    if not dubbed_audio_path.is_file():
        raise FileNotFoundError(f"Dubbed audio file not found: {dubbed_audio_path}")
    if bg_audio_path is not None and not bg_audio_path.is_file():
        raise FileNotFoundError(f"Background audio file not found: {bg_audio_path}")
    if burn_subtitles:
        if subtitle_path is None:
            raise ValueError("subtitle_path is required when burn_subtitles=True.")
        if not subtitle_path.is_file():
            raise FileNotFoundError(f"Subtitle file not found: {subtitle_path}")

    video_has_audio = has_audio_stream(video_path) if bg_volume > 0.0 else False
    output_video_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = build_merge_cmd(
        video_path=video_path,
        dubbed_audio_path=dubbed_audio_path,
        output_video_path=output_video_path,
        bg_volume=bg_volume,
        duck=duck,
        video_has_audio=video_has_audio,
        subtitle_path=subtitle_path,
        burn_subtitles=burn_subtitles,
        bg_audio_path=bg_audio_path,
        dub_volume=dub_volume,
        normalize_dub=normalize_dub,
        subtitle_font_size=subtitle_font_size,
        subtitle_margin_v=subtitle_margin_v,
        subtitle_outline=subtitle_outline,
    )
    run_ffmpeg(cmd, f"merging '{dubbed_audio_path.name}' into '{video_path.name}'")

    if not output_video_path.is_file() or output_video_path.stat().st_size == 0:
        raise RuntimeError(
            f"FFmpeg finished without producing a valid video at: {output_video_path}"
        )
    return output_video_path
