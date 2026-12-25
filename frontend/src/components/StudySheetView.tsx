"use client";

import { useMemo, useState } from "react";
import { QuizCoverIcon } from "./QuizCoverIcon";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Pencil,
  Play,
  Printer,
  Quote,
  Search,
  Share2,
  SlidersHorizontal,
} from "lucide-react";
import { MathText } from "./MathText";
import { ExplanationImages, hasQuestionVisual, QuestionVisual } from "./QuestionVisual";
import { QuizQuestionEditor } from "./QuizQuestionEditor";
import { ShareQuizModal } from "./ShareQuizModal";
import { TimerSelector } from "./TimerSelector";
import { exportQuizMarkdown } from "@/lib/exportUtils";
import type { SavedPlaySession } from "@/lib/playSession";
import { getQuizCover } from "@/lib/quizCover";
import type { PlayConfig, QuizSet } from "@/lib/types";

interface StudySheetViewProps {
  quiz: QuizSet;
  defaultPlayConfig: PlayConfig;
  savedSession?: SavedPlaySession | null;
  onPlay: (config: PlayConfig) => void;
  onResume?: () => void;
  onQuizUpdated?: (updated: QuizSet) => void;
  onBack: () => void;
}

const LETTERS = ["A", "B", "C", "D"];

export function StudySheetView({
  quiz,
  defaultPlayConfig,
  savedSession,
  onPlay,
  onResume,
  onQuizUpdated,
  onBack,
}: StudySheetViewProps) {
  const [search, setSearch] = useState("");
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const [showPlaySettings, setShowPlaySettings] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [playConfig, setPlayConfig] = useState<PlayConfig>(defaultPlayConfig);

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return quiz.questions;
    return quiz.questions.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        item.explanation.toLowerCase().includes(q) ||
        (item.topic_title || "").toLowerCase().includes(q) ||
        item.options.some((o) => o.toLowerCase().includes(q))
    );
  }, [quiz.questions, search]);

  const allOpened =
    filteredQuestions.length > 0 &&
    filteredQuestions.every((q) => Boolean(openIds[q.id]));

  const toggleAllAnswers = () => {
    if (allOpened) {
      setOpenIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const q of filteredQuestions) {
        next[q.id] = true;
      }
      setOpenIds(next);
    }
  };

  const toggleQuestion = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const cover = getQuizCover(quiz.id, quiz.title);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Top Responsive Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 no-print">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition cursor-pointer self-start"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Library</span>
        </button>

        <div className="relative grid grid-cols-4 sm:flex sm:items-center gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setShowPlaySettings((v) => !v);
              setShowExportMenu(false);
            }}
            className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
              showPlaySettings
                ? "border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Atur</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditMode((v) => !v);
              setShowPlaySettings(false);
              setShowExportMenu(false);
            }}
            className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
              editMode
                ? "border-[#6949FF] bg-[#6949FF] text-white"
                : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#6949FF]/50 hover:text-[#6949FF]"
            }`}
          >
            <Pencil className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{editMode ? "Selesai" : "Edit"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#6949FF]/50 hover:text-[#6949FF] text-[11px] sm:text-xs font-semibold transition cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Bagikan</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowExportMenu((v) => !v);
              setShowPlaySettings(false);
            }}
            className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
              showExportMenu
                ? "border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Ekspor</span>
          </button>

          {showExportMenu && (
            <div className="absolute right-0 top-10 z-20 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-1.5 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setShowExportMenu(false);
                  exportQuizMarkdown(quiz);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-indigo-500" />
                <span>Unduh Markdown (.md)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExportMenu(false);
                  window.print();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-indigo-500" />
                <span>Print / Simpan PDF</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {editMode ? (
        <div className="card-surface rounded-3xl p-5 sm:p-6 no-print">
          <QuizQuestionEditor
            quiz={quiz}
            onSaved={(updated) => {
              onQuizUpdated?.(updated);
              setEditMode(false);
            }}
            onCancel={() => setEditMode(false)}
          />
        </div>
      ) : (
        <>
      {/* Calm, Spacious Study Sheet Header with Quizzo Cover Strip */}
      <div className="card-surface print-avoid-break rounded-3xl overflow-hidden">
        <div
          className={`no-print relative h-20 bg-gradient-to-r ${cover.gradient} px-5 sm:px-7 flex items-center justify-between overflow-hidden`}
        >
          <div className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full bg-white/15" />
          <div className="relative flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
              <QuizCoverIcon emoji={cover.emoji} variant="banner" className="w-6 h-6" />
            </div>
            <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-black/20 text-white backdrop-blur-sm">
              {quiz.questions.length} Soal ·{" "}
              {quiz.source_mode === "strict" ? "Khusus Materi" : "Materi + Pengayaan"}
            </span>
          </div>
          {quiz.play_count > 0 && (
            <span className="relative hidden sm:inline text-xs font-bold text-white/95">
              Akurasi terbaik {quiz.best_accuracy}%
            </span>
          )}
        </div>

        <div className="p-5 sm:p-7 space-y-5">
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white leading-snug">
              {quiz.title}
            </h1>

            {quiz.source_summary && (
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {quiz.source_summary}
              </p>
            )}
          </div>

        {/* Collapsible Play Settings Drawer */}
        {showPlaySettings && (
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-4 space-y-3 no-print">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Pengaturan Sesi Main
            </div>
            <div className="space-y-3 text-xs">
              <TimerSelector
                compact
                timerSeconds={playConfig.timer_seconds}
                timerMode={playConfig.timer_mode || "per_question"}
                onChange={(sec, mode) =>
                  setPlayConfig({
                    ...playConfig,
                    timer_seconds: sec,
                    timer_mode: mode,
                  })
                }
              />

              <div className="flex flex-wrap items-center gap-4">

              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playConfig.speed_scoring}
                  onChange={(e) =>
                    setPlayConfig({ ...playConfig, speed_scoring: e.target.checked })
                  }
                />
                <span>Skor Kecepatan</span>
              </label>

              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playConfig.sfx_enabled}
                  onChange={(e) =>
                    setPlayConfig({ ...playConfig, sfx_enabled: e.target.checked })
                  }
                />
                <span>SFX</span>
              </label>

              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playConfig.instant_explanation}
                  onChange={(e) =>
                    setPlayConfig({ ...playConfig, instant_explanation: e.target.checked })
                  }
                />
                <span>Pembahasan Instan</span>
              </label>
              </div>
            </div>
          </div>
        )}

        {/* Primary Play Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1 no-print">
          {savedSession && onResume && (
            <button
              type="button"
              onClick={onResume}
              className="btn-pill-amber inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-extrabold cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                Lanjutkan (Soal {savedSession.currentIdx + 1}/{savedSession.questions.length})
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onPlay(playConfig)}
            className="btn-pill-primary inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-extrabold cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{savedSession ? "Main Baru" : "Mainkan Kuis"}</span>
          </button>
        </div>
        </div>
      </div>

      {/* Subtle Search & Master Reveal Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 no-print">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari soal atau topik..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/60"
          />
        </div>

        <button
          type="button"
          onClick={toggleAllAnswers}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition cursor-pointer shrink-0"
        >
          {allOpened ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          <span>{allOpened ? "Tutup Semua Pembahasan" : "Buka Semua Pembahasan"}</span>
        </button>
      </div>

      {/* Calm Accordion Question List */}
      <div className="space-y-4">
        {filteredQuestions.map((q, idx) => {
          const isOpen = Boolean(openIds[q.id]);
          const typeLabel =
            q.question_type === "true_false"
              ? "Benar / Salah"
              : q.question_type === "short_answer"
              ? "Isian Singkat"
              : q.question_type === "essay"
              ? "Essay"
              : "Pilihan Ganda";

          return (
            <article
              key={q.id}
              className="card-surface print-avoid-break rounded-3xl p-5 sm:p-6 space-y-4"
            >
              {/* Question Header */}
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  {q.topic_title && (
                    <span className="truncate font-medium text-slate-600 dark:text-slate-300">
                      {q.topic_title}
                    </span>
                  )}
                </div>
                <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800/90 text-[11px] font-medium">
                  {typeLabel}
                </span>
              </div>

              {/* Question Stem */}
              <div className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
                <MathText text={q.question} />
              </div>

              {/* Optional Visual */}
              {hasQuestionVisual(q) && (
                <div className="max-w-lg">
                  <QuestionVisual question={q} compact />
                </div>
              )}

              {/* Options (for MCQ / True-False) */}
              {q.question_type !== "essay" && q.question_type !== "short_answer" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {q.options.map((opt, oi) => {
                    const isCorrect = isOpen && oi === q.correct_index;
                    const isKeyInPrint = oi === q.correct_index;
                    const label =
                      q.question_type === "true_false" ? `${oi + 1}` : LETTERS[oi] || `${oi + 1}`;
                    return (
                      <div
                        key={oi}
                        className={`px-3.5 py-2.5 rounded-xl border text-sm flex items-start gap-2.5 transition ${
                          isKeyInPrint ? "print-correct-option" : ""
                        } ${
                          isCorrect
                            ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 font-semibold"
                            : "border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        <span className="font-bold opacity-75 shrink-0">{label}.</span>
                        <div className="flex-1">
                          <MathText text={opt} inline />
                        </div>
                        {isCorrect && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        )}
                        {!isCorrect && isKeyInPrint && (
                          <CheckCircle2 className="hidden print:inline w-4 h-4 shrink-0 mt-0.5" />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Calm Accordion Toggle */}
              <div className="pt-1 no-print">
                <button
                  type="button"
                  onClick={() => toggleQuestion(q.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 transition cursor-pointer"
                >
                  {isOpen ? (
                    <>
                      <ChevronUp className="w-4 h-4" />
                      <span>Sembunyikan Kunci &amp; Pembahasan</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-4 h-4" />
                      <span>Lihat Kunci &amp; Pembahasan</span>
                    </>
                  )}
                </button>
              </div>

              {/* Expanded Answer Key & Explanation (always visible in print) */}
              <div
                className={`${
                  isOpen ? "block" : "hidden print:block"
                } pt-3.5 border-t border-slate-200/80 dark:border-slate-800 space-y-3 text-sm`}
              >
                {q.question_type === "short_answer" && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-emerald-800 dark:text-emerald-200 space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
                      Kunci Jawaban
                    </div>
                    <div className="font-bold">
                      {q.model_answer || q.accepted_answers?.[0] || "-"}
                    </div>
                    {q.accepted_answers && q.accepted_answers.length > 1 && (
                      <div className="text-xs opacity-85">
                        Variasi diterima: {q.accepted_answers.join(" · ")}
                      </div>
                    )}
                  </div>
                )}

                {q.question_type === "essay" && (
                  <div className="space-y-2.5">
                    {q.model_answer && (
                      <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-emerald-800 dark:text-emerald-200">
                        <div className="text-[11px] font-bold uppercase tracking-wider opacity-80 mb-1">
                          Jawaban Ideal
                        </div>
                        <MathText text={q.model_answer} />
                      </div>
                    )}
                    {q.rubric_points && q.rubric_points.length > 0 && (
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5 text-xs text-slate-700 dark:text-slate-300">
                        <div className="font-bold text-slate-900 dark:text-white mb-1.5">
                          Poin Kunci Penilaian:
                        </div>
                        <ul className="list-disc pl-5 space-y-1">
                          {q.rubric_points.map((pt, i) => (
                            <li key={i}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  <span className="font-bold text-slate-900 dark:text-white">Pembahasan: </span>
                  <MathText text={q.explanation} />
                  <ExplanationImages images={q.explanation_images} />
                </div>

                {q.source_excerpt && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2">
                    <Quote className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      <strong className="text-slate-700 dark:text-slate-300">
                        Kutipan Materi:{" "}
                      </strong>
                      {q.source_excerpt}
                    </span>
                  </div>
                )}
              </div>
            </article>
          );
        })}

        {filteredQuestions.length === 0 && (
          <div className="text-center py-12 text-slate-500 dark:text-slate-400 text-sm">
            Tidak ada soal yang cocok dengan kata kunci &ldquo;{search}&rdquo;.
          </div>
        )}
      </div>
        </>
      )}
      {showShareModal && (
        <ShareQuizModal
          quizId={quiz.id}
          quizTitle={quiz.title}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  );
}
