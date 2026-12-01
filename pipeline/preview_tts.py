"""Single-segment Khmer TTS preview CLI (used by UI and quick tests)."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from pipeline.tts import (
    DEFAULT_EDGE_VOICE,
    DEFAULT_MMS_MODEL,
    TTS_BACKENDS,
    synthesize_preview,
)


def build_parser() -> argparse.ArgumentParser:
    """Create the argument parser for single-line Khmer TTS preview."""
    parser = argparse.ArgumentParser(
        prog="python -m pipeline.preview_tts",
        description="Synthesize a single Khmer text line to WAV for preview.",
    )
    parser.add_argument("--text", required=True, help="Khmer text to synthesize.")
    parser.add_argument("-o", "--output", type=Path, required=True, help="Output WAV path.")
    parser.add_argument(
        "--slot-duration",
        type=float,
        default=0.0,
        help="Optional target slot duration in seconds for speed-fitting.",
    )
    parser.add_argument(
        "--backend",
        default="edge",
        choices=sorted(TTS_BACKENDS),
        help="TTS backend. Default: edge.",
    )
    parser.add_argument("--voice", default=DEFAULT_EDGE_VOICE, help="Edge TTS voice.")
    parser.add_argument("--mms-model", default=DEFAULT_MMS_MODEL, help="MMS TTS Hugging Face repo.")
    parser.add_argument("--max-speed", type=float, default=1.35, help="Max speed factor.")
    parser.add_argument("--rate", type=int, default=0, help="Speaking rate delta percentage (e.g. -20 to +40).")
    parser.add_argument("--pitch", type=int, default=0, help="Edge TTS pitch delta in Hz (e.g. -20 to +20).")
    parser.add_argument("--json", action="store_true", help="Print result as JSON.")
    return parser


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for single-segment preview."""
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        report = synthesize_preview(
            text=args.text,
            output_wav_path=args.output.resolve(),
            slot_duration=args.slot_duration,
            backend=args.backend,
            voice=args.voice,
            mms_model=args.mms_model,
            max_speed=args.max_speed,
            rate_pct=args.rate,
            pitch_hz=args.pitch,
        )
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(report, ensure_ascii=False))
    else:
        print(
            f"Preview WAV ({report['final_tts_duration']}s, tempo={report['tempo']}x): "
            f"{report['output_wav']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
