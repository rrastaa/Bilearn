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
    _call_llm_json,
    _process_raw_questions,
    _build_visual_instructions,
    _format_pdf_image_catalog,
)
from app.services.answer_balancer import balance_answer_distribution


def _split_material_into_stage_chunks(
    source_text: str,
    source_sections: list[SourceSection],
    max_regular_stages: int = 12,
) -> list[tuple[str, str]]:
    """
    Splits uploaded material into ordered, bite-sized chunks for Journey stages.
    Works for short notes (2-3 stages), medium PDFs (4-7 stages), and huge books (up to 12 regular stages + Boss).
    """
    valid_secs = [s for s in source_sections if s.text and s.text.strip()]
    if not valid_secs:
        valid_secs = [SourceSection(name="Materi Utama", text=source_text.strip(), char_count=len(source_text))]

    chunks: list[tuple[str, str]] = []

    if len(valid_secs) >= 2 and len(valid_secs) <= max_regular_stages:
        # Each uploaded file becomes 1 (or 2 if very large) stage(s)
        for sec in valid_secs:
            chunks.append((sec.name, sec.text[:45000]))
        return chunks[:max_regular_stages]

    full_text = "\n\n".join(s.text for s in valid_secs).strip()
    total_len = len(full_text)

    if total_len <= 3500:
        n_chunks = 2
    elif total_len <= 10000:
        n_chunks = 3
    elif total_len <= 25000:
        n_chunks = 4
    elif total_len <= 60000:
        n_chunks = 6
    elif total_len <= 150000:
        n_chunks = 8
    else:
        n_chunks = min(max_regular_stages, max(8, math.ceil(total_len / 30000)))

    # Split cleanly on paragraph boundaries
    paragraphs = [p for p in full_text.split("\n\n") if p.strip()]
    if len(paragraphs) <= n_chunks:
        chunk_size = max(1, math.ceil(total_len / n_chunks))
        for i in range(n_chunks):
            part = full_text[i * chunk_size : (i + 1) * chunk_size].strip()
            if part:
                chunks.append((f"Bagian {i + 1}", part[:45000]))
        return chunks

    target_per_chunk = total_len / n_chunks
    current: list[str] = []
    curr_len = 0
    part_idx = 1

    for p in paragraphs:
        if curr_len >= target_per_chunk and len(chunks) < n_chunks - 1 and current:
            chunks.append((f"Bagian {part_idx}", "\n\n".join(current)[:45000]))
            current = []
            curr_len = 0
            part_idx += 1
        current.append(p)
        curr_len += len(p)

    if current:
        chunks.append((f"Bagian {part_idx}", "\n\n".join(current)[:45000]))

    return chunks[:max_regular_stages]


async def plan_journey_stages(
    req: CreateJourneyRequest,
    settings: AppSettings,
) -> dict[str, Any]:
    """
    Creates the Journey title, summary, and stage metadata (title, 2-3 sentence summary, key_points)
    for each chunk, plus a final Boss Stage / Ujian Evaluasi!
    """
    raw_chunks = _split_material_into_stage_chunks(req.source_text, req.source_sections)
    n_regular = len(raw_chunks)

    # Build compact preview of each chunk so 1 fast AI call plans all stages cleanly
    preview_lines: list[str] = []
    for idx, (label, text) in enumerate(raw_chunks, start=1):
        head = " ".join(text[:1600].split())
        tail = " ".join(text[-500:].split()) if len(text) > 2200 else ""
        preview_lines.append(
            f"[BAGIAN {idx} — {label}]\nAwal: {head}\n" + (f"Akhir: {tail}\n" if tail else "")
        )
    previews_block = "\n\n".join(preview_lines)

    system_prompt = (
        "Kamu adalah perancang kurikulum interaktif bergaya Duolingo. "
        "Buat peta perjalanan belajar (Journey) yang menarik, runtut, dan ramah dalam Bahasa Indonesia. "
        "Kembalikan HANYA JSON valid."
    )

    auto_count = req.questions_per_stage <= 0
    count_field_spec = (
        '\n      "question_count": 8,  // rekomendasi jumlah soal ideal (5-15) sesuai kepadatan materi Bagian ini'
        if auto_count
        else ""
    )

    user_prompt = f"""
Materi telah dibagi menjadi {n_regular} bagian berurutan. Buatkan judul Journey, ringkasan Journey, dan detail untuk TEPAT {n_regular} Stage reguler berurutan sesuai bagian-bagian berikut.

Format JSON wajib:
{{
  "title": "Judul Journey yang menarik dan ringkas",
  "summary": "Ringkasan 1-2 kalimat tentang perjalanan belajar ini",
  "stages": [
    {{
      "part_index": 1,
      "title": "Nama Stage yang jelas & menarik",
      "summary": "Ringkasan singkat 2-3 kalimat tentang inti materi yang dipelajari di Stage ini agar siswa bisa membaca pemanasan sebelum mulai.",
      "key_points": ["Poin inti 1", "Poin inti 2", "Poin inti 3"]{count_field_spec}
    }}
  ]
}}

=== RINGKASAN TIAP BAGIAN ===
{previews_block}
"""

    data = await _call_llm_json(user_prompt, system_prompt, settings)
    ai_stages = data.get("stages") or []

    stages_out: list[dict[str, Any]] = []
    manual_q = max(3, min(25, req.questions_per_stage)) if not auto_count else 8

    for i, (label, chunk_text) in enumerate(raw_chunks):
        ai_item = ai_stages[i] if i < len(ai_stages) else {}
        if auto_count:
            raw_ai_q = ai_item.get("question_count")
            if isinstance(raw_ai_q, (int, float)) and raw_ai_q >= 4:
                stage_q = max(4, min(18, int(raw_ai_q)))
            else:
                # Fallback adaptive count by chunk length
                c_len = len(chunk_text)
                stage_q = 5 if c_len < 2000 else 8 if c_len < 7000 else 10 if c_len < 16000 else 12
        else:
            stage_q = manual_q

        stages_out.append(
            {
                "stage_order": i + 1,
                "title": str(ai_item.get("title") or f"Stage {i + 1}: {label}").strip(),
                "stage_type": "regular",
                "summary": str(
                    ai_item.get("summary") or f"Mempelajari konsep utama pada {label}."
                ).strip(),
                "key_points": [
                    str(kp).strip() for kp in (ai_item.get("key_points") or []) if str(kp).strip()
                ][:5],
                "source_chunk": chunk_text,
                "question_count": stage_q,
                "status": "unlocked" if i == 0 else "locked",
            }
        )

    # Append a Final Boss Stage if there are >= 2 regular stages
    if len(stages_out) >= 2:
        boss_snippets = "\n\n".join(
            f"=== {s['title']} ===\n{s['summary']}\n" + s["source_chunk"][:6000]
            for s in stages_out
        )[:90000]
        avg_q = round(sum(s["question_count"] for s in stages_out) / len(stages_out))
        stages_out.append(
            {
                "stage_order": len(stages_out) + 1,
                "title": "Boss Stage · Ujian Akhir Journey",
                "stage_type": "boss",
                "summary": "Evaluasi menyeluruh gabungan dari semua Stage sebelumnya untuk menguji penguasaan penuh materimu!",
                "key_points": [s["title"] for s in stages_out][:6],
                "source_chunk": boss_snippets,
                "question_count": min(25, max(8, avg_q + 4)),
                "status": "locked",
            }
        )

    return {
        "title": (req.title or str(data.get("title") or "Perjalanan Belajarku")).strip(),
        "summary": str(data.get("summary") or "").strip(),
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

    system_prompt = (
        "Kamu adalah pembuat soal kuis interaktif ahli. Gunakan LaTeX ($...$ atau $$...$$) untuk rumus. "
        "Kembalikan HANYA JSON valid."
    )

    kp_block = "; ".join(key_points) if key_points else stage_summary
    user_prompt = f"""
Buat TEPAT {question_count} soal kuis berkualitas tinggi khusus untuk Stage berikut:
Stage: {stage_title}
Inti Materi: {stage_summary}
Poin Kunci: {kp_block}
{boss_note}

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
{source_chunk[:90000]}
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
