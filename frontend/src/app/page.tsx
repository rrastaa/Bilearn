"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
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
  ShieldAlert,
  Sparkles,
  Sun,
  User as UserIcon,
  X,
  Zap,
} from "lucide-react";
import { AccountView } from "@/components/AccountView";
import {
  AvatarCharacter,
  AvatarStudioView,
  DEFAULT_AVATAR,
  parseAvatarConfig,
  saveAvatarConfig,
} from "@/components/AvatarBuilder";
import { AuthGateView } from "@/components/AuthGateView";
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
  getAuthToken,
  getDashboardStats,
  getJourney,
  getMe,
  getQuiz,
  getSettings,
  getSharedQuiz,
  importSharedQuiz,
  listJourneys,
  listQuizzes,
  logoutAccount,
  recordAttempt,
  setAuthToken,
  startJourneyStage,
  updateProfile,
} from "@/lib/api";
import {
  estimateStageRemaining,
  formatEtaClock,
  formatEtaRemaining,
  recordTimingSample,
} from "@/lib/etaEstimator";
import { balanceQuestionsForPlay } from "@/lib/answerBalancer";
import { useI18n } from "@/lib/i18n";
import {
  clearPlaySession,
  listSavedPlaySessions,
  loadPlaySession,
  type SavedPlaySession,
} from "@/lib/playSession";
import { sfx } from "@/lib/sfx";
import { loadTimerPref, saveTimerPref } from "@/lib/timerPrefs";
import type {
  AppSettings,
  AttemptAnswer,
  AuthUser,
  DashboardStats,
  Journey,
  JourneyStage,
  JourneySummary,
  PlayConfig,
  QuestionTypeItem,
  QuizQuestion,
  QuizSet,
  QuizSetSummary,
  SharedQuizPreview,
  TimerMode,
} from "@/lib/types";

type ViewMode =
  | "dashboard"
  | "create"
  | "library"
  | "journey"
  | "flashcards"
  | "account"
  | "avatar"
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
  timer_mode: "per_question",
  speed_scoring: true,
  sfx_enabled: true,
  instant_explanation: true,
  ai_provider: "gemini",
  ai_model: "gemini-3.5-flash-lite",
  custom_api_key: "",
  custom_base_url: "",
  ollama_base_url: "http://localhost:11434",
  ui_language: "id",
  output_language: "auto",
};

export default function HomePage() {
  const { setLang, t } = useI18n();
  const [view, setView] = useState<ViewMode>("dashboard");
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authGateVisible, setAuthGateVisible] = useState(false);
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
  const [sharedPreview, setSharedPreview] = useState<SharedQuizPreview | null>(null);
  const [importingShared, setImportingShared] = useState(false);
  const [sessionReplacedOpen, setSessionReplacedOpen] = useState(false);
  const lastSessionCheckRef = useRef<number>(0);
  const lastNonCreateViewRef = useRef<ViewMode>("dashboard");

  useEffect(() => {
    if (view !== "create") {
      lastNonCreateViewRef.current = view;
    }
  }, [view]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const shareCode = params.get("share");
    if (!shareCode) return;
    getSharedQuiz(shareCode)
      .then((res) => setSharedPreview(res))
      .catch(() => {});
  }, []);

  const resumeCreateView = () => {
    setLibraryMenuOpen(false);
    setView("create");
  };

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
  const [readyQuiz, setReadyQuiz] = useState<{
    quiz: QuizSet;
    timerSeconds: number;
    timerMode?: TimerMode;
  } | null>(null);
  const [bgStageGen, setBgStageGen] = useState<{
    active: boolean;
    journey: Journey;
    stage: JourneyStage;
    elapsedSec: number;
    attemptInfo: string | null;
    error: string | null;
    readyQuiz: QuizSet | null;
  } | null>(null);
  const bgStageAbortRef = useRef<AbortController | null>(null);
  const bgStageCancelledRef = useRef(false);
  const viewRef = useRef<ViewMode>(view);
  const prevViewRef = useRef<ViewMode>(view);
  const viewHistoryRef = useRef<ViewMode[]>([]);
  const skipHistoryPushRef = useRef(false);
  const [swipeBackOffset, setSwipeBackOffset] = useState(0);

  useEffect(() => {
    if (!bgStageGen?.active) return;
    const startedAt = Date.now() - bgStageGen.elapsedSec * 1000;
    const id = setInterval(() => {
      setBgStageGen((prev) =>
        prev && prev.active
          ? { ...prev, elapsedSec: Math.floor((Date.now() - startedAt) / 1000) }
          : prev
      );
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgStageGen?.active, bgStageGen?.stage.id]);

  const openStageQuizInArena = (quiz: QuizSet, journey: Journey, stage: JourneyStage) => {
    setActiveJourney(journey);
    setActiveJourneyStage({ journeyId: journey.id, stageId: stage.id });
    const savedJourneyTimer = loadTimerPref("journey", journey.id, authUser?.id);
    startArenaWithQuiz(quiz, undefined, {
      timer_seconds: savedJourneyTimer?.timer_seconds ?? settings.timer_seconds,
      timer_mode: savedJourneyTimer?.timer_mode ?? settings.timer_mode ?? "per_question",
      speed_scoring: settings.speed_scoring,
      sfx_enabled: settings.sfx_enabled,
      instant_explanation: settings.instant_explanation,
    });
  };

  const handleCancelStageGen = () => {
    bgStageCancelledRef.current = true;
    bgStageAbortRef.current?.abort();
    setBgStageGen(null);
  };

  const handleLaunchStageInBg = async (journey: Journey, stage: JourneyStage) => {
    bgStageCancelledRef.current = false;
    const needsGeneration = !stage.quiz_id;
    setBgStageGen({
      active: true,
      journey,
      stage,
      elapsedSec: 0,
      attemptInfo: null,
      error: null,
      readyQuiz: null,
    });

    const maxAttempts = 3;
    const genStartMs = Date.now();
    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (bgStageCancelledRef.current) return;
      const controller = new AbortController();
      bgStageAbortRef.current = controller;
      try {
        if (attempt > 1) {
          setBgStageGen((prev) =>
            prev ? { ...prev, attemptInfo: `Mencoba ulang (${attempt}/${maxAttempts})...` } : prev
          );
        }
        const quiz = await startJourneyStage(journey.id, stage.id, controller.signal);
        if (bgStageCancelledRef.current) return;
        if (needsGeneration) {
          recordTimingSample(
            "stage",
            (Date.now() - genStartMs) / 1000,
            Math.max(1, quiz.questions.length || stage.question_count),
            journey.visual_mode !== "none"
          );
        }
        // Refresh journey so stage.quiz_id is updated
        getJourney(journey.id)
          .then((fresh) => {
            setActiveJourney((curr) => (curr?.id === fresh.id ? fresh : curr));
          })
          .catch(() => {});

        if (viewRef.current === "journey") {
          setBgStageGen(null);
          openStageQuizInArena(quiz, journey, stage);
        } else {
          setBgStageGen({
            active: false,
            journey,
            stage,
            elapsedSec: 0,
            attemptInfo: null,
            error: null,
            readyQuiz: quiz,
          });
        }
        return;
      } catch (e) {
        if (bgStageCancelledRef.current || (e as Error).name === "AbortError") {
          return;
        }
        lastErr = e;
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 1500 * attempt));
        }
      }
    }

    if (!bgStageCancelledRef.current) {
      setBgStageGen({
        active: false,
        journey,
        stage,
        elapsedSec: 0,
        attemptInfo: null,
        error: lastErr instanceof Error ? lastErr.message : "Gagal menyiapkan soal Stage ini.",
        readyQuiz: null,
      });
    }
  };

  useEffect(() => {
    const prev = prevViewRef.current;
    if (prev !== view) {
      if (skipHistoryPushRef.current) {
        skipHistoryPushRef.current = false;
      } else if (prev !== "arena") {
        const stack = viewHistoryRef.current;
        if (stack[stack.length - 1] !== prev) {
          stack.push(prev);
          if (stack.length > 25) stack.shift();
        }
      }
      prevViewRef.current = view;
    }
    viewRef.current = view;
    setLibraryMenuOpen(false);
  }, [view]);

  // Left-edge swipe-right gesture to go back to previous page (disabled during Quiz Arena)
  useEffect(() => {
    let tracking = false;
    let decided = false;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let currentDx = 0;

    const reset = () => {
      tracking = false;
      decided = false;
      currentDx = 0;
      setSwipeBackOffset(0);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (viewRef.current === "arena" || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.clientX > 36) return;
      tracking = true;
      decided = false;
      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
      currentDx = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (!decided) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (dx <= 0 || Math.abs(dy) > dx * 0.9) {
          reset();
          return;
        }
        decided = true;
      }

      currentDx = Math.max(0, Math.min(130, dx));
      setSwipeBackOffset(currentDx);
    };

    const onTouchEnd = () => {
      if (!tracking) return;
      const elapsed = Date.now() - startTime;
      const triggered = decided && (currentDx >= 78 || (currentDx >= 45 && elapsed < 260));
      reset();
      if (!triggered) return;

      const stack = viewHistoryRef.current;
      let target: ViewMode | undefined;
      while (stack.length > 0) {
        const candidate = stack.pop();
        if (candidate && candidate !== viewRef.current && candidate !== "arena") {
          target = candidate;
          break;
        }
      }
      if (!target) {
        if (viewRef.current === "study" || viewRef.current === "journey" || viewRef.current === "result") {
          target = "library";
        } else if (viewRef.current !== "dashboard") {
          target = "dashboard";
        }
      }
      if (target) {
        skipHistoryPushRef.current = true;
        setView(target);
      }
    };

    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: true });
    document.addEventListener("touchend", onTouchEnd, { passive: true });
    document.addEventListener("touchcancel", reset, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("touchcancel", reset);
    };
  }, []);

  // Global tactile button click SFX (respects settings.sfx_enabled)
  const sfxEnabledRef = useRef<boolean>(settings.sfx_enabled);
  useEffect(() => {
    sfxEnabledRef.current = settings.sfx_enabled;
  }, [settings.sfx_enabled]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (!sfxEnabledRef.current) return;
      if (
        viewRef.current === "dashboard" ||
        viewRef.current === "settings" ||
        viewRef.current === "account" ||
        viewRef.current === "create"
      ) {
        return;
      }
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
    timer_mode: "per_question",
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

  useEffect(() => {
    if (typeof document === "undefined") return;
    const themeColor = darkMode ? "#1b1a2e" : "#ffffff";
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length > 0) {
      metas.forEach((m) => {
        m.setAttribute("content", themeColor);
        m.removeAttribute("media");
      });
    } else {
      const meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.content = themeColor;
      document.head.appendChild(meta);
    }
  }, [darkMode]);

  const applyTheme = (nextDark: boolean) => {
    setDarkMode(nextDark);
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", nextDark);
    }
  };

  const toggleTheme = () => {
    applyTheme(!darkMode);
  };

  const resetWorkspaceState = useCallback(() => {
    setQuizzes([]);
    setJourneys([]);
    setDashboardStats(null);
    setActiveJourney(null);
    setActiveJourneyStage(null);
    setActiveQuiz(null);
    setPlayQuestions([]);
    setResumeSession(null);
    setSavedSessions({});
    setLastResult(null);
    setReadyQuiz(null);
    setBgGenStatus({
      active: false,
      label: "",
      generated: 0,
      target: 0,
      hasError: false,
    });
    setSettings(DEFAULT_SETTINGS);
    setPlayConfig({
      timer_seconds: DEFAULT_SETTINGS.timer_seconds,
      timer_mode: DEFAULT_SETTINGS.timer_mode,
      speed_scoring: DEFAULT_SETTINGS.speed_scoring,
      sfx_enabled: DEFAULT_SETTINGS.sfx_enabled,
      instant_explanation: DEFAULT_SETTINGS.instant_explanation,
    });
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleSessionReplaced = () => {
      setAuthToken(null);
      setAuthUser(null);
      resetWorkspaceState();
      setView("dashboard");
      setAuthGateVisible(true);
      setSessionReplacedOpen(true);
    };
    window.addEventListener("bilearn:session-replaced", handleSessionReplaced);
    return () => {
      window.removeEventListener("bilearn:session-replaced", handleSessionReplaced);
    };
  }, [resetWorkspaceState]);

  // Check session when user returns to the tab/window (zero idle server load)
  useEffect(() => {
    if (!authUser || authUser.is_guest || typeof window === "undefined") return;
    const checkOnFocus = () => {
      if (document.visibilityState !== "visible") return;
      if (!getAuthToken()) return;
      const now = Date.now();
      if (now - lastSessionCheckRef.current < 5000) return;
      lastSessionCheckRef.current = now;
      getMe().catch(() => {});
    };
    window.addEventListener("focus", checkOnFocus);
    document.addEventListener("visibilitychange", checkOnFocus);
    return () => {
      window.removeEventListener("focus", checkOnFocus);
      document.removeEventListener("visibilitychange", checkOnFocus);
    };
  }, [authUser]);

  const refreshLibrary = useCallback(async (uid?: string | null) => {
    const resolvedUid = uid !== undefined ? uid : authUser?.id;
    setLoadingLibrary(true);
    setSavedSessions(listSavedPlaySessions(resolvedUid));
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
  }, [authUser?.id]);

  const loadUserWorkspace = useCallback(async (uid?: string | null) => {
    getSettings()
      .then((s) => {
        setSettings(s);
        if (s.ui_language === "en" || s.ui_language === "id") {
          setLang(s.ui_language);
        }
        setPlayConfig({
          timer_seconds: s.timer_seconds,
          timer_mode: s.timer_mode || "per_question",
          speed_scoring: s.speed_scoring,
          sfx_enabled: s.sfx_enabled,
          instant_explanation: s.instant_explanation,
        });
      })
      .catch(() => {});
    refreshLibrary(uid);
  }, [refreshLibrary]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthReady(true);
      setAuthGateVisible(true);
      return;
    }
    getMe()
      .then((u) => {
        setAuthUser(u);
        setAuthGateVisible(false);
        loadUserWorkspace(u.id);
      })
      .catch(() => {
        setAuthToken(null);
        setAuthGateVisible(true);
      })
      .finally(() => setAuthReady(true));
  }, [loadUserWorkspace]);

  const startArenaWithQuiz = (
    quiz: QuizSet,
    customQuestions?: QuizQuestion[],
    customConfig?: PlayConfig
  ) => {
    clearPlaySession(quiz.id, authUser?.id);
    setSavedSessions(listSavedPlaySessions(authUser?.id));
    const sourceQs = customQuestions || quiz.questions;
    const balanced = balanceQuestionsForPlay(sourceQs);
    const savedQuizTimer = loadTimerPref("quiz", quiz.id, authUser?.id);
    const resolvedConfig: PlayConfig = customConfig || {
      timer_seconds: savedQuizTimer?.timer_seconds ?? settings.timer_seconds,
      timer_mode: savedQuizTimer?.timer_mode ?? settings.timer_mode ?? "per_question",
      speed_scoring: settings.speed_scoring,
      sfx_enabled: settings.sfx_enabled,
      instant_explanation: settings.instant_explanation,
    };
    setActiveQuiz(quiz);
    setPlayQuestions(balanced);
    setResumeSession(null);
    setPlayConfig(resolvedConfig);
    setView("arena");
  };

  const handleResumeQuiz = async (quizId: string) => {
    const saved = loadPlaySession(quizId, authUser?.id);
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
    setSavedSessions(listSavedPlaySessions(authUser?.id));
    const full = await getQuiz(quizId);
    const savedQuizTimer = loadTimerPref("quiz", quizId, authUser?.id);
    if (savedQuizTimer) {
      setPlayConfig((prev) => ({
        ...prev,
        timer_seconds: savedQuizTimer.timer_seconds,
        timer_mode: savedQuizTimer.timer_mode,
      }));
    }
    setActiveQuiz(full);
    setView("study");
  };

  const handleDeleteQuiz = async (quizId: string) => {
    clearPlaySession(quizId, authUser?.id);
    await deleteQuiz(quizId);
    refreshLibrary();
  };

  const handleOpenJourney = async (journeyId: string) => {
    const full = await getJourney(journeyId);
    const savedJourneyTimer = loadTimerPref("journey", journeyId, authUser?.id);
    if (savedJourneyTimer) {
      setPlayConfig((prev) => ({
        ...prev,
        timer_seconds: savedJourneyTimer.timer_seconds,
        timer_mode: savedJourneyTimer.timer_mode,
      }));
    }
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

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F9FE] dark:bg-[#121121]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#6949FF] flex items-center justify-center text-white shadow-lg shadow-[#6949FF]/30">
            <Zap className="w-6 h-6 fill-white animate-pulse" />
          </div>
          <span className="text-xs font-extrabold text-slate-500 dark:text-slate-400">
            {t("Memuat sesi Bilearn...", "Loading Bilearn session...")}
          </span>
        </div>
      </div>
    );
  }

  if (authGateVisible || !authUser) {
    return (
      <AuthGateView
        initialMode={authUser?.is_guest ? "register" : "login"}
        subtitle={
          authUser?.is_guest
            ? t(
                "Buat akun atau masuk dengan Google agar progres Mode Tamu milikmu tersimpan permanen.",
                "Create an account or sign in with Google to permanently save your Guest Mode progress."
              )
            : undefined
        }
        onCancelToGuest={
          authUser?.is_guest ? () => setAuthGateVisible(false) : undefined
        }
        onAuthenticated={(u) => {
          resetWorkspaceState();
          setAuthUser(u);
          setAuthGateVisible(false);
          setView("dashboard");
          loadUserWorkspace(u.id);
        }}
      />
    );
  }

  const navAvatarConfig = authUser
    ? parseAvatarConfig(authUser.avatar_url, authUser.id) || DEFAULT_AVATAR
    : null;
  const isAccountTabActive =
    !libraryMenuOpen && (view === "account" || view === "avatar" || view === "settings");

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navigation */}
      <header
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
        className="fixed top-0 inset-x-0 z-50 border-b border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] no-print"
      >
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
            <span>Bilearn</span>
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
                onClick={resumeCreateView}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold transition cursor-pointer ${
                  !libraryMenuOpen && view === "create"
                    ? "bg-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                    : "text-slate-600 dark:text-slate-300 hover:bg-[#6949FF]/10 hover:text-[#6949FF] dark:hover:text-[#B9ABFF]"
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>{t("Buat", "Create")}</span>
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
                  className={`absolute left-0 top-12 w-56 z-50 transition-all duration-150 ease-out origin-top-left ${
                    libraryMenuOpen
                      ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
                      : "opacity-0 -translate-y-1.5 scale-95 pointer-events-none"
                  }`}
                >
                  <div className="z-60 rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md shadow-[0_14px_36px_rgba(18,17,33,0.24)] p-1.5 flex flex-col gap-1">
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
                  setView("account");
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-bold transition cursor-pointer ${
                  isAccountTabActive
                    ? "bg-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                    : "text-slate-600 dark:text-slate-300 hover:bg-[#6949FF]/10 hover:text-[#6949FF] dark:hover:text-[#B9ABFF]"
                }`}
              >
                {navAvatarConfig ? (
                  <span
                    className={`rounded-full overflow-hidden shrink-0 ${
                      isAccountTabActive ? "ring-2 ring-white/80" : "ring-1 ring-black/10 dark:ring-white/15"
                    }`}
                  >
                    <AvatarCharacter config={navAvatarConfig} size={22} />
                  </span>
                ) : (
                  <span className="w-5 h-5 rounded-full bg-[#6949FF]/15 text-[#6949FF] dark:text-[#C4B5FF] text-[10px] font-black flex items-center justify-center shrink-0">
                    {(authUser?.display_name || "P")[0].toUpperCase()}
                  </span>
                )}
                <span>{t("Akun", "Account")}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-full border border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-300 hover:bg-[#6949FF]/10 hover:text-[#6949FF] transition cursor-pointer"
              title={
                darkMode
                  ? t("Ganti ke Light Mode", "Switch to Light Mode")
                  : t("Ganti ke Dark Mode", "Switch to Dark Mode")
              }
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </nav>
        </div>
      </header>
      <div
        aria-hidden="true"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
        className="no-print"
      >
        <div className="h-14 sm:h-16 border-b border-transparent" />
      </div>

      {/* Main Content */}
      <main
        className="flex-1 px-3 sm:px-4 py-4 sm:py-8 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:pb-8"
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
            isActive={view === "create"}
            initialMode={generatorMode}
            modeSignal={generatorModeSignal}
            presetTypes={generatorPresetTypes}
            onExitCreate={() => setView(lastNonCreateViewRef.current)}
            onStatusChange={setBgGenStatus}
            onJourneyCreated={(journey, timerSeconds, timerMode) => {
              refreshLibrary();
              if (timerSeconds !== undefined) {
                const pref = {
                  timer_seconds: timerSeconds,
                  timer_mode: timerMode || ("per_question" as const),
                };
                saveTimerPref("journey", journey.id, pref, authUser?.id);
                setPlayConfig((prev) => ({
                  ...prev,
                  timer_seconds: pref.timer_seconds,
                  timer_mode: pref.timer_mode,
                }));
              }
              setActiveJourney(journey);
              setView("journey");
            }}
            onQuizGenerated={(quiz, timerSeconds, timerMode) => {
              setActiveJourneyStage(null);
              refreshLibrary();
              saveTimerPref(
                "quiz",
                quiz.id,
                {
                  timer_seconds: timerSeconds,
                  timer_mode: timerMode || "per_question",
                },
                authUser?.id
              );
              if (viewRef.current === "create") {
                setReadyQuiz(null);
                startArenaWithQuiz(quiz, undefined, {
                  timer_seconds: timerSeconds,
                  timer_mode: timerMode || "per_question",
                  speed_scoring: settings.speed_scoring,
                  sfx_enabled: settings.sfx_enabled,
                  instant_explanation: settings.instant_explanation,
                });
              } else {
                setReadyQuiz({ quiz, timerSeconds, timerMode });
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
            bgStageGen={
              bgStageGen
                ? {
                    active: bgStageGen.active,
                    journeyId: bgStageGen.journey.id,
                    stageId: bgStageGen.stage.id,
                    elapsedSec: bgStageGen.elapsedSec,
                    attemptInfo: bgStageGen.attemptInfo,
                  }
                : null
            }
            onLaunchStage={handleLaunchStageInBg}
            onCancelStageLaunch={handleCancelStageGen}
            onStartStageQuiz={(quiz, journey, stage) => {
              openStageQuizInArena(quiz, journey, stage);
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

        {view === "account" && authUser && (
          <AccountView
            user={authUser}
            settings={settings}
            stats={dashboardStats}
            journeys={journeys}
            darkMode={darkMode}
            onToggleTheme={applyTheme}
            onOpenSettings={() => setView("settings")}
            onOpenAvatarStudio={() => setView("avatar")}
            onOpenImportedQuiz={(quiz) => {
              refreshLibrary();
              setActiveQuiz(quiz);
              setView("study");
            }}
            onSwitchToAuth={() => setAuthGateVisible(true)}
          />
        )}

        {view === "avatar" && authUser && (
          <AvatarStudioView
            initialConfig={parseAvatarConfig(authUser.avatar_url, authUser.id) || DEFAULT_AVATAR}
            onBack={() => setView("account")}
            onSave={async (next) => {
              saveAvatarConfig(next, authUser.id);
              try {
                const updated = await updateProfile({
                  avatar_url: JSON.stringify(next),
                });
                setAuthUser(updated);
              } catch {
                // ignore network error, localStorage already saved
              }
              setView("account");
            }}
          />
        )}

        {view === "settings" && (
          <SettingsView
            settings={settings}
            user={authUser}
            darkMode={darkMode}
            onToggleTheme={applyTheme}
            onBack={() => setView("account")}
            onUserUpdated={(nextUser) => setAuthUser(nextUser)}
            onRegisterAccount={() => setAuthGateVisible(true)}
            onLogout={
              authUser?.is_guest
                ? undefined
                : async () => {
                    await logoutAccount();
                    setAuthUser(null);
                    resetWorkspaceState();
                    setView("dashboard");
                    setAuthGateVisible(true);
                  }
            }
            onSettingsSaved={(next) => {
              setSettings(next);
              if (next.ui_language === "en" || next.ui_language === "id") {
                setLang(next.ui_language);
              }
              setPlayConfig({
                timer_seconds: next.timer_seconds,
                timer_mode: next.timer_mode || "per_question",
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
            userId={authUser?.id}
            quizId={activeQuiz.id}
            quizTitle={activeQuiz.title}
            questions={playQuestions}
            playConfig={playConfig}
            initialSession={resumeSession}
            isJourneyMode={Boolean(activeJourneyStage)}
            onExit={() => {
              setSavedSessions(listSavedPlaySessions(authUser?.id));
              if (activeJourneyStage && activeJourney) {
                setView("journey");
              } else {
                setView("study");
              }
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
            onQuizUpdated={(updated) => {
              setActiveQuiz(updated);
              refreshLibrary();
            }}
            onPlay={(cfg) => {
              saveTimerPref(
                "quiz",
                activeQuiz.id,
                {
                  timer_seconds: cfg.timer_seconds,
                  timer_mode: cfg.timer_mode || "per_question",
                },
                authUser?.id
              );
              startArenaWithQuiz(activeQuiz, undefined, cfg);
            }}
            onResume={() => handleResumeQuiz(activeQuiz.id)}
            onBack={() => {
              refreshLibrary();
              setView("library");
            }}
          />
        )}
      </main>

      {/* Floating Background Stage Generation / Stage Ready Pill */}
      {view !== "arena" &&
        bgStageGen &&
        ((bgStageGen.active && view !== "journey") ||
          Boolean(bgStageGen.readyQuiz) ||
          Boolean(bgStageGen.error)) && (() => {
          const eta = estimateStageRemaining(
            bgStageGen.stage.question_count,
            bgStageGen.journey.visual_mode !== "none",
            bgStageGen.stage.key_points.length === 0 && bgStageGen.stage.stage_type !== "boss",
            bgStageGen.elapsedSec
          );
          return (
            <div className="fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:bottom-6 z-[46] px-4 flex justify-center pointer-events-none no-print">
              {bgStageGen.readyQuiz ? (
                <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-emerald-500/40 bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md shadow-[0_12px_36px_rgba(16,185,129,0.28)] px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                        {t(
                          `Stage ${bgStageGen.stage.stage_order} Siap Dimainkan!`,
                          `Stage ${bgStageGen.stage.stage_order} Ready to Play!`
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                        {bgStageGen.stage.title}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const target = bgStageGen;
                        setBgStageGen(null);
                        if (target.readyQuiz) {
                          openStageQuizInArena(target.readyQuiz, target.journey, target.stage);
                        }
                      }}
                      className="btn-pill-primary inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-extrabold cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{t("Main", "Play")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBgStageGen(null)}
                      className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      title={t("Tutup", "Close")}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : bgStageGen.error ? (
                <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-rose-500/40 bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md shadow-xl px-4 py-2.5 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-rose-600 dark:text-rose-400">
                      {t(
                        `Gagal Siapkan Stage ${bgStageGen.stage.stage_order}`,
                        `Failed to Prepare Stage ${bgStageGen.stage.stage_order}`
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      {bgStageGen.error}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleLaunchStageInBg(bgStageGen.journey, bgStageGen.stage)}
                      className="px-3 py-1.5 rounded-xl bg-[#6949FF] hover:bg-[#7A5BFF] text-white text-xs font-extrabold cursor-pointer"
                    >
                      {t("Coba Lagi", "Retry")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBgStageGen(null)}
                      className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-[#6949FF]/40 bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md shadow-[0_10px_30px_rgba(18,17,33,0.35)] px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveJourney(bgStageGen.journey);
                      setView("journey");
                    }}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Loader2 className="w-4 h-4 animate-spin text-[#6949FF] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#6949FF] dark:text-[#C4B5FF] truncate">
                        {t(
                          `Menyiapkan Stage ${bgStageGen.stage.stage_order}`,
                          `Preparing Stage ${bgStageGen.stage.stage_order}`
                        )}
                      </div>
                      <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                        {formatEtaClock(bgStageGen.elapsedSec)} ·{" "}
                        {eta.remainingSec > 0
                          ? formatEtaRemaining(eta.remainingSec)
                          : t("Hampir selesai...", "Almost done...")}
                        {bgStageGen.attemptInfo ? ` · ${bgStageGen.attemptInfo}` : ""}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelStageGen}
                    className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold shrink-0 cursor-pointer"
                  >
                    {t("Batalkan", "Cancel")}
                  </button>
                </div>
              )}
            </div>
          );
        })()}

      {/* Floating Background Generation Status / Quiz Ready Pill (visible on other tabs) */}
      {view !== "create" && view !== "arena" && (bgGenStatus.active || bgGenStatus.hasError || readyQuiz) && (
        <div className="fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:bottom-6 z-[45] px-4 flex justify-center pointer-events-none no-print">
          {readyQuiz ? (
            <div className="pointer-events-auto w-full max-w-md rounded-full border border-emerald-500/40 bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md shadow-[0_12px_36px_rgba(16,185,129,0.28)] px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                    {t("Kuis Siap Dimainkan!", "Quiz Ready to Play!")}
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
                      timer_mode: target.timerMode || "per_question",
                      speed_scoring: settings.speed_scoring,
                      sfx_enabled: settings.sfx_enabled,
                      instant_explanation: settings.instant_explanation,
                    });
                  }}
                  className="btn-pill-primary inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-extrabold cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>{t("Main", "Play")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReadyQuiz(null)}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  title={t("Tutup", "Close")}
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
              <span className="text-[11px] opacity-75 underline">{t("Lihat →", "View →")}</span>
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
            className={`md:hidden fixed inset-0 z-[35] bg-black/35 transition-opacity duration-200 will-change-[opacity] ${
              libraryMenuOpen
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
            }`}
          />
          {/* Mobile Radial Fan-Out Library Menu (blooms from Library tab center at 30vw from right) */}
          <div
            aria-hidden={!libraryMenuOpen}
            style={{
              right: "30vw",
              bottom: "calc(24px + env(safe-area-inset-bottom, 0px))",
            }}
            className="md:hidden fixed translate-x-1/2 z-[45] pointer-events-none no-print"
          >
            {/* Radial Option 1: Quiz (blooms top-left) */}
            <button
              type="button"
              onClick={() => {
                setLibraryMenuOpen(false);
                setLibraryTab("quizzes");
                refreshLibrary();
                setView("library");
              }}
              style={{
                transitionTimingFunction: "cubic-bezier(0.34, 1.45, 0.64, 1)",
              }}
              className={`absolute left-1/2 bottom-0 -translate-x-1/2 flex flex-col items-center gap-1 transition-all duration-300 cursor-pointer ${
                libraryMenuOpen
                  ? "-translate-x-[calc(50%+44px)] -translate-y-[60px] scale-100 opacity-100 pointer-events-auto"
                  : "translate-y-0 scale-0 opacity-0 pointer-events-none"
              }`}
            >
              <span className="w-12 h-12 rounded-full bg-gradient-to-br from-[#6949FF] to-[#8B5CF6] text-white flex items-center justify-center shadow-[0_5px_0_#4728D6,0_10px_20px_rgba(105,73,255,0.4)]  active:translate-y-0.5">
                <BookOpen className="w-5 h-5" />
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white dark:bg-[#22203A] text-slate-900 dark:text-white text-[11px] font-extrabold shadow-md border border-[#ECECF6] dark:border-[#2B2944] whitespace-nowrap">
                Quiz ({quizzes.length})
              </span>
            </button>

            {/* Radial Option 2: Journey (blooms top-right) */}
            <button
              type="button"
              onClick={() => {
                setLibraryMenuOpen(false);
                setLibraryTab("journeys");
                refreshLibrary();
                setView("library");
              }}
              style={{
                transitionTimingFunction: "cubic-bezier(0.34, 1.45, 0.64, 1)",
                transitionDelay: libraryMenuOpen ? "35ms" : "0ms",
              }}
              className={`absolute left-1/2 bottom-0 -translate-x-1/2 flex flex-col items-center gap-1 transition-all duration-300 cursor-pointer ${
                libraryMenuOpen
                  ? "translate-x-[calc(-50%+44px)] -translate-y-[60px] scale-100 opacity-100 pointer-events-auto"
                  : "translate-y-0 scale-0 opacity-0 pointer-events-none"
              }`}
            >
              <span className="w-12 h-12 rounded-full bg-gradient-to-br from-[#FBBF24] to-[#F59E0B] text-slate-950 flex items-center justify-center shadow-[0_5px_0_#B45309,0_10px_20px_rgba(245,158,11,0.4)] active:translate-y-0.5">
                <Compass className="w-5 h-5" />
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white dark:bg-[#22203A] text-slate-900 dark:text-white text-[11px] font-extrabold shadow-md border border-[#ECECF6] dark:border-[#2B2944] whitespace-nowrap">
                Journey ({journeys.length})
              </span>
            </button>
          </div>
        </>
      )}

      {/* Mobile Bottom Navigation Bar (Quizzo style with floating center '+' button) */}
      {view !== "arena" && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] pb-safe no-print">
          <div className="grid grid-cols-5 h-16 items-center">
            {(() => {
              const isHomeActive = !libraryMenuOpen && view === "dashboard";
              const isFlashcardsActive = !libraryMenuOpen && view === "flashcards";
              const isLibraryActive =
                view === "library" ||
                view === "study" ||
                view === "journey" ||
                view === "result" ||
                libraryMenuOpen;

              const renderActiveGlow = (active: boolean) => (
                <>
                  {/* Upward soft light beam
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-1.5 bottom-0 h-12 origin-bottom bg-gradient-to-t from-[#6949FF]/25 via-[#6949FF]/10 to-transparent dark:from-[#9D85FF]/30 dark:via-[#9D85FF]/12 dark:to-transparent transition-all duration-300 ease-out ${
                      active ? "opacity-100 scale-y-100" : "opacity-0 scale-y-0"
                    }`}
                  /> */}
                  {/* Glowing horizontal bottom bar */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 h-[3px] w-9 rounded-t-full bg-[#6949FF] dark:bg-[#9D85FF] shadow-[0_-2px_12px_rgba(105,73,255,0.85)] dark:shadow-[0_-2px_14px_rgba(157,133,255,0.9)] transition-all duration-300 ease-out ${
                      active ? "opacity-100 scale-x-100" : "opacity-0 scale-x-0"
                    }`}
                  />
                </>
              );

              return (
                <>
                  <button
                    type="button"
                    data-no-sfx
                    onClick={() => {
                      setLibraryMenuOpen(false);
                      refreshLibrary();
                      setView("dashboard");
                    }}
                    className={`relative h-full overflow-hidden flex flex-col items-center justify-center text-[11px] font-bold transition-colors duration-200 cursor-pointer ${
                      isHomeActive
                        ? "text-[#6949FF] dark:text-[#9D85FF]"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {renderActiveGlow(isHomeActive)}
                    <span
                      style={{ transitionTimingFunction: "cubic-bezier(0.34, 1.45, 0.64, 1)" }}
                      className={`relative z-10 transition-transform duration-300 ${
                        isHomeActive ? "scale-150 -translate-y-0.5" : "scale-100"
                      }`}
                    >
                      <Home className="w-5 h-5" />
                    </span>
                    <span
                      className={`relative z-10 overflow-hidden transition-all duration-250 ease-out ${
                        isHomeActive
                          ? "max-h-0 opacity-0 translate-y-1 mt-0"
                          : "max-h-4 opacity-100 translate-y-0 mt-1"
                      }`}
                    >
                      {t("Beranda", "Home")}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-no-sfx
                    onClick={() => {
                      setLibraryMenuOpen(false);
                      refreshLibrary();
                      setView("flashcards");
                    }}
                    className={`relative h-full overflow-hidden flex flex-col items-center justify-center text-[11px] font-bold transition-colors duration-200 cursor-pointer ${
                      isFlashcardsActive
                        ? "text-[#6949FF] dark:text-[#9D85FF]"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {renderActiveGlow(isFlashcardsActive)}
                    <span
                      style={{ transitionTimingFunction: "cubic-bezier(0.34, 1.45, 0.64, 1)" }}
                      className={`relative z-10 transition-transform duration-300 ${
                        isFlashcardsActive ? "scale-150 -translate-y-0.5" : "scale-100"
                      }`}
                    >
                      <Layers className="w-5 h-5" />
                    </span>
                    <span
                      className={`relative z-10 overflow-hidden transition-all duration-250 ease-out ${
                        isFlashcardsActive
                          ? "max-h-0 opacity-0 translate-y-1 mt-0"
                          : "max-h-4 opacity-100 translate-y-0 mt-1"
                      }`}
                    >
                      Flashcard
                    </span>
                  </button>

                  {/* Floating Center '+' Create Quiz Button */}
                  <div className="flex items-center justify-center">
                    <button
                      type="button"
                      data-no-sfx
                      onClick={resumeCreateView}
                      aria-label={t("Buat Baru", "Create New")}
                      className={`-mt-6 w-14 h-14 rounded-full bg-[#6949FF] hover:bg-[#775AFF] text-white flex items-center justify-center shadow-[0_6px_18px_rgba(105,73,255,0.5)] border-4 border-[#F8F9FE] dark:border-[#121121] active:scale-95 transition cursor-pointer ${
                        !libraryMenuOpen && view === "create" ? "ring-2 ring-[#9D85FF] scale-105" : ""
                      }`}
                    >
                      <Plus className="w-7 h-7 stroke-[2.75]" />
                    </button>
                  </div>

                  <button
                    type="button"
                    data-no-sfx
                    onClick={() => setLibraryMenuOpen((v) => !v)}
                    className={`relative h-full overflow-hidden flex flex-col items-center justify-center text-[11px] font-bold transition-colors duration-200 cursor-pointer ${
                      isLibraryActive
                        ? "text-[#6949FF] dark:text-[#9D85FF]"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {renderActiveGlow(isLibraryActive)}
                    <span
                      style={{ transitionTimingFunction: "cubic-bezier(0.34, 1.45, 0.64, 1)" }}
                      className={`relative z-10 will-change-transform transition-transform duration-300 ${
                        isLibraryActive ? "scale-150 -translate-y-0.5" : "scale-100"
                      }`}
                    >
                      <Library className="w-5 h-5" />
                      {quizzes.length > 0 && (
                        <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#6949FF] text-white text-[10px] font-extrabold flex items-center justify-center">
                          {quizzes.length}
                        </span>
                      )}
                    </span>
                    <span
                      className={`relative z-10 overflow-hidden transition-all duration-250 ease-out ${
                        isLibraryActive
                          ? "max-h-0 opacity-0 translate-y-1 mt-0"
                          : "max-h-4 opacity-100 translate-y-0 mt-1"
                      }`}
                    >
                      Library
                    </span>
                  </button>

                  <button
                    type="button"
                    data-no-sfx
                    onClick={() => {
                      setLibraryMenuOpen(false);
                      setView("account");
                    }}
                    className={`relative h-full overflow-hidden flex flex-col items-center justify-center text-[11px] font-bold transition-colors duration-200 cursor-pointer ${
                      isAccountTabActive
                        ? "text-[#6949FF] dark:text-[#9D85FF]"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {renderActiveGlow(isAccountTabActive)}
                    <span
                      style={{ transitionTimingFunction: "cubic-bezier(0.34, 1.45, 0.64, 1)" }}
                      className={`relative z-10 transition-transform duration-300 ${
                        isAccountTabActive ? "scale-150 -translate-y-0.5" : "scale-100"
                      }`}
                    >
                      {navAvatarConfig ? (
                        <span
                          className={`block rounded-full overflow-hidden transition ${
                            isAccountTabActive
                              ? "ring-2 ring-[#6949FF] dark:ring-[#9D85FF]"
                              : "ring-1 ring-black/10 dark:ring-white/15"
                          }`}
                        >
                          <AvatarCharacter config={navAvatarConfig} size={22} />
                        </span>
                      ) : (
                        <span
                          className={`w-[22px] h-[22px] rounded-full bg-[#6949FF]/15 text-[#6949FF] dark:text-[#C4B5FF] text-[10px] font-black flex items-center justify-center ${
                            isAccountTabActive ? "ring-2 ring-[#6949FF] dark:ring-[#9D85FF]" : ""
                          }`}
                        >
                          {(authUser?.display_name || "P")[0].toUpperCase()}
                        </span>
                      )}
                    </span>
                    <span
                      className={`relative z-10 overflow-hidden transition-all duration-250 ease-out ${
                        isAccountTabActive
                          ? "max-h-0 opacity-0 translate-y-1 mt-0"
                          : "max-h-4 opacity-100 translate-y-0 mt-1"
                      }`}
                    >
                      {t("Akun", "Account")}
                    </span>
                  </button>
                </>
              );
            })()}
          </div>
        </nav>
      )}

      {/* Shared Quiz Link Preview Modal (?share=...) */}
      {sharedPreview && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            setSharedPreview(null);
            if (typeof window !== "undefined") {
              window.history.replaceState({}, "", window.location.pathname);
            }
          }}
        >
          <div
            className="w-full max-w-md card-surface rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#6949FF]/15 text-[#6949FF] dark:text-[#C4B5FF]">
                {t(`Materi Dibagikan oleh ${sharedPreview.owner_name}`, `Shared by ${sharedPreview.owner_name}`)}
              </span>
              <h3 className="text-lg font-black text-slate-900 dark:text-white leading-snug pt-1">
                {sharedPreview.quiz.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {sharedPreview.quiz.questions.length} {t("Soal", "Questions")} ·{" "}
                {sharedPreview.quiz.source_summary || t("Siap dipelajari atau dimainkan", "Ready to study or play")}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={importingShared}
                onClick={async () => {
                  setImportingShared(true);
                  try {
                    const imported = await importSharedQuiz(sharedPreview.share_code);
                    refreshLibrary();
                    setActiveQuiz(imported);
                    setSharedPreview(null);
                    if (typeof window !== "undefined") {
                      window.history.replaceState({}, "", window.location.pathname);
                    }
                    setView("study");
                  } catch {
                    setImportingShared(false);
                  }
                }}
                className="btn-pill-primary flex-1 h-11 inline-flex items-center justify-center gap-1.5 text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {importingShared
                  ? t("Menyimpan...", "Saving...")
                  : t("Simpan ke Library & Buka", "Save to Library & Open")}
              </button>
              <button
                type="button"
                onClick={() => {
                  const q = sharedPreview.quiz;
                  setSharedPreview(null);
                  if (typeof window !== "undefined") {
                    window.history.replaceState({}, "", window.location.pathname);
                  }
                  startArenaWithQuiz(q);
                }}
                className="btn-pill-soft h-11 px-4 text-xs font-extrabold cursor-pointer"
              >
                {t("Main Langsung", "Play Now")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session Replaced / Logged In Elsewhere Pop-up */}
      {sessionReplacedOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm card-surface rounded-3xl p-6 space-y-4 shadow-2xl text-center">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                {t("Ada yang Login di Akunmu", "Signed In Elsewhere")}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  "Akun ini baru saja digunakan untuk masuk di perangkat atau browser lain, sehingga sesi ini otomatis keluar.",
                  "This account was just used to sign in on another device or browser, so this session was automatically signed out."
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSessionReplacedOpen(false)}
              className="btn-pill-primary w-full h-11 text-sm font-extrabold cursor-pointer"
            >
              {t("Oke, Mengerti", "Got It")}
            </button>
          </div>
        </div>
      )}

      {/* Left-edge Swipe-Back Visual Indicator */}
      {swipeBackOffset > 14 && (
        <div
          aria-hidden="true"
          style={{
            transform: `translate3d(${Math.min(72, swipeBackOffset * 0.65) - 44}px, -50%, 0) scale(${
              swipeBackOffset >= 78 ? 1.08 : 0.92
            })`,
            opacity: Math.min(1, swipeBackOffset / 55),
          }}
          className={`fixed left-0 top-1/2 z-[60] pointer-events-none w-11 h-11 rounded-full flex items-center justify-center shadow-xl border transition-colors duration-100 ${
            swipeBackOffset >= 78
              ? "bg-[#6949FF] border-[#8F77FF] text-white"
              : "bg-white/95 dark:bg-[#1B1A2E]/95 border-[#ECECF6] dark:border-[#2B2944] text-slate-700 dark:text-slate-200"
          }`}
        >
          <ArrowLeft className="w-5 h-5" />
        </div>
      )}
    </div>
  );
}
