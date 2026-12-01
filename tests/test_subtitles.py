"""Tests for Khmer and dual-language subtitle export (pipeline.subtitles)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from pipeline import subtitles


def test_format_timestamp_srt_and_vtt() -> None:
    assert subtitles.format_timestamp(0.0, "srt") == "00:00:00,000"
    assert subtitles.format_timestamp(65.432, "srt") == "00:01:05,432"
    assert subtitles.format_timestamp(3661.9999, "vtt") == "01:01:02.000"


def test_build_subtitle_text_srt_and_dual_vtt() -> None:
    segments = [
        {
            "start": 0.0,
            "end": 2.5,
            "source_text": "Hello.",
            "km_text": "សួស្តី។",
        },
        {
            "start": 2.5,
            "end": 3.0,
            "source_text": "",
            "km_text": "   ",
        },
        {
            "start": 3.2,
            "end": 5.0,
            "source_text": "Welcome.",
            "km_text": "សូមស្វាគមន៍។",
        },
    ]

    srt = subtitles.build_subtitle_text(segments, fmt="srt", dual=False)
    assert srt == (
        "1\n00:00:00,000 --> 00:00:02,500\nសួស្តី។\n\n"
        "2\n00:00:03,200 --> 00:00:05,000\nសូមស្វាគមន៍។\n"
    )

    vtt_dual = subtitles.build_subtitle_text(segments, fmt="vtt", dual=True)
    assert vtt_dual.startswith("WEBVTT\n\n")
    assert "00:00:00.000 --> 00:00:02.500\nសួស្តី។\nHello." in vtt_dual
    assert "00:00:03.200 --> 00:00:05.000\nសូមស្វាគមន៍។\nWelcome." in vtt_dual


def test_subtitles_cli_writes_file_and_validates_format(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    src = tmp_path / "translated_km.json"
    out_srt = tmp_path / "out.srt"
    src.write_text(
        json.dumps(
            {
                "segments": [
                    {
                        "start": 0.0,
                        "end": 2.0,
                        "source_text": "Test.",
                        "km_text": "សាកល្បង។",
                    }
                ]
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    assert subtitles.main([str(src), "-o", str(out_srt), "--dual"]) == 0
    content = out_srt.read_text(encoding="utf-8")
    assert "សាកល្បង។\nTest." in content
    assert "Wrote SRT subtitles" in capsys.readouterr().out
