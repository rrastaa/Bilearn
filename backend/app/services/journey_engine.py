import asyncio
import json
import math
import uuid
from typing import Any

from app.models.schemas import (
    AppSettings,
    CreateJourneyRequest,
    ExtractedImage,
    GenerateQuizRequest,
    QuizQuestion,
    SourceSection,
)
from app.services.ai_engine import (
    _build_language_rule,
    _call_llm_json,
    _process_raw_questions,
    _build_visual_instructions,
    _format_pdf_image_catalog,
    _resolve_effective_language,
)
from app.services.answer_balancer import balance_answer_distribution


def _split_text_cleanly(text: str, target_chars: int = 24000) -> list[str]:
    """Splits text along page/paragraph boundaries with zero character loss."""
    clean = (text or "").strip()
    if not clean:
        return []
    if len(clean) <= target_chars + 2000:
        return [clean]

    parts: list[str] = []
    start = 0
    n = len(clean)
    while start < n:
        end = min(n, start + target_chars)
        if end < n:
            split_at = clean.rfind("\n--- ", start + target_chars // 2, end)
            if split_at == -1:
                split_at = clean.rfind("\n\n", start + target_chars // 2, end)
            if split_at == -1:
                split_at = clean.rfind("\n", start + target_chars // 2, end)
            if split_at > start:
                end = split_at
        piece = clean[start:end].strip()
        if piece:
            parts.append(piece)
        start = end
    return parts


def _split_material_into_stage_chunks(
    source_text: str,
    source_sections: list[SourceSection],
    target_chars_per_stage: int = 24000,
    requested_stages: int = 0,
) -> list[tuple[str, str]]:
    """
    Splits uploaded material into ordered, bite-sized chunks with NO upper stage cap
    and ZERO truncation so 100% of every uploaded file/page is covered in Journey mode.
    """
    valid_secs = [s for s in source_sections if s.text and s.text.strip()]
    if not valid_secs:
        valid_secs = [
            SourceSection(
                name="Materi Utama",
                text=(source_text or "").strip(),
                char_count=len(source_text or ""),
            )
        ]

    chunks: list[tuple[str, str]] = []

    if requested_stages > 0:
        n_chunks = max(1, min(100, requested_stages))
        if len(valid_secs) >= 2:
            full_text = "\n\n".join(
                f"=== {s.name} ===\n{s.text.strip()}" for s in valid_secs
            ).strip()
        else:
            full_text = valid_secs[0].text.strip()
        total_len = len(full_text)
        if n_chunks == 1:
            return [("Bagian 1", full_text)]
        paragraphs = [p for p in full_text.split("\n\n") if p.strip()]
        if len(paragraphs) < n_chunks:
            chunk_size = max(1, math.ceil(total_len / n_chunks))
            out: list[tuple[str, str]] = []
            for i in range(n_chunks):
                part = full_text[i * chunk_size : (i + 1) * chunk_size].strip()
                if part:
                    out.append((f"Bagian {i + 1}/{n_chunks}", part))
            return out
        target_per_chunk = total_len / n_chunks
        current: list[str] = []
        curr_len = 0
        part_idx = 1
        for p in paragraphs:
            if curr_len >= target_per_chunk and len(chunks) < n_chunks - 1 and current:
                chunks.append((f"Bagian {part_idx}/{n_chunks}", "\n\n".join(current)))
                current = []
                curr_len = 0
                part_idx += 1
            current.append(p)
            curr_len += len(p)
        if current:
            chunks.append((f"Bagian {part_idx}/{n_chunks}", "\n\n".join(current)))
        return chunks

    if len(valid_secs) >= 2:
        for sec in valid_secs:
            parts = _split_text_cleanly(sec.text, target_chars=target_chars_per_stage)
            if len(parts) == 1:
                chunks.append((sec.name, parts[0]))
            else:
                for p_idx, part in enumerate(parts, start=1):
                    chunks.append((f"{sec.name} (Bagian {p_idx}/{len(parts)})", part))
        return chunks

    full_text = valid_secs[0].text.strip()
    total_len = len(full_text)

    # For shorter notes, split into 2-4 bite-sized learning stages; for larger docs,
    # split cleanly by target_chars_per_stage with NO stage cap.
    if total_len <= 3500:
        n_chunks = 2 if total_len >= 1200 else 1
    elif total_len <= 10000:
        n_chunks = 3
    elif total_len <= 24000:
        n_chunks = 4
    else:
        parts = _split_text_cleanly(full_text, target_chars=target_chars_per_stage)
        return [(f"Bagian {i + 1}", p) for i, p in enumerate(parts)]

    if n_chunks == 1:
        return [("Bagian 1", full_text)]

    paragraphs = [p for p in full_text.split("\n\n") if p.strip()]
    if len(paragraphs) <= n_chunks:
        chunk_size = max(1, math.ceil(total_len / n_chunks))
        for i in range(n_chunks):
            part = full_text[i * chunk_size : (i + 1) * chunk_size].strip()
            if part:
                chunks.append((f"Bagian {i + 1}", part))
        return chunks

    target_per_chunk = total_len / n_chunks
    current: list[str] = []
    curr_len = 0
    part_idx = 1

    for p in paragraphs:
        if curr_len >= target_per_chunk and len(chunks) < n_chunks - 1 and current:
            chunks.append((f"Bagian {part_idx}", "\n\n".join(current)))
            current = []
            curr_len = 0
            part_idx += 1
        current.append(p)
        curr_len += len(p)

    if current:
        chunks.append((f"Bagian {part_idx}", "\n\n".join(current)))

    return chunks


INITIAL_AI_PLANNED_STAGES = 12


async def enrich_stage_metadata(
    stage_order: int,
    fallback_title: str,
    source_chunk: str,
    auto_count: bool,
    settings: AppSettings,
) -> dict[str, Any]:
    """On-demand AI planning for a single lazy Journey stage when the user opens it."""
    eff_lang = _resolve_effective_language(settings.output_language, source_chunk)
    lang_rule = _build_language_rule(settings.output_language, source_chunk)
    system_prompt = (
        "Kamu adalah perancang kurikulum interaktif bergaya Duolingo. "
        "Analisis SELURUH isi bagian materi ini secara detail tanpa melewatkan konsep, "
        "definisi, rumus, teorema, atau contoh penting, dan kembalikan HANYA JSON valid. "
        f"{lang_rule}"
    )
    count_field_spec = (
        '\n  "question_count": 10,  // rekomendasi jumlah soal ideal (5-25) sesuai kepadatan materi'
        if auto_count
        else ""
    )
    user_prompt = f"""
Analisis SEPENUHNYA materi Stage {stage_order} berikut.
Buat judul yang menarik, ringkasan 2-3 kalimat, dan seluruh poin kunci penting (`key_points` hingga 16 poin spesifik) agar 100% isi materi tercakup tanpa ada yang terlewat.

Format JSON wajib:
{{
  "title": "Nama Stage yang jelas & menarik",
  "summary": "Ringkasan 2-3 kalimat tentang inti materi yang dipelajari di Stage ini.",
  "key_points": ["Poin kunci spesifik 1", "Poin kunci spesifik 2", "Poin kunci spesifik 3"]{count_field_spec}
}}

=== MATERI LENGKAP STAGE {stage_order} ===
{source_chunk[:120000]}
"""
    data = await _call_llm_json(user_prompt, system_prompt, settings)
    kps = [str(kp).strip() for kp in (data.get("key_points") or []) if str(kp).strip()][:16]
    raw_q = data.get("question_count")
    if auto_count and isinstance(raw_q, (int, float)) and raw_q >= 4:
        q_count = max(4, min(25, int(raw_q)))
    else:
        c_len = len(source_chunk)
        q_count = 5 if c_len < 2000 else 8 if c_len < 7000 else 12 if c_len < 16000 else 16
    return {
        "title": str(data.get("title") or fallback_title).strip(),
        "summary": str(
            data.get("summary")
            or (
                f"Mastering the core concepts in Stage {stage_order}."
                if eff_lang == "en"
                else f"Mempelajari konsep utama pada Stage {stage_order}."
            )
        ).strip(),
        "key_points": kps,
        "question_count": q_count,
    }


async def plan_journey_stages(
    req: CreateJourneyRequest,
    settings: AppSettings,
) -> dict[str, Any]:
    """
    Creates the Journey title, summary, and ALL stage chunks with NO stage limit & ZERO truncation.
    To stay fast & token-efficient on huge PDFs (e.g. 1000 pages), AI immediately plans full metadata
    for the first INITIAL_AI_PLANNED_STAGES (5) stages; remaining stages are saved with their full
    source_chunk and enriched on-demand when opened.
    """
    raw_chunks = _split_material_into_stage_chunks(
        req.source_text,
        req.source_sections,
        requested_stages=req.stage_count,
    )
    n_regular = len(raw_chunks)

    eff_lang = _resolve_effective_language(
        req.output_language or settings.output_language, req.source_text
    )
    lang_rule = _build_language_rule(
        req.output_language or settings.output_language, req.source_text
    )
    system_prompt = (
        "Kamu adalah perancang kurikulum interaktif bergaya Duolingo. "
        "Analisis SELURUH isi setiap bagian materi secara detail tanpa melewatkan konsep, "
        "definisi, rumus, teorema, atau contoh penting, dan kembalikan HANYA JSON valid. "
        f"{lang_rule}"
    )

    auto_count = req.questions_per_stage <= 0
    count_field_spec = (
        '\n      "question_count": 10,  // rekomendasi jumlah soal ideal (5-25) sesuai kepadatan materi Bagian ini'
        if auto_count
        else ""
    )
    manual_q = max(3, min(25, req.questions_per_stage)) if not auto_count else 8

    # Plan only the initial batch upfront so large PDFs open fast; rest are lazy-planned on demand
    eager_chunks = raw_chunks[:INITIAL_AI_PLANNED_STAGES]
    lazy_chunks = raw_chunks[INITIAL_AI_PLANNED_STAGES:]

    stages_out: list[dict[str, Any]] = []
    journey_title = ""
    journey_summary = ""

    curr_batch: list[tuple[int, str, str]] = []
    curr_batch_chars = 0
    batches: list[list[tuple[int, str, str]]] = []
    for idx, (label, text) in enumerate(eager_chunks, start=1):
        if curr_batch and (len(curr_batch) >= 3 or curr_batch_chars + len(text) > 32000):
            batches.append(curr_batch)
            curr_batch = []
            curr_batch_chars = 0
        curr_batch.append((idx, label, text))
        curr_batch_chars += len(text)
    if curr_batch:
        batches.append(curr_batch)

    for b_idx, batch in enumerate(batches):
        is_first = b_idx == 0
        content_block = "\n\n".join(
            f"=== BAGIAN {idx} — {label} ===\n{text}"
            for idx, label, text in batch
        )
        title_fields = (
            '  "title": "Judul Journey yang menarik dan ringkas",\n'
            '  "summary": "Ringkasan 1-2 kalimat tentang perjalanan belajar ini",\n'
            if is_first
            else ""
        )
        user_prompt = f"""
Analisis SEPENUHNYA {len(batch)} bagian materi berikut (bagian dari total {n_regular} Stage).
Untuk SETIAP bagian, buat detail Stage dengan seluruh poin kunci penting (`key_points` hingga 16 poin spesifik: konsep, definisi, rumus, teorema, prosedur, dan contoh) agar 100% isi materi tercakup tanpa ada yang terlewat.

Format JSON wajib:
{{
{title_fields}  "stages": [
    {{
      "part_index": {batch[0][0]},
      "title": "Nama Stage yang jelas & menarik",
      "summary": "Ringkasan 2-3 kalimat tentang inti materi yang dipelajari di Stage ini.",
      "key_points": ["Poin kunci spesifik 1", "Poin kunci spesifik 2", "Poin kunci spesifik 3"]{count_field_spec}
    }}
  ]
}}

=== MATERI LENGKAP ===
{content_block}
"""
        data = await _call_llm_json(user_prompt, system_prompt, settings)
        if is_first:
            journey_title = str(data.get("title") or "").strip()
            journey_summary = str(data.get("summary") or "").strip()

        ai_stages = data.get("stages") or []
        for local_i, (global_idx, label, chunk_text) in enumerate(batch):
            ai_item = ai_stages[local_i] if local_i < len(ai_stages) else {}
            if auto_count:
                raw_ai_q = ai_item.get("question_count")
                if isinstance(raw_ai_q, (int, float)) and raw_ai_q >= 4:
                    stage_q = max(4, min(25, int(raw_ai_q)))
                else:
                    c_len = len(chunk_text)
                    stage_q = 5 if c_len < 2000 else 8 if c_len < 7000 else 12 if c_len < 16000 else 16
            else:
                stage_q = manual_q

            stages_out.append(
                {
                    "stage_order": global_idx,
                    "title": str(ai_item.get("title") or f"Stage {global_idx}: {label}").strip(),
                    "stage_type": "regular",
                    "summary": str(
                        ai_item.get("summary") or f"Mempelajari konsep utama pada {label}."
                    ).strip(),
                    "key_points": [
                        str(kp).strip() for kp in (ai_item.get("key_points") or []) if str(kp).strip()
                    ][:16],
                    "source_chunk": chunk_text,
                    "question_count": stage_q,
                    "status": "unlocked" if global_idx == 1 else "locked",
                }
            )

        if b_idx + 1 < len(batches):
            await asyncio.sleep(0.8)

    # Save remaining stages immediately with their full source_chunk (lazy AI enrichment on open)
    for offset, (label, chunk_text) in enumerate(lazy_chunks):
        global_idx = INITIAL_AI_PLANNED_STAGES + offset + 1
        c_len = len(chunk_text)
        est_q = (
            (5 if c_len < 2000 else 8 if c_len < 7000 else 12 if c_len < 16000 else 16)
            if auto_count
            else manual_q
        )
        stages_out.append(
            {
                "stage_order": global_idx,
                "title": label if label else f"Bagian {global_idx}",
                "stage_type": "regular",
                "summary": "Detail & poin kunci Stage ini akan dirangkum otomatis oleh AI saat Stage dibuka.",
                "key_points": [],
                "source_chunk": chunk_text,
                "question_count": est_q,
                "status": "locked",
            }
        )

    # Append a Final Boss Stage if there are >= 2 regular stages
    if len(stages_out) >= 2:
        boss_snippets = "\n\n".join(
            f"=== {s['title']} ===\n{s['summary']}\n"
            + ("Poin kunci: " + "; ".join(s["key_points"]) + "\n" if s["key_points"] else "")
            + s["source_chunk"][:4000]
            for s in stages_out
        )[:160000]
        avg_q = round(sum(s["question_count"] for s in stages_out) / len(stages_out))
        stages_out.append(
            {
                "stage_order": len(stages_out) + 1,
                "title": (
                    "Boss Stage · Final Journey Exam"
                    if eff_lang == "en"
                    else "Boss Stage · Ujian Akhir Journey"
                ),
                "stage_type": "boss",
                "summary": (
                    "Comprehensive review combining all previous Stages to test your full mastery!"
                    if eff_lang == "en"
                    else "Evaluasi menyeluruh gabungan dari semua Stage sebelumnya untuk menguji penguasaan penuh materimu!"
                ),
                "key_points": [s["title"] for s in stages_out],
                "source_chunk": boss_snippets,
                "question_count": min(30, max(10, avg_q + 5)),
                "status": "locked",
            }
        )

    return {
        "title": (
            req.title
            or journey_title
            or ("My Learning Journey" if eff_lang == "en" else "Perjalanan Belajarku")
        ).strip(),
        "summary": journey_summary,
        "stages": stages_out,
    }


async def generate_questions_for_stage(
    stage_title: str,
    stage_type: str,
    stage_summary: str,
    key_points: list[str],
    source_chunk: str,
    question_count: int,
    source_mode: str,
    difficulty: str,
    question_types: list[str],
    visual_mode: str,
    custom_instructions: str,
    pdf_images: list[ExtractedImage],
    settings: AppSettings,
) -> list[QuizQuestion]:
    """Generates questions on-demand for a single Journey Stage."""
    pdf_image_map = {img.id: img for img in pdf_images}
    img_catalog = _format_pdf_image_catalog(pdf_images)
    visual_rules = _build_visual_instructions(visual_mode, pdf_images)

    type_specs = {
        "mcq": '- "mcq": Pilihan Ganda 4 opsi.',
        "true_false": '- "true_false": Benar/Salah ["Benar", "Salah"].',
        "short_answer": '- "short_answer": Isian Singkat (options: [], isi model_answer & accepted_answers).',
        "essay": '- "essay": Essay (options: [], isi model_answer & rubric_points).',
    }
    valid_types = [t for t in question_types if t in type_specs] or ["mcq", "true_false"]
    qtype_rule = "Campurkan tipe soal berikut: " + ", ".join(valid_types) + "\n" + "\n".join(
        type_specs[t] for t in valid_types
    )

    source_mode_rule = (
        'STRICT MODE: 100% dari materi berikut + sertakan "source_excerpt".'
        if source_mode == "strict"
        else "ENRICHED MODE: Utamakan materi berikut, boleh tambah studi kasus relevan."
    )
    boss_note = (
        "INI ADALAH BOSS STAGE (UJIAN AKHIR): Buat soal yang lebih menantang, analitis, dan menguji gabungan konsep lintas bab!"
        if stage_type == "boss"
        else ""
    )

    lang_rule = _build_language_rule(settings.output_language, source_chunk)
    system_prompt = (
        "Kamu adalah pembuat soal kuis interaktif ahli. Gunakan LaTeX ($...$ atau $$...$$) untuk rumus. "
        f"{lang_rule} "
        "Kembalikan HANYA JSON valid."
    )

    kp_block = "; ".join(key_points) if key_points else stage_summary
    user_prompt = f"""
Buat TEPAT {question_count} soal kuis berkualitas tinggi khusus untuk Stage berikut.
WAJIB menguji SEMUA poin kunci (`Poin Kunci`) serta konsep, definisi, rumus, dan contoh penting di dalam materi Stage ini tanpa ada yang terlewat:
Stage: {stage_title}
Inti Materi: {stage_summary}
Poin Kunci: {kp_block}
{boss_note}

{lang_rule}
{source_mode_rule}
Tingkat kesulitan: {difficulty}.
{qtype_rule}
Instruksi khusus: {custom_instructions or "(tidak ada)"}.

Aturan Visual:
{visual_rules}

Daftar Gambar PDF:
{img_catalog}

Format JSON wajib:
{{
  "questions": [
    {{
      "question": "Teks pertanyaan",
      "question_type": "mcq",
      "options": ["A", "B", "C", "D"],
      "correct_index": 0,
      "model_answer": null,
      "accepted_answers": [],
      "rubric_points": [],
      "explanation": "Pembahasan jelas dan ringkas",
      "source_excerpt": "Kutipan singkat asli",
      "topic_title": "{stage_title}",
      "visual_kind": null,
      "pdf_image_id": null,
      "matplotlib_code": null,
      "visual_svg": null,
      "visual_caption": null
    }}
  ]
}}

=== MATERI STAGE ===
{source_chunk[:180000]}
"""

    last_err: Exception | None = None
    for attempt in range(2):
        try:
            data = await _call_llm_json(user_prompt, system_prompt, settings)
            raw_qs = data.get("questions") or []
            processed = _process_raw_questions(raw_qs, pdf_image_map, visual_mode, stage_title)
            if processed:
                return balance_answer_distribution(processed)
            last_err = RuntimeError("AI tidak menghasilkan soal untuk Stage ini.")
        except Exception as exc:
            last_err = exc
            msg_low = str(exc).lower()
            if "api key" in msg_low or "unauthorized" in msg_low or "401" in msg_low:
                raise
        if attempt == 0:
            await asyncio.sleep(1.0)
    raise last_err or RuntimeError("AI tidak menghasilkan soal untuk Stage ini. Silakan coba lagi.")
