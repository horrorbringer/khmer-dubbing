"""Export Khmer and dual-language subtitles (.srt / .vtt) from pipeline JSON."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any


def format_timestamp(seconds: float, fmt: str = "srt") -> str:
    """Format seconds as SRT ('HH:MM:SS,mmm') or VTT ('HH:MM:SS.mmm')."""
    total_ms = max(0, int(round(float(seconds) * 1000)))
    hours, rem = divmod(total_ms, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, millis = divmod(rem, 1_000)
    sep = "," if fmt == "srt" else "."
    return f"{hours:02d}:{minutes:02d}:{secs:02d}{sep}{millis:03d}"


def build_subtitle_text(
    segments: list[dict[str, Any]],
    fmt: str = "srt",
    dual: bool = False,
) -> str:
    """Render pipeline segments into SRT or WebVTT subtitle text."""
    normalized_fmt = fmt.lower().strip()
    if normalized_fmt not in {"srt", "vtt"}:
        raise ValueError(f"Unsupported subtitle format '{fmt}'. Use 'srt' or 'vtt'.")

    cues: list[str] = []
    cue_index = 1

    for seg in segments:
        km_text = str(seg.get("km_text") or seg.get("text") or "").strip()
        source_text = str(seg.get("source_text") or "").strip()

        lines: list[str] = []
        if km_text:
            lines.append(km_text)
        if dual and source_text and source_text != km_text:
            lines.append(source_text)
        if not lines:
            continue

        start_sec = max(0.0, float(seg.get("start", 0.0)))
        end_sec = max(start_sec + 0.1, float(seg.get("end", start_sec + 0.1)))
        time_line = (
            f"{format_timestamp(start_sec, normalized_fmt)} --> "
            f"{format_timestamp(end_sec, normalized_fmt)}"
        )
        body = "\n".join(lines)
        if normalized_fmt == "srt":
            cues.append(f"{cue_index}\n{time_line}\n{body}")
        else:
            cues.append(f"{time_line}\n{body}")
        cue_index += 1

    joined = "\n\n".join(cues)
    if normalized_fmt == "vtt":
        return f"WEBVTT\n\n{joined}\n" if joined else "WEBVTT\n"
    return f"{joined}\n" if joined else ""


def export_subtitles(
    translated_json_path: Path,
    output_path: Path | None = None,
    fmt: str = "srt",
    dual: bool = False,
) -> Path:
    """Export segments from translated_km.json (or transcript.json) to .srt/.vtt."""
    resolved_input = translated_json_path.resolve()
    if not resolved_input.is_file():
        raise FileNotFoundError(f"JSON file not found: {resolved_input}")

    normalized_fmt = fmt.lower().strip()
    if normalized_fmt not in {"srt", "vtt"}:
        raise ValueError(f"Unsupported subtitle format '{fmt}'. Use 'srt' or 'vtt'.")

    payload = json.loads(resolved_input.read_text(encoding="utf-8"))
    segments = payload.get("segments")
    if not isinstance(segments, list):
        raise ValueError("Input JSON must contain a 'segments' list.")

    resolved_output = (
        output_path.resolve()
        if output_path is not None
        else resolved_input.with_suffix(f".{normalized_fmt}")
    )
    content = build_subtitle_text(segments, fmt=normalized_fmt, dual=dual)
    resolved_output.parent.mkdir(parents=True, exist_ok=True)
    resolved_output.write_text(content, encoding="utf-8")
    return resolved_output


def build_parser() -> argparse.ArgumentParser:
    """Create the argument parser for subtitle export CLI."""
    parser = argparse.ArgumentParser(
        prog="python -m pipeline.subtitles",
        description="Export Khmer (or dual-language) .srt / .vtt subtitles from translated_km.json.",
    )
    parser.add_argument("input_json", type=Path, help="Path to translated_km.json.")
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=None,
        help="Output subtitle path (default: <input>.srt or <input>.vtt).",
    )
    parser.add_argument(
        "--format",
        default="srt",
        choices=["srt", "vtt"],
        help="Subtitle format. Default: srt.",
    )
    parser.add_argument(
        "--dual",
        action="store_true",
        help="Include both Khmer and original source text on each subtitle cue.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for subtitle export."""
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        out_path = export_subtitles(
            translated_json_path=args.input_json,
            output_path=args.output,
            fmt=args.format,
            dual=args.dual,
        )
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(f"Wrote {args.format.upper()} subtitles to {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
