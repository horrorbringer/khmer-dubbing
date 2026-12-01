"""End-to-end M1-M4 CLI orchestrator for Khmer video dubbing."""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

from pipeline.m1_transcribe import run_m1
from pipeline.m2_translate import run_m2
from pipeline.m3_tts import run_m3
from pipeline.m4_merge import run_m4
from pipeline.translate import BACKENDS as TRANSLATE_BACKENDS
from pipeline.tts import (
    DEFAULT_EDGE_VOICE,
    DEFAULT_MMS_MODEL,
    TTS_BACKENDS,
)


def _emit_event(
    progress_json: bool,
    event_type: str,
    **payload: object,
) -> None:
    """Print either a structured JSON line (for the UI) or readable CLI text."""
    if progress_json:
        print(json.dumps({"event": event_type, **payload}, ensure_ascii=False), flush=True)
        return
    if event_type == "stage":
        print(
            f"[{payload['step']}/{payload['total']}] {payload['label']}",
            flush=True,
        )
    elif event_type == "done":
        print(f"Dubbed video ready: {payload['output_video']}", flush=True)


def run_pipeline(
    video_path: Path,
    output_path: Path | None = None,
    work_dir: Path | None = None,
    asr_model: str = "base",
    source_lang: str | None = None,
    translate_backend: str = "mymemory",
    tts_backend: str = "edge",
    voice: str = DEFAULT_EDGE_VOICE,
    mms_model: str = DEFAULT_MMS_MODEL,
    bg_volume: float = 0.0,
    duck: bool = False,
    max_speed: float = 1.35,
    progress_json: bool = False,
) -> Path:
    """Run M1 -> M2 -> M3 -> M4 sequentially and return the final dubbed MP4 path."""
    resolved_video = video_path.resolve()
    if not resolved_video.is_file():
        raise FileNotFoundError(f"Input video not found: {resolved_video}")

    resolved_output = (
        output_path.resolve()
        if output_path is not None
        else resolved_video.with_name(f"{resolved_video.stem}_dubbed_km.mp4")
    )

    def _execute(staging_dir: Path) -> Path:
        transcript_json = staging_dir / "transcript.json"
        translated_json = staging_dir / "translated_km.json"
        dubbed_wav = staging_dir / "dubbed_audio.wav"
        segments_dir = staging_dir / "tts_segments"

        _emit_event(progress_json, "stage", step=1, total=4, id="m1", label="Extracting audio & transcribing speech...")
        run_m1(
            video_path=resolved_video,
            output_path=transcript_json,
            model_size=asr_model,
            language=source_lang,
        )

        _emit_event(progress_json, "stage", step=2, total=4, id="m2", label="Translating transcript to Khmer...")
        run_m2(
            transcript_path=transcript_json,
            output_path=translated_json,
            source_lang=source_lang,
            target_lang="km",
            backend=translate_backend,
        )

        _emit_event(progress_json, "stage", step=3, total=4, id="m3", label=f"Synthesizing Khmer speech ({tts_backend})...")
        reports = run_m3(
            translated_path=translated_json,
            output_wav_path=dubbed_wav,
            segments_dir=segments_dir,
            backend=tts_backend,
            voice=voice,
            mms_model=mms_model,
            max_speed=max_speed,
        )
        if not reports or reports[0].get("status") != "ok":
            raise RuntimeError(f"TTS stage failed: {reports}")

        _emit_event(progress_json, "stage", step=4, total=4, id="m4", label="Merging Khmer audio into video...")
        final_video = run_m4(
            video_path=resolved_video,
            dubbed_audio_path=dubbed_wav,
            output_path=resolved_output,
            bg_volume=bg_volume,
            duck=duck,
        )
        _emit_event(progress_json, "done", output_video=str(final_video))
        return final_video

    if work_dir is not None:
        resolved_work = work_dir.resolve()
        resolved_work.mkdir(parents=True, exist_ok=True)
        return _execute(resolved_work)

    with tempfile.TemporaryDirectory(prefix="khmer_dub_run_") as tmp_dir:
        return _execute(Path(tmp_dir))


def build_parser() -> argparse.ArgumentParser:
    """Create the argument parser for the full M1-M4 dubbing CLI."""
    parser = argparse.ArgumentParser(
        prog="python -m pipeline.run_all",
        description="Run the complete M1-M4 Khmer video dubbing pipeline.",
    )
    parser.add_argument("video", type=Path, help="Input video file.")
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=None,
        help="Output dubbed MP4 path (default: <video>_dubbed_km.mp4).",
    )
    parser.add_argument(
        "--work-dir",
        type=Path,
        default=None,
        help="Optional directory to keep intermediate JSON/WAV files.",
    )
    parser.add_argument("--asr-model", default="base", help="Whisper model size. Default: base.")
    parser.add_argument("--source-lang", default=None, help="Optional source language code.")
    parser.add_argument(
        "--translate-backend",
        default="mymemory",
        choices=sorted(TRANSLATE_BACKENDS),
        help="Translation backend. Default: mymemory.",
    )
    parser.add_argument(
        "--tts-backend",
        default="edge",
        choices=sorted(TTS_BACKENDS),
        help="Khmer TTS backend. Default: edge.",
    )
    parser.add_argument("--voice", default=DEFAULT_EDGE_VOICE, help="Edge TTS voice.")
    parser.add_argument("--mms-model", default=DEFAULT_MMS_MODEL, help="MMS TTS Hugging Face repo.")
    parser.add_argument("--bg-volume", type=float, default=0.0, help="Original audio volume (0.0-2.0).")
    parser.add_argument("--duck", action="store_true", help="Duck background audio during speech.")
    parser.add_argument("--max-speed", type=float, default=1.35, help="Max TTS speedup factor.")
    parser.add_argument(
        "--progress-json",
        action="store_true",
        help="Emit JSON lines for UI progress streaming.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for the full dubbing pipeline."""
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        run_pipeline(
            video_path=args.video,
            output_path=args.output,
            work_dir=args.work_dir,
            asr_model=args.asr_model,
            source_lang=args.source_lang,
            translate_backend=args.translate_backend,
            tts_backend=args.tts_backend,
            voice=args.voice,
            mms_model=args.mms_model,
            bg_volume=args.bg_volume,
            duck=args.duck,
            max_speed=args.max_speed,
            progress_json=args.progress_json,
        )
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
