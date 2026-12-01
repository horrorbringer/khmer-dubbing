"""Tests for Milestone 2 (transcript.json -> translated_km.json)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from pipeline import m2_translate, translate


def test_create_translator_rejects_unknown_backend() -> None:
    with pytest.raises(ValueError, match="Unsupported translation backend"):
        translate.create_translator(backend="nonexistent")


def test_normalize_language_codes() -> None:
    assert translate.normalize_mymemory_lang("en") == "en-US"
    assert translate.normalize_mymemory_lang("km") == "km-KH"
    assert translate.normalize_mymemory_lang("en-GB") == "en-GB"
    with pytest.raises(ValueError, match="explicit source language"):
        translate.normalize_mymemory_lang("auto")

    assert translate.normalize_nllb_lang("en") == "eng_Latn"
    assert translate.normalize_nllb_lang("km") == "khm_Khmr"
    assert translate.normalize_nllb_lang("fra_Latn") == "fra_Latn"
    with pytest.raises(ValueError, match="explicit source language"):
        translate.normalize_nllb_lang("auto")


def test_nllb_backend_token_format(monkeypatch: pytest.MonkeyPatch) -> None:
    class FakeSP:
        def encode(self, text: str, out_type: type[str] = str) -> list[str]:
            assert text == "Hello"
            return ["▁Hello"]

        def decode(self, tokens: list[str]) -> str:
            assert tokens == ["▁សួស្តី"]
            return "សួស្តី"

    class FakeTranslator:
        def translate_batch(
            self,
            source: list[list[str]],
            target_prefix: list[list[str]],
        ) -> list[object]:
            assert source == [["eng_Latn", "▁Hello", "</s>"]]
            assert target_prefix == [["khm_Khmr"]]

            class Res:
                hypotheses = [["khm_Khmr", "▁សួស្តី"]]

            return [Res()]

    monkeypatch.setattr(
        translate,
        "_load_nllb_components",
        lambda **_kwargs: (FakeTranslator(), FakeSP()),
    )

    fn = translate.create_translator(backend="nllb", source_lang="en", target_lang="km")
    assert fn("Hello") == "សួស្តី"


def test_translate_segments_preserves_timestamps_and_skips_empty() -> None:
    calls: list[str] = []

    def fake_translate(text: str) -> str:
        calls.append(text)
        return f"KM:{text}"

    segments = [
        {"start": 0.0, "end": 1.5, "speaker": "SPEAKER_00", "text": "Hello."},
        {"start": 1.5, "end": 2.0, "speaker": "SPEAKER_00", "text": "   "},
    ]

    result = translate.translate_segments(segments, translator_fn=fake_translate)
    assert calls == ["Hello."]
    assert result == [
        {
            "start": 0.0,
            "end": 1.5,
            "speaker": "SPEAKER_00",
            "source_text": "Hello.",
            "km_text": "KM:Hello.",
        },
        {
            "start": 1.5,
            "end": 2.0,
            "speaker": "SPEAKER_00",
            "source_text": "",
            "km_text": "",
        },
    ]


def test_translate_transcript_data_requires_segments_list() -> None:
    with pytest.raises(ValueError, match="'segments' list"):
        translate.translate_transcript_data({"language": "en"})


def test_m2_cli_missing_input(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    code = m2_translate.main([str(tmp_path / "missing.json")])
    assert code == 1
    assert "Transcript file not found" in capsys.readouterr().err


def test_m2_cli_end_to_end_with_mock_backend(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    transcript_path = tmp_path / "transcript.json"
    out_path = tmp_path / "out" / "translated_km.json"
    transcript_path.write_text(
        json.dumps(
            {
                "source_video": "demo.mp4",
                "language": "en",
                "duration": 5.0,
                "segments": [
                    {
                        "start": 0.0,
                        "end": 5.0,
                        "speaker": "SPEAKER_00",
                        "text": "Welcome to Khmer dubbing.",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    monkeypatch.setattr(
        translate,
        "create_translator",
        lambda **_kwargs: (lambda _text: "សូមស្វាគមន៍មកកាន់ការបញ្ចូលសំឡេងជាភាសាខ្មែរ។"),
    )

    code = m2_translate.main([str(transcript_path), "-o", str(out_path)])
    assert code == 0
    assert out_path.is_file()

    data = json.loads(out_path.read_text(encoding="utf-8"))
    assert data["source_video"] == "demo.mp4"
    assert data["source_language"] == "en"
    assert data["target_language"] == "km"
    assert data["translator_backend"] == "mymemory"
    assert data["segments"][0]["source_text"] == "Welcome to Khmer dubbing."
    assert data["segments"][0]["km_text"] == "សូមស្វាគមន៍មកកាន់ការបញ្ចូលសំឡេងជាភាសាខ្មែរ។"

    stdout = capsys.readouterr().out
    assert "Translated 1 segment(s)" in stdout


def test_translate_segments_applies_glossary_and_m2_cli(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen_inputs: list[str] = []

    def fake_translate(text: str) -> str:
        seen_inputs.append(text)
        return text.replace("Hello", "សួស្តី")

    segments = [
        {"start": 0.0, "end": 2.0, "speaker": "SPEAKER_00", "text": "Hello Xiao Ming"},
    ]
    translated = translate.translate_segments(
        segments,
        translator_fn=fake_translate,
        glossary={"Xiao Ming": "សៀវមីង"},
    )
    assert "Xiao Ming" not in seen_inputs[0]
    assert translated[0]["km_text"] == "សួស្តី សៀវមីង"

    transcript_path = tmp_path / "transcript.json"
    out_path = tmp_path / "translated.json"
    transcript_path.write_text(
        json.dumps({"language": "en", "duration": 2.0, "segments": segments}),
        encoding="utf-8",
    )
    monkeypatch.setattr(translate, "create_translator", lambda **_kwargs: fake_translate)
    code = m2_translate.main(
        [
            str(transcript_path),
            "-o",
            str(out_path),
            "--glossary",
            '{"Xiao Ming":"សៀវមីង"}',
        ]
    )
    assert code == 0
    payload = json.loads(out_path.read_text(encoding="utf-8"))
    assert payload["segments"][0]["km_text"] == "សួស្តី សៀវមីង"
