"""Transcript translation helpers with swappable backends."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

DEFAULT_NLLB_REPO = "JustFrederik/nllb-200-distilled-600M-ct2-int8"

MYMEMORY_LANG_MAP: dict[str, str] = {
    "en": "en-US",
    "km": "km-KH",
    "zh": "zh-CN",
    "ja": "ja-JP",
    "ko": "ko-KR",
    "th": "th-TH",
    "vi": "vi-VN",
    "fr": "fr-FR",
    "es": "es-ES",
    "de": "de-DE",
    "id": "id-ID",
    "ms": "ms-MY",
    "lo": "lo-LA",
    "my": "my-MM",
    "ru": "ru-RU",
}

NLLB_LANG_MAP: dict[str, str] = {
    "en": "eng_Latn",
    "km": "khm_Khmr",
    "zh": "zho_Hans",
    "ja": "jpn_Jpan",
    "ko": "kor_Hang",
    "th": "tha_Thai",
    "vi": "vie_Latn",
    "fr": "fra_Latn",
    "es": "spa_Latn",
    "de": "deu_Latn",
    "id": "ind_Latn",
    "ms": "zsm_Latn",
    "lo": "lao_Laoo",
    "my": "mya_Mymr",
    "ru": "rus_Cyrl",
}


def normalize_mymemory_lang(lang: str) -> str:
    """Convert short ISO codes (e.g. 'en', 'km') into MyMemory locale codes."""
    cleaned = lang.strip()
    if cleaned.lower() == "auto":
        raise ValueError(
            "MyMemory backend requires an explicit source language (e.g. --source-lang en)."
        )
    if "-" in cleaned:
        return cleaned
    return MYMEMORY_LANG_MAP.get(cleaned.lower(), cleaned)


def normalize_nllb_lang(lang: str) -> str:
    """Convert short ISO codes (e.g. 'en', 'km') into Flores-200 NLLB codes."""
    cleaned = lang.strip()
    if cleaned.lower() == "auto":
        raise ValueError(
            "NLLB backend requires an explicit source language (e.g. --source-lang en)."
        )
    if "_" in cleaned:
        return cleaned
    mapped = NLLB_LANG_MAP.get(cleaned.lower())
    if mapped is None:
        raise ValueError(
            f"Unknown short language code '{lang}' for NLLB. "
            "Pass a Flores-200 code directly (e.g. eng_Latn, khm_Khmr)."
        )
    return mapped


def _mymemory_translate_factory(
    source_lang: str, target_lang: str
) -> Callable[[str], str]:
    """Build a callable using deep-translator's MyMemoryTranslator."""
    from deep_translator import MyMemoryTranslator

    src = normalize_mymemory_lang(source_lang)
    tgt = normalize_mymemory_lang(target_lang)
    translator = MyMemoryTranslator(source=src, target=tgt)
    return lambda text: str(translator.translate(text) or "").strip()


def _google_translate_factory(
    source_lang: str, target_lang: str
) -> Callable[[str], str]:
    """Build a callable using deep-translator's GoogleTranslator."""
    from deep_translator import GoogleTranslator

    translator = GoogleTranslator(source=source_lang, target=target_lang)
    return lambda text: str(translator.translate(text) or "").strip()


def _load_nllb_components(
    model_repo: str = DEFAULT_NLLB_REPO,
) -> tuple[Any, Any]:
    """Download/load CTranslate2 NLLB translator and SentencePiece processor."""
    import ctranslate2
    import sentencepiece as spm
    from huggingface_hub import snapshot_download

    model_dir = Path(snapshot_download(repo_id=model_repo))
    sp = spm.SentencePieceProcessor(
        model_file=str(model_dir / "sentencepiece.bpe.model")
    )
    translator = ctranslate2.Translator(
        str(model_dir),
        device="cpu",
        compute_type="int8",
    )
    return translator, sp


def _nllb_translate_factory(
    source_lang: str, target_lang: str
) -> Callable[[str], str]:
    """Build an offline callable using CTranslate2 NLLB-200 (int8 CPU)."""
    src = normalize_nllb_lang(source_lang)
    tgt = normalize_nllb_lang(target_lang)
    translator, sp = _load_nllb_components()

    def _translate(text: str) -> str:
        tokens = [src] + sp.encode(text, out_type=str) + ["</s>"]
        results = translator.translate_batch([tokens], target_prefix=[[tgt]])
        out_tokens = results[0].hypotheses[0]
        if out_tokens and out_tokens[0] == tgt:
            out_tokens = out_tokens[1:]
        return str(sp.decode(out_tokens)).strip()

    return _translate


BACKENDS: dict[str, Callable[[str, str], Callable[[str], str]]] = {
    "google": _google_translate_factory,
    "mymemory": _mymemory_translate_factory,
    "nllb": _nllb_translate_factory,
}


def create_translator(
    backend: str = "mymemory",
    source_lang: str = "en",
    target_lang: str = "km",
) -> Callable[[str], str]:
    """Create a text-translation callable for the requested backend."""
    factory = BACKENDS.get(backend)
    if factory is None:
        supported = ", ".join(sorted(BACKENDS))
        raise ValueError(
            f"Unsupported translation backend '{backend}'. Supported: {supported}."
        )
    return factory(source_lang, target_lang)


def translate_segments(
    segments: list[dict[str, Any]],
    source_lang: str = "en",
    target_lang: str = "km",
    backend: str = "mymemory",
    translator_fn: Callable[[str], str] | None = None,
) -> list[dict[str, Any]]:
    """Translate transcript segments while preserving start, end, and speaker."""
    translate = translator_fn or create_translator(
        backend=backend,
        source_lang=source_lang,
        target_lang=target_lang,
    )

    translated: list[dict[str, Any]] = []
    for seg in segments:
        source_text = str(seg.get("text", "")).strip()
        km_text = translate(source_text) if source_text else ""
        translated.append(
            {
                "start": seg["start"],
                "end": seg["end"],
                "speaker": seg.get("speaker", "SPEAKER_00"),
                "source_text": source_text,
                "km_text": km_text,
            }
        )
    return translated


def translate_transcript_data(
    transcript_data: dict[str, Any],
    source_lang: str | None = None,
    target_lang: str = "km",
    backend: str = "mymemory",
    translator_fn: Callable[[str], str] | None = None,
) -> dict[str, Any]:
    """Translate a loaded M1 transcript payload into an M2 Khmer payload."""
    if "segments" not in transcript_data or not isinstance(
        transcript_data["segments"], list
    ):
        raise ValueError("Transcript JSON must contain a 'segments' list.")

    resolved_source = source_lang or transcript_data.get("language") or "auto"
    segments = translate_segments(
        transcript_data["segments"],
        source_lang=resolved_source,
        target_lang=target_lang,
        backend=backend,
        translator_fn=translator_fn,
    )

    return {
        "source_video": transcript_data.get("source_video"),
        "source_language": resolved_source,
        "target_language": target_lang,
        "duration": transcript_data.get("duration", 0.0),
        "translator_backend": backend,
        "segments": segments,
    }
