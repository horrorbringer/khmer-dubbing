"""Milestone 4 CLI: video + dubbed_audio.wav -> dubbed_video.mp4."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from pipeline.merge import merge_dubbed_audio


def run_m4(
    video_path: Path,
    dubbed_audio_path: Path,
    output_path: Path | None = None,
    bg_volume: float = 0.0,
    duck: bool = False,
    subtitle_path: Path | None = None,
    burn_subtitles: bool = False,
) -> Path:
    """Merge dubbed audio into a video and write the output MP4."""
    resolved_video = video_path.resolve()
    resolved_audio = dubbed_audio_path.resolve()
    resolved_output = (
        output_path.resolve()
        if output_path is not None
        else resolved_video.with_name(f"{resolved_video.stem}_dubbed.mp4")
    )
    return merge_dubbed_audio(
        video_path=resolved_video,
        dubbed_audio_path=resolved_audio,
        output_video_path=resolved_output,
        bg_volume=bg_volume,
        duck=duck,
        subtitle_path=subtitle_path.resolve() if subtitle_path is not None else None,
        burn_subtitles=burn_subtitles,
    )


def build_parser() -> argparse.ArgumentParser:
    """Create the argument parser for the Milestone 4 CLI."""
    parser = argparse.ArgumentParser(
        prog="python -m pipeline.m4_merge",
        description="Merge dubbed Khmer audio into the source video.",
    )
    parser.add_argument("video", type=Path, help="Path to the source video file.")
    parser.add_argument(
        "dubbed_audio",
        type=Path,
        help="Path to the dubbed Khmer audio WAV file.",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=None,
        help="Path for dubbed output MP4 (default: <video>_dubbed.mp4).",
    )
    parser.add_argument(
        "--bg-volume",
        type=float,
        default=0.0,
        help="Original video audio volume (0.0 replaces audio; e.g. 0.15 keeps quiet background). Default: 0.0.",
    )
    parser.add_argument(
        "--duck",
        action="store_true",
        help="Duck original background audio when dubbed speech is active (requires --bg-volume > 0).",
    )
    parser.add_argument(
        "--subtitles",
        type=Path,
        default=None,
        help="Optional .srt or .vtt subtitle file to burn into the output video.",
    )
    parser.add_argument(
        "--burn-subtitles",
        action="store_true",
        help="Burn --subtitles into video frames (re-encodes video with libx264).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for Milestone 4."""
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        out_path = run_m4(
            video_path=args.video,
            dubbed_audio_path=args.dubbed_audio,
            output_path=args.output,
            bg_volume=args.bg_volume,
            duck=args.duck,
            subtitle_path=args.subtitles,
            burn_subtitles=args.burn_subtitles,
        )
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    mode = "replace" if args.bg_volume == 0.0 else (
        f"duck+mix(bg={args.bg_volume})" if args.duck else f"mix(bg={args.bg_volume})"
    )
    print(f"Wrote dubbed video [{mode}] to {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
