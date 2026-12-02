"""Transcript translation helpers with swappable backends."""

from __future__ import annotations

from collections.abc import Callable
from functools import lru_cache
import json
import os
from pathlib import Path
import re
import time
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


def _with_rate_limit(
    fn: Callable[[str], Any],
    min_interval: float = 0.25,
    retries: int = 2,
) -> Callable[[str], str]:
    """Throttle online MT calls and retry briefly on transient rate-limit errors."""
    last_call = 0.0

    def _wrapped(text: str) -> str:
        nonlocal last_call
        for attempt in range(retries + 1):
            elapsed = time.monotonic() - last_call
            if last_call > 0.0 and elapsed < min_interval:
                time.sleep(min_interval - elapsed)
            last_call = time.monotonic()
            try:
                return str(fn(text) or "").strip()
            except Exception as exc:
                msg = str(exc).lower()
                is_rate_limit = "too many requests" in msg or "429" in msg
                if is_rate_limit and attempt < retries:
                    time.sleep(1.5 * (attempt + 1))
                    continue
                raise
        return ""

    return _wrapped


def _mymemory_translate_factory(
    source_lang: str, target_lang: str
) -> Callable[[str], str]:
    """Build a callable using deep-translator's MyMemoryTranslator."""
    from deep_translator import MyMemoryTranslator

    src = normalize_mymemory_lang(source_lang)
    tgt = normalize_mymemory_lang(target_lang)
    translator = MyMemoryTranslator(source=src, target=tgt)
    return _with_rate_limit(translator.translate, min_interval=0.2)


def _google_translate_factory(
    source_lang: str, target_lang: str
) -> Callable[[str], str]:
    """Build a callable using deep-translator's GoogleTranslator."""
    from deep_translator import GoogleTranslator

    translator = GoogleTranslator(source=source_lang, target=target_lang)
    return _with_rate_limit(translator.translate, min_interval=0.35)


@lru_cache(maxsize=2)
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


def _translate_indices_nllb(
    segments: list[dict[str, Any]],
    target_indices: list[int],
    source_lang: str,
    target_lang: str,
    glossary: dict[str, str] | None,
) -> dict[int, str]:
    """Translate requested segment indices in CTranslate2 GPU/CPU batches."""
    src = normalize_nllb_lang(source_lang)
    tgt = normalize_nllb_lang(target_lang)
    translator, sp = _load_nllb_components()

    results: dict[int, str] = {}
    pending: list[tuple[int, str, list[tuple[str, str, str]]]] = []
    for idx in target_indices:
        seg = segments[idx]
        source_text = str(seg.get("source_text") or seg.get("text") or "").strip()
        if not source_text:
            results[idx] = ""
            continue
        if glossary:
            prepared, replacements = _prepare_with_glossary(source_text, glossary)
        else:
            prepared, replacements = source_text, []
        pending.append((idx, prepared, replacements))

    chunk_size = 16
    for pos in range(0, len(pending), chunk_size):
        chunk = pending[pos : pos + chunk_size]
        token_batches = [
            [src] + sp.encode(item[1], out_type=str) + ["</s>"]
            for item in chunk
        ]
        batch_out = translator.translate_batch(
            token_batches,
            target_prefix=[[tgt]] * len(chunk),
        )
        for (idx, _prep, replacements), res in zip(chunk, batch_out):
            out_tokens = res.hypotheses[0]
            if out_tokens and out_tokens[0] == tgt:
                out_tokens = out_tokens[1:]
            raw_km = str(sp.decode(out_tokens)).strip()
            results[idx] = (
                _restore_glossary(raw_km, replacements) if replacements else raw_km
            )
    return results


LLM_TONE_INSTRUCTIONS: dict[str, str] = {
    "conversational": "Natural, warm spoken Khmer conversation with appropriate Khmer pronouns and particles.",
    "casual": "Relaxed everyday spoken Khmer slang/informal style suitable for vlogs or casual dialogue.",
    "formal": "Polite, clear, well-structured Khmer suitable for narration, documentaries, and tutorials.",
    "concise": "Short, punchy natural spoken Khmer phrasing that reads quickly to fit tight dubbing time slots.",
}


def _resolve_llm_config(llm_config: dict[str, Any] | None = None) -> dict[str, Any]:
    """Merge explicit LLM settings with KHMER_DUB_LLM_CONFIG and env key fallbacks."""
    merged: dict[str, Any] = {}
    env_raw = os.environ.get("KHMER_DUB_LLM_CONFIG", "").strip()
    if env_raw:
        parsed_env = json.loads(env_raw)
        if isinstance(parsed_env, dict):
            merged.update(parsed_env)
    if llm_config:
        merged.update({k: v for k, v in llm_config.items() if v is not None})

    provider = str(merged.get("provider") or "gemini").strip().lower()
    if provider not in {"gemini", "openai", "ollama"}:
        raise ValueError(
            f"Unsupported LLM provider '{provider}'. Expected gemini, openai, or ollama."
        )

    default_urls = {
        "gemini": "https://generativelanguage.googleapis.com/v1beta",
        "openai": "https://api.openai.com/v1",
        "ollama": "http://localhost:11434/v1",
    }
    default_models = {
        "gemini": "gemini-2.5-flash",
        "openai": "gpt-4o-mini",
        "ollama": "gemma3:4b",
    }

    base_url = str(merged.get("base_url") or default_urls[provider]).strip().rstrip("/")
    model = str(merged.get("model") or default_models[provider]).strip()
    api_key = str(
        merged.get("api_key")
        or os.environ.get("KHMER_DUB_LLM_API_KEY")
        or (
            os.environ.get("GEMINI_API_KEY")
            if provider == "gemini"
            else os.environ.get("OPENAI_API_KEY")
        )
        or ""
    ).strip()

    if provider == "gemini" and not api_key:
        raise ValueError(
            "Gemini LLM translation requires an API key (Settings -> AI LLM Translation)."
        )
    if (
        provider == "openai"
        and not api_key
        and base_url.startswith("https://api.openai.com")
    ):
        raise ValueError(
            "OpenAI LLM translation requires an API key (Settings -> AI LLM Translation)."
        )
    if not model:
        raise ValueError("LLM translation requires a model name.")

    tone = str(merged.get("tone") or "conversational").strip().lower()
    if tone not in LLM_TONE_INSTRUCTIONS:
        tone = "conversational"

    batch_size = max(1, min(30, int(merged.get("batch_size") or 12)))
    return {
        "provider": provider,
        "base_url": base_url,
        "model": model,
        "api_key": api_key,
        "tone": tone,
        "batch_size": batch_size,
    }


def _extract_llm_error(resp: Any) -> str:
    try:
        data = resp.json()
        err = data.get("error")
        if isinstance(err, dict) and err.get("message"):
            return str(err["message"])
        if err:
            return str(err)
    except Exception:
        pass
    return (resp.text or f"HTTP {resp.status_code}").strip()[:300]


def _call_llm_chat(system_prompt: str, user_prompt: str, cfg: dict[str, Any]) -> str:
    """Call Gemini REST or OpenAI-compatible / Ollama chat completions via httpx."""
    import httpx

    if cfg["provider"] == "gemini":
        url = f"{cfg['base_url']}/models/{cfg['model']}:generateContent"
        headers = {
            "x-goog-api-key": cfg["api_key"],
            "Content-Type": "application/json",
        }
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0.2,
            },
        }
        resp = httpx.post(url, headers=headers, json=payload, timeout=60.0)
        if resp.status_code >= 400:
            raise RuntimeError(f"Gemini LLM error ({resp.status_code}): {_extract_llm_error(resp)}")
        data = resp.json()
        candidates = data.get("candidates") or []
        parts = ((candidates[0].get("content") or {}).get("parts") or []) if candidates else []
        text = "".join(str(p.get("text") or "") for p in parts).strip()
        if not text:
            raise RuntimeError("Gemini returned an empty response.")
        return text

    url = f"{cfg['base_url']}/chat/completions"
    headers = {"Content-Type": "application/json"}
    if cfg["api_key"]:
        headers["Authorization"] = f"Bearer {cfg['api_key']}"
    payload = {
        "model": cfg["model"],
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    resp = httpx.post(url, headers=headers, json=payload, timeout=90.0)
    if resp.status_code >= 400:
        raise RuntimeError(f"LLM API error ({resp.status_code}): {_extract_llm_error(resp)}")
    data = resp.json()
    choices = data.get("choices") or []
    message = choices[0].get("message") or {} if choices else {}
    text = str(message.get("content") or "").strip()
    if not text:
        raise RuntimeError("LLM returned an empty completion.")
    return text


def _parse_llm_translations(raw_text: str, expected_len: int) -> list[str]:
    """Parse JSON translations array returned by the LLM."""
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    parsed = json.loads(cleaned)
    if isinstance(parsed, dict):
        items = parsed.get("translations")
        if items is None:
            items = parsed.get("lines")
    elif isinstance(parsed, list):
        items = parsed
    else:
        raise ValueError("LLM response JSON must be an object or array.")

    if not isinstance(items, list) or len(items) != expected_len:
        raise ValueError(
            f"Expected {expected_len} translation(s), got {len(items) if isinstance(items, list) else type(items).__name__}."
        )

    out: list[str] = []
    for item in items:
        if isinstance(item, dict):
            out.append(str(item.get("km_text") or item.get("text") or "").strip())
        else:
            out.append(str(item or "").strip())
    return out


def _translate_batch_with_llm(
    batch_entries: list[dict[str, Any]],
    prev_context: list[dict[str, Any]],
    source_lang: str,
    target_lang: str,
    cfg: dict[str, Any],
) -> list[str]:
    tone_desc = LLM_TONE_INSTRUCTIONS[cfg["tone"]]
    src_label = "auto-detected source language" if source_lang == "auto" else source_lang
    system_prompt = (
        f"You are an expert video dubbing translator translating {src_label} into "
        f"natural spoken language code '{target_lang}' (Khmer when 'km').\n"
        f"Style requirement: {tone_desc}\n"
        "Rules:\n"
        "1. Translate ONLY the requested target lines in exact order.\n"
        "2. Keep any placeholder tokens like GLOSS0TERM, GLOSS1TERM completely unchanged inside the translated sentence.\n"
        "3. Keep spoken length practical for voice-over dubbing slots.\n"
        '4. Reply ONLY with valid JSON: {"translations": ["line 1", "line 2", ...]} matching the exact number of input lines.'
    )

    lines_payload = [
        {
            "speaker": entry["speaker"],
            "slot_seconds": entry["slot_seconds"],
            "text": entry["prepared_text"],
        }
        for entry in batch_entries
    ]
    user_payload: dict[str, Any] = {"lines": lines_payload}
    if prev_context:
        user_payload["previous_context"] = [
            {
                "speaker": ctx.get("speaker", "SPEAKER_00"),
                "source_text": str(ctx.get("source_text") or ctx.get("text") or "").strip(),
                "km_text": str(ctx.get("km_text") or "").strip(),
            }
            for ctx in prev_context
        ]

    raw = _call_llm_chat(system_prompt, json.dumps(user_payload, ensure_ascii=False), cfg)
    try:
        return _parse_llm_translations(raw, expected_len=len(batch_entries))
    except Exception:
        if len(batch_entries) == 1:
            stripped = raw.strip()
            if not stripped.startswith("{") and not stripped.startswith("["):
                return [stripped]
            raise
        single_results: list[str] = []
        for entry in batch_entries:
            single_results.extend(
                _translate_batch_with_llm([entry], prev_context, source_lang, target_lang, cfg)
            )
        return single_results


def _llm_translate_factory(
    source_lang: str,
    target_lang: str,
    llm_config: dict[str, Any] | None = None,
) -> Callable[[str], str]:
    """Single-line callable adapter for the context-aware LLM backend."""
    cfg = _resolve_llm_config(llm_config)

    def _translate(text: str) -> str:
        results = _translate_batch_with_llm(
            batch_entries=[
                {
                    "speaker": "SPEAKER_00",
                    "slot_seconds": 0.0,
                    "prepared_text": text,
                }
            ],
            prev_context=[],
            source_lang=source_lang,
            target_lang=target_lang,
            cfg=cfg,
        )
        return results[0] if results else ""

    return _translate


def _translate_indices_llm(
    segments: list[dict[str, Any]],
    target_indices: list[int],
    source_lang: str,
    target_lang: str,
    glossary: dict[str, str] | None,
    llm_config: dict[str, Any] | None,
) -> dict[int, str]:
    """Translate requested segment indices in context-aware batches via LLM."""
    cfg = _resolve_llm_config(llm_config)
    prepared_rows: list[dict[str, Any]] = []
    results: dict[int, str] = {}

    for idx in target_indices:
        seg = segments[idx]
        source_text = str(seg.get("source_text") or seg.get("text") or "").strip()
        if not source_text:
            results[idx] = ""
            continue
        if glossary:
            prepared, replacements = _prepare_with_glossary(source_text, glossary)
        else:
            prepared, replacements = source_text, []
        slot_seconds = round(
            max(0.0, float(seg.get("end", 0.0)) - float(seg.get("start", 0.0))),
            2,
        )
        prepared_rows.append(
            {
                "idx": idx,
                "speaker": str(seg.get("speaker") or "SPEAKER_00"),
                "slot_seconds": slot_seconds,
                "prepared_text": prepared,
                "replacements": replacements,
            }
        )

    batch_size = cfg["batch_size"]
    for start_pos in range(0, len(prepared_rows), batch_size):
        chunk = prepared_rows[start_pos : start_pos + batch_size]
        first_idx = chunk[0]["idx"]
        prev_context = [
            {
                **segments[c_idx],
                "km_text": results.get(c_idx, segments[c_idx].get("km_text", "")),
            }
            for c_idx in range(max(0, first_idx - 2), first_idx)
        ]
        translated_texts = _translate_batch_with_llm(
            batch_entries=chunk,
            prev_context=prev_context,
            source_lang=source_lang,
            target_lang=target_lang,
            cfg=cfg,
        )
        for entry, raw_km in zip(chunk, translated_texts):
            km_text = (
                _restore_glossary(raw_km, entry["replacements"])
                if entry["replacements"]
                else raw_km
            )
            results[entry["idx"]] = km_text

    return results


BACKENDS: dict[str, Callable[[str, str], Callable[[str], str]]] = {
    "google": _google_translate_factory,
    "llm": _llm_translate_factory,
    "mymemory": _mymemory_translate_factory,
    "nllb": _nllb_translate_factory,
}


def create_translator(
    backend: str = "mymemory",
    source_lang: str = "en",
    target_lang: str = "km",
    llm_config: dict[str, Any] | None = None,
) -> Callable[[str], str]:
    """Create a text-translation callable for the requested backend."""
    if backend == "llm":
        return _llm_translate_factory(source_lang, target_lang, llm_config=llm_config)
    factory = BACKENDS.get(backend)
    if factory is None:
        supported = ", ".join(sorted(BACKENDS))
        raise ValueError(
            f"Unsupported translation backend '{backend}'. Supported: {supported}."
        )
    return factory(source_lang, target_lang)


def _prepare_with_glossary(
    text: str,
    glossary: dict[str, str],
) -> tuple[str, list[tuple[str, str, str]]]:
    """Replace matched glossary terms with stable placeholder tokens before MT."""
    if not text or not glossary:
        return text, []

    entries = sorted(
        (
            (str(src).strip(), str(dst).strip())
            for src, dst in glossary.items()
            if str(src).strip() and str(dst).strip()
        ),
        key=lambda item: len(item[0]),
        reverse=True,
    )
    if not entries:
        return text, []

    working = text
    replacements: list[tuple[str, str, str]] = []
    for idx, (src_term, dst_term) in enumerate(entries):
        if re.fullmatch(r"[A-Za-z0-9_ ]+", src_term):
            pattern = re.compile(rf"(?<!\w){re.escape(src_term)}(?!\w)", re.IGNORECASE)
        else:
            pattern = re.compile(re.escape(src_term))
        if pattern.search(working):
            token = f"GLOSS{idx}TERM"
            working = pattern.sub(token, working)
            replacements.append((token, src_term, dst_term))
    return working, replacements


def _restore_glossary(
    translated_text: str,
    replacements: list[tuple[str, str, str]],
) -> str:
    """Restore glossary placeholder tokens (or remaining literal terms) into Khmer."""
    out = translated_text
    for token, src_term, dst_term in replacements:
        out = re.sub(re.escape(token), lambda _m: dst_term, out, flags=re.IGNORECASE)
        if re.fullmatch(r"[A-Za-z0-9_ ]+", src_term):
            out = re.sub(
                rf"(?<!\w){re.escape(src_term)}(?!\w)",
                lambda _m: dst_term,
                out,
                flags=re.IGNORECASE,
            )
        else:
            out = out.replace(src_term, dst_term)
    return out


def _translate_line(
    source_text: str,
    translate_fn: Callable[[str], str],
    glossary: dict[str, str] | None = None,
) -> str:
    """Translate a single line while honoring optional glossary terms."""
    if not source_text:
        return ""
    if glossary:
        prepared, replacements = _prepare_with_glossary(source_text, glossary)
        raw_km = translate_fn(prepared)
        return _restore_glossary(raw_km, replacements)
    return translate_fn(source_text)


def translate_segments(
    segments: list[dict[str, Any]],
    source_lang: str = "en",
    target_lang: str = "km",
    backend: str = "mymemory",
    translator_fn: Callable[[str], str] | None = None,
    glossary: dict[str, str] | None = None,
    llm_config: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Translate transcript segments while preserving start, end, and speaker."""
    if backend == "llm" and translator_fn is None:
        all_indices = list(range(len(segments)))
        llm_results = _translate_indices_llm(
            segments=segments,
            target_indices=all_indices,
            source_lang=source_lang,
            target_lang=target_lang,
            glossary=glossary,
            llm_config=llm_config,
        )
        return [
            {
                "start": seg["start"],
                "end": seg["end"],
                "speaker": seg.get("speaker", "SPEAKER_00"),
                "source_text": str(seg.get("text", "")).strip(),
                "km_text": llm_results.get(idx, ""),
            }
            for idx, seg in enumerate(segments)
        ]

    if backend == "nllb" and translator_fn is None:
        ordered_targets = (
            [i for i in range(len(segments)) if i in target_indices]
            if target_indices is not None
            else list(range(len(segments)))
        )
        nllb_results = _translate_indices_nllb(
            segments=segments,
            target_indices=ordered_targets,
            source_lang=source_lang,
            target_lang=target_lang,
            glossary=glossary,
        )
        return [
            {
                "start": seg["start"],
                "end": seg["end"],
                "speaker": seg.get("speaker", "SPEAKER_00"),
                "source_text": str(seg.get("source_text") or seg.get("text") or "").strip(),
                "km_text": nllb_results[idx] if idx in nllb_results else str(seg.get("km_text", "")),
            }
            for idx, seg in enumerate(segments)
        ]

    translate = translator_fn or create_translator(
        backend=backend,
        source_lang=source_lang,
        target_lang=target_lang,
    )

    translated: list[dict[str, Any]] = []
    for seg in segments:
        source_text = str(seg.get("text", "")).strip()
        km_text = _translate_line(source_text, translate, glossary=glossary)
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


def retranslate_segments(
    segments: list[dict[str, Any]],
    source_lang: str = "en",
    target_lang: str = "km",
    backend: str = "mymemory",
    translator_fn: Callable[[str], str] | None = None,
    glossary: dict[str, str] | None = None,
    indices: list[int] | None = None,
    llm_config: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Re-translate existing segments (all or specific indices) without re-running ASR."""
    target_indices: set[int] | None = set(indices) if indices is not None else None
    if backend == "llm" and translator_fn is None:
        ordered_targets = (
            [i for i in range(len(segments)) if i in target_indices]
            if target_indices is not None
            else list(range(len(segments)))
        )
        llm_results = _translate_indices_llm(
            segments=segments,
            target_indices=ordered_targets,
            source_lang=source_lang,
            target_lang=target_lang,
            glossary=glossary,
            llm_config=llm_config,
        )
        return [
            {
                "start": seg["start"],
                "end": seg["end"],
                "speaker": seg.get("speaker", "SPEAKER_00"),
                "source_text": str(seg.get("source_text") or seg.get("text") or "").strip(),
                "km_text": llm_results[idx] if idx in llm_results else str(seg.get("km_text", "")),
            }
            for idx, seg in enumerate(segments)
        ]

    if backend == "nllb" and translator_fn is None:
        ordered_targets = (
            [i for i in range(len(segments)) if i in target_indices]
            if target_indices is not None
            else list(range(len(segments)))
        )
        nllb_results = _translate_indices_nllb(
            segments=segments,
            target_indices=ordered_targets,
            source_lang=source_lang,
            target_lang=target_lang,
            glossary=glossary,
        )
        return [
            {
                "start": seg["start"],
                "end": seg["end"],
                "speaker": seg.get("speaker", "SPEAKER_00"),
                "source_text": str(seg.get("source_text") or seg.get("text") or "").strip(),
                "km_text": nllb_results[idx] if idx in nllb_results else str(seg.get("km_text", "")),
            }
            for idx, seg in enumerate(segments)
        ]

    translate = translator_fn or create_translator(
        backend=backend,
        source_lang=source_lang,
        target_lang=target_lang,
    )

    updated: list[dict[str, Any]] = []
    for idx, seg in enumerate(segments):
        source_text = str(seg.get("source_text") or seg.get("text") or "").strip()
        km_text = str(seg.get("km_text", ""))
        if target_indices is None or idx in target_indices:
            km_text = _translate_line(source_text, translate, glossary=glossary)
        updated.append(
            {
                "start": seg["start"],
                "end": seg["end"],
                "speaker": seg.get("speaker", "SPEAKER_00"),
                "source_text": source_text,
                "km_text": km_text,
            }
        )
    return updated


def translate_transcript_data(
    transcript_data: dict[str, Any],
    source_lang: str | None = None,
    target_lang: str = "km",
    backend: str = "mymemory",
    translator_fn: Callable[[str], str] | None = None,
    glossary: dict[str, str] | None = None,
    llm_config: dict[str, Any] | None = None,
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
        glossary=glossary,
        llm_config=llm_config,
    )

    return {
        "source_video": transcript_data.get("source_video"),
        "source_language": resolved_source,
        "target_language": target_lang,
        "duration": transcript_data.get("duration", 0.0),
        "translator_backend": backend,
        "segments": segments,
    }
