"""Tests for automatic speaker diarization (pipeline.diarize)."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from pipeline import audio, diarize, m1_transcribe


def test_assign_speakers_overlap_and_nearest_fallback() -> None:
    transcript = [
        {"start": 0.0, "end": 2.0, "speaker": "SPEAKER_00", "text": "First"},
        {"start": 2.2, "end": 4.0, "speaker": "SPEAKER_00", "text": "Second"},
        {"start": 6.0, "end": 7.0, "speaker": "SPEAKER_00", "text": "Gap"},
    ]
    turns = [
        {"start": 0.0, "end": 1.8, "speaker": "SPEAKER_00"},
        {"start": 2.0, "end": 4.5, "speaker": "SPEAKER_01"},
        {"start": 5.5, "end": 5.8, "speaker": "SPEAKER_01"},
    ]

    assigned = diarize.assign_speakers(transcript, turns)
    assert [seg["speaker"] for seg in assigned] == [
        "SPEAKER_00",
        "SPEAKER_01",
        "SPEAKER_01",
    ]


def test_assign_speakers_empty_turns_preserves_defaults() -> None:
    transcript = [{"start": 0.0, "end": 1.0, "speaker": "SPEAKER_00", "text": "Hi"}]
    assigned = diarize.assign_speakers(transcript, [])
    assert assigned == transcript


def test_diarize_audio_formats_sorted_turns(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    wav_path = tmp_path / "audio.wav"
    audio.write_pcm16_mono_wav(
        np.zeros(16000, dtype=np.int16), wav_path, sample_rate=16000
    )

    seg_model = tmp_path / "seg.onnx"
    emb_model = tmp_path / "emb.onnx"
    seg_model.write_bytes(b"seg")
    emb_model.write_bytes(b"emb")

    class FakeResult:
        def sort_by_start_time(self) -> list[SimpleNamespace]:
            return [
                SimpleNamespace(start=0.1, end=1.2, speaker=0),
                SimpleNamespace(start=1.3, end=2.4, speaker=1),
            ]

    class FakeDiarizer:
        def process(self, samples: np.ndarray) -> FakeResult:
            assert samples.dtype == np.float32
            return FakeResult()

    monkeypatch.setattr(
        diarize, "ensure_diarization_models", lambda **_kwargs: (seg_model, emb_model)
    )
    monkeypatch.setattr(diarize, "_create_diarizer", lambda **_kwargs: FakeDiarizer())

    turns = diarize.diarize_audio(wav_path, num_speakers=2)
    assert turns == [
        {"start": 0.1, "end": 1.2, "speaker": "SPEAKER_00"},
        {"start": 1.3, "end": 2.4, "speaker": "SPEAKER_01"},
    ]


def test_m1_cli_diarize_flag_assigns_speakers(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    video = tmp_path / "clip.mp4"
    out_json = tmp_path / "transcript.json"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=160x120:d=1",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=1",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
            str(video),
        ],
        check=True,
        capture_output=True,
    )

    monkeypatch.setattr(
        m1_transcribe,
        "transcribe_audio",
        lambda *_args, **_kwargs: {
            "language": "en",
            "language_probability": 0.99,
            "duration": 1.0,
            "model": "base",
            "segments": [
                {"start": 0.0, "end": 0.4, "speaker": "SPEAKER_00", "text": "Hi"},
                {"start": 0.5, "end": 1.0, "speaker": "SPEAKER_00", "text": "Hello"},
            ],
        },
    )
    monkeypatch.setattr(
        m1_transcribe,
        "diarize_audio",
        lambda *_args, num_speakers=None, **_kwargs: [
            {"start": 0.0, "end": 0.45, "speaker": "SPEAKER_00"},
            {"start": 0.45, "end": 1.0, "speaker": "SPEAKER_01"},
        ],
    )

    assert m1_transcribe.main([str(video), "-o", str(out_json), "--diarize"]) == 0
    payload = json.loads(out_json.read_text(encoding="utf-8"))
    assert payload["diarized"] is True
    assert [s["speaker"] for s in payload["segments"]] == [
        "SPEAKER_00",
        "SPEAKER_01",
    ]


def test_detect_speaker_genders_from_pitch(tmp_path: Path) -> None:
    import numpy as np
    from pipeline import audio

    sr = 16000
    t_male = np.arange(sr, dtype=np.float32) / sr
    t_female = np.arange(sr, dtype=np.float32) / sr
    male_wave = 0.4 * np.sin(2 * np.pi * 115.0 * t_male) + 0.25 * np.sin(
        2 * np.pi * 230.0 * t_male
    )
    female_wave = 0.4 * np.sin(2 * np.pi * 220.0 * t_female) + 0.25 * np.sin(
        2 * np.pi * 440.0 * t_female
    )
    wav_path = tmp_path / "two_genders.wav"
    audio.write_pcm16_mono_wav(
        np.concatenate([male_wave, female_wave]), wav_path, sample_rate=sr
    )

    genders = diarize.detect_speaker_genders(
        wav_path,
        [
            {"start": 0.0, "end": 1.0, "speaker": "SPEAKER_00"},
            {"start": 1.0, "end": 2.0, "speaker": "SPEAKER_01"},
        ],
    )
    assert genders == {"SPEAKER_00": "male", "SPEAKER_01": "female"}
    assert diarize.classify_gender_from_pitch(None) is None
