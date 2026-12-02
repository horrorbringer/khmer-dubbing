"""Milestone 1 CLI: video -> audio -> transcript.json."""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

from pipeline.audio import extract_audio
from pipeline.diarize import (
    assign_speakers,
    classify_gender_from_pitch,
    detect_speaker_pitches,
    diarize_audio,
)
from pipeline.transcribe import transcribe_audio


def _transcribe_and_optionally_diarize(
    wav_path: Path,
    model_size: str,
    language: str | None,
    diarize: bool,
    num_speakers: int | None,
) -> dict[str, object]:
    """Run Whisper transcription and optionally assign speaker labels."""
    size_kb = wav_path.stat().st_size / 1024.0 if wav_path.is_file() else 0.0
    print(
        f"[m1] Audio ready ({size_kb:.0f} KB 16 kHz WAV). Starting transcription...",
        file=sys.stderr,
        flush=True,
    )
    transcript = transcribe_audio(wav_path, model_size=model_size, language=language)
    if diarize:
        print("[m1] Running speaker diarization (sherpa-onnx)...", file=sys.stderr, flush=True)
        turns = diarize_audio(wav_path, num_speakers=num_speakers)
        transcript["segments"] = assign_speakers(transcript["segments"], turns)
        transcript["diarized"] = True
        print(
            f"[m1] Speaker diarization complete ({len(turns)} turn(s)).",
            file=sys.stderr,
            flush=True,
        )

    try:
        pitches = detect_speaker_pitches(wav_path, transcript["segments"])
    except Exception:
        pitches = {}
    speaker_genders: dict[str, str] = {}
    for spk, pitch_hz in pitches.items():
        gender = classify_gender_from_pitch(pitch_hz)
        if gender is not None:
            speaker_genders[spk] = gender
    if speaker_genders:
        transcript["speaker_genders"] = speaker_genders
        summary = ", ".join(
            f"{spk}={gender} ({pitches[spk]:.0f} Hz)"
            for spk, gender in sorted(speaker_genders.items())
        )
        print(
            f"[m1] Detected voice gender (F0 pitch): {summary}",
            file=sys.stderr,
            flush=True,
        )
    return transcript


def run_m1(
    video_path: Path,
    output_path: Path | None = None,
    audio_path: Path | None = None,
    model_size: str = "base",
    language: str | None = None,
    keep_audio: bool = False,
    diarize: bool = False,
    num_speakers: int | None = None,
) -> Path:
    """Extract audio from a video file and write transcript.json."""
    resolved_video = video_path.resolve()
    resolved_output = (
        output_path.resolve()
        if output_path is not None
        else resolved_video.with_name("transcript.json")
    )

    print(
        f"[m1] Extracting 16 kHz mono audio from {resolved_video.name}...",
        file=sys.stderr,
        flush=True,
    )

    if audio_path is not None:
        wav_path = extract_audio(resolved_video, audio_path.resolve())
        transcript = _transcribe_and_optionally_diarize(
            wav_path,
            model_size=model_size,
            language=language,
            diarize=diarize,
            num_speakers=num_speakers,
        )
    elif keep_audio:
        wav_path = extract_audio(resolved_video, resolved_video.with_suffix(".wav"))
        transcript = _transcribe_and_optionally_diarize(
            wav_path,
            model_size=model_size,
            language=language,
            diarize=diarize,
            num_speakers=num_speakers,
        )
    else:
        with tempfile.TemporaryDirectory(prefix="khmer_dub_m1_") as tmp_dir:
            wav_path = extract_audio(resolved_video, Path(tmp_dir) / "audio.wav")
            transcript = _transcribe_and_optionally_diarize(
                wav_path,
                model_size=model_size,
                language=language,
                diarize=diarize,
                num_speakers=num_speakers,
            )

    payload = {
        "source_video": str(resolved_video),
        **transcript,
    }
    resolved_output.parent.mkdir(parents=True, exist_ok=True)
    resolved_output.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return resolved_output


def build_parser() -> argparse.ArgumentParser:
    """Create the argument parser for the Milestone 1 CLI."""
    parser = argparse.ArgumentParser(
        prog="python -m pipeline.m1_transcribe",
        description="Extract audio from a video and transcribe it to transcript.json.",
    )
    parser.add_argument("video", type=Path, help="Path to the input video file.")
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=None,
        help="Path for output JSON (default: transcript.json next to the video).",
    )
    parser.add_argument(
        "--audio-out",
        type=Path,
        default=None,
        help="Optional path to save the extracted 16 kHz mono WAV file.",
    )
    parser.add_argument(
        "--model",
        default="base",
        help="faster-whisper model size (e.g. tiny, base, small). Default: base.",
    )
    parser.add_argument(
        "--language",
        default=None,
        help="Optional ISO language code (e.g. en, km). Auto-detected if omitted.",
    )
    parser.add_argument(
        "--keep-audio",
        action="store_true",
        help="Keep extracted WAV next to the video when --audio-out is not set.",
    )
    parser.add_argument(
        "--diarize",
        action="store_true",
        help="Detect speakers locally using sherpa-onnx and assign SPEAKER_XX labels.",
    )
    parser.add_argument(
        "--num-speakers",
        type=int,
        default=None,
        help="Optional exact speaker count for diarization (auto-detected if omitted).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for Milestone 1."""
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        out_path = run_m1(
            video_path=args.video,
            output_path=args.output,
            audio_path=args.audio_out,
            model_size=args.model,
            language=args.language,
            keep_audio=args.keep_audio,
            diarize=args.diarize,
            num_speakers=args.num_speakers,
        )
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    data = json.loads(out_path.read_text(encoding="utf-8"))
    print(
        f"Wrote {len(data['segments'])} segment(s) "
        f"[language={data.get('language')}, duration={data.get('duration')}s] "
        f"to {out_path}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
