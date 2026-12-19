"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  Crown,
  Loader2,
  Lock,
  Play,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { startJourneyStage } from "@/lib/api";
import { getQuizCover } from "@/lib/quizCover";
import type { Journey, JourneyStage, QuizSet } from "@/lib/types";

interface JourneyMapViewProps {
  journey: Journey;
  onStartStageQuiz: (quiz: QuizSet, journey: Journey, stage: JourneyStage) => void;
  onOpenStageStudySheet: (quizId: string) => void;
  onBack: () => void;
}

const OFFSETS = ["translate-x-0", "-translate-x-10 sm:-translate-x-16", "translate-x-0", "translate-x-10 sm:translate-x-16"];

export function JourneyMapView({
  journey,
  onStartStageQuiz,
  onOpenStageStudySheet,
  onBack,
}: JourneyMapViewProps) {
  const [selectedStage, setSelectedStage] = useState<JourneyStage | null>(() => {
    return (
      journey.stages.find((s) => s.status === "unlocked") ||
      journey.stages[0] ||
      null
    );
  });
  const [startingId, setStartingId] = useState<string | null>(null);
  const [stageError, setStageError] = useState<string | null>(null);

  const cover = getQuizCover(journey.id, journey.title);
  const progressPct =
    journey.total_stages > 0
      ? Math.round((journey.completed_stages / journey.total_stages) * 100)
      : 0;

  const firstUnfinishedStage = journey.stages.find((s) => s.status !== "completed");

  const handleLaunchStage = async (stage: JourneyStage) => {
    setStageError(null);
    setStartingId(stage.id);
    try {
      const quiz = await startJourneyStage(journey.id, stage.id);
      onStartStageQuiz(quiz, journey, stage);
    } catch (e) {
      setStageError(e instanceof Error ? e.message : "Gagal menyiapkan soal Stage ini.");
    } finally {
      setStartingId(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Back Button */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-[#6949FF] transition cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Kembali ke Library</span>
      </button>

      {/* Journey Hero Progress Banner */}
      <div
        className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ${cover.gradient} p-5 sm:p-7 text-white shadow-xl`}
      >
        <div className="pointer-events-none absolute -right-10 -top-10 w-40 h-40 rounded-full bg-white/15" />
        <div className="relative space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/25 backdrop-blur-sm flex items-center justify-center text-2xl shrink-0">
                {cover.emoji}
              </div>
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/85">
                  Mode Journey · {journey.total_stages} Stage
                </div>
                <h1 className="text-xl sm:text-2xl font-black leading-snug">
                  {journey.title}
                </h1>
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/25 backdrop-blur-sm text-xs font-extrabold shrink-0">
              <Star className="w-4 h-4 text-amber-300 fill-amber-300" />
              <span>
                {journey.total_stars} / {journey.max_stars}
              </span>
            </div>
          </div>

          {journey.summary && (
            <p className="text-xs sm:text-sm text-white/90 leading-relaxed">
              {journey.summary}
            </p>
          )}

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold text-white/90">
              <span>
                {journey.completed_stages} dari {journey.total_stages} Stage selesai
              </span>
              <span>{progressPct}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-black/25 overflow-hidden">
              <div
                className="h-full rounded-full bg-white transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Selected Stage Warm-Up Card ("Inti Materi Stage Ini") */}
      {selectedStage && (
        <div className="card-surface rounded-3xl p-5 sm:p-6 space-y-4 border-2 border-[#6949FF]/40">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
                <span
                  className={`px-2.5 py-0.5 rounded-full ${
                    selectedStage.stage_type === "boss"
                      ? "bg-amber-500/20 text-amber-600 dark:text-amber-300"
                      : "bg-[#6949FF]/15 text-[#6949FF] dark:text-[#C4B5FF]"
                  }`}
                >
                  {selectedStage.stage_type === "boss"
                    ? `👑 Boss Stage · Stage ${selectedStage.stage_order}`
                    : `Stage ${selectedStage.stage_order}`}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  ~{selectedStage.question_count} Soal
                </span>
                {selectedStage.play_count > 0 && (
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Best {selectedStage.best_accuracy}%
                  </span>
                )}
              </div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white mt-1">
                {selectedStage.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedStage(null)}
              className="p-1.5 rounded-full text-slate-400 hover:bg-slate-200/60 dark:hover:bg-[#2B2944] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Skip-Stage Friendly Warning Alert */}
          {selectedStage.status === "locked" && firstUnfinishedStage && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
              <span>
                Kamu belum menyelesaikan{" "}
                <strong>Stage {firstUnfinishedStage.stage_order}</strong> (
                {firstUnfinishedStage.title}). Kamu tetap bisa lompat ke Stage ini jika ingin
                langsung mempelajarinya!
              </span>
            </div>
          )}

          {/* Inti Materi Stage Ini */}
          <div className="rounded-2xl bg-[#F8F9FE] dark:bg-[#141326] border border-[#ECECF6] dark:border-[#2B2944] p-4 space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#9D85FF]">
              Inti Materi Stage Ini (Pemanasan)
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {selectedStage.summary}
            </p>
            {selectedStage.key_points.length > 0 && (
              <ul className="flex flex-wrap gap-1.5 pt-1">
                {selectedStage.key_points.map((kp, i) => (
                  <li
                    key={i}
                    className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white dark:bg-[#1B1A2E] border border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-300"
                  >
                    • {kp}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {stageError && (
            <p className="text-xs font-bold text-rose-500">⚠️ {stageError}</p>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              disabled={startingId !== null}
              onClick={() => handleLaunchStage(selectedStage)}
              className={`flex-1 h-11 inline-flex items-center justify-center gap-2 px-5 text-sm font-extrabold cursor-pointer disabled:opacity-60 ${
                selectedStage.status === "locked" ? "btn-pill-amber" : "btn-pill-primary"
              }`}
            >
              {startingId === selectedStage.id ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menyiapkan Soal Stage {selectedStage.stage_order}...</span>
                </>
              ) : selectedStage.quiz_id ? (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Mainkan Stage {selectedStage.stage_order}</span>
                </>
              ) : selectedStage.status === "locked" ? (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Tetap Lompat &amp; Mulai Stage {selectedStage.stage_order}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Mulai Stage {selectedStage.stage_order}</span>
                </>
              )}
            </button>

            {selectedStage.quiz_id && (
              <button
                type="button"
                onClick={() => onOpenStageStudySheet(selectedStage.quiz_id!)}
                className="btn-pill-soft h-11 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-extrabold cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                <span>Study Sheet</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Winding Stepping-Stones Path */}
      <div className="relative py-6 flex flex-col items-center gap-7">
        {/* Vertical Spine */}
        <div className="pointer-events-none absolute top-10 bottom-10 left-1/2 -translate-x-1/2 w-1.5 rounded-full bg-slate-200 dark:bg-[#2B2944]" />

        {journey.stages.map((st, idx) => {
          const offset = OFFSETS[idx % OFFSETS.length];
          const isSelected = selectedStage?.id === st.id;
          const isBoss = st.stage_type === "boss";
          const isCompleted = st.status === "completed";
          const isUnlocked = st.status === "unlocked";

          let nodeStyle =
            "bg-slate-200 dark:bg-[#25233D] text-slate-500 dark:text-slate-400 border-b-4 border-slate-300 dark:border-[#18172B]";
          if (isCompleted) {
            nodeStyle =
              "bg-emerald-500 text-white border-b-4 border-emerald-700 shadow-lg shadow-emerald-500/30";
          } else if (isUnlocked) {
            nodeStyle = isBoss
              ? "bg-amber-500 text-slate-950 border-b-4 border-amber-700 shadow-lg shadow-amber-500/35"
              : "bg-[#6949FF] text-white border-b-4 border-[#4828D1] shadow-lg shadow-[#6949FF]/40";
          }

          return (
            <div
              key={st.id}
              className={`relative z-10 flex flex-col items-center gap-2 transition-transform ${offset}`}
            >
              <button
                type="button"
                onClick={() => {
                  setStageError(null);
                  setSelectedStage(st);
                }}
                className={`relative w-20 h-20 rounded-full flex flex-col items-center justify-center transition-all cursor-pointer active:translate-y-0.5 ${nodeStyle} ${
                  isSelected ? "ring-4 ring-[#6949FF]/50 scale-105" : "hover:scale-105"
                }`}
              >
                {isUnlocked && (
                  <span className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-[#6949FF]/50 animate-ping opacity-30" />
                )}
                {isCompleted ? (
                  <Check className="w-8 h-8 stroke-[3]" />
                ) : isBoss ? (
                  <Crown className="w-8 h-8" />
                ) : isUnlocked ? (
                  <Play className="w-7 h-7 fill-current ml-0.5" />
                ) : (
                  <Lock className="w-6 h-6" />
                )}
              </button>

              {/* Stars Row */}
              <div className="flex items-center gap-0.5">
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    className={`w-3.5 h-3.5 ${
                      n <= st.stars
                        ? "text-amber-400 fill-amber-400"
                        : "text-slate-300 dark:text-[#2B2944]"
                    }`}
                  />
                ))}
              </div>

              {/* Stage Label Pill */}
              <button
                type="button"
                onClick={() => {
                  setStageError(null);
                  setSelectedStage(st);
                }}
                className="px-3 py-1 rounded-full card-surface text-xs font-extrabold text-slate-800 dark:text-slate-100 max-w-[210px] truncate cursor-pointer hover:border-[#6949FF]/50"
              >
                {st.stage_order}. {st.title}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
