import asyncio
import json
import math
import re
import uuid
from typing import Any, AsyncGenerator, Optional

import httpx
from google import genai
from google.genai import types

from app.core.config import (
    CUSTOM_OPENAI_API_KEY,
    CUSTOM_OPENAI_BASE_URL,
    CUSTOM_OPENAI_MODEL,
    GEMINI_API_KEY,
    GEMINI_BASE_URL,
    GROQ_API_KEY,
    OLLAMA_BASE_URL,
    OPENROUTER_API_KEY,
)
from app.models.schemas import (
    AppSettings,
    BlueprintRequest,
    BlueprintTopic,
    ExtractedImage,
    GenerateQuizRequest,
    GradeEssayRequest,
    GradeEssayResponse,
    QuizBlueprint,
    QuizQuestion,
)
from app.services.answer_balancer import balance_answer_distribution
from app.services.visual_pipeline import render_matplotlib_chart, sanitize_svg


PROVIDER_CATALOG = {
    "gemini": {
        "label": "Google Gemini (Free Tier)",
        "models": [
            "gemini-3.5-flash-lite",
            "gemini-3.5-flash",
            "gemini-3.8-flash",
            "gemini-3.1-flash-lite",
        ],
        "requires_key": True,
    },
    "groq": {
        "label": "Groq (Free Tier)",
        "models": [
            "llama-3.3-70b-versatile",
            "qwen/qwen3-32b",
            "llama-3.1-8b-instant",
        ],
        "requires_key": True,
    },
    "openrouter": {
        "label": "OpenRouter (:free)",
        "models": [
            "google/gemini-2.0-flash-exp:free",
            "meta-llama/llama-3.3-70b-instruct:free",
            "qwen/qwen3-32b:free",
        ],
        "requires_key": True,
    },
    "ollama": {
        "label": "Ollama (Lokal)",
        "models": [
            "qwen2.5:7b",
            "llama3.1:8b",
            "gemma3:4b",
        ],
        "requires_key": False,
    },
    "custom": {
        "label": "Custom (OpenAI-Compatible / Token Murah)",
        "models": [
            CUSTOM_OPENAI_MODEL or "deepseek-chat",
            "gpt-4o-mini",
            "gemini-2.5-flash-lite",
        ],
        "requires_key": True,
    },
}


def _resolve_api_key(settings: AppSettings) -> str:
    if settings.custom_api_key and settings.custom_api_key.strip():
        return settings.custom_api_key.strip()
    if settings.ai_provider == "gemini":
        return GEMINI_API_KEY
    if settings.ai_provider == "groq":
        return GROQ_API_KEY
    if settings.ai_provider == "openrouter":
        return OPENROUTER_API_KEY
    if settings.ai_provider == "custom":
        return CUSTOM_OPENAI_API_KEY
    return ""


def _extract_json_payload(raw_text: str) -> Any:
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("Respons AI kosong.")

    # Strip fenced markdown blocks if present
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text)
    if fenced:
        text = fenced.group(1).strip()

    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass

    # Fallback: find outermost JSON object or array
    obj_start = text.find("{")
    obj_end = text.rfind("}")
    if obj_start != -1 and obj_end > obj_start:
        try:
            return json.loads(text[obj_start : obj_end + 1])
        except json.JSONDecodeError:
            pass

    arr_start = text.find("[")
    arr_end = text.rfind("]")
    if arr_start != -1 and arr_end > arr_start:
        return json.loads(text[arr_start : arr_end + 1])

    raise ValueError("AI tidak mengembalikan format JSON yang valid.")


async def _call_llm_json(
    prompt: str,
    system_instruction: str,
    settings: AppSettings,
    max_retries: int = 3,
) -> Any:
    provider = settings.ai_provider
    model = settings.ai_model
    api_key = _resolve_api_key(settings)

    if provider != "ollama" and not api_key:
        raise RuntimeError(
            f"API Key untuk provider '{provider}' belum diatur. Silakan isi di backend/.env atau halaman Settings."
        )

    last_error: Optional[Exception] = None

    for attempt in range(max_retries + 1):
        try:
            if provider == "gemini":
                raw = await _call_gemini(api_key, model, system_instruction, prompt)
            elif provider == "groq":
                raw = await _call_openai_compat(
                    base_url="https://api.groq.com/openai/v1",
                    api_key=api_key,
                    model=model,
                    system_instruction=system_instruction,
                    prompt=prompt,
                )
            elif provider == "openrouter":
                raw = await _call_openai_compat(
                    base_url="https://openrouter.ai/api/v1",
                    api_key=api_key,
                    model=model,
                    system_instruction=system_instruction,
                    prompt=prompt,
                    extra_headers={"HTTP-Referer": "http://localhost:3000", "X-Title": "Bilearn"},
                )
            elif provider == "custom":
                raw_base = (settings.custom_base_url or CUSTOM_OPENAI_BASE_URL).strip().rstrip("/")
                if not raw_base:
                    raise RuntimeError(
                        "Base URL untuk Custom OpenAI-Compatible belum diatur. Isi CUSTOM_OPENAI_BASE_URL di backend/.env atau di halaman Settings."
                    )
                base_url = raw_base if raw_base.endswith("/v1") else f"{raw_base}/v1"
                raw = await _call_openai_compat(
                    base_url=base_url,
                    api_key=api_key,
                    model=model,
                    system_instruction=system_instruction,
                    prompt=prompt,
                )
            else:  # ollama
                base = (settings.ollama_base_url or OLLAMA_BASE_URL).rstrip("/")
                raw = await _call_openai_compat(
                    base_url=f"{base}/v1",
                    api_key="ollama",
                    model=model,
                    system_instruction=system_instruction,
                    prompt=prompt,
                )
            return _extract_json_payload(raw)
        except Exception as exc:
            last_error = exc
            err_str = str(exc).lower()
            is_rate_or_busy = any(
                k in err_str
                for k in (
                    "429",
                    "503",
                    "502",
                    "500",
                    "rate",
                    "quota",
                    "resource_exhausted",
                    "too many",
                    "unavailable",
                    "overloaded",
                    "high demand",
                    "temporarily",
                )
            )
            is_transient = is_rate_or_busy or any(
                k in err_str for k in ("timeout", "json", "connection", "internal")
            )
            if attempt < max_retries and is_transient:
                wait_sec = 4 * (attempt + 1) if is_rate_or_busy else 2 * (attempt + 1)
                await asyncio.sleep(wait_sec)
                continue
            break

    raise RuntimeError(f"Gagal memanggil AI ({provider}/{model}): {last_error}")


def _count_questions_in_stream(buffer: str, max_expected: int) -> int:
    """Count completed question objects in a streaming JSON buffer."""
    if not buffer:
        return 0
    # Each question object includes "explanation" near its end, so counting it tracks per-question completion
    cnt = len(re.findall(r'"explanation"\s*:', buffer))
    return min(max_expected, cnt)


def _build_gemini_client(api_key: str) -> genai.Client:
    if GEMINI_BASE_URL:
        return genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(base_url=GEMINI_BASE_URL.rstrip("/")),
        )
    return genai.Client(api_key=api_key)


async def _stream_gemini_text(
    api_key: str,
    model: str,
    system_instruction: str,
    prompt: str,
    on_chunk: Any,
) -> str:
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[tuple[str, Any]] = asyncio.Queue()

    def _worker() -> None:
        try:
            client = _build_gemini_client(api_key)
            for chunk in client.models.generate_content_stream(
                model=model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    response_mime_type="application/json",
                    temperature=0.4,
                ),
            ):
                txt = getattr(chunk, "text", None)
                if txt:
                    loop.call_soon_threadsafe(queue.put_nowait, ("chunk", txt))
            loop.call_soon_threadsafe(queue.put_nowait, ("done", None))
        except Exception as exc:
            loop.call_soon_threadsafe(queue.put_nowait, ("error", exc))

    worker_task = asyncio.create_task(asyncio.to_thread(_worker))
    parts: list[str] = []
    try:
        while True:
            kind, payload = await queue.get()
            if kind == "chunk":
                parts.append(payload)
                await on_chunk(payload)
            elif kind == "error":
                raise payload
            elif kind == "done":
                break
    finally:
        await worker_task
    return "".join(parts)


async def _stream_openai_compat_text(
    base_url: str,
    api_key: str,
    model: str,
    system_instruction: str,
    prompt: str,
    on_chunk: Any,
    extra_headers: Optional[dict[str, str]] = None,
) -> str:
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    if extra_headers:
        headers.update(extra_headers)

    payload: dict[str, Any] = {
        "model": model,
        "temperature": 0.4,
        "stream": True,
        "messages": [
            {"role": "system", "content": system_instruction},
            {"role": "user", "content": prompt},
        ],
    }
    if "ollama" not in base_url:
        payload["response_format"] = {"type": "json_object"}

    parts: list[str] = []
    async with httpx.AsyncClient(timeout=180.0) as client:
        async with client.stream("POST", f"{base_url}/chat/completions", headers=headers, json=payload) as resp:
            if resp.status_code == 400 and "response_format" in payload:
                await resp.aread()
                payload.pop("response_format", None)
                async with client.stream("POST", f"{base_url}/chat/completions", headers=headers, json=payload) as resp2:
                    if resp2.status_code >= 400:
                        err_body = await resp2.aread()
                        raise RuntimeError(f"HTTP {resp2.status_code}: {err_body.decode('utf-8', 'ignore')[:300]}")
                    async for line in resp2.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        raw = line[5:].strip()
                        if raw == "[DONE]":
                            break
                        try:
                            obj = json.loads(raw)
                            delta = (obj.get("choices") or [{}])[0].get("delta", {}).get("content")
                            if delta:
                                parts.append(delta)
                                await on_chunk(delta)
                        except Exception:
                            continue
                full = "".join(parts)
                if not full.strip():
                    raise RuntimeError("AI mengembalikan respons kosong. Silakan coba lagi.")
                return full

            if resp.status_code >= 400:
                err_body = await resp.aread()
                raise RuntimeError(f"HTTP {resp.status_code}: {err_body.decode('utf-8', 'ignore')[:300]}")

            async for line in resp.aiter_lines():
                if not line.startswith("data:"):
                    continue
                raw = line[5:].strip()
                if raw == "[DONE]":
                    break
                try:
                    obj = json.loads(raw)
                    delta = (obj.get("choices") or [{}])[0].get("delta", {}).get("content")
                    if delta:
                        parts.append(delta)
                        await on_chunk(delta)
                except Exception:
                    continue

    full = "".join(parts)
    if not full.strip():
        raise RuntimeError("AI mengembalikan respons kosong. Silakan coba lagi.")
    return full


async def _call_llm_json_streamed(
    prompt: str,
    system_instruction: str,
    settings: AppSettings,
    on_item_count: Any,
    max_expected: int,
    max_retries: int = 3,
) -> Any:
    provider = settings.ai_provider
    model = settings.ai_model
    api_key = _resolve_api_key(settings)

    if provider != "ollama" and not api_key:
        raise RuntimeError(
            f"API Key untuk provider '{provider}' belum diatur. Silakan isi di backend/.env atau halaman Settings."
        )

    last_error: Optional[Exception] = None
    for attempt in range(max_retries + 1):
        buf_parts: list[str] = []
        last_cnt = 0

        async def _handle_chunk(_chunk: str) -> None:
            nonlocal last_cnt
            buf_parts.append(_chunk)
            cnt = _count_questions_in_stream("".join(buf_parts), max_expected)
            if cnt > last_cnt:
                last_cnt = cnt
                await on_item_count(cnt)

        try:
            if provider == "gemini":
                raw = await _stream_gemini_text(api_key, model, system_instruction, prompt, _handle_chunk)
            elif provider == "groq":
                raw = await _stream_openai_compat_text(
                    "https://api.groq.com/openai/v1", api_key, model, system_instruction, prompt, _handle_chunk
                )
            elif provider == "openrouter":
                raw = await _stream_openai_compat_text(
                    "https://openrouter.ai/api/v1",
                    api_key,
                    model,
                    system_instruction,
                    prompt,
                    _handle_chunk,
                    extra_headers={"HTTP-Referer": "http://localhost:3000", "X-Title": "Bilearn"},
                )
            elif provider == "custom":
                raw_base = (settings.custom_base_url or CUSTOM_OPENAI_BASE_URL).strip().rstrip("/")
                if not raw_base:
                    raise RuntimeError(
                        "Base URL untuk Custom OpenAI-Compatible belum diatur. Isi CUSTOM_OPENAI_BASE_URL di backend/.env atau di halaman Settings."
                    )
                base_url = raw_base if raw_base.endswith("/v1") else f"{raw_base}/v1"
                raw = await _stream_openai_compat_text(
                    base_url, api_key, model, system_instruction, prompt, _handle_chunk
                )
            else:  # ollama
                base = (settings.ollama_base_url or OLLAMA_BASE_URL).rstrip("/")
                raw = await _stream_openai_compat_text(
                    f"{base}/v1", "ollama", model, system_instruction, prompt, _handle_chunk
                )
            return _extract_json_payload(raw)
        except Exception as exc:
            last_error = exc
            err_str = str(exc).lower()
            is_rate_or_busy = any(
                k in err_str
                for k in (
                    "429",
                    "503",
                    "502",
                    "500",
                    "rate",
                    "quota",
                    "resource_exhausted",
                    "too many",
                    "unavailable",
                    "overloaded",
                    "high demand",
                    "temporarily",
                )
            )
            is_transient = is_rate_or_busy or any(
                k in err_str for k in ("timeout", "json", "connection", "internal")
            )
            if attempt < max_retries and is_transient:
                wait_sec = 4 * (attempt + 1) if is_rate_or_busy else 2 * (attempt + 1)
                await asyncio.sleep(wait_sec)
                continue
            break

    raise RuntimeError(f"Gagal memanggil AI ({provider}/{model}): {last_error}")


async def _call_gemini(api_key: str, model: str, system_instruction: str, prompt: str) -> str:
    def _sync_call() -> str:
        client = _build_gemini_client(api_key)
        resp = client.models.generate_content(
            model=model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                temperature=0.4,
            ),
        )
        return resp.text or ""

    return await asyncio.to_thread(_sync_call)


async def _call_openai_compat(
    base_url: str,
    api_key: str,
    model: str,
    system_instruction: str,
    prompt: str,
    extra_headers: Optional[dict[str, str]] = None,
) -> str:
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    if extra_headers:
        headers.update(extra_headers)

    payload: dict[str, Any] = {
        "model": model,
        "temperature": 0.4,
        "messages": [
            {"role": "system", "content": system_instruction},
            {"role": "user", "content": prompt},
        ],
    }
    if "ollama" not in base_url:
        payload["response_format"] = {"type": "json_object"}

    async with httpx.AsyncClient(timeout=180.0) as client:
        resp = await client.post(f"{base_url}/chat/completions", headers=headers, json=payload)
        # Fallback if a proxy/model rejects response_format: json_object
        if resp.status_code == 400 and "response_format" in payload:
            payload.pop("response_format", None)
            resp = await client.post(f"{base_url}/chat/completions", headers=headers, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"HTTP {resp.status_code}: {resp.text[:300]}")
        data = resp.json()
        choices = data.get("choices") or []
        if not choices or not choices[0].get("message", {}).get("content"):
            raise RuntimeError("AI mengembalikan respons kosong. Silakan coba lagi.")
        return choices[0]["message"]["content"]


def _format_pdf_image_catalog(pdf_images: list[ExtractedImage]) -> str:
    if not pdf_images:
        return "Tidak ada gambar PDF tersedia."
    lines = []
    for img in pdf_images:
        lines.append(
            f"- ID: {img.id} | File: {img.source_file} | Hal: {img.page} | Konteks: {img.caption_hint}"
        )
    return "\n".join(lines)


_EN_STOPWORDS = frozenset({
    "the", "is", "are", "was", "were", "of", "and", "in", "to", "for", "with",
    "that", "this", "from", "by", "on", "as", "at", "be", "have", "has",
    "which", "can", "will", "an", "not", "or", "it", "they", "their", "these",
    "those", "between", "such", "when", "where", "how", "what", "who",
})
_ID_STOPWORDS = frozenset({
    "yang", "dan", "di", "ke", "dari", "untuk", "dengan", "adalah", "pada",
    "ini", "itu", "oleh", "dalam", "sebagai", "atau", "tidak", "dapat", "akan",
    "karena", "juga", "tersebut", "antara", "seperti", "ketika", "bagaimana",
    "apa", "siapa", "yaitu", "merupakan", "terhadap", "jika", "bila", "agar",
    "sehingga", "namun", "tetapi", "sudah", "belum", "lebih", "sangat",
})


def _detect_material_language(text: str) -> Optional[str]:
    clean = (text or "").strip()
    if len(clean) < 40:
        return None
    if len(clean) > 12000:
        mid = len(clean) // 2
        sample = clean[:4000] + "\n" + clean[mid - 2000 : mid + 2000] + "\n" + clean[-4000:]
    else:
        sample = clean
    tokens = re.findall(r"[a-zA-Z]+", sample.lower())
    if len(tokens) < 15:
        return None
    en_hits = sum(1 for tok in tokens if tok in _EN_STOPWORDS)
    id_hits = sum(1 for tok in tokens if tok in _ID_STOPWORDS)
    if en_hits >= 6 and en_hits > id_hits * 1.4:
        return "en"
    if id_hits >= 6 and id_hits > en_hits * 1.4:
        return "id"
    return None


def _resolve_effective_language(output_language: Optional[str], source_text: str = "") -> str:
    lang = (output_language or "auto").strip().lower()
    if lang in ("en", "id"):
        return lang
    detected = _detect_material_language(source_text)
    return detected or "auto"


def _build_language_rule(output_language: Optional[str], source_text: str = "") -> str:
    effective = _resolve_effective_language(output_language, source_text)
    explicit_auto = (output_language or "auto").strip().lower() == "auto"
    if effective == "en":
        reason = "The source material is in English. " if explicit_auto else ""
        return (
            f"CRITICAL OUTPUT LANGUAGE: {reason}"
            "Write ALL generated fields (title, suggested_title, summary, topics, topic_title, "
            "key_points, questions, options, model_answer, accepted_answers, rubric_points, "
            "explanation, visual_caption, and True/False options as [\"True\", \"False\"]) "
            "STRICTLY in natural, clear English. Do NOT translate any field into Indonesian."
        )
    if effective == "id":
        reason = "Materi sumber berbahasa Indonesia. " if explicit_auto else ""
        return (
            f"BAHASA OUTPUT WAJIB: {reason}"
            "Tulis SELURUH hasil generate (judul, suggested_title, ringkasan, topik, topic_title, "
            "key_points, pertanyaan, opsi jawaban, model_answer, accepted_answers, rubric_points, "
            "pembahasan, visual_caption, serta opsi Benar/Salah sebagai [\"Benar\", \"Salah\"]) "
            "dalam Bahasa Indonesia yang baik dan jelas."
        )
    return (
        "CRITICAL OUTPUT LANGUAGE: Strictly match the primary language of the source material "
        "(if the source material is in English, write ALL fields including titles, topics, "
        "questions, options [\"True\", \"False\"], and explanations in English — NEVER translate "
        "into Indonesian; if the source material is in Indonesian, write ALL fields in Indonesian "
        "with [\"Benar\", \"Salah\"])."
    )


def _detect_numbered_question_count(text: str) -> int:
    """Detect whether a text segment is a question bank and estimate its numbered question count."""
    if not text:
        return 0
    q_nums: set[int] = set()
    explicit_soal_nums: set[int] = set()
    option_markers = len(re.findall(r"(?m)^\s*[A-E]\s*[.)]\s+", text))
    question_marks = text.count("?")

    for m in re.finditer(r"(?m)^\s*(?:(?:Soal|Pertanyaan|No\.?)\s*)?(\d{1,3})\s*[.)]\s+\S", text):
        num = int(m.group(1))
        if 1 <= num <= 500:
            q_nums.add(num)
            if re.match(r"^\s*(?:Soal|Pertanyaan|No\.?)", m.group(0), flags=re.IGNORECASE):
                explicit_soal_nums.add(num)

    if len(explicit_soal_nums) >= 5:
        return len(explicit_soal_nums)
    # Require strong question-bank signal (MCQ options or enough '?' marks) to avoid prose lists
    if len(q_nums) >= 5 and (option_markers >= max(8, len(q_nums) * 2) or question_marks >= max(4, len(q_nums) // 2)):
        return len(q_nums)
    return 0


def _split_text_for_100_percent(text: str, max_chars: int = 24000, overlap: int = 400) -> list[str]:
    """Split long material along paragraph/page boundaries so 100% of pages are analyzed."""
    clean = (text or "").strip()
    if not clean:
        return []
    if len(clean) <= max_chars + 2000:
        return [clean]

    chunks: list[str] = []
    start = 0
    n = len(clean)
    while start < n:
        end = min(n, start + max_chars)
        if end < n:
            # Prefer splitting at a page marker or paragraph break
            split_at = clean.rfind("\n--- ", start + max_chars // 2, end)
            if split_at == -1:
                split_at = clean.rfind("\n\n", start + max_chars // 2, end)
            if split_at == -1:
                split_at = clean.rfind("\n", start + max_chars // 2, end)
            if split_at > start:
                end = split_at
        chunk = clean[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= n:
            break
        start = max(end - overlap, start + 1)
    return chunks


async def plan_quiz_blueprint(req: BlueprintRequest, settings: AppSettings) -> QuizBlueprint:
    img_catalog = _format_pdf_image_catalog(req.pdf_images)

    blueprint_lang_rule = _build_language_rule(
        req.output_language or settings.output_language, req.source_text
    )
    system_prompt = (
        "Kamu adalah perancang kurikulum dan pembuat kisi-kisi kuis ahli. "
        "Analisis SELURUH materi yang diberikan secara menyeluruh tanpa melewatkan satu pun sub-topik, definisi, rumus, atau contoh penting, "
        f"{blueprint_lang_rule} "
        "dan kembalikan JSON murni tanpa teks tambahan."
    )

    valid_sections = [s for s in req.source_sections if s.text and s.text.strip()]
    base_units: list[tuple[Optional[str], str]] = (
        [(s.name, s.text) for s in valid_sections]
        if len(valid_sections) >= 2
        else [(valid_sections[0].name if valid_sections else None, req.source_text)]
    )

    # Split long documents into ~24k-char segments so middle/end pages are never skipped or truncated
    units: list[tuple[Optional[str], str, Optional[str]]] = []
    for base_name, base_text in base_units:
        parts = _split_text_for_100_percent(base_text, max_chars=24000, overlap=400)
        total_parts = len(parts)
        for p_idx, part_text in enumerate(parts, start=1):
            part_label = (
                f"{base_name or 'Materi'} (Bagian {p_idx}/{total_parts})"
                if total_parts >= 2
                else base_name
            )
            units.append((base_name, part_text, part_label))

    all_topics: list[BlueprintTopic] = []
    suggested_title = ""
    summaries: list[str] = []
    topic_counter = 1

    for idx_unit, (sec_name, sec_text, unit_label) in enumerate(units):
        source_label = f'Sumber: "{unit_label}"' if unit_label else "Seluruh Materi"
        detected_q_bank = _detect_numbered_question_count(sec_text)
        bank_rule = (
            f"\n- DETEKSI BANK SOAL: Bagian materi ini mengandung sekitar {detected_q_bank} soal bernomor asli. "
            f'WAJIB pastikan TOTAL `question_count` dari seluruh topik pada bagian ini '
            f'{"MINIMAL " + str(detected_q_bank) + " (boleh lebih banyak untuk pengayaan)" if req.source_mode == "enriched" else "TEPAT " + str(detected_q_bank) + " sesuai jumlah soal asli — JANGAN dikurangi atau dilewati"}.'
            if detected_q_bank >= 5
            else ""
        )
        lang_rule = _build_language_rule(
            req.output_language or settings.output_language, sec_text or req.source_text
        )
        user_prompt = f"""
Analisis seluruh isi materi berikut ({source_label}) secara MENDETAIL dan pecah menjadi daftar LENGKAP semua sub-topik, konsep, rumus, definisi, teorema, dan contoh penting sehingga BENAR-BENAR 100% isi materi terlatih tanpa ada bagian yang terlewat.

Aturan:
- {lang_rule}
- Mode cakupan: {req.source_mode} ("strict" = hanya dari materi; "enriched" = materi + pengayaan relevan).
- Tingkat kesulitan target: {req.difficulty}.
- Instruksi khusus user: {req.custom_instructions or "(tidak ada)"}.{bank_rule}
- Gambar PDF tersedia ({len(req.pdf_images)} gambar):
{img_catalog}

Format JSON wajib:
{{
  "suggested_title": "Judul kuis yang ringkas dan menarik",
  "summary": "Ringkasan 1-2 kalimat mengenai cakupan materi ini",
  "topics": [
    {{
      "id": "topic_1",
      "title": "Nama Sub-Topik",
      "key_points": ["poin kunci spesifik 1", "poin kunci spesifik 2", "poin kunci spesifik 3"],
      "question_count": 4,
      "suggest_visual": true
    }}
  ]
}}

Tentukan `question_count` secara proporsional dengan kepadatan materi tiap sub-topik (atau mengikuti jumlah tepat soal bernomor asli jika berupa bank soal) — JANGAN menggabungkan banyak konsep berbeda menjadi 1 topik terlalu singkat dan JANGAN membatasi jumlah topik hanya beberapa saja jika materinya padat/luas.
Pastikan setiap sub-topik mencantumkan seluruh poin kunci penting (`key_points`) agar saat pembuatan soal nanti tidak ada konsep yang terlewat.
Set `suggest_visual: true` jika topik cocok untuk grafik/diagram/gambar PDF.

=== MATERI ===
{sec_text}
"""
        data = await _call_llm_json(user_prompt, system_prompt, settings)
        if not suggested_title and data.get("suggested_title"):
            suggested_title = str(data["suggested_title"]).strip()
        if data.get("summary"):
            summaries.append(str(data["summary"]).strip())

        for t in data.get("topics") or []:
            q_count = max(1, min(150, int(t.get("question_count", 3))))
            raw_title = str(t.get("title") or f"Topik {topic_counter}")
            display_title = f"[{unit_label}] {raw_title}" if (unit_label and len(units) >= 2) else raw_title
            all_topics.append(
                BlueprintTopic(
                    id=f"topic_{topic_counter}",
                    title=display_title,
                    key_points=[str(kp) for kp in (t.get("key_points") or [])][:16],
                    question_count=q_count,
                    suggest_visual=bool(t.get("suggest_visual", False)),
                    enabled=True,
                    source_name=sec_name,
                )
            )
            topic_counter += 1

        if idx_unit + 1 < len(units):
            await asyncio.sleep(1.5)

    if not all_topics:
        all_topics.append(
            BlueprintTopic(
                id="topic_1",
                title="Materi Utama",
                key_points=["Konsep inti dari materi"],
                question_count=10,
                suggest_visual=False,
                enabled=True,
            )
        )

    total_q = sum(t.question_count for t in all_topics if t.enabled)
    final_title = (
        f"Kuis Gabungan ({len(units)} Materi)"
        if len(units) >= 2 and not suggested_title
        else (suggested_title or "Kuis Latihan Materi")
    )
    return QuizBlueprint(
        suggested_title=final_title,
        total_questions=total_q,
        summary=" ".join(summaries)[:450],
        pdf_image_count=len(req.pdf_images),
        topics=all_topics,
    )


def _build_visual_instructions(visual_mode: str, pdf_images: list[ExtractedImage]) -> str:
    if visual_mode == "none":
        return (
            "JANGAN sertakan visual apa pun. Set `visual_kind` = null pada semua soal."
        )
    if visual_mode == "pdf_only":
        if not pdf_images:
            return "Mode visual pdf_only aktif, tetapi tidak ada gambar PDF. Set `visual_kind` = null."
        return (
            "Hanya gunakan `visual_kind: \"pdf_image\"` dengan memilih `pdf_image_id` dari daftar gambar PDF "
            "yang relevan pada soal tertentu. Jangan gunakan matplotlib atau svg."
        )
    if visual_mode == "charts_svg":
        return (
            "Sertakan visual bila membantu pemahaman (minimal 25%-40% soal atau sesuai instruksi khusus):\n"
            "- Gunakan `visual_kind: \"matplotlib\"` + `matplotlib_code` (kode Python matplotlib & numpy bersih tanpa plt.show/plt.savefig) untuk grafik fungsi, statistik, bar/line/scatter chart.\n"
            "- Gunakan `visual_kind: \"svg\"` + `visual_svg` (SVG inline dengan viewBox=\"0 0 520 300\", warna teks #f8fafc, tanpa script/on*). "
            "PENTING untuk SVG: JANGAN tulis sintaks LaTeX ($...$, \\frac, ^2) di dalam <text> SVG — pakai simbol Unicode biasa (a² + b² = c², ½, π, θ, °), "
            "pastikan teks tidak terpotong di tepi viewBox (beri margin aman minimal 24px), dan JANGAN PERNAH menuliskan kunci jawaban atau 'Solusi: ...' di dalam gambar/diagram."
        )
    # auto
    pdf_hint = (
        '- Gunakan `visual_kind: "pdf_image"` + `pdf_image_id` HANYA jika teks halaman tersebut secara eksplisit merujuk pada gambar/diagram soal (mis. "Perhatikan gambar berikut"). Jangan sembarangan memasang gambar PDF jika soal hanya berupa teks/persamaan biasa — untuk grafik fungsi/statistik lebih baik buat `matplotlib` atau `svg`.\n'
        if pdf_images
        else ""
    )
    return (
        "Gunakan visual secara cerdas bila membuat soal lebih menarik & bermakna (sekitar 20%-35% soal, atau lebih jika diminta di instruksi khusus):\n"
        f"{pdf_hint}"
        '- Gunakan `visual_kind: "matplotlib"` + `matplotlib_code` (kode Python matplotlib/numpy bersih tanpa plt.show/plt.savefig, gunakan warna cerah seperti #38bdf8, #a78bfa, #34d399, #fbbf24 agar kontras di tema gelap) untuk grafik data/fungsi/statistik.\n'
        '- Gunakan `visual_kind: "svg"` + `visual_svg` (SVG inline dengan viewBox="0 0 520 300", warna teks #f8fafc, garis cerah, background transparan/#0f172a, TANPA <script> atau atribut on*). '
        "PENTING untuk SVG & Grafik: JANGAN tulis sintaks LaTeX ($...$, \\frac, ^2) di dalam <text> SVG — gunakan Unicode biasa (a² + b² = c², ½, ×, π, θ, °), "
        "jaga semua teks tetap di dalam batas viewBox agar tidak terpotong, dan JANGAN PERNAH membocorkan jawaban atau menulis 'Solusi: ...' di dalam visual soal.\n"
        "- Untuk soal teks biasa, set `visual_kind: null`."
    )


def _process_raw_questions(
    raw_items: list[dict[str, Any]],
    pdf_image_map: dict[str, ExtractedImage],
    visual_mode: str,
    default_topic: Optional[str] = None,
) -> list[QuizQuestion]:
    questions: list[QuizQuestion] = []
    for item in raw_items:
        q_text = str(item.get("question") or "").strip()
        if not q_text:
            continue

        q_type = str(item.get("question_type") or "mcq").lower()
        if q_type not in ("mcq", "true_false", "short_answer", "essay"):
            q_type = "mcq"

        options = [str(o).strip() for o in (item.get("options") or []) if str(o).strip()]
        model_answer: Optional[str] = None
        accepted_answers: list[str] = []
        rubric_points: list[str] = []

        if q_type == "short_answer":
            options = []
            correct_idx = 0
            raw_acc = [str(a).strip() for a in (item.get("accepted_answers") or []) if str(a).strip()]
            model_answer = str(item.get("model_answer") or (raw_acc[0] if raw_acc else "")).strip()
            if model_answer and model_answer not in raw_acc:
                raw_acc.insert(0, model_answer)
            accepted_answers = raw_acc[:8]
            if not model_answer and not accepted_answers:
                continue
        elif q_type == "essay":
            options = []
            correct_idx = 0
            model_answer = str(item.get("model_answer") or item.get("explanation") or "").strip()
            rubric_points = [
                str(r).strip() for r in (item.get("rubric_points") or []) if str(r).strip()
            ][:6]
            if not rubric_points and model_answer:
                rubric_points = ["Menjelaskan konsep utama dengan tepat dan relevan sesuai materi."]
        elif q_type == "true_false":
            if len(options) != 2:
                options = ["Benar", "Salah"]
            try:
                correct_idx = int(item.get("correct_index", 0))
            except (TypeError, ValueError):
                correct_idx = 0
            if correct_idx < 0 or correct_idx >= len(options):
                correct_idx = 0
        else:
            if len(options) < 2:
                continue
            options = options[:4]
            try:
                correct_idx = int(item.get("correct_index", 0))
            except (TypeError, ValueError):
                correct_idx = 0
            if correct_idx < 0 or correct_idx >= len(options):
                correct_idx = 0

        visual_kind = item.get("visual_kind")
        visual_data_url: Optional[str] = None
        visual_svg: Optional[str] = None
        visual_caption: Optional[str] = item.get("visual_caption") or None

        if visual_mode == "none":
            visual_kind = None
        elif visual_kind == "pdf_image":
            img_id = str(item.get("pdf_image_id") or "").strip()
            if img_id in pdf_image_map:
                visual_data_url = pdf_image_map[img_id].url
                if not visual_caption:
                    visual_caption = f"Gambar dari {pdf_image_map[img_id].source_file} (Hal. {pdf_image_map[img_id].page})"
            else:
                visual_kind = None
        elif visual_kind == "matplotlib" and visual_mode in ("auto", "charts_svg"):
            code = str(item.get("matplotlib_code") or "")
            rendered_svg = render_matplotlib_chart(code)
            if rendered_svg:
                visual_kind = "svg"
                visual_svg = rendered_svg
            else:
                visual_kind = None
        elif visual_kind == "svg" and visual_mode in ("auto", "charts_svg"):
            cleaned = sanitize_svg(str(item.get("visual_svg") or ""))
            if cleaned:
                visual_svg = cleaned
            else:
                visual_kind = None
        else:
            visual_kind = None

        questions.append(
            QuizQuestion(
                id=f"q_{uuid.uuid4().hex[:10]}",
                question=q_text,
                question_type=q_type,
                options=options,
                correct_index=correct_idx,
                model_answer=model_answer,
                accepted_answers=accepted_answers,
                rubric_points=rubric_points,
                explanation=str(item.get("explanation") or "Tidak ada pembahasan.").strip(),
                source_excerpt=(str(item.get("source_excerpt")).strip() if item.get("source_excerpt") else None),
                topic_title=str(item.get("topic_title") or default_topic or "").strip() or None,
                visual_kind=visual_kind,
                visual_data_url=visual_data_url,
                visual_svg=visual_svg,
                visual_caption=visual_caption if visual_kind else None,
            )
        )
    return questions


def _build_batch_plan(req: GenerateQuizRequest) -> list[dict[str, Any]]:
    """
    Returns a list of batch specs:
    - If blueprint is provided (100% Materi): group enabled topics into batches of max 15 questions
      with exact per-topic quotas, preserving per-source text mapping.
    - Else if >= 2 source_sections exist (Fixed Count multi-file): divide question_count EQUALLY
      across every source so no file/material is ever skipped!
    - Otherwise: split question_count into batches of max 20 questions.
    """
    batches: list[dict[str, Any]] = []
    section_map = {s.name: s.text for s in req.source_sections if s.text and s.text.strip()}

    if req.blueprint and req.blueprint.topics:
        enabled_topics = [t for t in req.blueprint.topics if t.enabled and t.question_count > 0]
        current_group: list[BlueprintTopic] = []
        current_total = 0

        def _flush_group(group: list[BlueprintTopic], total_in_group: int):
            src_names = list(dict.fromkeys(t.source_name for t in group if t.source_name and t.source_name in section_map))
            override_text = (
                "\n\n".join(section_map[n] for n in src_names)
                if src_names
                else None
            )
            batches.append(
                {
                    "count": total_in_group,
                    "topics": group,
                    "label": ", ".join(t.title for t in group),
                    "source_text_override": override_text,
                    "source_name": src_names[0] if len(src_names) == 1 else None,
                }
            )

        for topic in enabled_topics:
            remaining = topic.question_count
            while remaining > 0:
                take = min(remaining, 15)
                if current_total + take > 15 and current_group:
                    _flush_group(current_group, current_total)
                    current_group = []
                    current_total = 0

                sub_topic = topic.model_copy(update={"question_count": take})
                current_group.append(sub_topic)
                current_total += take
                remaining -= take

        if current_group:
            _flush_group(current_group, current_total)
        return batches

    total = max(1, min(200, req.question_count))
    valid_sections = [s for s in req.source_sections if s.text and s.text.strip()]

    # Equal-split across 2+ sources for fixed question count mode
    if len(valid_sections) >= 2:
        n_sources = len(valid_sections)
        base_quota, remainder = divmod(total, n_sources)
        for idx_s, sec in enumerate(valid_sections):
            quota = base_quota + (1 if idx_s < remainder else 0)
            if quota <= 0:
                continue
            rem = quota
            part = 1
            while rem > 0:
                take = min(rem, 20)
                part_suffix = f" · bag. {part}" if quota > 20 else ""
                batches.append(
                    {
                        "count": take,
                        "topics": [],
                        "label": f"{sec.name}{part_suffix} ({take} soal)",
                        "source_text_override": sec.text,
                        "source_name": sec.name,
                    }
                )
                rem -= take
                part += 1
        return batches

    # Equal-split for a single long document so questions cover start, middle, and end evenly
    full_single = (valid_sections[0].text if valid_sections else req.source_text or "").strip()
    if len(full_single) > 10000 and total >= 3:
        n_slices = min(total, max(3, min(10, math.ceil(len(full_single) / 24000))))
        slice_size = max(1, len(full_single) // n_slices)
        slices: list[tuple[str, str]] = []
        cursor = 0
        for s_idx in range(n_slices):
            if s_idx == n_slices - 1:
                seg = full_single[cursor:].strip()
            else:
                target_end = min(len(full_single), cursor + slice_size)
                split_at = full_single.rfind("\n\n", cursor + slice_size // 2, target_end)
                if split_at == -1:
                    split_at = full_single.rfind("\n", cursor + slice_size // 2, target_end)
                end_pos = split_at if split_at > cursor else target_end
                seg = full_single[cursor:end_pos].strip()
                cursor = end_pos
            if seg:
                slices.append((f"Bagian {s_idx + 1}/{n_slices}", seg[:160000]))

        if len(slices) >= 2:
            base_q, rem_q = divmod(total, len(slices))
            for idx_sl, (sl_label, sl_text) in enumerate(slices):
                quota = base_q + (1 if idx_sl < rem_q else 0)
                if quota <= 0:
                    continue
                rem = quota
                while rem > 0:
                    take = min(rem, 20)
                    batches.append(
                        {
                            "count": take,
                            "topics": [],
                            "label": f"{sl_label} ({take} soal)",
                            "source_text_override": sl_text,
                            "source_name": sl_label,
                        }
                    )
                    rem -= take
            return batches

    remaining = total
    batch_num = 1
    while remaining > 0:
        take = min(remaining, 20)
        batches.append(
            {
                "count": take,
                "topics": [],
                "label": f"Batch {batch_num} ({take} soal)",
                "source_text_override": None,
                "source_name": None,
            }
        )
        remaining -= take
        batch_num += 1
    return batches


async def stream_generate_quiz(
    req: GenerateQuizRequest,
    settings: AppSettings,
) -> AsyncGenerator[dict[str, Any], None]:
    batches = _build_batch_plan(req)
    total_batches = len(batches)
    target_total = sum(b["count"] for b in batches)

    pdf_image_map = {img.id: img for img in req.pdf_images}
    img_catalog = _format_pdf_image_catalog(req.pdf_images)
    visual_rules = _build_visual_instructions(req.visual_mode, req.pdf_images)
    source_trimmed = req.source_text[:180000]

    all_questions: list[QuizQuestion] = list(req.existing_questions)
    seen_stems: list[str] = [q.question for q in all_questions]
    start_batch = max(1, min(req.start_batch, total_batches + 1))
    suggested_title = req.title or (req.blueprint.suggested_title if req.blueprint else "")
    source_summary = req.blueprint.summary if req.blueprint else ""

    source_mode_rule = (
        'STRICT MODE (WAJIB): 100% pertanyaan, opsi, dan pembahasan HARUS bersumber langsung dari materi yang diberikan. '
        'Sertakan kutipan singkat asli dari materi di field "source_excerpt" pada SETIAP soal.'
        if req.source_mode == "strict"
        else 'ENRICHED MODE: Pertanyaan utama dari materi, boleh menambahkan studi kasus, aplikasi nyata, atau pengayaan relevan. '
        'Tetap isi "source_excerpt" bila merujuk bagian spesifik materi.'
    )

    def _resolve_selected_types() -> list[str]:
        if req.question_types:
            valid = [t for t in req.question_types if t in ("mcq", "true_false", "short_answer", "essay")]
            if valid:
                return list(dict.fromkeys(valid))
        legacy_map = {
            "mcq": ["mcq"],
            "true_false": ["true_false"],
            "short_answer": ["short_answer"],
            "essay": ["essay"],
            "mixed": ["mcq", "true_false"],
            "mixed_all": ["mcq", "true_false", "essay"],
        }
        return legacy_map.get(req.question_type, ["mcq", "true_false"])

    selected_types = _resolve_selected_types()
    type_specs = {
        "mcq": '- "mcq": Pilihan Ganda dengan tepat 4 opsi di "options" dan "correct_index" (0-3).',
        "true_false": '- "true_false": Benar/Salah dengan "options": ["Benar", "Salah"] dan "correct_index" (0 atau 1).',
        "short_answer": (
            '- "short_answer": Isian Singkat (jawaban 1-5 kata, istilah, angka, atau rumus ringkas). '
            'Set "options": [], "correct_index": 0, WAJIB isi "model_answer" (jawaban singkat utama) '
            'dan "accepted_answers" (array 2-6 variasi jawaban benar: sinonim, singkatan, format angka/istilah ekuivalen).'
        ),
        "essay": (
            '- "essay": Essay (jawaban terbuka/uraian panjang). Set "options": [], "correct_index": 0, '
            'WAJIB isi "model_answer" (jawaban ideal lengkap) dan "rubric_points" (3-5 poin kunci penilaian fleksibel).'
        ),
    }

    if len(selected_types) == 1:
        only_t = selected_types[0]
        qtype_rule = f'Semua soal HARUS bertipe "{only_t}":\n{type_specs[only_t]}'
    else:
        joined = ", ".join(f'"{t}"' for t in selected_types)
        details = "\n".join(type_specs[t] for t in selected_types)
        qtype_rule = (
            f"Campurkan secara SEIMBANG hanya tipe soal berikut: {joined} (jangan pakai tipe lain).\n"
            f"Aturan masing-masing tipe:\n{details}"
        )

    lang_rule = _build_language_rule(
        req.output_language or settings.output_language, req.source_text
    )
    system_prompt = (
        "Kamu adalah pembuat soal kuis interaktif ahli (gaya Kahoot edukatif). "
        "Gunakan format LaTeX ($...$ atau $$...$$) untuk rumus matematika/sains jika relevan. "
        f"{lang_rule} "
        "Kembalikan HANYA JSON valid tanpa teks pembuka/penutup."
    )

    for idx, batch in enumerate(batches, start=1):
        if idx < start_batch:
            continue
        yield {
            "event": "progress",
            "data": {
                "batch": idx,
                "total_batches": total_batches,
                "label": batch["label"],
                "generated_so_far": len(all_questions),
                "target_total": target_total,
                "message": f"Menyusun batch {idx}/{total_batches}: {batch['label']}...",
            },
        }

        topic_block = ""
        if batch["topics"]:
            lines = [
                "KUOTA EKSAK PER TOPIK (WAJIB DIPATUHI & UJI SEMUA POIN KUNCI TANPA ADA YANG TERLEWAT):"
            ]
            for t in batch["topics"]:
                kps = "; ".join(t.key_points)
                vis_hint = " (disarankan pakai visual)" if t.suggest_visual else ""
                lines.append(
                    f'- Topik "{t.title}": tepat {t.question_count} soal{vis_hint}. Semua poin kunci wajib diuji: {kps}'
                )
            topic_block = "\n".join(lines)

        anti_dup_block = ""
        if seen_stems:
            recent_stems = seen_stems[-60:]
            anti_dup_block = (
                "ANTI-DUPLIKASI (JANGAN ulangi konsep/pertanyaan yang sudah dibuat berikut ini):\n"
                + "\n".join(f"- {s[:140]}" for s in recent_stems)
            )

        batch_source = (batch.get("source_text_override") or source_trimmed)[:180000]
        user_prompt = f"""
Buat TEPAT {batch["count"]} soal kuis berkualitas tinggi berdasarkan materi berikut.

{lang_rule}
{source_mode_rule}
Tingkat kesulitan: {req.difficulty}.
Tipe soal: {qtype_rule}
Instruksi khusus user: {req.custom_instructions or "(tidak ada)"}.

{topic_block}

Aturan Visual:
{visual_rules}

Daftar Gambar PDF Tersedia:
{img_catalog}

{anti_dup_block}

Format JSON wajib:
{{
  "title": "Judul kuis (isi jika belum ada)",
  "summary": "Ringkasan singkat materi 1-2 kalimat",
  "questions": [
    {{
      "question": "Teks pertanyaan (boleh pakai KaTeX $...$)",
      "question_type": "mcq",
      "options": ["Opsi A", "Opsi B", "Opsi C", "Opsi D"],
      "correct_index": 0,
      "model_answer": "Untuk short_answer/essay: jawaban utama/ideal (null untuk mcq/true_false)",
      "accepted_answers": ["Khusus short_answer: variasi jawaban benar 1", "variasi 2"],
      "rubric_points": ["Khusus essay: poin kunci 1", "poin kunci 2", "poin kunci 3"],
      "explanation": "Pembahasan jelas dan ringkas",
      "source_excerpt": "Kutipan singkat asli dari materi",
      "topic_title": "Nama sub-topik",
      "visual_kind": null,
      "pdf_image_id": null,
      "matplotlib_code": null,
      "visual_svg": null,
      "visual_caption": null
    }}
  ]
}}

=== MATERI ===
{batch_source}
"""

        progress_q: asyncio.Queue[Optional[int]] = asyncio.Queue()

        async def _on_stream_q(in_batch_cnt: int) -> None:
            await progress_q.put(in_batch_cnt)

        async def _run_batch() -> Any:
            try:
                return await _call_llm_json_streamed(
                    user_prompt,
                    system_prompt,
                    settings,
                    _on_stream_q,
                    max_expected=batch["count"],
                )
            finally:
                await progress_q.put(None)

        batch_task = asyncio.create_task(_run_batch())
        while True:
            in_batch_cnt = await progress_q.get()
            if in_batch_cnt is None:
                break
            live_done = min(target_total, len(all_questions) + in_batch_cnt)
            yield {
                "event": "progress",
                "data": {
                    "batch": idx,
                    "total_batches": total_batches,
                    "label": batch["label"],
                    "generated_so_far": live_done,
                    "target_total": target_total,
                    "message": f"Menyusun soal {live_done}/{target_total} (Batch {idx}/{total_batches})...",
                },
            }

        data = await batch_task
        if not suggested_title and data.get("title"):
            suggested_title = str(data["title"]).strip()
        if not source_summary and data.get("summary"):
            source_summary = str(data["summary"]).strip()

        raw_qs = data.get("questions") or []
        default_topic = (
            batch["topics"][0].title
            if len(batch["topics"]) == 1
            else batch.get("source_name")
        )
        processed = _process_raw_questions(raw_qs, pdf_image_map, req.visual_mode, default_topic)

        # Auto top-up if AI returned fewer questions than the batch target
        topup_attempt = 0
        while len(processed) < batch["count"] and topup_attempt < 2:
            topup_attempt += 1
            missing = batch["count"] - len(processed)
            used_stems = seen_stems[-50:] + [q.question for q in processed]
            dedup_list = "\n".join(f"- {s[:140]}" for s in used_stems[-60:])
            topup_prompt = f"""
Sebelumnya kamu hanya menghasilkan {len(processed)} dari target {batch["count"]} soal.
Buatkan TEPAT {missing} soal TAMBAHAN yang BERBEDA dari daftar soal yang sudah ada agar total batch menjadi tepat {batch["count"]} soal.

{source_mode_rule}
Tingkat kesulitan: {req.difficulty}.
Tipe soal: {qtype_rule}
{topic_block}

JANGAN ULANGI soal berikut:
{dedup_list}

Format JSON wajib:
{{
  "questions": [
    {{
      "question": "Teks pertanyaan",
      "question_type": "mcq",
      "options": ["Opsi A", "Opsi B", "Opsi C", "Opsi D"],
      "correct_index": 0,
      "model_answer": null,
      "accepted_answers": [],
      "rubric_points": [],
      "explanation": "Pembahasan jelas",
      "source_excerpt": "Kutipan singkat asli",
      "topic_title": "{default_topic or 'Materi Utama'}",
      "visual_kind": null,
      "pdf_image_id": null,
      "matplotlib_code": null,
      "visual_svg": null,
      "visual_caption": null
    }}
  ]
}}

=== MATERI ===
{batch_source}
"""
            try:
                topup_data = await _call_llm_json(topup_prompt, system_prompt, settings)
                extra_raw = topup_data.get("questions") or []
                extra_qs = _process_raw_questions(
                    extra_raw, pdf_image_map, req.visual_mode, default_topic
                )
                if not extra_qs:
                    break
                processed.extend(extra_qs[:missing])
            except Exception:
                break

        # Balance this batch immediately so even partial saves are balanced
        processed = balance_answer_distribution(processed)

        all_questions.extend(processed)
        seen_stems.extend(q.question for q in processed)

        yield {
            "event": "batch_questions",
            "data": {
                "batch": idx,
                "total_batches": total_batches,
                "generated_so_far": len(all_questions),
                "target_total": target_total,
                "title": suggested_title or "Kuis Latihan",
                "summary": source_summary,
                "questions": [q.model_dump() for q in processed],
            },
        }

        # Gentle throttling between batches to respect Free Tier RPM limits
        if idx < total_batches:
            await asyncio.sleep(2.0)

    # Final global balance across all generated questions
    final_questions = balance_answer_distribution(all_questions)

    yield {
        "event": "done_generation",
        "data": {
            "title": suggested_title or "Kuis Latihan",
            "summary": source_summary,
            "questions": [q.model_dump() for q in final_questions],
        },
    }


async def grade_essay_answer(
    req: GradeEssayRequest,
    settings: AppSettings,
) -> GradeEssayResponse:
    user_ans = (req.user_answer or "").strip()
    rubric = req.rubric_points or ["Menjelaskan konsep inti dengan tepat."]

    if not user_ans:
        return GradeEssayResponse(
            score_pct=0,
            is_pass=False,
            feedback="Belum ada jawaban yang dimasukkan.",
            matched_rubric=[False for _ in rubric],
            graded_by="ai",
        )

    out_lang = _resolve_effective_language(
        req.output_language or settings.output_language,
        f"{req.question}\n{user_ans}",
    )
    if out_lang == "en":
        feedback_lang_rule = (
            "`feedback` must be 2-3 concise sentences in English: appreciate what is correct "
            "and briefly explain any missing points."
        )
    elif out_lang == "id":
        feedback_lang_rule = (
            "`feedback` maksimal 2-3 kalimat dalam Bahasa Indonesia: apresiasi bagian yang sudah "
            "benar dan jelaskan singkat poin yang masih kurang (jika ada)."
        )
    else:
        feedback_lang_rule = (
            "`feedback` maksimal 2-3 kalimat mengikuti bahasa pertanyaan/jawaban siswa "
            "(English jika soal berbahasa Inggris, Bahasa Indonesia jika berbahasa Indonesia): "
            "apresiasi bagian yang sudah benar dan jelaskan singkat poin yang masih kurang."
        )

    rubric_lines = "\n".join(f"{i}. {pt}" for i, pt in enumerate(rubric, start=1))

    system_prompt = (
        "Kamu adalah penilai jawaban essay yang adil, suportif, dan semantik. "
        "Fokus pada PEMAHAMAN KONSEP, bukan kemiripan kata persis. "
        "Terima parafrase, urutan penjelasan berbeda, contoh alternatif yang valid, dan rumus ekuivalen. "
        "Kembalikan HANYA JSON valid."
    )

    user_prompt = f"""
Nilai jawaban essay siswa berikut secara semantik (0-100).

Pertanyaan:
{req.question}

Jawaban Ideal (Referensi):
{req.model_answer}

Poin Kunci Rubrik ({len(rubric)} poin):
{rubric_lines}

Kutipan Materi:
{req.source_excerpt or "(tidak ada)"}

Jawaban Siswa:
{user_ans}

Aturan Penilaian:
- Berikan nilai parsial (0 sampai 100) yang adil sesuai kelengkapan pemahaman.
- Jangan menghukum perbedaan gaya bahasa, singkatan umum, atau parafrase yang maknanya benar.
- `matched_rubric` harus berupa array boolean dengan panjang TEPAT {len(rubric)} (true jika poin rubrik terpenuhi secara makna).
- {feedback_lang_rule}

Format JSON wajib:
{{
  "score_pct": 85,
  "matched_rubric": [true, true, false],
  "feedback": "Penjelasan singkat dan konstruktif..."
}}
"""

    data = await _call_llm_json(user_prompt, system_prompt, settings, max_retries=2)
    try:
        score_pct = max(0, min(100, int(round(float(data.get("score_pct", 0))))))
    except (TypeError, ValueError):
        score_pct = 0

    raw_matched = data.get("matched_rubric") or []
    matched: list[bool] = []
    for i in range(len(rubric)):
        matched.append(bool(raw_matched[i]) if i < len(raw_matched) else (score_pct >= 70))

    feedback = str(data.get("feedback") or "Jawaban sudah dinilai.").strip()
    return GradeEssayResponse(
        score_pct=score_pct,
        is_pass=score_pct >= 70,
        feedback=feedback,
        matched_rubric=matched,
        graded_by="ai",
    )
