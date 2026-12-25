"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Compass,
  Download,
  Flame,
  Lightbulb,
  Printer,
  Quote,
  RotateCcw,
  Star,
  Target,
  Trophy,
  XCircle,
} from "lucide-react";
import { MathText } from "./MathText";
import { ExplanationImages, hasQuestionVisual, QuestionVisual } from "./QuestionVisual";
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

  const answerMap = useMemo(
    () => new Map(result.answers.map((a) => [a.question_id, a])),
    [result.answers]
  );
  const wrongQuestions = useMemo(
    () =>
      playedQuestions.filter((q) => {
        const ans = answerMap.get(q.id);
        return !ans || !ans.is_correct;
      }),
    [playedQuestions, answerMap]
  );
  const correctQuestions = useMemo(
    () =>
      playedQuestions.filter((q) => {
        const ans = answerMap.get(q.id);
        return Boolean(ans?.is_correct);
      }),
    [playedQuestions, answerMap]
  );

  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong" | "correct">("all");
  // Expand wrong questions by default and collapse correct ones so review isn't overwhelming
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(wrongQuestions.map((q) => q.id))
  );

  const visibleItems = useMemo(() => {
    return playedQuestions
      .map((q, idx) => ({ q, idx, ans: answerMap.get(q.id) }))
      .filter(({ ans }) => {
        const ok = Boolean(ans?.is_correct);
        if (reviewFilter === "wrong") return !ok;
        if (reviewFilter === "correct") return ok;
        return true;
      });
  }, [playedQuestions, answerMap, reviewFilter]);

  const allVisibleExpanded =
    visibleItems.length > 0 && visibleItems.every(({ q }) => expandedIds.has(q.id));

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleExpandAll = () => {
    if (allVisibleExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(visibleItems.map(({ q }) => q.id)));
    }
  };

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

      {/* Calm, Scannable Review Section */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white">
              Review Jawaban
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Soal yang salah otomatis dibuka agar kamu fokus memperbaiki kekeliruan; ketuk soal lain untuk melihat detail.
            </p>
          </div>
          {visibleItems.length > 1 && (
            <button
              type="button"
              onClick={toggleExpandAll}
              className="no-print text-xs font-extrabold text-[#6949FF] dark:text-[#C4B5FF] hover:underline cursor-pointer"
            >
              {allVisibleExpanded ? "Lipat Semua" : "Buka Semua"}
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setReviewFilter("all")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              reviewFilter === "all"
                ? "bg-[#6949FF] text-white shadow-xs"
                : "card-surface text-slate-600 dark:text-slate-300 hover:border-[#6949FF]/40"
            }`}
          >
            Semua ({playedQuestions.length})
          </button>
          <button
            type="button"
            onClick={() => setReviewFilter("wrong")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              reviewFilter === "wrong"
                ? "bg-rose-500 text-white shadow-xs"
                : "card-surface text-slate-600 dark:text-slate-300 hover:border-rose-500/40"
            }`}
          >
            Perlu Dipelajari ({wrongQuestions.length})
          </button>
          <button
            type="button"
            onClick={() => setReviewFilter("correct")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              reviewFilter === "correct"
                ? "bg-emerald-600 text-white shadow-xs"
                : "card-surface text-slate-600 dark:text-slate-300 hover:border-emerald-500/40"
            }`}
          >
            Sudah Benar ({correctQuestions.length})
          </button>
        </div>

        {visibleItems.length === 0 ? (
          <div className="card-surface rounded-2xl p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {reviewFilter === "wrong"
              ? "Hebat! Tidak ada jawaban salah di sesi ini."
              : "Belum ada soal pada filter ini."}
          </div>
        ) : (
          <div className="space-y-3">
            {visibleItems.map(({ q, idx, ans }) => {
              const isCorrect = Boolean(ans?.is_correct);
              const isOpen = expandedIds.has(q.id);
              const LETTERS = ["A", "B", "C", "D", "E"];
              return (
                <div
                  key={q.id}
                  className={`print-card print-avoid-break card-surface rounded-2xl overflow-hidden border-l-4 transition-colors ${
                    isCorrect
                      ? "border-l-emerald-500/75"
                      : "border-l-rose-500/80"
                  }`}
                >
                  {/* Calm Clickable Summary Header */}
                  <button
                    type="button"
                    onClick={() => toggleExpand(q.id)}
                    className="w-full text-left px-4 sm:px-5 py-3.5 flex items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className={`mt-0.5 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                          isCorrect
                            ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                            : "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {isCorrect ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <XCircle className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          <span className="uppercase tracking-wider">Soal {idx + 1}</span>
                          {q.topic_title && (
                            <span className="px-2 py-0.5 rounded-md bg-[#F8F9FE] dark:bg-[#141326] border border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-300 truncate max-w-[200px]">
                              {q.topic_title}
                            </span>
                          )}
                        </div>
                        {!isOpen && (
                          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200 line-clamp-1">
                            {q.question.replace(/\$+/g, "")}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pt-0.5">
                      <span
                        className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg ${
                          isCorrect
                            ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                            : "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {isCorrect ? `+${ans?.points_earned || 0}` : "Salah"}
                      </span>
                      <ChevronDown
                        className={`no-print w-4 h-4 text-slate-400 transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </div>
                  </button>

                      <div
                        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                        }`}
                      >
                        <div className="overflow-hidden min-h-0">
                          <div className="px-4 sm:px-5 pb-5 pt-1 space-y-4 border-t border-[#ECECF6] dark:border-[#2B2944]">
                      <div className="pt-2 font-semibold text-sm sm:text-base text-slate-900 dark:text-white leading-relaxed">
                        <MathText text={q.question} />
                      </div>

                      {hasQuestionVisual(q) && (
                        <div className="max-w-md">
                          <QuestionVisual question={q} compact />
                        </div>
                      )}

                      {q.question_type === "short_answer" ? (
                        <div className="space-y-2.5 text-sm">
                          <div className="rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] p-3.5">
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                              Jawaban Kamu (Isian Singkat)
                            </div>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {ans?.essay_answer || "(Tidak dijawab)"}
                            </p>
                          </div>
                          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 text-xs text-emerald-800 dark:text-emerald-200">
                            <strong>Kunci Jawaban: </strong>
                            <span className="font-bold">
                              {q.model_answer || q.accepted_answers?.[0] || "-"}
                            </span>
                            {q.accepted_answers && q.accepted_answers.length > 1 && (
                              <span className="block mt-1 opacity-85">
                                Variasi diterima: {q.accepted_answers.join(" · ")}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : q.question_type === "essay" ? (
                        <div className="space-y-2.5 text-sm">
                          <div className="rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] p-3.5">
                            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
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
                            <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/25 p-3.5 text-xs text-indigo-700 dark:text-indigo-200">
                              <strong>Feedback: </strong>
                              {ans.essay_feedback}
                            </div>
                          )}
                          {q.model_answer && (
                            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 text-xs text-emerald-800 dark:text-emerald-200">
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
                                className={`px-3.5 py-2.5 rounded-xl border flex items-start gap-2.5 ${
                                  isKey
                                    ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 font-semibold"
                                    : isPicked
                                    ? "border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                    : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE]/60 dark:bg-[#141326]/60 text-slate-600 dark:text-slate-400"
                                }`}
                              >
                                <span
                                  className={`w-5 h-5 rounded-md text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5 ${
                                    isKey
                                      ? "bg-emerald-500 text-white"
                                      : isPicked
                                      ? "bg-rose-500 text-white"
                                      : "bg-slate-200/80 dark:bg-[#2B2944] text-slate-600 dark:text-slate-300"
                                  }`}
                                >
                                  {LETTERS[oi] ?? oi + 1}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <MathText text={opt} inline />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="rounded-xl bg-[#F8F9FE] dark:bg-[#141326] border border-[#ECECF6] dark:border-[#2B2944] p-3.5 text-sm text-slate-700 dark:text-slate-300 space-y-1">
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#C4B5FF]">
                          <Lightbulb className="w-3.5 h-3.5" />
                          <span>Pembahasan</span>
                        </div>
                        <div className="leading-relaxed">
                          <MathText text={q.explanation} />
                          <ExplanationImages images={q.explanation_images} />
                        </div>
                      </div>

                      {q.source_excerpt && (
                        <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400 italic px-1">
                          <Quote className="w-3.5 h-3.5 text-[#6949FF]/70 shrink-0 mt-0.5" />
                          <span>&ldquo;{q.source_excerpt}&rdquo;</span>
                        </div>
                      )}
                          </div>
                        </div>
                      </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
