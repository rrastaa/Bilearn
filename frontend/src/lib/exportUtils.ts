import type { AttemptAnswer, QuizSet } from "./types";

const LETTERS = ["A", "B", "C", "D"];

export function exportQuizMarkdown(
  quiz: QuizSet,
  attempt?: {
    score: number;
    correctCount: number;
    totalCount: number;
    maxStreak: number;
    answers: AttemptAnswer[];
  }
) {
  const lines: string[] = [];
  lines.push(`# ${quiz.title}`);
  lines.push("");
  if (quiz.source_summary) {
    lines.push(`> ${quiz.source_summary}`);
    lines.push("");
  }
  lines.push(
    `- **Mode Materi:** ${quiz.source_mode === "strict" ? "Strict (Khusus Materi)" : "Enriched (Materi + Pengayaan)"}`
  );
  lines.push(`- **Kesulitan:** ${quiz.difficulty}`);
  lines.push(`- **Jumlah Soal:** ${quiz.questions.length}`);

  if (attempt) {
    const acc =
      attempt.totalCount > 0
        ? Math.round((attempt.correctCount / attempt.totalCount) * 100)
        : 0;
    lines.push("");
    lines.push("## Ringkasan Hasil");
    lines.push(`- **Total Skor:** ${attempt.score}`);
    lines.push(`- **Akurasi:** ${acc}% (${attempt.correctCount}/${attempt.totalCount})`);
    lines.push(`- **Max Streak:** ${attempt.maxStreak}`);
  }

  lines.push("");
  lines.push("---");
  lines.push("");

  const answerMap = new Map(attempt?.answers.map((a) => [a.question_id, a]) || []);

  quiz.questions.forEach((q, idx) => {
    lines.push(`### Soal ${idx + 1}${q.topic_title ? ` — ${q.topic_title}` : ""}`);
    lines.push("");
    lines.push(q.question);
    lines.push("");

    const ans = answerMap.get(q.id);

    if (q.question_type === "short_answer") {
      if (ans) {
        lines.push(
          `**Jawaban Kamu:** ${ans.essay_answer || "(Kosong)"} (${ans.is_correct ? "Benar" : "Salah"})`
        );
      }
      if (q.model_answer) {
        lines.push(`**Kunci Jawaban:** ${q.model_answer}`);
      }
      if (q.accepted_answers && q.accepted_answers.length > 1) {
        lines.push(`**Variasi Diterima:** ${q.accepted_answers.join(", ")}`);
      }
    } else if (q.question_type === "essay") {
      if (ans) {
        lines.push(`**Jawaban Kamu:** ${ans.essay_answer || "(Kosong)"}`);
        lines.push(
          `**Skor Essay:** ${ans.essay_score_pct ?? 0}% (${ans.is_correct ? "Lulus" : "Perlu Diulang"})`
        );
        if (ans.essay_feedback) {
          lines.push(`**Feedback:** ${ans.essay_feedback}`);
        }
        lines.push("");
      }
      if (q.model_answer) {
        lines.push(`**Jawaban Ideal:** ${q.model_answer}`);
      }
      if (q.rubric_points && q.rubric_points.length > 0) {
        lines.push("**Poin Kunci Rubrik:**");
        q.rubric_points.forEach((pt) => lines.push(`- ${pt}`));
      }
    } else {
      q.options.forEach((opt, oi) => {
        const label = q.question_type === "true_false" ? `${oi + 1}` : LETTERS[oi] || `${oi + 1}`;
        const isCorrect = oi === q.correct_index ? " ✅" : "";
        lines.push(`- **${label}.** ${opt}${isCorrect}`);
      });
      lines.push("");

      if (ans) {
        const chosen =
          ans.selected_index !== null && ans.selected_index !== undefined
            ? q.options[ans.selected_index]
            : "(Waktu Habis)";
        lines.push(`**Jawaban Kamu:** ${chosen} (${ans.is_correct ? "Benar" : "Salah"})`);
      }

      lines.push(`**Kunci:** ${q.options[q.correct_index] || "-"}`);
    }

    lines.push(`**Pembahasan:** ${q.explanation}`);
    if (q.source_excerpt) {
      lines.push(`> *Kutipan Materi:* "${q.source_excerpt}"`);
    }
    lines.push("");
  });

  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeName = quiz.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  a.download = `${safeName || "bylearnly-quiz"}.md`;
  a.click();
  URL.revokeObjectURL(url);
}
