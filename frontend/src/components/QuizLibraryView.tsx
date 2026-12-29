"use client";

import { useState } from "react";
import { QuizCoverIcon } from "./QuizCoverIcon";
import {
  BookOpen,
  Compass,
  Library,
  Play,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Star,
  Target,
  Trash2,
  Trophy,
} from "lucide-react";
import { ShareQuizModal } from "./ShareQuizModal";
import type { SavedPlaySession } from "@/lib/playSession";
import { useI18n } from "@/lib/i18n";
import { getQuizCover } from "@/lib/quizCover";
import type { JourneySummary, QuizSetSummary } from "@/lib/types";

interface QuizLibraryViewProps {
  quizzes: QuizSetSummary[];
  journeys: JourneySummary[];
  initialTab?: "quizzes" | "journeys";
  savedSessions: Record<string, SavedPlaySession>;
  loading: boolean;
  onPlayQuiz: (quizId: string) => void;
  onResumeQuiz: (quizId: string) => void;
  onOpenStudySheet: (quizId: string) => void;
  onDeleteQuiz: (quizId: string) => void;
  onOpenJourney: (journeyId: string) => void;
  onDeleteJourney: (journeyId: string) => void;
  onCreateNew: (mode: "quiz" | "journey") => void;
}

export function QuizLibraryView({
  quizzes,
  journeys,
  initialTab = "quizzes",
  savedSessions,
  loading,
  onPlayQuiz,
  onResumeQuiz,
  onOpenStudySheet,
  onDeleteQuiz,
  onOpenJourney,
  onDeleteJourney,
  onCreateNew,
}: QuizLibraryViewProps) {
  const { lang, t } = useI18n();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"quizzes" | "journeys">(initialTab);
  const [shareTarget, setShareTarget] = useState<{ id: string; title: string } | null>(null);

  const filtered = quizzes.filter(
    (q) =>
      q.title.toLowerCase().includes(search.toLowerCase()) ||
      q.source_summary.toLowerCase().includes(search.toLowerCase())
  );

  const filteredJourneys = journeys.filter(
    (j) =>
      j.title.toLowerCase().includes(search.toLowerCase()) ||
      j.summary.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <span>{tab === "journeys" ? "Journey Library" : "Quiz Library"}</span>
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {tab === "journeys"
              ? t(
                  "Pilih Journey untuk melanjutkan perjalanan belajarmu dari Stage terakhir.",
                  "Choose a Journey to continue your learning path from the last Stage."
                )
              : t(
                  "Klik kartu mana saja untuk membuka Study Sheet atau langsung mainkan kuisnya.",
                  "Click any card to open its Study Sheet or start playing right away."
                )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onCreateNew(tab === "journeys" ? "journey" : "quiz")}
          className={`w-full md:w-fit justify-center inline-flex items-center gap-2 px-5 py-2.5 text-sm font-extrabold cursor-pointer ${
            tab === "journeys" ? "btn-pill-amber" : "btn-pill-primary"
          }`}
        >
          <Plus className="w-4 h-4 stroke-[2.75]" />
          <span>
            {tab === "journeys"
              ? t("Buat Journey Baru", "Create New Journey")
              : t("Buat Kuis Baru", "Create New Quiz")}
          </span>
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            tab === "journeys"
              ? t("Cari Journey...", "Search Journeys...")
              : t("Cari kuis di library...", "Search quizzes in library...")
          }
          className="w-full rounded-full border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] pl-11 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
        />
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-500 dark:text-slate-400 text-sm">
          {t("Memuat Library...", "Loading Library...")}
        </div>
      ) : tab === "journeys" ? (
        filteredJourneys.length === 0 ? (
          <div className="card-surface rounded-3xl border-dashed p-12 text-center space-y-3">
            <Compass className="w-10 h-10 mx-auto text-amber-500/70" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {journeys.length === 0
                ? t(
                    "Belum ada Journey. Pilih 'Mode Journey' saat membuat kuis untuk belajar bertahap per Stage!",
                    "No Journeys yet. Select 'Journey Mode' when creating a quiz to learn step-by-step by Stage!"
                  )
                : t("Tidak ada Journey yang cocok dengan pencarian.", "No matching Journeys found.")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredJourneys.map((j) => {
              const cover = getQuizCover(j.id, j.title);
              const pct =
                j.total_stages > 0
                  ? Math.round((j.completed_stages / j.total_stages) * 100)
                  : 0;
              return (
                <div
                  key={j.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenJourney(j.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenJourney(j.id);
                    }
                  }}
                  className="group card-surface rounded-3xl overflow-hidden flex flex-col justify-between hover:border-[#6949FF]/60 hover:-translate-y-0.5 transition cursor-pointer"
                >
                  <div
                    className={`relative h-24 bg-gradient-to-br ${cover.gradient} px-5 py-3 flex items-center justify-between overflow-hidden`}
                  >
                    <div className="pointer-events-none absolute -right-6 -top-6 w-24 h-24 rounded-full bg-white/15" />
                    <div className="relative w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                      <QuizCoverIcon emoji={cover.emoji} variant="banner" className="w-6 h-6" />
                    </div>
                    <div className="relative flex flex-col items-end gap-1">
                      <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-black/25 text-white backdrop-blur-sm">
                        {j.completed_stages}/{j.total_stages} Stage
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-white/95">
                        <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                        {j.total_stars}/{j.max_stars}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <h3 className="font-extrabold text-slate-900 dark:text-white text-base leading-snug line-clamp-2">
                        {j.title}
                      </h3>
                      {j.summary && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {j.summary}
                        </p>
                      )}
                      <div className="space-y-1 pt-1">
                        <div className="flex justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          <span className="truncate max-w-[75%]">
                            {t(`Berikutnya: Stage ${j.next_stage_order}`, `Next: Stage ${j.next_stage_order}`)}
                          </span>
                          <span>{pct}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-[#2B2944] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#6949FF] to-emerald-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div
                      className="pt-3 border-t border-[#ECECF6] dark:border-[#2B2944] flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenJourney(j.id)}
                        className="btn-pill-primary flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-extrabold cursor-pointer"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        <span>{t("Buka Peta Journey", "Open Journey Map")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(t(`Hapus Journey "${j.title}"?`, `Delete Journey "${j.title}"?`))) {
                            onDeleteJourney(j.id);
                          }
                        }}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-full border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                        title={t("Hapus Journey", "Delete Journey")}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : filtered.length === 0 ? (
        <div className="card-surface rounded-3xl border-dashed p-12 text-center space-y-3">
          <Library className="w-10 h-10 mx-auto text-[#6949FF]/60" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {quizzes.length === 0
              ? t(
                  "Belum ada kuis tersimpan. Yuk buat kuis pertamamu dari materi PDF/teks!",
                  "No saved quizzes yet. Create your first quiz from a PDF or notes!"
                )
              : t("Tidak ada kuis yang cocok dengan pencarian.", "No matching quizzes found.")}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((quiz) => {
            const saved = savedSessions[quiz.id];
            const cover = getQuizCover(quiz.id, quiz.title);
            return (
              <div
                key={quiz.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenStudySheet(quiz.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenStudySheet(quiz.id);
                  }
                }}
                className="group card-surface rounded-3xl overflow-hidden flex flex-col justify-between hover:border-[#6949FF]/60 hover:-translate-y-0.5 transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
              >
                {/* Quizzo-style Colorful Cover Banner */}
                <div
                  className={`relative h-24 bg-gradient-to-br ${cover.gradient} px-5 py-3 flex items-center justify-between overflow-hidden`}
                >
                  <div className="pointer-events-none absolute -right-6 -top-6 w-24 h-24 rounded-full bg-white/15" />
                  <div className="pointer-events-none absolute left-10 -bottom-8 w-20 h-20 rounded-full bg-white/10" />
                  <div className="relative w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center shadow-sm group-hover:scale-105 transition">
                    <QuizCoverIcon emoji={cover.emoji} variant="banner" className="w-6 h-6" />
                  </div>
                  <div className="relative flex flex-col items-end gap-1">
                    <span
                      className={`text-xs font-extrabold px-3 py-1 rounded-full backdrop-blur-sm ${cover.tagBg}`}
                    >
                      {quiz.question_count} {t("Soal", "Questions")}
                    </span>
                    <span className="text-[11px] font-bold text-white/90">
                      {quiz.play_count}x {t("dimainkan", "played")}
                    </span>
                  </div>
                </div>

                {/* Body */}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 dark:text-white text-base leading-snug line-clamp-2">
                      {quiz.title}
                    </h3>
                    {quiz.source_summary && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {quiz.source_summary}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F8F9FE] dark:bg-[#141326] border border-[#ECECF6] dark:border-[#2B2944]">
                        <Trophy className="w-3.5 h-3.5 text-amber-500" />
                        <span>Best: {quiz.best_score.toLocaleString(lang === "en" ? "en-US" : "id-ID")}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F8F9FE] dark:bg-[#141326] border border-[#ECECF6] dark:border-[#2B2944]">
                        <Target className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{t("Akurasi:", "Accuracy:")} {quiz.best_accuracy}%</span>
                      </span>
                    </div>
                  </div>

                  {/* Symmetric Action Rows */}
                  <div
                    className="pt-3 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {saved ? (
                      <>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onResumeQuiz(quiz.id)}
                            className="btn-pill-amber flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                            <span>
                              {t("Lanjutkan", "Resume")} ({saved.currentIdx + 1}/{saved.questions.length})
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onPlayQuiz(quiz.id)}
                            className="btn-pill-primary h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer shrink-0"
                            title={t("Mulai sesi baru dari soal 1", "Start a new session from question 1")}
                          >
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                            <span>{t("Baru", "New")}</span>
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenStudySheet(quiz.id)}
                            className="btn-pill-soft flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-bold whitespace-nowrap cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <span>Study Sheet</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShareTarget({ id: quiz.id, title: quiz.title })}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-full border border-[#ECECF6] dark:border-[#2B2944] text-slate-500 hover:text-[#6949FF] hover:border-[#6949FF]/40 transition cursor-pointer shrink-0"
                            title={t("Bagikan link kuis", "Share quiz link")}
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(t(`Hapus kuis "${quiz.title}"?`, `Delete quiz "${quiz.title}"?`))) {
                                onDeleteQuiz(quiz.id);
                              }
                            }}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-full border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                            title={t("Hapus kuis", "Delete quiz")}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onPlayQuiz(quiz.id)}
                          className="btn-pill-primary flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                          <span>{t("Main", "Play")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenStudySheet(quiz.id)}
                          className="btn-pill-soft flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-bold whitespace-nowrap cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5 shrink-0" />
                          <span>Study Sheet</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShareTarget({ id: quiz.id, title: quiz.title })}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-full border border-[#ECECF6] dark:border-[#2B2944] text-slate-500 hover:text-[#6949FF] hover:border-[#6949FF]/40 transition cursor-pointer shrink-0"
                          title={t("Bagikan link kuis", "Share quiz link")}
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(t(`Hapus kuis "${quiz.title}"?`, `Delete quiz "${quiz.title}"?`))) {
                              onDeleteQuiz(quiz.id);
                            }
                          }}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-full border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                          title={t("Hapus kuis", "Delete quiz")}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {shareTarget && (
        <ShareQuizModal
          quizId={shareTarget.id}
          quizTitle={shareTarget.title}
          onClose={() => setShareTarget(null)}
        />
      )}
    </div>
  );
}
