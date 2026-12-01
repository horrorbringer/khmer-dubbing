"""Tests for Milestone 3 (translated_km.json -> Khmer speech WAVs)."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from pipeline import audio, m3_tts, preview_tts, tts


def test_convert_to_wav_and_duration(tmp_path: Path) -> None:
    raw_wav = tmp_path / "raw.wav"
    out_wav = tmp_path / "converted.wav"
    samples = np.zeros(16000, dtype=np.int16)
    audio.write_pcm16_mono_wav(samples, raw_wav, sample_rate=16000)

    audio.convert_to_wav(raw_wav, out_wav, sample_rate=24000, tempo=1.25)
    assert out_wav.is_file()
    dur = audio.get_wav_duration(out_wav)
    assert 0.75 <= dur <= 0.85


def test_assemble_timeline_wav_respects_offsets(tmp_path: Path) -> None:
    seg0 = tmp_path / "seg0.wav"
    seg1 = tmp_path / "seg1.wav"
    audio.write_pcm16_mono_wav(
        np.full(12000, 1000, dtype=np.int16), seg0, sample_rate=24000
    )
    audio.write_pcm16_mono_wav(
        np.full(12000, 2000, dtype=np.int16), seg1, sample_rate=24000
    )

    out_wav = tmp_path / "dubbed.wav"
    audio.assemble_timeline_wav(
        [(0.0, seg0), (1.0, seg1)],
        out_wav,
        total_duration=2.0,
        sample_rate=24000,
    )
    assert out_wav.is_file()
    assert pytest.approx(audio.get_wav_duration(out_wav), abs=0.01) == 2.0


def test_get_tts_synthesizer_rejects_unknown_backend() -> None:
    with pytest.raises(ValueError, match="Unsupported TTS backend"):
        tts.get_tts_synthesizer("unknown")


def test_synthesize_segments_applies_speed_fit_and_skips_empty(tmp_path: Path) -> None:
    def fake_synth(
        _text: str, out_wav: Path, sample_rate: int = 24000, **_kwargs: object
    ) -> Path:
        samples = np.full(sample_rate * 2, 500, dtype=np.int16)
        return audio.write_pcm16_mono_wav(samples, out_wav, sample_rate=sample_rate)

    segments = [
        {"start": 0.0, "end": 1.6, "km_text": "សួស្តី"},
        {"start": 2.0, "end": 3.0, "km_text": "   "},
    ]
    out_wav = tmp_path / "dubbed.wav"
    seg_dir = tmp_path / "segs"

    report = tts.synthesize_segments(
        segments=segments,
        output_wav_path=out_wav,
        segments_dir=seg_dir,
        total_duration=3.0,
        backend="edge",
        max_speed=1.35,
        synthesizer_fn=fake_synth,
    )
    assert report["segment_count"] == 1
    assert report["segments"][0]["tempo"] == pytest.approx(1.25, abs=0.02)
    assert out_wav.is_file()
    assert (seg_dir / "seg_0000.wav").is_file()


def test_synthesize_segments_maps_speaker_voices(tmp_path: Path) -> None:
    seen_voices: list[str] = []

    def fake_synth(
        _text: str,
        out_wav: Path,
        sample_rate: int = 24000,
        voice: str = "",
        **_kwargs: object,
    ) -> Path:
        seen_voices.append(voice)
        samples = np.full(sample_rate // 2, 300, dtype=np.int16)
        return audio.write_pcm16_mono_wav(samples, out_wav, sample_rate=sample_rate)

    segments = [
        {"start": 0.0, "end": 1.0, "speaker": "SPEAKER_00", "km_text": "សួស្តី"},
        {"start": 1.0, "end": 2.0, "speaker": "SPEAKER_01", "km_text": "បាទ"},
        {
            "start": 2.0,
            "end": 3.0,
            "speaker": "SPEAKER_00",
            "voice": "km-KH-PisethNeural",
            "km_text": "អរគុណ",
        },
    ]

    report = tts.synthesize_segments(
        segments=segments,
        output_wav_path=tmp_path / "dubbed.wav",
        segments_dir=tmp_path / "segs",
        total_duration=3.0,
        voice="km-KH-SreymomNeural",
        speaker_voices={"SPEAKER_01": "km-KH-PisethNeural"},
        synthesizer_fn=fake_synth,
    )
    assert seen_voices == [
        "km-KH-SreymomNeural",
        "km-KH-PisethNeural",
        "km-KH-PisethNeural",
    ]
    assert [s["speaker"] for s in report["segments"]] == [
        "SPEAKER_00",
        "SPEAKER_01",
        "SPEAKER_00",
    ]


def test_m3_cli_all_handles_partial_backend_failure(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    translated_json = tmp_path / "translated_km.json"
    translated_json.write_text(
        json.dumps(
            {
                "duration": 2.0,
                "segments": [{"start": 0.0, "end": 2.0, "km_text": "សួស្តី"}],
            }
        ),
        encoding="utf-8",
    )

    def fake_synthesize_segments(
        segments: list[dict[str, object]],
        output_wav_path: Path,
        segments_dir: Path,
        backend: str,
        **_kwargs: object,
    ) -> dict[str, object]:
        if backend == "gtts":
            raise RuntimeError("HTTP 429 rate limited")
        output_wav_path.parent.mkdir(parents=True, exist_ok=True)
        audio.write_pcm16_mono_wav(
            np.zeros(24000, dtype=np.int16), output_wav_path, sample_rate=24000
        )
        return {
            "backend": backend,
            "output_wav": str(output_wav_path),
            "segments_dir": str(segments_dir),
            "segment_count": len(segments),
            "duration": 1.0,
            "elapsed_sec": 0.1,
            "segments": [],
        }

    monkeypatch.setattr(m3_tts, "synthesize_segments", fake_synthesize_segments)

    code = m3_tts.main([str(translated_json), "--backend", "all"])
    assert code == 0

    captured = capsys.readouterr()
    assert "[edge] OK:" in captured.out
    assert "[mms] OK:" in captured.out
    assert "[gtts] FAILED: HTTP 429 rate limited" in captured.err


def test_synthesize_preview_and_cli(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    out_wav = tmp_path / "preview.wav"

    def fake_synth(
        _text: str, wav_path: Path, sample_rate: int = 24000, **_kwargs: object
    ) -> Path:
        return audio.write_pcm16_mono_wav(
            np.full(sample_rate * 2, 250, dtype=np.int16),
            wav_path,
            sample_rate=sample_rate,
        )

    monkeypatch.setattr(tts, "get_tts_synthesizer", lambda _backend: fake_synth)

    code = preview_tts.main(
        [
            "--text",
            "សួស្តី ខ្មែរ",
            "-o",
            str(out_wav),
            "--slot-duration",
            "1.6",
            "--json",
        ]
    )
    assert code == 0
    assert out_wav.is_file()
    payload = json.loads(capsys.readouterr().out.strip())
    assert payload["tempo"] == pytest.approx(1.25, abs=0.02)
    assert 1.5 <= payload["final_tts_duration"] <= 1.7

    with pytest.raises(ValueError, match="cannot be empty"):
        tts.synthesize_preview("   ", out_wav, synthesizer_fn=fake_synth)


def test_synthesize_segments_fit_gaps_uses_trailing_silence(tmp_path: Path) -> None:
    def fake_synth(
        _text: str, out_wav: Path, sample_rate: int = 24000, **_kwargs: object
    ) -> Path:
        samples = np.full(int(sample_rate * 2.4), 500, dtype=np.int16)
        return audio.write_pcm16_mono_wav(samples, out_wav, sample_rate=sample_rate)

    segments = [
        {"start": 0.0, "end": 1.6, "km_text": "សួស្តី តើអ្នកសុខសប្បាយជាទេ"},
        {"start": 3.0, "end": 4.5, "km_text": "សុខសប្បាយ"},
    ]
    report = tts.synthesize_segments(
        segments=segments,
        output_wav_path=tmp_path / "dubbed_gaps.wav",
        segments_dir=tmp_path / "segs_gaps",
        total_duration=5.0,
        max_speed=1.35,
        fit_gaps=True,
        synthesizer_fn=fake_synth,
    )
    first = report["segments"][0]
    assert first["effective_slot"] > 1.6
    assert first["tempo"] <= 1.10
    assert first["overflow_sec"] == 0.0


def test_trim_wav_silence_and_edge_fades(tmp_path: Path) -> None:
    wav_path = tmp_path / "padded.wav"
    sr = 24000
    lead = np.zeros(sr // 2, dtype=np.int16)
    voice = np.full(sr // 2, 4000, dtype=np.int16)
    tail = np.zeros(sr // 2, dtype=np.int16)
    audio.write_pcm16_mono_wav(np.concatenate([lead, voice, tail]), wav_path, sample_rate=sr)

    audio.trim_wav_silence(wav_path, threshold_db=-48.0, pad_ms=25.0)
    trimmed_dur = audio.get_wav_duration(wav_path)
    assert 0.50 <= trimmed_dur <= 0.60

    timeline_wav = tmp_path / "faded_timeline.wav"
    audio.assemble_timeline_wav([(0.0, wav_path)], timeline_wav, total_duration=1.0, sample_rate=sr, fade_ms=12.0)
    samples = audio.load_pcm16_mono_wav(timeline_wav, expected_rate=sr)
    assert abs(samples[0]) < 0.005


def test_synthesize_segments_and_preview_pass_rate_and_pitch(tmp_path: Path) -> None:
    seen: list[tuple[int, int]] = []

    def fake_synth(
        _text: str,
        out_wav: Path,
        sample_rate: int = 24000,
        rate_pct: int = 0,
        pitch_hz: int = 0,
        **_kwargs: object,
    ) -> Path:
        seen.append((rate_pct, pitch_hz))
        return audio.write_pcm16_mono_wav(
            np.full(sample_rate, 600, dtype=np.int16), out_wav, sample_rate=sample_rate
        )

    assert tts._format_edge_delta(15, "%") == "+15%"
    assert tts._format_edge_delta(-6, "Hz") == "-6Hz"

    tts.synthesize_preview(
        "សួស្តី",
        tmp_path / "p.wav",
        rate_pct=15,
        pitch_hz=-4,
        synthesizer_fn=fake_synth,
    )
    tts.synthesize_segments(
        segments=[{"start": 0.0, "end": 1.2, "km_text": "សួស្តី", "rate": -10, "pitch": 6}],
        output_wav_path=tmp_path / "dub.wav",
        segments_dir=tmp_path / "segs",
        synthesizer_fn=fake_synth,
    )
    assert seen == [(15, -4), (-10, 6)]
