"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Crown,
  Info,
  Loader2,
  Lock,
  Play,
  Quote,
  Sparkles,
  Star,
} from "lucide-react";
import { BottomSheet } from "./BottomSheet";
import { MathText } from "./MathText";
import { hasQuestionVisual, QuestionVisual } from "./QuestionVisual";
import { getQuiz, startJourneyStage } from "@/lib/api";
import { getQuizCover } from "@/lib/quizCover";
import type { Journey, JourneyStage, QuizSet } from "@/lib/types";

interface JourneyMapViewProps {
  journey: Journey;
  onStartStageQuiz: (quiz: QuizSet, journey: Journey, stage: JourneyStage) => void;
  onOpenStageStudySheet: (quizId: string) => void;
}

const NODE_STEP_Y = 140;
const TOP_PAD = 136;
const BOTTOM_PAD = 104;
const CANVAS_W = 340;
const CENTER_X = CANVAS_W / 2;
const LETTERS = ["A", "B", "C", "D"];

function getNodeX(stageIndexFromBottom: number): number {
  const pattern = [0, -76, 0, 76];
  return CENTER_X + pattern[stageIndexFromBottom % pattern.length];
}

export function JourneyMapView({
  journey,
  onStartStageQuiz,
}: JourneyMapViewProps) {
  const [armedStageId, setArmedStageId] = useState<string | null>(null);
  const [infoModalStage, setInfoModalStage] = useState<JourneyStage | null>(null);
  const [studySheetStage, setStudySheetStage] = useState<JourneyStage | null>(null);
  const [studySheetQuiz, setStudySheetQuiz] = useState<QuizSet | null>(null);
  const [loadingStudySheet, setLoadingStudySheet] = useState(false);
  const [skipConfirmStage, setSkipConfirmStage] = useState<JourneyStage | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const activeNodeRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cover = getQuizCover(journey.id, journey.title);
  const stagesAsc = [...journey.stages].sort((a, b) => a.stage_order - b.stage_order);
  const totalCount = stagesAsc.length;
  const totalHeight = TOP_PAD + Math.max(0, totalCount - 1) * NODE_STEP_Y + BOTTOM_PAD;

  const nodes = stagesAsc.map((stage, idx) => ({
    stage,
    x: getNodeX(idx),
    y: TOP_PAD + (totalCount - 1 - idx) * NODE_STEP_Y,
  }));

  const firstUnfinished = stagesAsc.find((s) => s.status !== "completed");
  const activeStageId =
    stagesAsc.find((s) => s.status === "unlocked")?.id ||
    firstUnfinished?.id ||
    stagesAsc[0]?.id;

  const progressPct =
    journey.total_stages > 0
      ? Math.round((journey.completed_stages / journey.total_stages) * 100)
      : 0;

  useEffect(() => {
    const t = setTimeout(() => {
      activeNodeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => clearTimeout(t);
  }, [journey.id]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2800);
  };

  const launchStage = async (stage: JourneyStage) => {
    setSkipConfirmStage(null);
    setStartingId(stage.id);
    try {
      const quiz = await startJourneyStage(journey.id, stage.id);
      onStartStageQuiz(quiz, journey, stage);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Gagal menyiapkan soal Stage ini.");
    } finally {
      setStartingId(null);
    }
  };

  const openStudySheetForStage = async (stage: JourneyStage) => {
    if (!stage.quiz_id) {
      showToast("Mainkan Stage ini dulu untuk membuka Study Sheet.");
      return;
    }
    setStudySheetStage(stage);
    setStudySheetQuiz(null);
    setLoadingStudySheet(true);
    try {
      const full = await getQuiz(stage.quiz_id);
      setStudySheetQuiz(full);
    } catch {
      showToast("Gagal memuat Study Sheet Stage ini.");
      setStudySheetStage(null);
    } finally {
      setLoadingStudySheet(false);
    }
  };

  const handleNodeClick = (stage: JourneyStage) => {
    if (startingId) return;
    if (armedStageId !== stage.id) {
      setArmedStageId(stage.id);
      return;
    }
    if (stage.status === "locked") {
      setSkipConfirmStage(stage);
    } else {
      launchStage(stage);
    }
  };

  return (
    <div
      className="max-w-xl mx-auto"
      onClick={() => {
        if (armedStageId) setArmedStageId(null);
      }}
    >
      {/* Compact Sticky Top Title Bar */}
      <div className="sticky top-14 sm:top-16 z-40 -mx-3 sm:-mx-4 px-3 sm:px-4 py-2.5 bg-[#F8F9FE]/92 dark:bg-[#121121]/92 backdrop-blur-md border-b border-[#ECECF6] dark:border-[#2B2944]">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            
            <div className="min-w-0">
              <h1 className="text-sm font-black text-slate-900 dark:text-white truncate">
                {journey.title}
              </h1>
              <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                <span>
                  {journey.completed_stages}/{journey.total_stages} Stage
                </span>
                <span>•</span>
                <span>{progressPct}%</span>
              </div>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-xs font-extrabold shrink-0">
            <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
            <span>
              {journey.total_stars}/{journey.max_stars}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom-to-Top Curved Journey Canvas */}
      <div className="relative mx-auto mt-2" style={{ width: CANVAS_W, height: totalHeight }}>
        <svg
          width={CANVAS_W}
          height={totalHeight}
          viewBox={`0 0 ${CANVAS_W} ${totalHeight}`}
          className="pointer-events-none absolute inset-0"
        >
          {nodes.slice(0, -1).map((curr, i) => {
            const next = nodes[i + 1];
            const midY = (curr.y + next.y) / 2;
            const d = `M ${curr.x} ${curr.y} C ${curr.x} ${midY}, ${next.x} ${midY}, ${next.x} ${next.y}`;
            const isPassed = curr.stage.status === "completed";

            return (
              <path
                key={`${curr.stage.id}-${next.stage.id}`}
                d={d}
                fill="none"
                stroke={isPassed ? "#F59E0B" : "#6949FF"}
                strokeOpacity={isPassed ? 0.85 : 0.35}
                strokeWidth={6}
                strokeLinecap="round"
                strokeDasharray={isPassed ? undefined : "10 10"}
              />
            );
          })}
        </svg>

        {/* Stage Nodes */}
        {nodes.map(({ stage, x, y }) => {
          const isArmed = armedStageId === stage.id;
          const isBoss = stage.stage_type === "boss";
          const isCompleted = stage.status === "completed";
          const isUnlocked = stage.status === "unlocked";
          const isStarting = startingId === stage.id;

          let puckClasses =
            "bg-slate-200 dark:bg-[#272542] text-slate-500 dark:text-slate-400";
          let puckLip = "#171629";
          if (isBoss) {
            if (isCompleted) {
              puckClasses = "bg-[#F59E0B] text-slate-950";
              puckLip = "#B45309";
            } else if (isArmed) {
              puckClasses = "bg-[#DC2626] text-white";
              puckLip = "#991B1B";
            } else if (isUnlocked) {
              puckClasses = "bg-[#E11D48] text-white";
              puckLip = "#9F1239";
            } else {
              puckClasses = "bg-[#5C1929] text-rose-200/80";
              puckLip = "#380D18";
            }
          } else if (isArmed) {
            puckClasses = "bg-[#1F9D6B] text-white";
            puckLip = "#126B48";
          } else if (isCompleted) {
            puckClasses = "bg-[#F59E0B] text-slate-950";
            puckLip = "#B45309";
          } else if (isUnlocked) {
            puckClasses = "bg-[#6949FF] text-white";
            puckLip = "#4828D1";
          }

          return (
            <div
              key={stage.id}
              ref={stage.id === activeStageId ? activeNodeRef : undefined}
              style={{ left: x, top: y }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center ${
                isArmed ? "z-30" : "z-10"
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Solid Opaque Colored Pop-out Action Buttons (no opacity bleed-through, strictly above all stages) */}
              <div
                className={`pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 flex items-center gap-2 transition-all duration-200 ease-out z-50 ${
                  isArmed
                    ? "opacity-100 scale-100 translate-y-0"
                    : "opacity-0 scale-50 translate-y-8"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setInfoModalStage(stage)}
                  className={`${
                    isArmed ? "pointer-events-auto" : "pointer-events-none"
                  } inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#6949FF] hover:bg-[#7A5BFF] text-white text-[11px] font-extrabold shadow-[0_3px_0_#4828D1] whitespace-nowrap active:translate-y-0.5 cursor-pointer`}
                >
                  <Info className="w-3.5 h-3.5" />
                  <span>Info Materi</span>
                </button>

                <button
                  type="button"
                  onClick={() => openStudySheetForStage(stage)}
                  className={`${
                    isArmed ? "pointer-events-auto" : "pointer-events-none"
                  } inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-extrabold whitespace-nowrap active:translate-y-0.5 cursor-pointer ${
                    stage.quiz_id
                      ? "bg-[#0284C7] hover:bg-[#0EA5E9] text-white shadow-[0_3px_0_#0369A1]"
                      : "bg-[#334155] hover:bg-[#475569] text-slate-200 shadow-[0_3px_0_#1E293B]"
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Study Sheet</span>
                </button>
              </div>

              {/* 2-Layer 3D Tilted Puck Button: stationary dark base + bright top cap that presses down into it */}
              <div style={{ perspective: "460px" }}>
                <button
                  type="button"
                  disabled={startingId !== null}
                  onClick={() => handleNodeClick(stage)}
                  className="journey-puck-wrap relative w-[84px] h-[82px] cursor-pointer focus:outline-none"
                  title={isArmed ? `Klik lagi untuk mulai Stage ${stage.stage_order}` : stage.title}
                >
                  {/* Stationary 3D Dark Base (never moves) */}
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: puckLip }}
                    className="absolute inset-x-0 bottom-0 h-[74px] rounded-full"
                  />
                  {/* Bright Top Cap (slides cleanly down into the stationary base on press) */}
                  <span
                    className={`journey-puck-cap absolute inset-x-0 top-0 h-[74px] rounded-full flex items-center justify-center ${puckClasses}`}
                  >
                    {isStarting ? (
                      <Loader2 className="w-7 h-7 animate-spin" />
                    ) : isArmed ? (
                      <Play className="w-8 h-8 fill-current ml-0.5" />
                    ) : isCompleted ? (
                      <Check className="w-8 h-8 stroke-[3]" />
                    ) : isBoss ? (
                      <Crown className="w-8 h-8" />
                    ) : isUnlocked ? (
                      <Play className="w-7 h-7 fill-current ml-0.5" />
                    ) : (
                      <Lock className="w-6 h-6" />
                    )}
                  </span>
                </button>
              </div>

              {/* Stars + Compact Stage Title */}
              <div className="mt-2.5 flex flex-col items-center gap-0.5">
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      className={`w-3 h-3 ${
                        n <= stage.stars
                          ? "text-amber-400 fill-amber-400"
                          : "text-slate-300 fill-[#121121] dark:text-[#2B2944]"
                      }`}
                    />
                  ))}
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold max-w-[165px] truncate transition-colors ${
                    isArmed
                      ? "bg-[#1F9D6B] text-white shadow-sm"
                      : "bg-white/90 dark:bg-[#1B1A2E]/90 text-slate-700 dark:text-slate-200 border border-[#ECECF6] dark:border-[#2B2944]"
                  }`}
                >
                  {isArmed ? "Ketuk lagi untuk Mulai!" : `${stage.stage_order}. ${stage.title}`}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Swipe-Down BottomSheet: Info Materi */}
      <BottomSheet
        open={Boolean(infoModalStage)}
        onClose={() => setInfoModalStage(null)}
        subtitle={
          infoModalStage
            ? infoModalStage.stage_type === "boss"
              ? `Boss Stage · Stage ${infoModalStage.stage_order}`
              : `Stage ${infoModalStage.stage_order} · ~${infoModalStage.question_count} Soal`
            : undefined
        }
        title={infoModalStage?.title}
      >
        {infoModalStage && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#F8F9FE] dark:bg-[#141326] border border-[#ECECF6] dark:border-[#2B2944] p-4 space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#9D85FF]">
                Inti Materi Stage Ini
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {infoModalStage.summary}
              </p>
              {infoModalStage.key_points.length > 0 && (
                <ul className="flex flex-wrap gap-1.5 pt-1">
                  {infoModalStage.key_points.map((kp, i) => (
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

            <button
              type="button"
              disabled={startingId !== null}
              onClick={() => {
                const st = infoModalStage;
                setInfoModalStage(null);
                if (st.status === "locked") {
                  setSkipConfirmStage(st);
                } else {
                  launchStage(st);
                }
              }}
              className="btn-pill-primary w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-extrabold cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Mulai Stage {infoModalStage.stage_order}</span>
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Swipe-Down BottomSheet: Study Sheet Stage */}
      <BottomSheet
        open={Boolean(studySheetStage)}
        onClose={() => setStudySheetStage(null)}
        subtitle={
          studySheetStage
            ? `Study Sheet · Stage ${studySheetStage.stage_order}`
            : undefined
        }
        title={studySheetStage?.title}
        maxWidthClass="sm:max-w-2xl"
      >
        {loadingStudySheet ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-6 h-6 animate-spin text-[#6949FF]" />
            <span>Memuat Study Sheet...</span>
          </div>
        ) : studySheetQuiz ? (
          <div className="space-y-4">
            {studySheetQuiz.questions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] p-4 space-y-3"
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-extrabold">Soal {idx + 1}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#1B1A2E] text-[11px] font-bold">
                    {q.question_type === "true_false"
                      ? "Benar / Salah"
                      : q.question_type === "short_answer"
                      ? "Isian Singkat"
                      : q.question_type === "essay"
                      ? "Essay"
                      : "Pilihan Ganda"}
                  </span>
                </div>

                <div className="text-sm font-bold text-slate-900 dark:text-white leading-relaxed">
                  <MathText text={q.question} />
                </div>

                {hasQuestionVisual(q) && (
                  <div className="max-w-sm">
                    <QuestionVisual question={q} compact />
                  </div>
                )}

                {q.question_type !== "essay" && q.question_type !== "short_answer" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt, oi) => {
                      const isCorrect = oi === q.correct_index;
                      const label =
                        q.question_type === "true_false" ? `${oi + 1}` : LETTERS[oi] || `${oi + 1}`;
                      return (
                        <div
                          key={oi}
                          className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 ${
                            isCorrect
                              ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 font-bold"
                              : "border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          <span className="font-bold shrink-0">{label}.</span>
                          <div className="flex-1">
                            <MathText text={opt} inline />
                          </div>
                          {isCorrect && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                    <strong>Kunci / Jawaban Ideal: </strong>
                    <MathText text={q.model_answer || q.accepted_answers?.[0] || "-"} />
                  </div>
                )}

                <div className="text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-[#ECECF6] dark:border-[#2B2944]">
                  <strong className="text-slate-900 dark:text-white">Pembahasan: </strong>
                  <MathText text={q.explanation} />
                </div>

                {q.source_excerpt && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
                    <Quote className="w-3 h-3 text-[#6949FF] shrink-0 mt-0.5" />
                    <span>{q.source_excerpt}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : null}
      </BottomSheet>

      {/* Friendly Skip-Stage Warning Alert Modal */}
      {skipConfirmStage && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSkipConfirmStage(null)}
        >
          <div
            className="w-full max-w-sm card-surface rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                Stage Sebelumnya Belum Selesai
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Kamu belum menyelesaikan{" "}
                <strong>Stage {firstUnfinished?.stage_order ?? 1}</strong>. Yakin ingin
                langsung lompat ke{" "}
                <strong>Stage {skipConfirmStage.stage_order}</strong>?
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setSkipConfirmStage(null)}
                className="btn-pill-soft h-10 text-xs font-extrabold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => launchStage(skipConfirmStage)}
                className="btn-pill-amber h-10 text-xs font-extrabold cursor-pointer"
              >
                Tetap Lompat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Bottom Toast */}
      <div
        aria-live="polite"
        className={`fixed inset-x-0 bottom-20 sm:bottom-6 z-40 px-4 flex justify-center pointer-events-none transition-all duration-300 ${
          toastMsg ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
        }`}
      >
        {toastMsg && (
          <div className="px-4 py-2.5 rounded-full bg-slate-900/95 dark:bg-[#1B1A2E]/95 border border-[#6949FF]/40 text-white text-xs font-bold shadow-xl">
            {toastMsg}
          </div>
        )}
      </div>
    </div>
  );
}
