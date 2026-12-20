"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Compass,
  Home,
  Layers,
  Library,
  Loader2,
  Moon,
  Play,
  Plus,
  Settings as SettingsIcon,
  Sparkles,
  Sun,
  X,
  Zap,
} from "lucide-react";
import { DashboardView } from "@/components/DashboardView";
import { FlashcardView } from "@/components/FlashcardView";
import { JourneyMapView } from "@/components/JourneyMapView";
import {
  QuizGeneratorView,
  type BackgroundGenStatus,
  type CreateMode,
} from "@/components/QuizGeneratorView";
import { QuizLibraryView } from "@/components/QuizLibraryView";
import { QuizArenaView } from "@/components/QuizArenaView";
import { QuizResultView } from "@/components/QuizResultView";
import { StudySheetView } from "@/components/StudySheetView";
import { SettingsView } from "@/components/SettingsView";
import {
  completeJourneyStage,
  deleteJourney,
  deleteQuiz,
  getDashboardStats,
  getJourney,
  getQuiz,
  getSettings,
  listJourneys,
  listQuizzes,
  recordAttempt,
} from "@/lib/api";
import { balanceQuestionsForPlay } from "@/lib/answerBalancer";
import {
  clearPlaySession,
  listSavedPlaySessions,
  loadPlaySession,
  type SavedPlaySession,
} from "@/lib/playSession";
import { sfx } from "@/lib/sfx";
import type {
  AppSettings,
  AttemptAnswer,
  DashboardStats,
  Journey,
  JourneySummary,
  PlayConfig,
  QuestionTypeItem,
  QuizQuestion,
  QuizSet,
  QuizSetSummary,
} from "@/lib/types";

type ViewMode =
  | "dashboard"
  | "create"
  | "library"
  | "journey"
  | "flashcards"
  | "settings"
  | "arena"
  | "result"
  | "study";

const DEFAULT_SETTINGS: AppSettings = {
  display_name: "",
  daily_goal_questions: 10,
  source_mode: "strict",
  question_count: 10,
  visual_mode: "auto",
  difficulty: "medium",
  question_type: "mixed",
  question_types: ["mcq", "true_false"],
  timer_seconds: 30,
  speed_scoring: true,
  sfx_enabled: true,
  instant_explanation: true,
  ai_provider: "gemini",
  ai_model: "gemini-3.5-flash-lite",
  custom_api_key: "",
  custom_base_url: "",
  ollama_base_url: "http://localhost:11434",
};

export default function HomePage() {
  const [view, setView] = useState<ViewMode>("dashboard");
  const [darkMode, setDarkMode] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [quizzes, setQuizzes] = useState<QuizSetSummary[]>([]);
  const [journeys, setJourneys] = useState<JourneySummary[]>([]);
  const [libraryTab, setLibraryTab] = useState<"quizzes" | "journeys">("quizzes");
  const [libraryMenuOpen, setLibraryMenuOpen] = useState(false);
  const desktopLibraryMenuRef = useRef<HTMLDivElement | null>(null);
  const [activeJourney, setActiveJourney] = useState<Journey | null>(null);
  const [activeJourneyStage, setActiveJourneyStage] = useState<{
    journeyId: string;
    stageId: string;
  } | null>(null);
  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(null);
  const [generatorPresetTypes, setGeneratorPresetTypes] = useState<QuestionTypeItem[] | null>(null);
  const [generatorMode, setGeneratorMode] = useState<CreateMode>("quiz");
  const [generatorModeSignal, setGeneratorModeSignal] = useState(0);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  const openCreateView = (
    explicitMode?: CreateMode,
    presetTypes?: QuestionTypeItem[] | null
  ) => {
    const resolvedMode: CreateMode =
      explicitMode ??
      (view === "journey" || (view === "library" && libraryTab === "journeys")
        ? "journey"
        : "quiz");
    setLibraryMenuOpen(false);
    setGeneratorMode(resolvedMode);
    setGeneratorModeSignal((s) => s + 1);
    setGeneratorPresetTypes(presetTypes ?? null);
    setView("create");
  };

  // Background generation state (preserved across tab switches)
  const [bgGenStatus, setBgGenStatus] = useState<BackgroundGenStatus>({
    active: false,
    label: "",
    generated: 0,
    target: 0,
    hasError: false,
  });
  const [readyQuiz, setReadyQuiz] = useState<{ quiz: QuizSet; timerSeconds: number } | null>(null);
  const viewRef = useRef<ViewMode>(view);
  useEffect(() => {
    viewRef.current = view;
    setLibraryMenuOpen(false);
  }, [view]);

  // Global tactile button click SFX (respects settings.sfx_enabled)
  const sfxEnabledRef = useRef<boolean>(settings.sfx_enabled);
  useEffect(() => {
    sfxEnabledRef.current = settings.sfx_enabled;
  }, [settings.sfx_enabled]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (!sfxEnabledRef.current) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const target = e.target as HTMLElement | null;
      const btn = target?.closest("button, [role='button']") as HTMLElement | null;
      if (!btn) return;
      if ((btn as HTMLButtonElement).disabled || btn.getAttribute("aria-disabled") === "true") {
        return;
      }
      if (btn.hasAttribute("data-no-sfx") || btn.closest("[data-no-sfx]")) {
        return;
      }
      if (
        btn.matches(".btn-pill-primary, .btn-pill-amber, .journey-puck-wrap") ||
        btn.closest(".journey-puck-wrap")
      ) {
        sfx.popPrimary();
      } else {
        sfx.tap();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, { passive: true });
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  // Close desktop Library dropdown on click-outside or Escape
  useEffect(() => {
    if (!libraryMenuOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (typeof window !== "undefined" && window.innerWidth < 768) return;
      if (
        desktopLibraryMenuRef.current &&
        !desktopLibraryMenuRef.current.contains(e.target as Node)
      ) {
        setLibraryMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLibraryMenuOpen(false);
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [libraryMenuOpen]);

  const [activeQuiz, setActiveQuiz] = useState<QuizSet | null>(null);
  const [playQuestions, setPlayQuestions] = useState<QuizQuestion[]>([]);
  const [resumeSession, setResumeSession] = useState<SavedPlaySession | null>(null);
  const [savedSessions, setSavedSessions] = useState<Record<string, SavedPlaySession>>({});
  const [playConfig, setPlayConfig] = useState<PlayConfig>({
    timer_seconds: 30,
    speed_scoring: true,
    sfx_enabled: true,
    instant_explanation: true,
  });
  const [lastResult, setLastResult] = useState<{
    score: number;
    correctCount: number;
    totalCount: number;
    maxStreak: number;
    answers: AttemptAnswer[];
  } | null>(null);

  const applyTheme = (nextDark: boolean) => {
    setDarkMode(nextDark);
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", nextDark);
    }
  };

  const toggleTheme = () => {
    applyTheme(!darkMode);
  };

  const refreshLibrary = useCallback(async () => {
    setLoadingLibrary(true);
    setSavedSessions(listSavedPlaySessions());
    try {
      const [list, stats, jList] = await Promise.all([
        listQuizzes(),
        getDashboardStats(),
        listJourneys(),
      ]);
      setQuizzes(list);
      setDashboardStats(stats);
      setJourneys(jList);
    } catch {
      // backend might not be running yet
    } finally {
      setLoadingLibrary(false);
    }
  }, []);

  useEffect(() => {
    getSettings()
      .then((s) => {
        setSettings(s);
        setPlayConfig({
          timer_seconds: s.timer_seconds,
          speed_scoring: s.speed_scoring,
          sfx_enabled: s.sfx_enabled,
          instant_explanation: s.instant_explanation,
        });
      })
      .catch(() => {});
    refreshLibrary();
  }, [refreshLibrary]);

  const startArenaWithQuiz = (
    quiz: QuizSet,
    customQuestions?: QuizQuestion[],
    customConfig?: PlayConfig
  ) => {
    clearPlaySession(quiz.id);
    setSavedSessions(listSavedPlaySessions());
    const sourceQs = customQuestions || quiz.questions;
    const balanced = balanceQuestionsForPlay(sourceQs);
    setActiveQuiz(quiz);
    setPlayQuestions(balanced);
    setResumeSession(null);
    setPlayConfig(
      customConfig || {
        timer_seconds: settings.timer_seconds,
        speed_scoring: settings.speed_scoring,
        sfx_enabled: settings.sfx_enabled,
        instant_explanation: settings.instant_explanation,
      }
    );
    setView("arena");
  };

  const handleResumeQuiz = async (quizId: string) => {
    const saved = loadPlaySession(quizId);
    const full = await getQuiz(quizId);
    if (!saved) {
      startArenaWithQuiz(full);
      return;
    }
    setActiveQuiz(full);
    setPlayQuestions(saved.questions);
    setPlayConfig(saved.playConfig);
    setResumeSession(saved);
    setView("arena");
  };

  const handleOpenPlayFromLibrary = async (quizId: string) => {
    const full = await getQuiz(quizId);
    startArenaWithQuiz(full);
  };

  const handleOpenStudyFromLibrary = async (quizId: string) => {
    setSavedSessions(listSavedPlaySessions());
    const full = await getQuiz(quizId);
    setActiveQuiz(full);
    setView("study");
  };

  const handleDeleteQuiz = async (quizId: string) => {
    clearPlaySession(quizId);
    await deleteQuiz(quizId);
    refreshLibrary();
  };

  const handleOpenJourney = async (journeyId: string) => {
    const full = await getJourney(journeyId);
    setActiveJourney(full);
    setView("journey");
  };

  const handleDeleteJourney = async (journeyId: string) => {
    await deleteJourney(journeyId);
    refreshLibrary();
  };

  const handleFinishArena = async (res: {
    score: number;
    correctCount: number;
    totalCount: number;
    maxStreak: number;
    answers: AttemptAnswer[];
  }) => {
    setLastResult(res);
    setView("result");
    if (activeQuiz) {
      try {
        await recordAttempt(activeQuiz.id, {
          score: res.score,
          correct_count: res.correctCount,
          total_count: res.totalCount,
          max_streak: res.maxStreak,
          answers: res.answers,
        });
        if (activeJourneyStage) {
          const updatedJourney = await completeJourneyStage(
            activeJourneyStage.journeyId,
            activeJourneyStage.stageId,
            {
              score: res.score,
              correct_count: res.correctCount,
              total_count: res.totalCount,
              max_streak: res.maxStreak,
              answers: res.answers,
            }
          );
          setActiveJourney(updatedJourney);
        }
        refreshLibrary();
      } catch {
        // ignore if offline
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navigation */}
      <header className=" sticky top-0 z-40 border-b border-[#ECECF6] dark:border-[#2B2944] bg-white/90 dark:bg-[#1B1A2E]/90 backdrop-blur-md no-print">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setLibraryMenuOpen(false);
              refreshLibrary();
              setView("dashboard");
            }}
            className="flex items-center gap-2.5 font-black text-base sm:text-xl tracking-tight text-slate-900 dark:text-white cursor-pointer"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-[#6949FF] flex items-center justify-center text-white shadow-md shadow-[#6949FF]/35">
              <Zap className="w-4 h-4 sm:w-5 sm:h-5 fill-white" />
            </div>
            <span>ByLearnly</span>
          </button>

          {/* Desktop Navigation Tabs */}
          <nav className="flex items-center gap-1 sm:gap-2">
            <div className="hidden md:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setLibraryMenuOpen(false);
                  refreshLibrary();
                  setView("dashboard");
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold transition cursor-pointer ${
                  !libraryMenuOpen && view === "dashboard"
                    ? "bg-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                    : "text-slate-600 dark:text-slate-300 hover:bg-[#6949FF]/10 hover:text-[#6949FF] dark:hover:text-[#B9ABFF]"
                }`}
              >
                <Home className="w-4 h-4" />
                <span>Dashboard</span>
              </button>

              <button
                type="button"
                onClick={() => openCreateView()}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold transition cursor-pointer ${
                  !libraryMenuOpen && view === "create"
                    ? "bg-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                    : "text-slate-600 dark:text-slate-300 hover:bg-[#6949FF]/10 hover:text-[#6949FF] dark:hover:text-[#B9ABFF]"
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>Buat</span>
              </button>

              <div ref={desktopLibraryMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={libraryMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setLibraryMenuOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold transition cursor-pointer ${
                    view === "library" || view === "study" || view === "journey" || libraryMenuOpen
                      ? "bg-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                      : "text-slate-600 dark:text-slate-300 hover:bg-[#6949FF]/10 hover:text-[#6949FF] dark:hover:text-[#B9ABFF]"
                  }`}
                >
                  <Library className="w-4 h-4" />
                  <span>Library</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      libraryMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                <div
                  role="menu"
                  aria-hidden={!libraryMenuOpen}
                  className={`absolute left-0 top-12 w-56 z-40 transition-all duration-150 ease-out origin-top-left ${
                    libraryMenuOpen
                      ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
                      : "opacity-0 -translate-y-1.5 scale-95 pointer-events-none"
                  }`}
                >
                  <div className="rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md shadow-[0_14px_36px_rgba(18,17,33,0.24)] p-1.5 flex flex-col gap-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setLibraryMenuOpen(false);
                        setLibraryTab("quizzes");
                        refreshLibrary();
                        setView("library");
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                        view === "library" && libraryTab === "quizzes"
                          ? "bg-[#6949FF]/12 text-[#6949FF] dark:text-[#C4B5FF]"
                          : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#262440]"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-[#6949FF]/15 text-[#6949FF] dark:text-[#B9ABFF] flex items-center justify-center">
                          <BookOpen className="w-3.5 h-3.5" />
                        </span>
                        <span>Quiz</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-[#6949FF]/12 text-[#6949FF] dark:text-[#C4B5FF]">
                        {quizzes.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setLibraryMenuOpen(false);
                        setLibraryTab("journeys");
                        refreshLibrary();
                        setView("library");
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                        (view === "library" && libraryTab === "journeys") || view === "journey"
                          ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                          : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#262440]"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                          <Compass className="w-3.5 h-3.5" />
                        </span>
                        <span>Journey</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500/15 text-amber-600 dark:text-amber-300">
                        {journeys.length}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setLibraryMenuOpen(false);
                  refreshLibrary();
                  setView("flashcards");
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold transition cursor-pointer ${
                  !libraryMenuOpen && view === "flashcards"
                    ? "bg-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                    : "text-slate-600 dark:text-slate-300 hover:bg-[#6949FF]/10 hover:text-[#6949FF] dark:hover:text-[#B9ABFF]"
                }`}
              >
                <Layers className="w-4 h-4" />
                <span>Flashcard</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLibraryMenuOpen(false);
                  setView("settings");
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold transition cursor-pointer ${
                  !libraryMenuOpen && view === "settings"
                    ? "bg-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                    : "text-slate-600 dark:text-slate-300 hover:bg-[#6949FF]/10 hover:text-[#6949FF] dark:hover:text-[#B9ABFF]"
                }`}
              >
                <SettingsIcon className="w-4 h-4" />
                <span>Settings</span>
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-full border border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-300 hover:bg-[#6949FF]/10 hover:text-[#6949FF] transition cursor-pointer"
              title={darkMode ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 px-3 sm:px-4 py-4 sm:py-8 ${
          view === "arena" ? "pb-24 sm:pb-8" : "pb-24 sm:pb-8"
        }`}
      >
        {view === "dashboard" && (
          <DashboardView
            settings={settings}
            stats={dashboardStats}
            journeys={journeys}
            savedSessions={savedSessions}
            onCreateNew={(presetTypes) => openCreateView("quiz", presetTypes || null)}
            onPlayQuiz={(id) => {
              setActiveJourneyStage(null);
              handleOpenPlayFromLibrary(id);
            }}
            onResumeQuiz={(id) => {
              setActiveJourneyStage(null);
              handleResumeQuiz(id);
            }}
            onOpenStudySheet={handleOpenStudyFromLibrary}
            onOpenJourney={handleOpenJourney}
            onOpenLibrary={(tab) => {
              setLibraryTab(tab || "quizzes");
              refreshLibrary();
              setView("library");
            }}
          />
        )}

        {/* Keep QuizGeneratorView mounted so generation & files persist across tab switches */}
        <div className={view === "create" ? "block" : "hidden"}>
          <QuizGeneratorView
            settings={settings}
            initialMode={generatorMode}
            modeSignal={generatorModeSignal}
            presetTypes={generatorPresetTypes}
            onStatusChange={setBgGenStatus}
            onJourneyCreated={(journey) => {
              refreshLibrary();
              setActiveJourney(journey);
              setView("journey");
            }}
            onQuizGenerated={(quiz, timerSeconds) => {
              setActiveJourneyStage(null);
              refreshLibrary();
              if (viewRef.current === "create") {
                setReadyQuiz(null);
                startArenaWithQuiz(quiz, undefined, {
                  timer_seconds: timerSeconds,
                  speed_scoring: settings.speed_scoring,
                  sfx_enabled: settings.sfx_enabled,
                  instant_explanation: settings.instant_explanation,
                });
              } else {
                setReadyQuiz({ quiz, timerSeconds });
              }
            }}
          />
        </div>

        {view === "library" && (
          <QuizLibraryView
            key={`lib-${libraryTab}`}
            quizzes={quizzes}
            journeys={journeys}
            initialTab={libraryTab}
            savedSessions={savedSessions}
            loading={loadingLibrary}
            onPlayQuiz={(id) => {
              setActiveJourneyStage(null);
              handleOpenPlayFromLibrary(id);
            }}
            onResumeQuiz={(id) => {
              setActiveJourneyStage(null);
              handleResumeQuiz(id);
            }}
            onOpenStudySheet={handleOpenStudyFromLibrary}
            onDeleteQuiz={handleDeleteQuiz}
            onOpenJourney={handleOpenJourney}
            onDeleteJourney={handleDeleteJourney}
            onCreateNew={(mode) => openCreateView(mode)}
          />
        )}

        {view === "journey" && activeJourney && (
          <JourneyMapView
            journey={activeJourney}
            onStartStageQuiz={(quiz, journey, stage) => {
              setActiveJourney(journey);
              setActiveJourneyStage({ journeyId: journey.id, stageId: stage.id });
              startArenaWithQuiz(quiz);
            }}
            onOpenStageStudySheet={handleOpenStudyFromLibrary}
          />
        )}

        {view === "flashcards" && (
          <FlashcardView
            quizzes={quizzes}
            loading={loadingLibrary}
            onCreateNew={() => openCreateView("quiz")}
          />
        )}

        {view === "settings" && (
          <SettingsView
            settings={settings}
            darkMode={darkMode}
            onToggleTheme={applyTheme}
            onSettingsSaved={(next) => {
              setSettings(next);
              setPlayConfig({
                timer_seconds: next.timer_seconds,
                speed_scoring: next.speed_scoring,
                sfx_enabled: next.sfx_enabled,
                instant_explanation: next.instant_explanation,
              });
            }}
          />
        )}

        {view === "arena" && activeQuiz && (
          <QuizArenaView
            key={`${activeQuiz.id}-${resumeSession ? `resume-${resumeSession.currentIdx}` : "new"}`}
            quizId={activeQuiz.id}
            quizTitle={activeQuiz.title}
            questions={playQuestions}
            playConfig={playConfig}
            initialSession={resumeSession}
            onExit={() => {
              setSavedSessions(listSavedPlaySessions());
              setView("study");
            }}
            onFinish={handleFinishArena}
          />
        )}

        {view === "result" && activeQuiz && lastResult && (
          <QuizResultView
            quiz={activeQuiz}
            playedQuestions={playQuestions}
            isJourneyMode={Boolean(activeJourneyStage)}
            result={lastResult}
            onReplayAll={() => startArenaWithQuiz(activeQuiz)}
            onReplayWrong={(wrongQs) => startArenaWithQuiz(activeQuiz, wrongQs)}
            onOpenStudySheet={() => setView("study")}
            onBackToLibrary={() => {
              refreshLibrary();
              if (activeJourneyStage && activeJourney) {
                setView("journey");
              } else {
                setView("library");
              }
            }}
          />
        )}

        {view === "study" && activeQuiz && (
          <StudySheetView
            quiz={activeQuiz}
            defaultPlayConfig={playConfig}
            savedSession={savedSessions[activeQuiz.id] || null}
            onPlay={(cfg) => startArenaWithQuiz(activeQuiz, undefined, cfg)}
            onResume={() => handleResumeQuiz(activeQuiz.id)}
            onBack={() => {
              refreshLibrary();
              setView("library");
            }}
          />
        )}
      </main>

      {/* Floating Background Generation Status / Quiz Ready Pill (visible on other tabs) */}
      {view !== "create" && view !== "arena" && (bgGenStatus.active || bgGenStatus.hasError || readyQuiz) && (
        <div className="fixed inset-x-0 bottom-20 sm:bottom-6 z-40 px-4 flex justify-center pointer-events-none no-print">
          {readyQuiz ? (
            <div className="pointer-events-auto w-full max-w-md rounded-full border border-emerald-500/40 bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md shadow-[0_12px_36px_rgba(16,185,129,0.28)] px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                    Kuis Siap Dimainkan!
                  </div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                    {readyQuiz.quiz.title}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = readyQuiz;
                    setReadyQuiz(null);
                    startArenaWithQuiz(target.quiz, undefined, {
                      timer_seconds: target.timerSeconds,
                      speed_scoring: settings.speed_scoring,
                      sfx_enabled: settings.sfx_enabled,
                      instant_explanation: settings.instant_explanation,
                    });
                  }}
                  className="btn-pill-primary inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-extrabold cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Main</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReadyQuiz(null)}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  title="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setView("create")}
              className={`pointer-events-auto inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full backdrop-blur-md shadow-[0_10px_30px_rgba(18,17,33,0.35)] border text-xs sm:text-sm font-extrabold transition hover:scale-[1.02] cursor-pointer ${
                bgGenStatus.hasError
                  ? "border-rose-500/40 bg-rose-50/95 dark:bg-[#2A1522]/95 text-rose-600 dark:text-rose-300"
                  : "border-[#6949FF]/40 bg-white/95 dark:bg-[#1B1A2E]/95 text-[#6949FF] dark:text-[#C4B5FF]"
              }`}
            >
              {bgGenStatus.active && (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              )}
              <span>{bgGenStatus.label}</span>
              <span className="text-[11px] opacity-75 underline">Lihat →</span>
            </button>
          )}
        </div>
      )}

      {/* Mobile Library 2-Option Melted Speech-Bubble Bar (blooms straight from Library tab center) */}
      {view !== "arena" && (
        <>
          <div
            aria-hidden={!libraryMenuOpen}
            onClick={() => setLibraryMenuOpen(false)}
            className={`md:hidden fixed inset-0 z-30 bg-black/30 backdrop-blur-[1px] transition-opacity duration-200 ${
              libraryMenuOpen
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
            }`}
          />
          <div
            aria-hidden={!libraryMenuOpen}
            style={{
              transformOrigin: "calc(100% - (30vw - 12px)) 100%",
            }}
            className={`md:hidden fixed right-3 bottom-[76px] z-40 transition-all duration-250 ease-out no-print ${
              libraryMenuOpen
                ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
                : "opacity-0 translate-y-5 scale-75 pointer-events-none"
            }`}
          >
            {/* Unified seamless liquid-drop container (single drop-shadow, zero seam border) */}
            <div className="relative filter drop-shadow-[0_10px_24px_rgba(18,17,33,0.45)]">
              <div className="relative z-10 rounded-full bg-white dark:bg-[#22203A] p-1.5 flex flex-row items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setLibraryMenuOpen(false);
                    setLibraryTab("quizzes");
                    refreshLibrary();
                    setView("library");
                  }}
                  className="btn-pill-primary h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Quiz ({quizzes.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLibraryMenuOpen(false);
                    setLibraryTab("journeys");
                    refreshLibrary();
                    setView("library");
                  }}
                  className="btn-pill-amber h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Journey ({journeys.length})</span>
                </button>
              </div>
              {/* Wide, seamless liquid-melted SVG neck curving smoothly into the Library tab */}
              <svg
                width="76"
                height="18"
                viewBox="0 0 76 18"
                style={{ right: "calc(30vw - 50px)" }}
                className="pointer-events-none absolute -bottom-[15px] text-white dark:text-[#22203A]"
              >
                <path
                  d="M 0 0 C 22 0, 28 17, 38 17 C 48 17, 54 0, 76 0 Z"
                  fill="currentColor"
                />
              </svg>
            </div>
          </div>
        </>
      )}

      {/* Mobile Bottom Navigation Bar (Quizzo style with floating center '+' button) */}
      {view !== "arena" && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 border-t border-[#ECECF6] dark:border-[#2B2944] bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md pb-safe no-print">
          <div className="grid grid-cols-5 h-16 items-center">
            <button
              type="button"
              onClick={() => {
                setLibraryMenuOpen(false);
                refreshLibrary();
                setView("dashboard");
              }}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition cursor-pointer ${
                !libraryMenuOpen && view === "dashboard"
                  ? "text-[#6949FF] dark:text-[#9D85FF]"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <Home className="w-5 h-5" />
              <span>Beranda</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLibraryMenuOpen(false);
                refreshLibrary();
                setView("flashcards");
              }}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition cursor-pointer ${
                !libraryMenuOpen && view === "flashcards"
                  ? "text-[#6949FF] dark:text-[#9D85FF]"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <Layers className="w-5 h-5" />
              <span>Flashcard</span>
            </button>

            {/* Floating Center '+' Create Quiz Button */}
            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={() => openCreateView()}
                aria-label="Buat Baru"
                className={`-mt-6 w-14 h-14 rounded-full bg-[#6949FF] hover:bg-[#775AFF] text-white flex items-center justify-center shadow-[0_6px_18px_rgba(105,73,255,0.5)] border-4 border-[#F8F9FE] dark:border-[#121121] active:scale-95 transition cursor-pointer ${
                  !libraryMenuOpen && view === "create" ? "ring-2 ring-[#9D85FF]" : ""
                }`}
              >
                <Plus className="w-7 h-7 stroke-[2.75]" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setLibraryMenuOpen((v) => !v)}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition cursor-pointer ${
                view === "library" || view === "study" || view === "journey" || view === "result" || libraryMenuOpen
                  ? "text-[#6949FF] dark:text-[#9D85FF]"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <div className="relative">
                <Library className="w-5 h-5" />
                {quizzes.length > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#6949FF] text-white text-[10px] font-extrabold flex items-center justify-center">
                    {quizzes.length}
                  </span>
                )}
              </div>
              <span>Library</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLibraryMenuOpen(false);
                setView("settings");
              }}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition cursor-pointer ${
                !libraryMenuOpen && view === "settings"
                  ? "text-[#6949FF] dark:text-[#9D85FF]"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <SettingsIcon className="w-5 h-5" />
              <span>Settings</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
