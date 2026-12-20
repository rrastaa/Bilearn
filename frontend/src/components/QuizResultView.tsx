"use client";

import {
  BookOpen,
  CheckCircle2,
  Compass,
  Download,
  Flame,
  Printer,
  RotateCcw,
  Star,
  Target,
  Trophy,
  XCircle,
} from "lucide-react";
import { MathText } from "./MathText";
import { hasQuestionVisual, QuestionVisual } from "./QuestionVisual";
import { exportQuizMarkdown } from "@/lib/exportUtils";
import type { AttemptAnswer, QuizQuestion, QuizSet } from "@/lib/types";

interface QuizResultViewProps {
  quiz: QuizSet;
  playedQuestions: QuizQuestion[];
  isJourneyMode?: boolean;
  result: {
    score: number;
    correctCount: number;
    totalCount: number;
    maxStreak: number;
    answers: AttemptAnswer[];
  };
  onReplayAll: () => void;
  onReplayWrong: (wrongQuestions: QuizQuestion[]) => void;
  onOpenStudySheet: () => void;
  onBackToLibrary: () => void;
}

export function QuizResultView({
  quiz,
  playedQuestions,
  isJourneyMode = false,
  result,
  onReplayAll,
  onReplayWrong,
  onOpenStudySheet,
  onBackToLibrary,
}: QuizResultViewProps) {
  const accuracy =
    result.totalCount > 0
      ? Math.round((result.correctCount / result.totalCount) * 100)
      : 0;

  const earnedStars =
    accuracy >= 95 ? 3 : accuracy >= 80 ? 2 : accuracy >= 60 ? 1 : 0;

  const answerMap = new Map(result.answers.map((a) => [a.question_id, a]));
  const wrongQuestions = playedQuestions.filter((q) => {
    const ans = answerMap.get(q.id);
    return !ans || !ans.is_correct;
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Summary Hero */}
      <div className="print-bw-box print-avoid-break relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#6949FF] via-[#7A5BFF] to-[#9B72FF] p-5 sm:p-8 text-white shadow-xl shadow-[#6949FF]/25">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">
              Sesi Selesai
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold mt-1">{quiz.title}</h1>
          </div>
          <div className="flex flex-wrap gap-2 no-print">
            <button
              type="button"
              onClick={() => exportQuizMarkdown(quiz, result)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-sm font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor .md</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-sm font-semibold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>

        {/* Journey Stage Star Celebration */}
        {isJourneyMode && (
          <div className="mt-5 rounded-2xl bg-black/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    className={`w-7 h-7 transition-transform ${
                      n <= earnedStars
                        ? "text-amber-300 fill-amber-300 scale-110 drop-shadow-[0_2px_8px_rgba(251,191,36,0.6)]"
                        : "text-white/25"
                    }`}
                  />
                ))}
              </div>
              <div>
                <div className="text-sm font-black text-white">
                  {earnedStars === 3
                    ? "Sempurna! 3 Bintang Diraih!"
                    : earnedStars === 2
                    ? "Hebat! 2 Bintang Diraih!"
                    : earnedStars === 1
                    ? "Stage Lulus! 1 Bintang Diraih!"
                    : "Belum Lulus Stage (0 Bintang)"}
                </div>
                <div className="text-xs text-white/80">
                  {earnedStars >= 1
                    ? "Stage berikutnya di peta Journey sudah terbuka!"
                    : "Capai akurasi minimal 60% untuk lulus dan membuka Stage berikutnya."}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 sm:gap-4 mt-5 sm:mt-6">
          <div className="rounded-2xl bg-black/20 p-3 sm:p-4">
            <div className="flex items-center gap-1 text-[11px] sm:text-xs text-indigo-200">
              <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">Skor</span>
            </div>
            <div className="text-lg sm:text-3xl font-black mt-1">
              {result.score.toLocaleString("id-ID")}
            </div>
          </div>
          <div className="rounded-2xl bg-black/20 p-3 sm:p-4">
            <div className="flex items-center gap-1 text-[11px] sm:text-xs text-indigo-200">
              <Target className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">Akurasi</span>
            </div>
            <div className="text-lg sm:text-3xl font-black mt-1">
              {accuracy}%{" "}
              <span className="hidden sm:inline text-sm font-semibold opacity-80">
                ({result.correctCount}/{result.totalCount})
              </span>
            </div>
          </div>
          <div className="rounded-2xl bg-black/20 p-3 sm:p-4">
            <div className="flex items-center gap-1 text-[11px] sm:text-xs text-indigo-200">
              <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">Streak</span>
            </div>
            <div className="text-lg sm:text-3xl font-black mt-1">{result.maxStreak}x</div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2.5 sm:gap-3 mt-5 sm:mt-6 no-print">
          {wrongQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => onReplayWrong(wrongQuestions)}
              className="btn-pill-amber inline-flex items-center justify-center gap-2 px-5 py-2.5 font-extrabold cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Ulangi yang Salah Saja ({wrongQuestions.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={onReplayAll}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#6949FF] hover:bg-[#F3F0FF] font-extrabold shadow-[0_4px_0_rgba(40,20,120,0.28)] active:translate-y-0.5 transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Main Ulang Semua</span>
          </button>
          {!isJourneyMode && (
            <button
              type="button"
              onClick={onOpenStudySheet}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white font-bold transition cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>Lihat Study Sheet</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBackToLibrary}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-black/25 hover:bg-black/35 text-white font-extrabold transition cursor-pointer"
          >
            {isJourneyMode && <Compass className="w-4 h-4" />}
            <span>{isJourneyMode ? "Kembali ke Journey" : "Ke Quiz Library"}</span>
          </button>
        </div>
      </div>

      {/* Detailed Review */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Review Lengkap ({playedQuestions.length} Soal)
        </h2>
        {playedQuestions.map((q, idx) => {
          const ans = answerMap.get(q.id);
          const isCorrect = Boolean(ans?.is_correct);
          return (
            <div
              key={q.id}
              className={`print-card print-avoid-break rounded-2xl border p-5 bg-white dark:bg-slate-900 space-y-3 ${
                isCorrect
                  ? "border-emerald-500/40"
                  : "border-rose-500/40"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  {isCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
                  )}
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Soal {idx + 1}
                    {q.topic_title ? ` · ${q.topic_title}` : ""}
                  </span>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                    isCorrect
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {isCorrect ? `+${ans?.points_earned || 0} poin` : "Salah"}
                </span>
              </div>

              <div className="font-semibold text-slate-900 dark:text-white">
                <MathText text={q.question} />
              </div>

              {hasQuestionVisual(q) && (
                <div className="max-w-md">
                  <QuestionVisual question={q} compact />
                </div>
              )}

              {q.question_type === "short_answer" ? (
                <div className="space-y-2 text-sm">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                      Jawaban Kamu (Isian Singkat)
                    </div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {ans?.essay_answer || "(Tidak dijawab)"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                    <strong>Kunci Jawaban: </strong>
                    <span className="font-bold">{q.model_answer || q.accepted_answers?.[0] || "-"}</span>
                    {q.accepted_answers && q.accepted_answers.length > 1 && (
                      <span className="block mt-1 opacity-85">
                        Variasi diterima: {q.accepted_answers.join(" · ")}
                      </span>
                    )}
                  </div>
                </div>
              ) : q.question_type === "essay" ? (
                <div className="space-y-2.5 text-sm">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                      <span>Jawaban Kamu</span>
                      <span
                        className={
                          isCorrect
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }
                      >
                        Skor Essay: {ans?.essay_score_pct ?? 0}%
                      </span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                      {ans?.essay_answer || "(Tidak dijawab)"}
                    </p>
                  </div>
                  {ans?.essay_feedback && (
                    <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/30 p-3 text-xs text-indigo-700 dark:text-indigo-200">
                      <strong>Feedback: </strong>
                      {ans.essay_feedback}
                    </div>
                  )}
                  {q.model_answer && (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                      <strong>Jawaban Ideal: </strong>
                      <MathText text={q.model_answer} />
                    </div>
                  )}
                  {q.rubric_points && q.rubric_points.length > 0 && (
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      <strong className="text-slate-800 dark:text-slate-200">
                        Poin Kunci Rubrik:
                      </strong>
                      <ul className="list-disc pl-5 mt-1 space-y-0.5">
                        {q.rubric_points.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                  {q.options.map((opt, oi) => {
                    const isKey = oi === q.correct_index;
                    const isPicked = ans?.selected_index === oi;
                    return (
                      <div
                        key={oi}
                        className={`px-3 py-2 rounded-xl border ${
                          isKey
                            ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold"
                            : isPicked
                            ? "border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        <MathText text={opt} inline />
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="text-sm text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-900 dark:text-white">Pembahasan: </span>
                <MathText text={q.explanation} />
              </div>
              {q.source_excerpt && (
                <div className="text-xs text-slate-500 dark:text-slate-400 italic">
                  Kutipan materi: &ldquo;{q.source_excerpt}&rdquo;
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
