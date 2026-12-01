"""Tests for the end-to-end M1-M4 orchestrator (pipeline.run_all)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from pipeline import run_all


def test_run_pipeline_emits_progress_json_and_calls_m1_to_m4(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    video = tmp_path / "input.mp4"
    video.write_bytes(b"video")
    out_video = tmp_path / "dubbed.mp4"

    calls: list[str] = []

    def fake_m1(video_path: Path, output_path: Path, **_kwargs: object) -> Path:
        calls.append("m1")
        output_path.write_text("{}", encoding="utf-8")
        return output_path

    def fake_m2(transcript_path: Path, output_path: Path, **_kwargs: object) -> Path:
        calls.append("m2")
        assert transcript_path.is_file()
        output_path.write_text("{}", encoding="utf-8")
        return output_path

    def fake_m3(translated_path: Path, output_wav_path: Path, **_kwargs: object) -> list[dict[str, object]]:
        calls.append("m3")
        assert translated_path.is_file()
        output_wav_path.write_bytes(b"WAV")
        return [{"status": "ok", "output_wav": str(output_wav_path)}]

    def fake_m4(video_path: Path, dubbed_audio_path: Path, output_path: Path, **_kwargs: object) -> Path:
        calls.append("m4")
        assert video_path == video.resolve()
        assert dubbed_audio_path.is_file()
        output_path.write_bytes(b"MP4")
        return output_path

    monkeypatch.setattr(run_all, "run_m1", fake_m1)
    monkeypatch.setattr(run_all, "run_m2", fake_m2)
    monkeypatch.setattr(run_all, "run_m3", fake_m3)
    monkeypatch.setattr(run_all, "run_m4", fake_m4)

    code = run_all.main([str(video), "-o", str(out_video), "--progress-json"])
    assert code == 0
    assert calls == ["m1", "m2", "m3", "m4"]
    assert out_video.is_file()

    events = [json.loads(line) for line in capsys.readouterr().out.strip().splitlines()]
    assert [e["event"] for e in events] == ["stage", "stage", "stage", "stage", "done"]
    assert events[-1]["output_video"] == str(out_video.resolve())


def test_run_pipeline_missing_video(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    code = run_all.main([str(tmp_path / "nope.mp4")])
    assert code == 1
    assert "Input video not found" in capsys.readouterr().err
