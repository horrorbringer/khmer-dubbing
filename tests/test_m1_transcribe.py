"""Tests for Milestone 1 (video -> audio -> transcript.json)."""

from __future__ import annotations

import json
import shutil
import subprocess
import wave
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from pipeline import audio, m1_transcribe, transcribe


def _make_sample_video(target_mp4: Path, duration_sec: float = 1.0) -> None:
    """Create a tiny valid MP4 with a silent/sine audio track via FFmpeg."""
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"color=c=black:s=160x120:d={duration_sec}",
        "-f",
        "lavfi",
        "-i",
        f"sine=frequency=440:duration={duration_sec}",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        str(target_mp4),
    ]
    subprocess.run(cmd, check=True, capture_output=True)


def test_build_extract_audio_cmd() -> None:
    cmd = audio.build_extract_audio_cmd(
        Path("in.mp4"), Path("out.wav"), sample_rate=16000
    )
    assert cmd[0] == "ffmpeg"
    assert "-vn" in cmd
    assert "pcm_s16le" in cmd
    assert "16000" in cmd
    assert cmd[-1] == "out.wav"


def test_extract_audio_missing_video(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError, match="Input video not found"):
        audio.extract_audio(tmp_path / "missing.mp4", tmp_path / "out.wav")


def test_extract_audio_missing_ffmpeg(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    video = tmp_path / "clip.mp4"
    video.write_bytes(b"fake")
    monkeypatch.setattr(audio.shutil, "which", lambda _name: None)

    with pytest.raises(RuntimeError, match="FFmpeg executable not found"):
        audio.extract_audio(video, tmp_path / "out.wav")


def test_extract_audio_real_ffmpeg(tmp_path: Path) -> None:
    video = tmp_path / "clip.mp4"
    wav_out = tmp_path / "extracted.wav"
    _make_sample_video(video, duration_sec=1.0)

    result_path = audio.extract_audio(video, wav_out)
    assert result_path == wav_out
    assert wav_out.is_file()

    with wave.open(str(wav_out), "rb") as wf:
        assert wf.getnchannels() == 1
        assert wf.getframerate() == 16000
        assert wf.getsampwidth() == 2


def test_transcribe_audio_missing_file(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError, match="Input audio file not found"):
        transcribe.transcribe_audio(tmp_path / "missing.wav")


def test_transcribe_audio_formats_segments(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    wav_path = tmp_path / "audio.wav"
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(b"\x00\x00" * 1600)

    fake_segments = [
        SimpleNamespace(start=0.1234, end=1.4567, text="  Hello world.  "),
        SimpleNamespace(start=1.5, end=2.0, text="   "),
        SimpleNamespace(start=2.1, end=3.5, text="Second line."),
    ]
    fake_info = SimpleNamespace(
        language="en", language_probability=0.98765, duration=3.6
    )

    class FakeModel:
        def transcribe(self, audio_data: object, language: str | None = None, vad_filter: bool = True):
            assert isinstance(audio_data, np.ndarray)
            assert audio_data.dtype == np.float32
            assert audio_data.shape == (1600,)
            assert language is None
            assert vad_filter is True
            return iter(fake_segments), fake_info

    monkeypatch.setattr(
        transcribe, "_create_whisper_model", lambda **_kwargs: FakeModel()
    )

    result = transcribe.transcribe_audio(wav_path, model_size="base")
    assert result["language"] == "en"
    assert result["language_probability"] == 0.9877
    assert result["duration"] == 3.6
    assert result["model"] == "base"
    assert result["segments"] == [
        {
            "start": 0.123,
            "end": 1.457,
            "speaker": "SPEAKER_00",
            "text": "Hello world.",
        },
        {
            "start": 2.1,
            "end": 3.5,
            "speaker": "SPEAKER_00",
            "text": "Second line.",
        },
    ]


def test_m1_cli_end_to_end_with_mock_asr(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    video = tmp_path / "sample.mp4"
    out_json = tmp_path / "out" / "transcript.json"
    _make_sample_video(video, duration_sec=1.0)

    def fake_transcribe(
        audio_path: Path,
        model_size: str = "base",
        language: str | None = None,
    ) -> dict[str, object]:
        assert audio_path.is_file()
        assert model_size == "tiny"
        assert language == "en"
        return {
            "language": "en",
            "language_probability": 0.99,
            "duration": 1.0,
            "model": model_size,
            "segments": [
                {
                    "start": 0.0,
                    "end": 1.0,
                    "speaker": "SPEAKER_00",
                    "text": "Test speech.",
                }
            ],
        }

    monkeypatch.setattr(m1_transcribe, "transcribe_audio", fake_transcribe)

    exit_code = m1_transcribe.main(
        [str(video), "-o", str(out_json), "--model", "tiny", "--language", "en"]
    )
    assert exit_code == 0
    assert out_json.is_file()
    assert not video.with_suffix(".wav").exists()

    payload = json.loads(out_json.read_text(encoding="utf-8"))
    assert payload["source_video"] == str(video.resolve())
    assert len(payload["segments"]) == 1
    assert payload["segments"][0]["speaker"] == "SPEAKER_00"

    stdout = capsys.readouterr().out
    assert "Wrote 1 segment(s)" in stdout


def test_transcribe_snaps_timestamps_to_word_boundaries(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    wav_path = tmp_path / "speech.wav"
    audio.write_pcm16_mono_wav(
        np.zeros(int(16000 * 2.5), dtype=np.int16), wav_path, sample_rate=16000
    )

    captured_kwargs: dict[str, object] = {}

    class FakeModel:
        def transcribe(
            self,
            _audio: object,
            language: str | None = None,
            vad_filter: bool = True,
            beam_size: int = 5,
            word_timestamps: bool = False,
        ):
            captured_kwargs.update(
                {
                    "language": language,
                    "vad_filter": vad_filter,
                    "beam_size": beam_size,
                    "word_timestamps": word_timestamps,
                }
            )
            segs = [
                SimpleNamespace(
                    start=0.0,
                    end=2.2,
                    text=" Hello world ",
                    words=[
                        SimpleNamespace(start=0.45, end=0.90),
                        SimpleNamespace(start=0.95, end=1.42),
                    ],
                )
            ]
            info = SimpleNamespace(language="en", language_probability=0.99, duration=2.5)
            return iter(segs), info

    monkeypatch.setattr(transcribe, "_create_whisper_model", lambda **_kw: FakeModel())

    result = transcribe.transcribe_audio(wav_path)
    assert captured_kwargs["word_timestamps"] is True
    assert result["segments"][0]["start"] == 0.45
    assert result["segments"][0]["end"] == 1.42


def test_extract_audio_preserves_delayed_audio_offset(tmp_path: Path) -> None:
    if shutil.which("ffmpeg") is None:
        pytest.skip("ffmpeg not installed")

    delayed_video = tmp_path / "delayed.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=160x120:d=1.6",
            "-f",
            "lavfi",
            "-itsoffset",
            "0.4",
            "-i",
            "sine=f=440:d=1.2",
            "-shortest",
            str(delayed_video),
        ],
        check=True,
        capture_output=True,
    )

    out_wav = audio.extract_audio(delayed_video, tmp_path / "out.wav", sample_rate=16000)
    samples = audio.load_pcm16_mono_wav(out_wav, expected_rate=16000)
    import numpy as np

    active = np.flatnonzero(np.abs(samples) > 0.01)
    assert active.size > 0
    first_sound_sec = float(active[0]) / 16000.0
    assert 0.35 <= first_sound_sec <= 0.50
