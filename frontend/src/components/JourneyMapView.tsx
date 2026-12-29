"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Info,
  Loader2,
  Lock,
  Navigation,
  Pencil,
  Play,
  Quote,
  Sparkles,
  Star,
  StopCircle,
  Trophy,
} from "lucide-react";
import { BottomSheet } from "./BottomSheet";
import { MathText } from "./MathText";
import { QuizCoverIcon } from "./QuizCoverIcon";
import { QuizQuestionEditor } from "./QuizQuestionEditor";
import { ExplanationImages, hasQuestionVisual, QuestionVisual } from "./QuestionVisual";
import { getQuiz, startJourneyStage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  estimateStageRemaining,
  formatEtaClock,
  formatEtaRemaining,
  recordTimingSample,
} from "@/lib/etaEstimator";
import { getQuizCover } from "@/lib/quizCover";
import type { Journey, JourneyStage, QuizSet } from "@/lib/types";

interface JourneyMapViewProps {
  journey: Journey;
  onStartStageQuiz: (quiz: QuizSet, journey: Journey, stage: JourneyStage) => void;
  onOpenStageStudySheet: (quizId: string) => void;
  bgStageGen?: {
    active: boolean;
    journeyId: string;
    stageId: string;
    elapsedSec: number;
    attemptInfo: string | null;
  } | null;
  onLaunchStage?: (journey: Journey, stage: JourneyStage) => void;
  onCancelStageLaunch?: () => void;
}

function buildMapPages(stages: JourneyStage[], pageSize = STAGES_PER_MAP): JourneyStage[][] {
  if (stages.length === 0) return [[]];
  const pages: JourneyStage[][] = [];
  for (let i = 0; i < stages.length; i += pageSize) {
    pages.push(stages.slice(i, i + pageSize));
  }
  if (pages.length >= 2) {
    const last = pages[pages.length - 1];
    const prev = pages[pages.length - 2];
    const lastIsSingleBoss = last.length === 1 && last[0].stage_type === "boss";
    if (lastIsSingleBoss) {
      // 12 regular + 1 boss = 13: keep together on a single map!
      pages[pages.length - 2] = [...prev, ...last];
      pages.pop();
    } else if (last.length < 4 && prev.length > 4) {
      // Ensure Boss page always has at least 4 stages by borrowing from the previous page
      const need = 4 - last.length;
      const take = Math.min(need, prev.length - 4);
      if (take > 0) {
        const moved = prev.slice(prev.length - take);
        pages[pages.length - 2] = prev.slice(0, prev.length - take);
        pages[pages.length - 1] = [...moved, ...last];
      }
    }
  }
  return pages;
}

function getChapterKey(stage: JourneyStage): string | null {
  if (stage.stage_type === "boss") return null;
  const raw = stage.title.replace(/^Stage\s+\d+\s*:\s*/i, "").trim();
  // Match "File.pdf (Bagian 1/3)" -> "File.pdf"
  const filePart = raw.replace(/\s*\(Bagian\s+\d+(?:\/\d+)?\)\s*$/i, "").trim();
  if (filePart !== raw && filePart.length >= 2) return filePart;
  // Match explicit "Bab 1", "Chapter 2", "Unit 3", "Modul 1"
  const babMatch = raw.match(/\b((?:Bab|Chapter|Unit|Modul|Pertemuan)\s+[A-Z0-9IVX]+)\b/i);
  if (babMatch) return babMatch[1];
  return null;
}

const STAGES_PER_MAP = 12;
const NODE_STEP_Y = 148;
const TOP_PAD = 172;
const BOTTOM_PAD = 128;
const CANVAS_W = 356;
const CENTER_X = CANVAS_W / 2;
const LETTERS = ["A", "B", "C", "D"];

function getNodeX(stageIndexFromBottom: number): number {
  const pattern = [0, -76, 0, 76];
  return CENTER_X + pattern[stageIndexFromBottom % pattern.length];
}

function hashJourneySeed(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
}

interface JourneyBiome {
  bgStyle: string;
  darkBgStyle: string;
  patternColor: string;
  headerBg: string;
  progressFill: string;
}

const JOURNEY_BIOMES: JourneyBiome[] = [
  {
    // 0: Kosmos Ungu
    bgStyle:
      "bg-[linear-gradient(180deg,rgba(105,73,255,0.08)_0%,rgba(139,92,246,0.10)_45%,rgba(236,72,153,0.06)_80%,transparent_100%)]",
    darkBgStyle:
      "dark:bg-[linear-gradient(180deg,rgba(105,73,255,0.14)_0%,rgba(139,92,246,0.16)_45%,rgba(236,72,153,0.08)_80%,transparent_100%)]",
    patternColor: "text-[#6949FF]/22 dark:text-[#A78BFA]/22",
    headerBg:
      "bg-gradient-to-r from-[#EFEAFF] via-[#E8E2FF] to-[#F5E8FF] dark:from-[#261E4D] dark:via-[#221B44] dark:to-[#2C1A3B]",
    progressFill: "bg-[#6949FF] dark:bg-[#A78BFA]",
  },
  {
    // 1: Hutan Zamrud
    bgStyle:
      "bg-[linear-gradient(180deg,rgba(16,185,129,0.09)_0%,rgba(20,184,166,0.10)_45%,rgba(132,204,22,0.06)_80%,transparent_100%)]",
    darkBgStyle:
      "dark:bg-[linear-gradient(180deg,rgba(16,185,129,0.14)_0%,rgba(20,184,166,0.15)_45%,rgba(132,204,22,0.07)_80%,transparent_100%)]",
    patternColor: "text-emerald-500/22 dark:text-emerald-400/20",
    headerBg:
      "bg-gradient-to-r from-[#E6F8F1] via-[#DFF5EC] to-[#EDF9E5] dark:from-[#13382B] dark:via-[#14332C] dark:to-[#1E3522]",
    progressFill: "bg-emerald-600 dark:bg-emerald-400",
  },
  {
    // 2: Samudra Biru
    bgStyle:
      "bg-[linear-gradient(180deg,rgba(14,165,233,0.09)_0%,rgba(59,130,246,0.10)_45%,rgba(99,102,241,0.06)_80%,transparent_100%)]",
    darkBgStyle:
      "dark:bg-[linear-gradient(180deg,rgba(14,165,233,0.14)_0%,rgba(59,130,246,0.15)_45%,rgba(99,102,241,0.08)_80%,transparent_100%)]",
    patternColor: "text-sky-500/22 dark:text-sky-400/20",
    headerBg:
      "bg-gradient-to-r from-[#E6F3FF] via-[#DFEEFF] to-[#EAEBFF] dark:from-[#132C44] dark:via-[#172845] dark:to-[#202348]",
    progressFill: "bg-sky-600 dark:bg-sky-400",
  },
  {
    // 3: Senja Emas
    bgStyle:
      "bg-[linear-gradient(180deg,rgba(245,158,11,0.09)_0%,rgba(249,115,22,0.10)_45%,rgba(244,63,94,0.06)_80%,transparent_100%)]",
    darkBgStyle:
      "dark:bg-[linear-gradient(180deg,rgba(245,158,11,0.14)_0%,rgba(249,115,22,0.14)_45%,rgba(244,63,94,0.08)_80%,transparent_100%)]",
    patternColor: "text-amber-500/22 dark:text-amber-400/20",
    headerBg:
      "bg-gradient-to-r from-[#FFF4E0] via-[#FFECD2] to-[#FFE8E8] dark:from-[#382613] dark:via-[#3B2316] dark:to-[#3A1C26]",
    progressFill: "bg-amber-600 dark:bg-amber-400",
  },
  {
    // 4: Sakura Pink
    bgStyle:
      "bg-[linear-gradient(180deg,rgba(236,72,153,0.09)_0%,rgba(244,63,94,0.09)_45%,rgba(168,85,247,0.06)_80%,transparent_100%)]",
    darkBgStyle:
      "dark:bg-[linear-gradient(180deg,rgba(236,72,153,0.14)_0%,rgba(244,63,94,0.13)_45%,rgba(168,85,247,0.08)_80%,transparent_100%)]",
    patternColor: "text-pink-500/22 dark:text-pink-400/20",
    headerBg:
      "bg-gradient-to-r from-[#FCE8F3] via-[#FDE6EE] to-[#F3E8FF] dark:from-[#3B1931] dark:via-[#3B1829] dark:to-[#2C1A3F]",
    progressFill: "bg-pink-600 dark:bg-pink-400",
  },
];

function BossArenaBadge({
  isArmed,
  nodeX,
  y,
}: {
  isArmed: boolean;
  nodeX: number;
  y: number;
}) {
  return (
    <div
      aria-hidden="true"
      style={{
        left: nodeX,
        top: isArmed ? y - 104 : y - 52,
        transitionTimingFunction: "cubic-bezier(0.34, 1.45, 0.64, 1)",
      }}
      className={`pointer-events-none select-none absolute -translate-x-1/2 -translate-y-10 flex flex-col items-center transition-all duration-300 ${isArmed ? "z-30 scale-105" : "z-20 scale-100"
        }`}
    >
      <div
        className={`px-3 py-0.5 rounded-lg bg-gradient-to-r from-rose-500 via-amber-500 to-rose-500 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1 border whitespace-nowrap transition-all duration-300 ${isArmed
            ? "border-amber-200 ring-2 ring-amber-300/70 shadow-[0_0_16px_rgba(251,191,36,0.55)] animate-custom-pulse"
            : "border-white/30"
          }`}
      >
        <Crown className="w-3 h-3" />
        <span>Boss Arena</span>
      </div>
    </div>
  );
}

export function JourneyMapView({
  journey,
  onStartStageQuiz,
  bgStageGen,
  onLaunchStage,
  onCancelStageLaunch,
}: JourneyMapViewProps) {
  const { lang, t } = useI18n();
  const [armedStageId, setArmedStageId] = useState<string | null>(null);
  const [infoModalStage, setInfoModalStage] = useState<JourneyStage | null>(null);
  const [studySheetStage, setStudySheetStage] = useState<JourneyStage | null>(null);
  const [studySheetQuiz, setStudySheetQuiz] = useState<QuizSet | null>(null);
  const [loadingStudySheet, setLoadingStudySheet] = useState(false);
  const [editWarnStage, setEditWarnStage] = useState<JourneyStage | null>(null);
  const [editStage, setEditStage] = useState<JourneyStage | null>(null);
  const [editStageQuiz, setEditStageQuiz] = useState<QuizSet | null>(null);
  const [loadingEditStage, setLoadingEditStage] = useState(false);
  const [stageStatsOpen, setStageStatsOpen] = useState(true);
  const [skipConfirmStage, setSkipConfirmStage] = useState<JourneyStage | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [startingStage, setStartingStage] = useState<JourneyStage | null>(null);
  const [stageElapsedSec, setStageElapsedSec] = useState(0);
  const [stageAttemptInfo, setStageAttemptInfo] = useState<string | null>(null);
  const [currentMapIndex, setCurrentMapIndex] = useState<number>(0);
  const [stageErrorModal, setStageErrorModal] = useState<{
    stage: JourneyStage;
    message: string;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const activeNodeRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageAbortRef = useRef<AbortController | null>(null);
  const stageCancelledRef = useRef(false);

  const cover = getQuizCover(journey.id, journey.title);
  const journeySeed = hashJourneySeed(`${journey.id}:${journey.title}`);
  const biome = JOURNEY_BIOMES[journeySeed % JOURNEY_BIOMES.length];
  const stagesAsc = [...journey.stages].sort((a, b) => a.stage_order - b.stage_order);
  const mapPages = buildMapPages(stagesAsc, STAGES_PER_MAP);
  const totalMaps = mapPages.length;
  const safeMapIndex = Math.min(currentMapIndex, totalMaps - 1);
  const visibleStages = mapPages[safeMapIndex] || stagesAsc;
  const totalCount = visibleStages.length;
  const totalHeight = TOP_PAD + Math.max(0, totalCount - 1) * NODE_STEP_Y + BOTTOM_PAD;

  const nodes = visibleStages.map((stage, idx) => ({
    stage,
    x: getNodeX(idx),
    y: TOP_PAD + (totalCount - 1 - idx) * NODE_STEP_Y,
  }));

  // Determine chapter/section divider markers next to stages for multi-chapter or large journeys
  const chapterMarkerById = new Map<string, string>();
  if (stagesAsc.length >= 6) {
    let prevKey: string | null = null;
    stagesAsc.forEach((s, i) => {
      if (s.stage_type === "boss") return;
      const key = getChapterKey(s);
      if (key && key !== prevKey) {
        chapterMarkerById.set(s.id, key);
        prevKey = key;
      } else if (!key && totalMaps > 1 && i > 0) {
        const pageStart = mapPages.some((p) => p[0]?.id === s.id);
        if (pageStart) {
          chapterMarkerById.set(s.id, `Mulai Stage ${s.stage_order}`);
        }
      }
    });
  }

  const firstUnfinished = stagesAsc.find((s) => s.status !== "completed");
  const isBossArmed = nodes.some(
    ({ stage }) => stage.id === armedStageId && stage.stage_type === "boss"
  );
  const activeStageId =
    [...stagesAsc].reverse().find((s) => s.status === "unlocked")?.id ||
    firstUnfinished?.id ||
    stagesAsc[0]?.id;

  const progressPct =
    journey.total_stages > 0
      ? Math.round((journey.completed_stages / journey.total_stages) * 100)
      : 0;

  useEffect(() => {
    const foundPage = mapPages.findIndex((p) => p.some((s) => s.id === activeStageId));
    setCurrentMapIndex(foundPage >= 0 ? foundPage : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journey.id]);

  const switchMap = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(totalMaps - 1, nextIdx));
    setArmedStageId(null);
    setCurrentMapIndex(clamped);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    const t = setTimeout(() => {
      activeNodeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => clearTimeout(t);
  }, [journey.id]);

  useEffect(() => {
    if (!startingStage) {
      setStageElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    setStageElapsedSec(0);
    const id = setInterval(() => {
      setStageElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [startingStage]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      stageAbortRef.current?.abort();
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2800);
  };

  const activeGenStageId =
    bgStageGen && bgStageGen.active && bgStageGen.journeyId === journey.id
      ? bgStageGen.stageId
      : startingId;
  const activeGenStage =
    bgStageGen && bgStageGen.active && bgStageGen.journeyId === journey.id
      ? stagesAsc.find((s) => s.id === bgStageGen.stageId) || null
      : startingStage;
  const effectiveElapsedSec =
    bgStageGen && bgStageGen.active && bgStageGen.journeyId === journey.id
      ? bgStageGen.elapsedSec
      : stageElapsedSec;
  const effectiveAttemptInfo =
    bgStageGen && bgStageGen.active && bgStageGen.journeyId === journey.id
      ? bgStageGen.attemptInfo
      : stageAttemptInfo;

  const cancelStageLaunch = () => {
    if (onCancelStageLaunch) {
      onCancelStageLaunch();
      return;
    }
    stageCancelledRef.current = true;
    stageAbortRef.current?.abort();
    setStartingId(null);
    setStartingStage(null);
    setStageAttemptInfo(null);
  };

  const launchStage = async (stage: JourneyStage) => {
    setSkipConfirmStage(null);
    setStageErrorModal(null);
    if (onLaunchStage) {
      onLaunchStage(journey, stage);
      return;
    }
    setStartingId(stage.id);
    setStageAttemptInfo(null);
    stageCancelledRef.current = false;

    const needsGeneration = !stage.quiz_id;
    if (needsGeneration) {
      setStartingStage(stage);
    }

    const maxAttempts = 3;
    const genStartMs = Date.now();
    try {
      let lastErr: unknown = null;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (stageCancelledRef.current) return;
        const controller = new AbortController();
        stageAbortRef.current = controller;
        try {
          if (attempt > 1) {
            setStageAttemptInfo(`Mencoba ulang (${attempt}/${maxAttempts})...`);
          }
          const quiz = await startJourneyStage(journey.id, stage.id, controller.signal);
          if (stageCancelledRef.current) return;
          if (needsGeneration) {
            recordTimingSample(
              "stage",
              (Date.now() - genStartMs) / 1000,
              Math.max(1, quiz.questions.length || stage.question_count),
              journey.visual_mode !== "none"
            );
          }
          onStartStageQuiz(quiz, journey, stage);
          return;
        } catch (e) {
          if (stageCancelledRef.current || (e as Error).name === "AbortError") {
            return;
          }
          lastErr = e;
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 1500 * attempt));
          }
        }
      }
      if (!stageCancelledRef.current) {
        setStageErrorModal({
          stage,
          message:
            lastErr instanceof Error ? lastErr.message : "Gagal menyiapkan soal Stage ini.",
        });
      }
    } finally {
      setStartingId(null);
      setStartingStage(null);
      setStageAttemptInfo(null);
    }
  };

  const openEditStage = async (stage: JourneyStage) => {
    setEditWarnStage(null);
    if (!stage.quiz_id) {
      showToast("Mainkan Stage ini dulu untuk membuat soal sebelum mengedit.");
      return;
    }
    setEditStage(stage);
    setEditStageQuiz(null);
    setLoadingEditStage(true);
    try {
      const full = await getQuiz(stage.quiz_id);
      setEditStageQuiz(full);
    } catch {
      showToast("Gagal memuat soal Stage ini untuk diedit.");
      setEditStage(null);
    } finally {
      setLoadingEditStage(false);
    }
  };

  const handleRequestEditStage = (stage: JourneyStage) => {
    if (!stage.quiz_id) {
      showToast("Mainkan Stage ini dulu untuk membuat soal sebelum mengedit.");
      return;
    }
    if (stage.status !== "completed") {
      setEditWarnStage(stage);
      return;
    }
    openEditStage(stage);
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
    if (activeGenStageId) return;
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
      className="-mx-3 sm:-mx-4 -mt-4 sm:-mt-8 pb-6"
      onClick={() => {
        if (armedStageId) setArmedStageId(null);
      }}
    >
      {/* Full-Bleed Soft Matte Sticky Header (No Left/Right Margins, Eye-Friendly) */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          activeNodeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
        className={`sticky top-[calc(3.5rem+env(safe-area-inset-top,0px))] sm:top-[calc(4rem+env(safe-area-inset-top,0px))] z-40 relative overflow-hidden px-4 sm:px-6 py-3.5 text-slate-900 dark:text-white border-b border-black/5 dark:border-white/10 shadow-sm ${biome.headerBg}`}>
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute right-4 bottom-1 opacity-15 rotate-12"
        >
          <QuizCoverIcon emoji={cover.emoji} variant="surface" className="w-12 h-12" strokeWidth={2} />
        </div>

        <div className="relative z-10 max-w-xl mx-auto">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/80 dark:bg-white/15 backdrop-blur-sm flex items-center justify-center shrink-0 shadow-sm">
                <QuizCoverIcon emoji={cover.emoji} variant="surface" className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                  {journey.title}
                </h1>
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-white/75">
                  <span>
                    {journey.completed_stages}/{journey.total_stages} Stage
                  </span>
                  {totalMaps > 1 && (
                    <>
                      <span>•</span>
                      <span>
                        Map {safeMapIndex + 1}/{totalMaps}
                      </span>
                    </>
                  )}
                  <span>•</span>
                  <span>{progressPct}%</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/75 dark:bg-black/25 backdrop-blur-sm text-amber-600 dark:text-amber-300 text-xs font-extrabold shadow-xs">
                <Star className="w-3.5 h-3.5 text-amber-500 dark:text-amber-300 fill-amber-400" />
                <span>
                  {journey.total_stars}/{journey.max_stars}
                </span>
              </div>

            </div>
          </div>

          <div className="mt-2.5 h-1.5 w-full rounded-md bg-black/10 dark:bg-black/25 overflow-hidden">
            <div
              className={`h-full rounded-md transition-all duration-500 ${biome.progressFill}`}
              style={{ width: `${Math.max(4, progressPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Full-Bleed Bottom-to-Top Curved Journey Canvas with Subtle Star & Sparkle Texture */}
      <div className={`relative w-full overflow-hidden ${biome.bgStyle} ${biome.darkBgStyle}`}>
        {/* Stacked Next-Map Portal Card at the Top when more stages exist */}
        {safeMapIndex < totalMaps - 1 && (() => {
          const nextPage = mapPages[safeMapIndex + 1] || [];
          const nextStart = nextPage[0]?.stage_order ?? 1;
          const nextEnd = nextPage[nextPage.length - 1]?.stage_order ?? nextStart;
          const remaining = mapPages
            .slice(safeMapIndex + 1)
            .reduce((acc, p) => acc + p.length, 0);
          return (
            <div className="relative z-20 max-w-sm mx-auto pt-6 px-4">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  switchMap(safeMapIndex + 1);
                }}
                className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-white/90 dark:bg-[#1B1A2E]/90 hover:border-[#6949FF]/50 backdrop-blur-sm px-4 py-3 flex items-center justify-between gap-3 shadow-sm transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0 text-left">
                  <div className="w-9 h-9 rounded-xl bg-[#6949FF]/12 dark:bg-[#6949FF]/25 text-[#6949FF] dark:text-[#C4B5FF] flex items-center justify-center shrink-0">
                    <ChevronUp className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                      Map {safeMapIndex + 2}/{totalMaps} · Stage {nextStart}–{nextEnd}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {t(`Masih ada ${remaining} stage berikutnya`, `${remaining} more stage(s) ahead`)}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-extrabold text-[#6949FF] dark:text-[#C4B5FF] shrink-0">
                  {t("Lanjut ↑", "Next ↑")}
                </span>
              </button>
            </div>
          );
        })()}
        {/* Repeating Star & Sparkle Pattern Texture with Gentle Parallax Drift & Asynchronous Twinkle */}
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 overflow-hidden"
          style={{
            maskImage:
              "linear-gradient(to bottom, transparent 0%, black 12%, black 85%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent 0%, black 12%, black 85%, transparent 100%)",
          }}
        >
          {/* Layer A: Primary 4-point sparkles + soft dust */}
          <svg
            className={`journey-star-drift-a absolute -inset-9 w-[calc(100%+4.5rem)] h-[calc(100%+4.5rem)] ${biome.patternColor}`}
          >
            <defs>
              <pattern
                id={`star-tex-a-${journey.id}`}
                width="220"
                height="220"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M34 26L35.6 29.8L39.4 31.4L35.6 33L34 36.8L32.4 33L28.6 31.4L32.4 29.8L34 26Z"
                  fill="currentColor"
                  className="journey-twinkle-bright"
                  style={{ animationDuration: "3.9s", animationDelay: "0s" }}
                />
                <path
                  d="M96 146L97.5 149.4L100.9 150.9L97.5 152.4L96 155.8L94.5 152.4L91.1 150.9L94.5 149.4L96 146Z"
                  fill="currentColor"
                  className="journey-twinkle-mid"
                  style={{ animationDuration: "5.2s", animationDelay: "-1.7s" }}
                />
                <circle
                  cx="118"
                  cy="42"
                  r="1.4"
                  fill="currentColor"
                  className="journey-twinkle-soft"
                  style={{ animationDuration: "6.1s", animationDelay: "-2.4s" }}
                />
                <circle
                  cx="58"
                  cy="196"
                  r="1.6"
                  fill="currentColor"
                  className="journey-twinkle-dust"
                  style={{ animationDuration: "4.6s", animationDelay: "-0.9s" }}
                />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#star-tex-a-${journey.id})`} />
          </svg>

          {/* Layer B: Secondary counter-drifting sparkles + distant stardust */}
          <svg
            className={`journey-star-drift-b absolute -inset-9 w-[calc(100%+4.5rem)] h-[calc(100%+4.5rem)] ${biome.patternColor}`}
          >
            <defs>
              <pattern
                id={`star-tex-b-${journey.id}`}
                width="220"
                height="220"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M172 64L173.1 66.6L175.7 67.7L173.1 68.8L172 71.4L170.9 68.8L168.3 67.7L170.9 66.6L172 64Z"
                  fill="currentColor"
                  className="journey-twinkle-mid"
                  style={{ animationDuration: "4.9s", animationDelay: "-3.1s" }}
                />
                <path
                  d="M194 182L195 184.2L197.2 185.2L195 186.2L194 188.4L193 186.2L190.8 185.2L193 184.2L194 182Z"
                  fill="currentColor"
                  className="journey-twinkle-soft"
                  style={{ animationDuration: "6.6s", animationDelay: "-1.2s" }}
                />
                <circle
                  cx="28"
                  cy="118"
                  r="1.8"
                  fill="currentColor"
                  className="journey-twinkle-dust"
                  style={{ animationDuration: "4.3s", animationDelay: "-2.8s" }}
                />
                <circle
                  cx="154"
                  cy="128"
                  r="1.2"
                  fill="currentColor"
                  className="journey-twinkle-soft"
                  style={{ animationDuration: "5.8s", animationDelay: "-0.5s" }}
                />
                <circle
                  cx="206"
                  cy="18"
                  r="1.1"
                  fill="currentColor"
                  className="journey-twinkle-mid"
                  style={{ animationDuration: "5.1s", animationDelay: "-4.0s" }}
                />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#star-tex-b-${journey.id})`} />
          </svg>
        </div>

        <div className="relative mx-auto" style={{ width: CANVAS_W, height: totalHeight }}>
          {/* Friendly Spotlight Dim Overlay & Bottom-of-Page Rising Flame when Boss Stage is Armed */}
          <div
            aria-hidden={!isBossArmed}
            onClick={() => setArmedStageId(null)}
            className={`fixed inset-0 z-20 bg-slate-950/35 dark:bg-black/50 backdrop-blur-[1.5px] transition-opacity duration-300 ${isBossArmed
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
              }`}
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none select-none fixed inset-x-0 bottom-0 h-56 sm:h-64 z-20 overflow-hidden transition-all duration-500 ${isBossArmed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
              }`}
          >
            {/* Shifting warm flame waves rising from bottom of screen */}
            <div className="boss-flame-outer absolute left-1/2 -bottom-10 w-[130%] h-52 rounded-[50%] bg-gradient-to-t from-orange-500/45 via-amber-400/25 to-transparent blur-2xl" />
            <div className="boss-flame-inner absolute left-1/2 -bottom-12 w-[95%] h-44 rounded-[50%] bg-gradient-to-t from-rose-500/40 via-amber-300/25 to-transparent blur-xl" />

            {/* Friendly rising sparkle embers across the bottom edge */}
            <span
              className="boss-ember absolute left-[14%] bottom-4 w-2 h-2 rounded-full bg-amber-300 shadow-[0_0_10px_#FCD34D]"
              style={{ animationDelay: "0s" }}
            />
            <span
              className="boss-ember absolute left-[32%] bottom-6 w-2.5 h-2.5 rounded-full bg-orange-300 shadow-[0_0_10px_#FDBA74]"
              style={{ animationDelay: "0.45s" }}
            />
            <span
              className="boss-ember absolute left-[52%] bottom-3 w-2 h-2 rounded-full bg-yellow-200 shadow-[0_0_8px_#FEF08A]"
              style={{ animationDelay: "0.9s" }}
            />
            <span
              className="boss-ember absolute left-[70%] bottom-7 w-2.5 h-2.5 rounded-full bg-rose-300 shadow-[0_0_10px_#FDA4AF]"
              style={{ animationDelay: "1.35s" }}
            />
            <span
              className="boss-ember absolute left-[86%] bottom-4 w-2 h-2 rounded-full bg-amber-200 shadow-[0_0_8px_#FDE68A]"
              style={{ animationDelay: "0.7s" }}
            />
          </div>
          {/* Decorative Path + Glow */}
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
                <g key={`${curr.stage.id}-${next.stage.id}`}>
                  {/* Soft outer glow */}
                  <path
                    d={d}
                    fill="none"
                    stroke={isPassed ? "#F59E0B" : "#6949FF"}
                    strokeOpacity={isPassed ? 0.2 : 0.12}
                    strokeWidth={14}
                    strokeLinecap="round"
                  />
                  {/* Crisp inner path */}
                  <path
                    d={d}
                    fill="none"
                    stroke={isPassed ? "#F59E0B" : "#6949FF"}
                    strokeOpacity={isPassed ? 0.9 : 0.4}
                    strokeWidth={6}
                    strokeLinecap="round"
                    strokeDasharray={isPassed ? undefined : "10 10"}
                  />
                </g>
              );
            })}
          </svg>

          {/* Boss Arena Badge */}
          {nodes
            .filter(({ stage }) => stage.stage_type === "boss")
            .map(({ stage, x, y }) => (
              <BossArenaBadge
                key={`boss-badge-${stage.id}`}
                isArmed={armedStageId === stage.id}
                nodeX={x}
                y={y}
              />
            ))}

          {/* Start Camp Badge at the bottom */}
          {nodes.length > 0 && (
            <div
              aria-hidden="true"
              style={{ left: nodes[0].x, top: nodes[0].y + 72 }}
              className="pointer-events-none select-none absolute -translate-x-1/2 flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase tracking-wider"
            >

              <span>Start</span>
            </div>
          )}

          {/* Stage Nodes */}
          {nodes.map(({ stage, x, y }) => {
            const isArmed = armedStageId === stage.id;
            const isBoss = stage.stage_type === "boss";
            const isCompleted = stage.status === "completed";
            const isUnlocked = stage.status === "unlocked";
            const isStarting = activeGenStageId === stage.id;
            const chapterLabel = chapterMarkerById.get(stage.id);
            const markerOnLeft = x >= CENTER_X;

            let puckClasses =
              "bg-slate-200 dark:bg-[#272542] text-slate-500 dark:text-slate-400";
            let puckLip: string | undefined;
            const puckLipClass = "bg-slate-300 dark:bg-[#171629]";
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
                  activeGenStage?.id === stage.id || isArmed ? "z-30" : "z-10"
                }`}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Chapter / Section Divider Badge beside the stage */}
                {chapterLabel && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none select-none hidden sm:flex items-center gap-1.5 absolute top-1/2 -translate-y-1/2 ${
                      markerOnLeft ? "right-[calc(100%+18px)]" : "left-[calc(100%+18px)]"
                    } px-2.5 py-1 rounded-lg border border-[#6949FF]/25 bg-white/90 dark:bg-[#1B1A2E]/90 text-[#6949FF] dark:text-[#C4B5FF] text-[10px] font-black max-w-[140px] shadow-xs`}
                  >
                    <span className="truncate">{chapterLabel}</span>
                  </div>
                )}
                {chapterLabel && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none select-none sm:hidden flex items-center gap-1 absolute top-[4px] ${
                      markerOnLeft ? "right-[calc(100%+10px)]" : "left-[calc(100%+10px)]"
                    } px-2 py-0.5 rounded-md border border-[#6949FF]/25 bg-white/90 dark:bg-[#1B1A2E]/90 text-[#6949FF] dark:text-[#C4B5FF] text-[9px] font-black max-w-[96px] shadow-xs`}
                  >
                    <span className="truncate">{chapterLabel}</span>
                  </div>
                )}
                {/* Solid Opaque Colored Pop-out Action Buttons (no opacity bleed-through, strictly above all stages) */}
                <div
                  className={`pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 flex items-center gap-2 transition-all duration-200 ease-out z-50 ${isArmed
                      ? "opacity-100 scale-100 translate-y-0"
                      : "opacity-0 scale-50 translate-y-8"
                    }`}
                >
                  <button
                    type="button"
                    onClick={() => setInfoModalStage(stage)}
                    className={`${isArmed ? "pointer-events-auto" : "pointer-events-none"
                      } inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#6949FF] hover:bg-[#7A5BFF] text-white text-[11px] font-extrabold shadow-[0_3px_0_#4828D1] whitespace-nowrap active:translate-y-0.5 cursor-pointer`}
                  >
                    <Info className="w-3.5 h-3.5" />
                    <span>{t("Info Materi", "Topic Info")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openStudySheetForStage(stage)}
                    className={`${isArmed ? "pointer-events-auto" : "pointer-events-none"
                      } inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap active:translate-y-0.5 cursor-pointer ${stage.quiz_id
                        ? "bg-[#0284C7] hover:bg-[#0EA5E9] text-white shadow-[0_3px_0_#0369A1]"
                        : "bg-slate-200 hover:bg-slate-300 text-slate-700 shadow-[0_3px_0_#CBD5E1] dark:bg-[#334155] dark:hover:bg-[#475569] dark:text-slate-200 dark:shadow-[0_3px_0_#1E293B]"
                      }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Study Sheet</span>
                  </button>
                </div>

                {/* 2-Layer 3D Tilted Puck Button: stationary dark base + bright top cap that presses down into it */}
                <div className="relative" style={{ perspective: "460px" }}>
                  {stage.id === activeStageId && !isCompleted && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-2 rounded-full border-2 border-[#6949FF]/45 dark:border-[#9D85FF]/55 animate-ping"
                    />
                  )}
                  <button
                    type="button"
                    disabled={activeGenStageId !== null}
                    onClick={() => handleNodeClick(stage)}
                    className="journey-puck-wrap relative w-[84px] h-[82px] cursor-pointer focus:outline-none"
                    title={
                      isArmed
                        ? t(`Klik lagi untuk mulai Stage ${stage.stage_order}`, `Tap again to start Stage ${stage.stage_order}`)
                        : stage.title
                    }
                  >
                    {/* Stationary 3D Base (never moves) */}
                    <span
                      aria-hidden="true"
                      style={puckLip ? { backgroundColor: puckLip } : undefined}
                      className={`absolute inset-x-0 bottom-0 h-[74px] rounded-full ${puckLip ? "" : puckLipClass
                        }`}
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

                {/* Stars + Compact Stage Title OR Inline Generating ETA + Cancel below button */}
                <div className="mt-2.5 flex flex-col items-center gap-0.5">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3].map((n) => (
                      <Star
                        key={n}
                        className={`w-3 h-3 ${n <= stage.stars
                            ? "text-amber-400 fill-amber-400"
                            : "text-slate-300 fill-slate-200 dark:text-[#2B2944] dark:fill-[#121121]"
                          }`}
                      />
                    ))}
                  </div>
                  {activeGenStage?.id === stage.id ? (() => {
                    const eta = estimateStageRemaining(
                      activeGenStage.question_count,
                      journey.visual_mode !== "none",
                      activeGenStage.key_points.length === 0 && activeGenStage.stage_type !== "boss",
                      effectiveElapsedSec
                    );
                    return (
                      <div className="mt-1 rounded-xl border border-[#6949FF]/35 bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-sm shadow-lg px-3 py-2 flex flex-col items-center gap-1.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          <Clock className="w-3 h-3 text-[#6949FF] dark:text-[#C4B5FF]" />
                          <span>{formatEtaClock(effectiveElapsedSec)}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-[#6949FF] dark:text-[#C4B5FF]">
                            {eta.remainingSec > 0
                              ? formatEtaRemaining(eta.remainingSec)
                              : t("Hampir selesai...", "Almost done...")}
                          </span>
                        </div>
                        {effectiveAttemptInfo && (
                          <div className="text-[10px] font-bold text-amber-500">
                            {effectiveAttemptInfo}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={cancelStageLaunch}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold cursor-pointer transition"
                        >
                          <StopCircle className="w-3 h-3" />
                          <span>{t("Batalkan", "Cancel")}</span>
                        </button>
                      </div>
                    );
                  })() : (
                    <span
                      className={`px-3 py-1 rounded-xl text-[11px] font-extrabold max-w-[172px] truncate transition-colors ${isArmed
                          ? "bg-[#1F9D6B] text-white shadow-sm"
                          : "bg-white/90 dark:bg-[#1B1A2E]/90 text-slate-700 dark:text-slate-200 border border-[#ECECF6] dark:border-[#2B2944]"
                        }`}
                    >
                      {isArmed
                        ? t("Ketuk lagi untuk Mulai!", "Tap again to Start!")
                        : `${stage.stage_order}. ${stage.title}`}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {/* Stacked Previous-Map Portal Card at the Bottom when on Map 2+ */}
        {safeMapIndex > 0 && (() => {
          const prevPage = mapPages[safeMapIndex - 1] || [];
          const prevStart = prevPage[0]?.stage_order ?? 1;
          const prevEnd = prevPage[prevPage.length - 1]?.stage_order ?? prevStart;
          return (
            <div className="relative z-20 max-w-sm mx-auto pb-8 px-4 -mt-4">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  switchMap(safeMapIndex - 1);
                }}
                className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-white/90 dark:bg-[#1B1A2E]/90 hover:border-[#6949FF]/50 backdrop-blur-sm px-4 py-3 flex items-center justify-between gap-3 shadow-sm transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0 text-left">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/12 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <ChevronDown className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                      Map {safeMapIndex}/{totalMaps} · Stage {prevStart}–{prevEnd}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {t("Kembali ke map sebelumnya", "Back to previous map")}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-300 shrink-0">
                  {t("Turun ↓", "Down ↓")}
                </span>
              </button>
            </div>
          );
        })()}
      </div>

      {/* Swipe-Down BottomSheet: Info Materi */}
      <BottomSheet
        open={Boolean(infoModalStage)}
        onClose={() => setInfoModalStage(null)}
        subtitle={
          infoModalStage
            ? infoModalStage.stage_type === "boss"
              ? `Boss Stage · Stage ${infoModalStage.stage_order}`
              : `Stage ${infoModalStage.stage_order} · ~${infoModalStage.question_count} ${t("Soal", "Questions")}`
            : undefined
        }
        title={infoModalStage?.title}
      >
        {infoModalStage && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#F8F9FE] dark:bg-[#141326] border border-[#ECECF6] dark:border-[#2B2944] p-4 space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#9D85FF]">
                {t("Inti Materi Stage Ini", "Core Topics in This Stage")}
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {infoModalStage.summary}
              </p>
              {infoModalStage.key_points.length > 0 && (
                <ul className="flex flex-wrap gap-1.5 pt-1">
                  {infoModalStage.key_points.map((kp, i) => (
                    <li
                      key={i}
                      className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-[#1B1A2E] border border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-300"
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
              <span>{t(`Mulai Stage ${infoModalStage.stage_order}`, `Start Stage ${infoModalStage.stage_order}`)}</span>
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
        headerAction={
          studySheetStage ? (
            <button
              type="button"
              onClick={() => {
                const target = studySheetStage;
                setStudySheetStage(null);
                handleRequestEditStage(target);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#6949FF]/12 hover:bg-[#6949FF]/20 text-[#6949FF] dark:text-[#C4B5FF] text-xs font-extrabold transition cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          ) : undefined
        }
        maxWidthClass="sm:max-w-2xl"
      >
        {loadingStudySheet ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-6 h-6 animate-spin text-[#6949FF]" />
            <span>{t("Memuat Study Sheet...", "Loading Study Sheet...")}</span>
          </div>
        ) : studySheetQuiz ? (
          <div className="space-y-4">
            {/* Collapsible Hasil Stage Bar */}
            {studySheetStage && (
              <div className="rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setStageStatsOpen((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/60 dark:hover:bg-white/5 transition"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                      <Trophy className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {t(`Hasil Stage ${studySheetStage.stage_order}`, `Stage ${studySheetStage.stage_order} Results`)}
                      </div>
                      {!stageStatsOpen && (
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                          {t("Skor Tertinggi:", "Best Score:")} {studySheetStage.best_score.toLocaleString(lang === "en" ? "en-US" : "id-ID")} · {studySheetStage.stars}/3 {t("Bintang", "Stars")}
                        </div>
                      )}
                    </div>
                  </div>
                  {stageStatsOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {stageStatsOpen && (
                  <div className="px-4 pb-3.5 pt-1 border-t border-[#ECECF6] dark:border-[#2B2944] grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-white dark:bg-[#1B1A2E] p-2.5 text-center border border-[#ECECF6] dark:border-[#2B2944]">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        {t("Skor Tertinggi", "Best Score")}
                      </div>
                      <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                        {Math.max(
                          studySheetStage.best_score,
                          studySheetQuiz.best_score || 0
                        ).toLocaleString(lang === "en" ? "en-US" : "id-ID")}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-[#1B1A2E] p-2.5 text-center border border-[#ECECF6] dark:border-[#2B2944]">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        {t("Akurasi", "Accuracy")}
                      </div>
                      <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                        {studySheetQuiz.best_accuracy}%
                      </div>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-[#1B1A2E] p-2.5 text-center border border-[#ECECF6] dark:border-[#2B2944]">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        {t("Bintang", "Stars")}
                      </div>
                      <div className="flex items-center justify-center gap-0.5 mt-1">
                        {[1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            className={`w-3.5 h-3.5 ${n <= studySheetStage.stars
                                ? "text-amber-400 fill-amber-400"
                                : "text-slate-300 dark:text-slate-600"
                              }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {studySheetQuiz.questions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] p-4 space-y-3"
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-extrabold">{t("Soal", "Question")} {idx + 1}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#1B1A2E] text-[11px] font-bold">
                    {q.question_type === "true_false"
                      ? t("Benar / Salah", "True / False")
                      : q.question_type === "short_answer"
                        ? t("Isian Singkat", "Short Answer")
                        : q.question_type === "essay"
                          ? "Essay"
                          : t("Pilihan Ganda", "Multiple Choice")}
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
                          className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 ${isCorrect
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
                    <strong>{t("Kunci / Jawaban Ideal: ", "Answer Key / Model Answer: ")}</strong>
                    <MathText text={q.model_answer || q.accepted_answers?.[0] || "-"} />
                  </div>
                )}

                <div className="text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-[#ECECF6] dark:border-[#2B2944]">
                  <strong className="text-slate-900 dark:text-white">{t("Pembahasan: ", "Explanation: ")}</strong>
                  <MathText text={q.explanation} />
                  <ExplanationImages images={q.explanation_images} />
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

      {/* Edit Stage Unfinished Warning Modal */}
      {editWarnStage && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditWarnStage(null)}
        >
          <div
            className="w-full max-w-sm card-surface rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {t(`Stage ${editWarnStage.stage_order} Belum Selesai`, `Stage ${editWarnStage.stage_order} Not Completed`)}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  "Sebaiknya selesaikan Stage ini dulu agar tidak membocorkan kunci jawaban. Yakin ingin tetap mengedit soalnya sekarang?",
                  "It's recommended to complete this Stage first so you don't spoil the answer keys. Edit questions anyway?"
                )}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setEditWarnStage(null)}
                className="h-10 rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {t("Batal", "Cancel")}
              </button>
              <button
                type="button"
                onClick={() => openEditStage(editWarnStage)}
                className="h-10 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold shadow-[0_3px_0_#B45309] active:translate-y-0.5 cursor-pointer"
              >
                {t("Tetap Edit", "Edit Anyway")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Swipe-Down BottomSheet: Edit Soal Stage */}
      <BottomSheet
        open={Boolean(editStage)}
        onClose={() => setEditStage(null)}
        subtitle={editStage ? `Stage ${editStage.stage_order} · ${t("Edit Soal", "Edit Questions")}` : undefined}
        title={editStage?.title || t("Edit Soal Stage", "Edit Stage Questions")}
        maxWidthClass="max-w-2xl"
      >
        {loadingEditStage ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-[#6949FF]" />
            <span className="text-xs font-bold">{t("Memuat soal Stage...", "Loading Stage questions...")}</span>
          </div>
        ) : editStageQuiz ? (
          <QuizQuestionEditor
            quiz={editStageQuiz}
            allowTitleEdit={false}
            onSaved={(updated) => {
              setEditStageQuiz(updated);
              if (studySheetQuiz && studySheetQuiz.id === updated.id) {
                setStudySheetQuiz(updated);
              }
              setEditStage(null);
              showToast(t("Perubahan soal Stage berhasil disimpan!", "Stage question changes saved!"));
            }}
            onCancel={() => setEditStage(null)}
          />
        ) : null}
      </BottomSheet>

      {/* Friendly Skip-Stage Warning Alert Modal */}
      {skipConfirmStage && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSkipConfirmStage(null)}
        >
          <div
            className="w-full max-w-sm card-surface rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {t("Stage Sebelumnya Belum Selesai", "Previous Stage Not Completed")}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  `Kamu belum menyelesaikan Stage ${firstUnfinished?.stage_order ?? 1}. Yakin ingin langsung lompat ke Stage ${skipConfirmStage.stage_order}?`,
                  `You haven't completed Stage ${firstUnfinished?.stage_order ?? 1} yet. Jump straight to Stage ${skipConfirmStage.stage_order}?`
                )}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setSkipConfirmStage(null)}
                className="btn-pill-soft h-10 text-xs font-extrabold cursor-pointer"
              >
                {t("Batal", "Cancel")}
              </button>
              <button
                type="button"
                onClick={() => launchStage(skipConfirmStage)}
                className="btn-pill-amber h-10 text-xs font-extrabold cursor-pointer"
              >
                {t("Tetap Lompat", "Jump Anyway")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stage Generation Error Popup (Clean Crisp Card) */}
      {stageErrorModal && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setStageErrorModal(null)}
        >
          <div
            className="w-full max-w-sm card-surface rounded-2xl p-5 space-y-4 shadow-2xl border border-rose-500/25"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  {t(
                    `Gagal Menyiapkan Soal Stage ${stageErrorModal.stage.stage_order}`,
                    `Failed to Prepare Stage ${stageErrorModal.stage.stage_order}`
                  )}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                  {stageErrorModal.message}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setStageErrorModal(null)}
                className="h-10 rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#23213D] transition cursor-pointer"
              >
                {t("Tutup", "Close")}
              </button>
              <button
                type="button"
                onClick={() => launchStage(stageErrorModal.stage)}
                className="h-10 rounded-xl bg-[#6949FF] hover:bg-[#7A5BFF] text-white text-xs font-extrabold shadow-[0_3px_0_#4828D1] active:translate-y-0.5 transition cursor-pointer"
              >
                {t("Coba Lagi", "Try Again")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Bottom Toast */}
      <div
        aria-live="polite"
        className={`fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:bottom-6 z-[45] px-4 flex justify-center pointer-events-none transition-all duration-300 ${toastMsg ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
      >
        {toastMsg && (
          <div className="px-4 py-2.5 rounded-xl bg-slate-900/95 dark:bg-[#1B1A2E]/95 border border-[#6949FF]/40 text-white text-xs font-bold shadow-xl">
            {toastMsg}
          </div>
        )}
      </div>
    </div>
  );
}
