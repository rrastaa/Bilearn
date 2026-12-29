"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Crown,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Minus,
  Play,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Square,
  StopCircle,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  createJourney,
  parseDocuments,
  planBlueprint,
  savePartialQuiz,
  streamGenerateQuiz,
} from "@/lib/api";
import { TimerSelector } from "./TimerSelector";
import { useI18n } from "@/lib/i18n";
import {
  estimateGeneratingRemaining,
  estimatePlanningRemaining,
  formatEtaClock,
  formatEtaRemaining,
  recordTimingSample,
} from "@/lib/etaEstimator";
import type {
  AppSettings,
  Difficulty,
  ExtractedImage,
  GenerateProgressEvent,
  Journey,
  OutputLanguage,
  QuestionTypeItem,
  QuizBlueprint,
  QuizQuestion,
  QuizSet,
  SourceMode,
  SourceSection,
  TimerMode,
  VisualMode,
} from "@/lib/types";

const QUESTION_TYPE_OPTIONS: {
  id: QuestionTypeItem;
  labelId: string;
  labelEn: string;
  descId: string;
  descEn: string;
}[] = [
    { id: "mcq", labelId: "Pilihan Ganda", labelEn: "Multiple Choice", descId: "4 opsi A–D", descEn: "4 options A–D" },
    { id: "true_false", labelId: "Benar / Salah", labelEn: "True / False", descId: "Cepat & tajam", descEn: "Fast & sharp" },
    { id: "short_answer", labelId: "Isian Singkat", labelEn: "Short Answer", descId: "1–4 kata/angka", descEn: "1–4 words/numbers" },
    { id: "essay", labelId: "Essay", labelEn: "Essay", descId: "Nilai AI + rubrik", descEn: "AI grading + rubric" },
  ];

function resolveInitialTypes(s: AppSettings): QuestionTypeItem[] {
  if (s.question_types && s.question_types.length > 0) return s.question_types;
  if (s.question_type === "mcq") return ["mcq"];
  if (s.question_type === "true_false") return ["true_false"];
  if (s.question_type === "short_answer") return ["short_answer"];
  if (s.question_type === "essay") return ["essay"];
  if (s.question_type === "mixed_all") return ["mcq", "true_false", "essay"];
  return ["mcq", "true_false"];
}

export type CreateMode = "quiz" | "journey";

export interface BackgroundGenStatus {
  active: boolean;
  label: string;
  generated: number;
  target: number;
  hasError: boolean;
}

interface QuizGeneratorViewProps {
  settings: AppSettings;
  isActive?: boolean;
  initialMode?: CreateMode;
  modeSignal?: number;
  presetTypes?: QuestionTypeItem[] | null;
  onExitCreate?: () => void;
  onStatusChange?: (status: BackgroundGenStatus) => void;
  onQuizGenerated: (quiz: QuizSet, timerSeconds: number, timerMode?: TimerMode) => void;
  onJourneyCreated?: (journey: Journey, timerSeconds?: number, timerMode?: TimerMode) => void;
}

const QUICK_CHIPS = [
  "Soal teori saja",
  "Semua soal pakai grafik/diagram",
  "Fokus hitungan & studi kasus",
  "Fokus konsep penting & pengecoh realistis",
];

const AUTO_JOURNEY_CHAR_LIMIT = 25000;
const AUTO_JOURNEY_PAGE_LIMIT = 15;

type WizardStep = 1 | 2 | 3 | 4;

export function QuizGeneratorView({
  settings,
  isActive = true,
  initialMode = "quiz",
  modeSignal = 0,
  presetTypes,
  onExitCreate,
  onStatusChange,
  onQuizGenerated,
  onJourneyCreated,
}: QuizGeneratorViewProps) {
  const { lang, t } = useI18n();
  const isEn = lang === "en";
  const [step, setStep] = useState<WizardStep>(1);
  const [createMode, setCreateMode] = useState<CreateMode>(initialMode);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Step 2: Material
  const [pastedText, setPastedText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [parsedText, setParsedText] = useState("");
  const [parsedPages, setParsedPages] = useState<number>(0);
  const [parsedFileSections, setParsedFileSections] = useState<SourceSection[]>([]);
  const [pdfImages, setPdfImages] = useState<ExtractedImage[]>([]);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [parsing, setParsing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [journeyVerifyOpen, setJourneyVerifyOpen] = useState(false);

  // Step 3: Quiz / Journey details
  const [title, setTitle] = useState("");
  const [sourceMode, setSourceMode] = useState<SourceMode>(settings.source_mode);
  const [difficulty, setDifficulty] = useState<Difficulty>(settings.difficulty);
  const [questionTypes, setQuestionTypes] = useState<QuestionTypeItem[]>(() =>
    resolveInitialTypes(settings)
  );
  const [visualMode, setVisualMode] = useState<VisualMode>(settings.visual_mode);
  const [questionCount, setQuestionCount] = useState<number>(() =>
    Math.max(1, Math.min(50, settings.question_count || 10))
  );
  const [countMode, setCountMode] = useState<"fixed" | "all_material">("fixed");
  const [journeyCountMode, setJourneyCountMode] = useState<"auto" | "manual">("auto");
  const [journeyStageCount, setJourneyStageCount] = useState<number>(8);
  const [journeyTotalStageMode, setJourneyTotalStageMode] = useState<"auto" | "manual">("auto");
  const [journeyTotalStages, setJourneyTotalStages] = useState<number>(6);
  const [creatingJourney, setCreatingJourney] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState<number>(settings.timer_seconds);
  const [timerMode, setTimerMode] = useState<TimerMode>(settings.timer_mode || "per_question");
  const [outputLanguage, setOutputLanguage] = useState<OutputLanguage>(
    settings.output_language || "auto"
  );
  const [customInstructions, setCustomInstructions] = useState("");

  useEffect(() => {
    setTimerSeconds(settings.timer_seconds);
    setTimerMode(settings.timer_mode || "per_question");
  }, [settings.timer_seconds, settings.timer_mode]);

  useEffect(() => {
    if (settings.output_language) {
      setOutputLanguage(settings.output_language);
    }
  }, [settings.output_language]);

  useEffect(() => {
    if (presetTypes && presetTypes.length > 0) {
      setQuestionTypes(presetTypes);
    }
  }, [presetTypes]);

  const toggleQuestionType = (id: QuestionTypeItem) => {
    setQuestionTypes((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  // Step 4: Auto-Plan Blueprint & SSE Generation
  const [blueprint, setBlueprint] = useState<QuizBlueprint | null>(null);
  const [planning, setPlanning] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<GenerateProgressEvent | null>(null);
  const [partialQuestions, setPartialQuestions] = useState<QuizQuestion[]>([]);
  const [partialMeta, setPartialMeta] = useState({ title: "", summary: "" });
  const [resumeContext, setResumeContext] = useState<{
    nextBatch: number;
    totalBatches: number;
    targetTotal: number;
    blueprint: QuizBlueprint | null;
  } | null>(null);
  const [savingPartial, setSavingPartial] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<"blueprint" | "generate" | "journey" | null>(null);
  const [autoRetry, setAutoRetry] = useState(false);
  const [retryCountdown, setRetryCountdown] = useState<number | null>(null);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const planningAbortRef = useRef<AbortController | null>(null);
  const autoRetryDisabledRef = useRef<boolean>(false);
  const stageHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageHoldIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stepRef = useRef<WizardStep>(step);
  const isActiveRef = useRef<boolean>(isActive);
  const isBusyRef = useRef<boolean>(false);
  const onExitCreateRef = useRef(onExitCreate);

  stepRef.current = step;
  isActiveRef.current = isActive;
  isBusyRef.current = generating || planning || creatingJourney;
  onExitCreateRef.current = onExitCreate;

  const isRunningGen = generating || planning || creatingJourney;
  useEffect(() => {
    if (!isRunningGen) {
      setElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    setElapsedSec(0);
    const id = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [isRunningGen]);

  const formatClock = formatEtaClock;
  const formatRemaining = formatEtaRemaining;

  const getPlanningEta = () =>
    estimatePlanningRemaining(charCount, elapsedSec, creatingJourney);

  const getGeneratingEta = () => {
    if (!progress) return { remainingSec: 0, calibrated: false };
    return estimateGeneratingRemaining(
      visualMode !== "none",
      elapsedSec,
      progress.generated_so_far,
      progress.target_total
    );
  };

  const navigateStep = (nextStep: WizardStep) => {
    const current = stepRef.current;
    if (nextStep === current) return;
    if (typeof window !== "undefined" && isActiveRef.current) {
      if (nextStep > current) {
        window.history.pushState({ bilearn: "create", step: nextStep }, "");
        setStep(nextStep);
        return;
      }
      if (
        nextStep === current - 1 &&
        window.history.state?.bilearn === "create" &&
        window.history.state?.step === current
      ) {
        window.history.back();
        return;
      }
      window.history.replaceState({ bilearn: "create", step: nextStep }, "");
    }
    setStep(nextStep);
  };

  // Seed browser history when entering the Create tab so swipe-back steps backward first
  useEffect(() => {
    if (!isActive || typeof window === "undefined") return;
    if (
      window.history.state?.bilearn !== "create" ||
      window.history.state?.step !== stepRef.current
    ) {
      window.history.pushState({ bilearn: "create", step: stepRef.current }, "");
    }
  }, [isActive]);

  // Handle browser back / left-edge swipe gesture across wizard steps
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePopState = (event: PopStateEvent) => {
      if (!isActiveRef.current) return;
      if (isBusyRef.current) {
        window.history.pushState({ bilearn: "create", step: stepRef.current }, "");
        return;
      }
      if (stepRef.current > 1) {
        const target =
          event.state?.bilearn === "create" &&
            typeof event.state.step === "number" &&
            event.state.step >= 1 &&
            event.state.step < stepRef.current
            ? (event.state.step as WizardStep)
            : ((stepRef.current - 1) as WizardStep);
        setStep(target);
      } else {
        onExitCreateRef.current?.();
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Sync auto-selected mode when user navigates to Create from Journey vs Quiz
  useEffect(() => {
    if (generating || planning || creatingJourney) return;
    setCreateMode(initialMode);
    if (modeSignal > 0) {
      setStep(1);
      if (typeof window !== "undefined" && isActiveRef.current) {
        window.history.replaceState({ bilearn: "create", step: 1 }, "");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode, modeSignal]);

  // Sync live generation / planning status to parent for background floating pill
  useEffect(() => {
    if (!onStatusChange) return;
    if (creatingJourney) {
      onStatusChange({
        active: true,
        label: "Menyusun Peta Journey & Stage...",
        generated: 0,
        target: 0,
        hasError: false,
      });
    } else if (planning) {
      onStatusChange({
        active: true,
        label: "Menganalisis Blueprint 100% Materi...",
        generated: 0,
        target: 0,
        hasError: false,
      });
    } else if (generating && progress) {
      onStatusChange({
        active: true,
        label: `Membuat soal (${progress.generated_so_far}/${progress.target_total})`,
        generated: progress.generated_so_far,
        target: progress.target_total,
        hasError: false,
      });
    } else if (error && (partialQuestions.length > 0 || lastAction !== null)) {
      onStatusChange({
        active: false,
        label: "Generate terhenti — klik untuk lanjutkan",
        generated: partialQuestions.length,
        target: resumeContext?.targetTotal ?? questionCount,
        hasError: true,
      });
    } else {
      onStatusChange({
        active: false,
        label: "",
        generated: 0,
        target: 0,
        hasError: false,
      });
    }
  }, [
    creatingJourney,
    error,
    generating,
    lastAction,
    onStatusChange,
    partialQuestions.length,
    planning,
    progress,
    questionCount,
    resumeContext?.targetTotal,
  ]);

  const handleFilesSelected = async (selected: FileList | null) => {
    if (!selected || selected.length === 0) return;
    const nextFiles = [...files, ...Array.from(selected)];
    setFiles(nextFiles);
    await runParse(nextFiles);
  };

  const removeFile = async (idx: number) => {
    const nextFiles = files.filter((_, i) => i !== idx);
    setFiles(nextFiles);
    if (nextFiles.length === 0) {
      setParsedText("");
      setParsedPages(0);
      setParsedFileSections([]);
      setPdfImages([]);
      setParseWarnings([]);
    } else {
      await runParse(nextFiles);
    }
  };

  const runParse = async (targetFiles: File[]) => {
    if (targetFiles.length === 0) return;
    setParsing(true);
    setError(null);
    try {
      // Parse only uploaded files so pastedText stays dynamically synced as its own section
      const res = await parseDocuments(targetFiles, "");
      setParsedText(res.combined_text);
      setParsedPages(res.total_pages || 0);
      setParsedFileSections(res.source_sections || []);
      setPdfImages(res.pdf_images);
      setParseWarnings(res.warnings);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengekstrak dokumen.");
    } finally {
      setParsing(false);
    }
  };

  const getEffectiveSourceSections = (): SourceSection[] => {
    const sections: SourceSection[] = [...parsedFileSections];
    const trimmed = pastedText.trim();
    if (trimmed) {
      sections.push({
        name: "Catatan Teks",
        text: trimmed,
        char_count: trimmed.length,
      });
    }
    return sections;
  };

  const getEffectiveSourceText = () => {
    if (parsedText.trim() && pastedText.trim()) {
      return `${parsedText.trim()}\n\n=== CATATAN TEKS ===\n${pastedText.trim()}`;
    }
    if (parsedText.trim()) {
      return parsedText.trim();
    }
    return pastedText.trim();
  };

  const handleNextToStep3 = () => {
    setError(null);
    const effective = getEffectiveSourceText();
    if (!effective) {
      setError("Upload minimal 1 dokumen atau tempel teks materi terlebih dahulu.");
      return;
    }
    if (
      createMode === "quiz" &&
      (effective.length > AUTO_JOURNEY_CHAR_LIMIT || parsedPages > AUTO_JOURNEY_PAGE_LIMIT)
    ) {
      setJourneyVerifyOpen(true);
      return;
    }
    navigateStep(3);
  };

  const isNonRetryableError = (msg: string) =>
    /api key|belum diatur|unauthorized|\b401\b|materi masih kosong|masukkan teks materi/i.test(
      msg
    );

  const scheduleAutoRetryIfNeeded = (msg: string) => {
    if (autoRetryDisabledRef.current || isNonRetryableError(msg)) return;
    if (autoRetry || retryAttempt < 5) {
      setAutoRetry(true);
      setRetryCountdown(5);
    }
  };

  const resetWizardToStart = () => {
    setStep(1);
    setPastedText("");
    setFiles([]);
    setParsedText("");
    setParsedPages(0);
    setParsedFileSections([]);
    setPdfImages([]);
    setParseWarnings([]);
    setTitle("");
    setCustomInstructions("");
    setBlueprint(null);
    setProgress(null);
    setPartialQuestions([]);
    setPartialMeta({ title: "", summary: "" });
    setResumeContext(null);
    setError(null);
    setLastAction(null);
    setAutoRetry(false);
    setRetryCountdown(null);
    setRetryAttempt(0);
  };

  const handleCreateJourney = async (isRetry = false) => {
    setError(null);
    setRetryCountdown(null);
    const source = getEffectiveSourceText();
    if (!source) {
      setError("Materi masih kosong.");
      navigateStep(2);
      return;
    }
    setLastAction("journey");
    if (!isRetry) {
      setRetryAttempt(0);
      autoRetryDisabledRef.current = false;
    }
    navigateStep(4);
    const controller = new AbortController();
    planningAbortRef.current = controller;
    setCreatingJourney(true);
    const journeyStartMs = Date.now();
    try {
      const journey = await createJourney(
        {
          title: title.trim() || undefined,
          source_text: source,
          source_sections: getEffectiveSourceSections(),
          source_mode: sourceMode,
          difficulty,
          question_type: questionTypes.join(","),
          question_types: questionTypes,
          visual_mode: visualMode,
          questions_per_stage:
            journeyCountMode === "auto"
              ? 0
              : Math.max(3, Math.min(25, journeyStageCount || 8)),
          stage_count:
            journeyTotalStageMode === "auto"
              ? 0
              : Math.max(2, Math.min(maxManualStages, journeyTotalStages || 6)),
          custom_instructions: customInstructions,
          pdf_images: pdfImages,
          output_language: outputLanguage,
        },
        controller.signal
      );
      const effectiveKChars = Math.min(Math.max(500, source.length), 12 * 24000) / 1000;
      recordTimingSample("journey", (Date.now() - journeyStartMs) / 1000, effectiveKChars);
      resetWizardToStart();
      onJourneyCreated?.(journey, timerSeconds, timerMode);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        autoRetryDisabledRef.current = true;
        setAutoRetry(false);
        setRetryCountdown(null);
        setError("Pembuatan Peta Journey dibatalkan.");
      } else {
        const msg = e instanceof Error ? e.message : "Gagal membuat Peta Journey.";
        setError(msg);
        scheduleAutoRetryIfNeeded(msg);
      }
    } finally {
      setCreatingJourney(false);
    }
  };

  const handlePlanBlueprint = async (isRetry = false) => {
    setError(null);
    setRetryCountdown(null);
    const source = getEffectiveSourceText();
    if (!source) {
      setError("Materi masih kosong.");
      navigateStep(2);
      return;
    }

    setLastAction("blueprint");
    if (!isRetry) {
      setRetryAttempt(0);
      autoRetryDisabledRef.current = false;
    }
    navigateStep(4);
    const controller = new AbortController();
    planningAbortRef.current = controller;
    setPlanning(true);
    const blueprintStartMs = Date.now();
    try {
      const bp = await planBlueprint(
        {
          source_text: source,
          source_sections: getEffectiveSourceSections(),
          source_mode: sourceMode,
          difficulty,
          question_type: questionTypes.join(","),
          question_types: questionTypes,
          visual_mode: visualMode,
          custom_instructions: customInstructions,
          pdf_images: pdfImages,
          output_language: outputLanguage,
        },
        controller.signal
      );
      recordTimingSample("blueprint", (Date.now() - blueprintStartMs) / 1000, Math.max(500, source.length) / 1000);
      setBlueprint(bp);
      setAutoRetry(false);
      setRetryCountdown(null);
      if (!title.trim() && bp.suggested_title) {
        setTitle(bp.suggested_title);
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        autoRetryDisabledRef.current = true;
        setAutoRetry(false);
        setRetryCountdown(null);
        setError("Analisis materi dibatalkan.");
      } else {
        const msg = e instanceof Error ? e.message : "Gagal membuat blueprint materi.";
        setError(msg);
        scheduleAutoRetryIfNeeded(msg);
      }
    } finally {
      setPlanning(false);
    }
  };

  const toggleTopic = (id: string) => {
    if (!blueprint) return;
    const topics = blueprint.topics.map((t) =>
      t.id === id ? { ...t, enabled: !t.enabled } : t
    );
    setBlueprint({
      ...blueprint,
      topics,
      total_questions: topics
        .filter((t) => t.enabled)
        .reduce((s, t) => s + t.question_count, 0),
    });
  };

  const adjustTopicCount = (id: string, delta: number) => {
    if (!blueprint) return;
    const topics = blueprint.topics.map((t) =>
      t.id === id
        ? { ...t, question_count: Math.max(1, Math.min(25, t.question_count + delta)) }
        : t
    );
    setBlueprint({
      ...blueprint,
      topics,
      total_questions: topics
        .filter((t) => t.enabled)
        .reduce((s, t) => s + t.question_count, 0),
    });
  };

  const handleGenerate = async (
    useBlueprint: QuizBlueprint | null,
    isResume = false,
    isRetry = false
  ) => {
    setError(null);
    setRetryCountdown(null);
    const source = getEffectiveSourceText();
    if (!source) {
      setError("Masukkan teks materi atau upload dokumen terlebih dahulu.");
      navigateStep(2);
      return;
    }
    if (useBlueprint) {
      const activeTotal = useBlueprint.topics
        .filter((t) => t.enabled)
        .reduce((s, t) => s + t.question_count, 0);
      if (activeTotal <= 0) {
        setError("Pilih minimal 1 topik pada Blueprint.");
        return;
      }
    }

    setLastAction("generate");
    if (!isResume && !isRetry) {
      setRetryAttempt(0);
      autoRetryDisabledRef.current = false;
    }
    navigateStep(4);
    const controller = new AbortController();
    abortRef.current = controller;
    setGenerating(true);

    const genStartMs = Date.now();
    const existingQs = isResume ? [...partialQuestions] : [];
    const startBatch = isResume && resumeContext ? resumeContext.nextBatch : 1;

    if (!isResume) {
      setPartialQuestions([]);
      setResumeContext(null);
      setPartialMeta({
        title: title.trim() || useBlueprint?.suggested_title || "",
        summary: useBlueprint?.summary || "",
      });
    }

    const totalTarget = useBlueprint
      ? useBlueprint.topics
        .filter((t) => t.enabled)
        .reduce((s, t) => s + t.question_count, 0)
      : questionCount;

    setProgress({
      batch: startBatch,
      total_batches: isResume && resumeContext ? resumeContext.totalBatches : 1,
      label: isResume ? `Melanjutkan Batch ${startBatch}` : "Mempersiapkan AI",
      generated_so_far: existingQs.length,
      target_total: totalTarget,
      message: isResume
        ? `Melanjutkan dari soal ke-${existingQs.length + 1} (Batch ${startBatch})...`
        : "Menghubungkan ke AI & memproses materi...",
    });

    try {
      await streamGenerateQuiz(
        {
          title: title.trim() || undefined,
          source_text: source,
          source_sections: getEffectiveSourceSections(),
          source_mode: sourceMode,
          difficulty,
          question_type: questionTypes.join(","),
          question_types: questionTypes,
          visual_mode: visualMode,
          question_count: totalTarget,
          custom_instructions: customInstructions,
          pdf_images: pdfImages,
          blueprint: useBlueprint,
          existing_questions: existingQs,
          start_batch: startBatch,
          output_language: outputLanguage,
        },
        {
          onProgress: (ev) => setProgress(ev),
          onBatchQuestions: (data) => {
            setPartialQuestions((prev) => [...prev, ...data.questions]);
            if (data.title || data.summary) {
              setPartialMeta((prev) => ({
                title: data.title || prev.title,
                summary: data.summary || prev.summary,
              }));
            }
            setResumeContext({
              nextBatch: data.batch + 1,
              totalBatches: data.total_batches,
              targetTotal: data.target_total,
              blueprint: useBlueprint,
            });
            setProgress((prev) =>
              prev
                ? {
                  ...prev,
                  generated_so_far: data.generated_so_far,
                  target_total: data.target_total,
                }
                : null
            );
          },
          onComplete: (quiz) => {
            const generatedNow = Math.max(1, quiz.questions.length - existingQs.length);
            recordTimingSample(
              "generate",
              (Date.now() - genStartMs) / 1000,
              generatedNow,
              visualMode !== "none"
            );
            setGenerating(false);
            resetWizardToStart();
            onQuizGenerated(quiz, timerSeconds, timerMode);
          },
          onError: (err) => {
            setGenerating(false);
            const msg = err.message || "Terjadi kesalahan saat generate kuis.";
            setError(msg);
            scheduleAutoRetryIfNeeded(msg);
          },
        },
        controller.signal
      );
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setAutoRetry(false);
        setRetryCountdown(null);
        setError(
          "Proses generate dihentikan sementara. Kamu bisa melanjutkannya atau menyimpan soal yang sudah jadi."
        );
      } else {
        const msg = e instanceof Error ? e.message : "Gagal terhubung ke server.";
        setError(msg);
        scheduleAutoRetryIfNeeded(msg);
      }
      setGenerating(false);
    }
  };

  const handleRetryNow = () => {
    autoRetryDisabledRef.current = false;
    setRetryCountdown(null);
    setRetryAttempt((n) => n + 1);
    if (lastAction === "blueprint") {
      handlePlanBlueprint(true);
    } else if (lastAction === "generate") {
      handleGenerate(resumeContext?.blueprint ?? blueprint, Boolean(resumeContext), true);
    } else if (lastAction === "journey") {
      handleCreateJourney(true);
    }
  };

  // Auto-retry countdown effect (every 5 seconds until success or user stops)
  useEffect(() => {
    if (!autoRetry || retryCountdown === null || generating || planning || creatingJourney) return;
    if (retryCountdown <= 0) {
      setRetryCountdown(null);
      setRetryAttempt((n) => n + 1);
      if (lastAction === "blueprint") {
        handlePlanBlueprint(true);
      } else if (lastAction === "generate") {
        handleGenerate(resumeContext?.blueprint ?? blueprint, Boolean(resumeContext), true);
      } else if (lastAction === "journey") {
        handleCreateJourney(true);
      }
      return;
    }
    const id = setTimeout(() => {
      setRetryCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRetry, retryCountdown, generating, planning, creatingJourney]);

  const handleCancelPlanning = () => {
    autoRetryDisabledRef.current = true;
    setAutoRetry(false);
    setRetryCountdown(null);
    planningAbortRef.current?.abort();
    setPlanning(false);
    setCreatingJourney(false);
  };

  const handleCancelGeneration = () => {
    autoRetryDisabledRef.current = true;
    setAutoRetry(false);
    setRetryCountdown(null);
    abortRef.current?.abort();
    setGenerating(false);
  };

  const handleSavePartial = async () => {
    if (partialQuestions.length === 0) return;
    setSavingPartial(true);
    try {
      const saved = await savePartialQuiz({
        title: title.trim() || partialMeta.title || "Kuis Latihan (Parsial)",
        source_mode: sourceMode,
        source_summary: partialMeta.summary,
        difficulty,
        question_type: questionTypes.join(","),
        questions: partialQuestions,
      });
      resetWizardToStart();
      onQuizGenerated(saved, timerSeconds, timerMode);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan soal parsial.");
    } finally {
      setSavingPartial(false);
    }
  };

  const toggleQuickChip = (chip: string) => {
    if (customInstructions.includes(chip)) {
      setCustomInstructions(
        customInstructions
          .split(";")
          .map((s) => s.trim())
          .filter((s) => s && s !== chip)
          .join("; ")
      );
    } else {
      setCustomInstructions(
        customInstructions.trim() ? `${customInstructions.trim()}; ${chip}` : chip
      );
    }
  };

  const charCount = getEffectiveSourceText().length;
  const maxManualStages = Math.max(
    2,
    Math.min(100, Math.floor(Math.max(2400, charCount) / 1200))
  );

  useEffect(() => {
    setJourneyTotalStages((n) => Math.max(2, Math.min(maxManualStages, n)));
  }, [maxManualStages]);

  const stopStageHold = () => {
    if (stageHoldTimerRef.current) {
      clearTimeout(stageHoldTimerRef.current);
      stageHoldTimerRef.current = null;
    }
    if (stageHoldIntervalRef.current) {
      clearInterval(stageHoldIntervalRef.current);
      stageHoldIntervalRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopStageHold();
  }, []);

  const startStageHold = (delta: 1 | -1) => {
    stopStageHold();
    setJourneyTotalStageMode("manual");
    const stepOnce = () =>
      setJourneyTotalStages((n) => Math.max(2, Math.min(maxManualStages, n + delta)));
    stepOnce();
    stageHoldTimerRef.current = setTimeout(() => {
      stageHoldIntervalRef.current = setInterval(stepOnce, 70);
    }, 320);
  };
  const sourceCount = getEffectiveSourceSections().length;
  const stepLabels = [
    { num: 1 as WizardStep, title: "Mode" },
    { num: 2 as WizardStep, title: t("Materi", "Material") },
    {
      num: 3 as WizardStep,
      title:
        createMode === "journey"
          ? t("Detail Journey", "Journey Details")
          : t("Detail Kuis", "Quiz Details"),
    },
    { num: 4 as WizardStep, title: "Generate" },
  ];

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Sticky Guided Wizard Progress Header (always follows on scroll) */}
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top,0px))] sm:top-[calc(4rem+env(safe-area-inset-top,0px))] z-20 -mx-3 sm:-mx-4 px-3 sm:px-4 py-3 bg-[#F8F9FE]/92 dark:bg-[#121121]/92 backdrop-blur-md border-b border-[#ECECF6] dark:border-[#2B2944] space-y-2.5">
        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
          {stepLabels.map((s) => {
            const isCurrent = step === s.num;
            const isDone = step > s.num;
            const canJump =
              !generating &&
              !planning &&
              !creatingJourney &&
              (s.num === 1 || s.num === 2 || (s.num === 3 && charCount > 0));
            return (
              <button
                key={s.num}
                type="button"
                disabled={!canJump}
                onClick={() => canJump && navigateStep(s.num)}
                className={`flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold transition ${canJump ? "cursor-pointer" : "cursor-default"
                  } ${isCurrent
                    ? createMode === "journey"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-[#6949FF] dark:text-[#B9ABFF]"
                    : isDone
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-400"
                  }`}
              >
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${isCurrent
                      ? createMode === "journey"
                        ? "bg-amber-500 text-slate-950 shadow-sm shadow-amber-500/40"
                        : "bg-[#6949FF] text-white shadow-sm shadow-[#6949FF]/40"
                      : isDone
                        ? "bg-emerald-500 text-white"
                        : "bg-slate-200 dark:bg-[#2B2944] text-slate-500 dark:text-slate-400"
                    }`}
                >
                  {isDone ? "✓" : s.num}
                </span>
                <span className="truncate">{s.title}</span>
              </button>
            );
          })}
        </div>
        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-[#2B2944] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${createMode === "journey"
                ? "bg-gradient-to-r from-amber-500 to-orange-400"
                : "bg-gradient-to-r from-[#6949FF] to-[#A48BFF]"
              }`}
            style={{ width: `${(step / 4) * 100}%` }}
          />
        </div>
      </div>

      {/* Error, Retry, Auto-Retry & Partial Save Banner */}
      {error && (
        <div className="rounded-3xl border border-rose-500/40 bg-rose-500/10 p-4 sm:p-5 space-y-3">
          <div className="flex items-start gap-2.5 text-rose-600 dark:text-rose-300 text-sm font-semibold">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span>{error}</span>
              {autoRetry && retryCountdown !== null && (
                <div className="text-xs font-extrabold text-[#6949FF] dark:text-[#B9ABFF]">
                  Auto-Retry aktif (percobaan ke-{retryAttempt + 1}) · mencoba ulang dalam{" "}
                  {retryCountdown} detik...
                </div>
              )}
            </div>
          </div>
          {!generating && !planning && !creatingJourney && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {lastAction && (
                <button
                  type="button"
                  onClick={handleRetryNow}
                  className="btn-pill-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold cursor-pointer"
                >
                  {partialQuestions.length > 0 && lastAction === "generate" ? (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>
                        Lanjutkan Generate (Sisa{" "}
                        {Math.max(
                          1,
                          (resumeContext?.targetTotal ?? questionCount) -
                          partialQuestions.length
                        )}{" "}
                        Soal)
                      </span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        Coba Lagi{retryAttempt > 0 ? ` (#${retryAttempt + 1})` : ""}
                      </span>
                    </>
                  )}
                </button>
              )}

              {lastAction && (
                <button
                  type="button"
                  onClick={() => {
                    if (autoRetry) {
                      autoRetryDisabledRef.current = true;
                      setAutoRetry(false);
                      setRetryCountdown(null);
                    } else {
                      autoRetryDisabledRef.current = false;
                      setAutoRetry(true);
                      setRetryCountdown(5);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-extrabold transition cursor-pointer ${autoRetry
                      ? "bg-rose-600 hover:bg-rose-500 text-white"
                      : "btn-pill-soft"
                    }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${autoRetry ? "animate-spin" : ""}`} />
                  <span>
                    {autoRetry ? "Hentikan Auto-Retry" : "Auto-Retry Otomatis (5d)"}
                  </span>
                </button>
              )}

              {partialQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={handleSavePartial}
                  disabled={savingPartial}
                  className="px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold transition cursor-pointer disabled:opacity-60"
                >
                  {savingPartial
                    ? "Menyimpan..."
                    : `Simpan ${partialQuestions.length} Soal yang Sudah Jadi`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== STEP 1: PILIH MODE (KUIS vs JOURNEY) ==================== */}
      {step === 1 && (
        <div className="card-surface rounded-3xl p-5 sm:p-7 space-y-5">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#6949FF] dark:text-[#9D85FF]">
              <Sparkles className="w-4 h-4" />
              <span>{t("Langkah 1 dari 3", "Step 1 of 3")}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              {t("Mau buat apa hari ini?", "What would you like to create today?")}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t(
                "Pilih mode latihan yang paling cocok dengan gaya belajarmu.",
                "Choose the practice mode that best fits your learning style."
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Mode Kuis (Playful Tactile Gradient Card) */}
            <button
              type="button"
              onClick={() => setCreateMode("quiz")}
              className={`group relative overflow-hidden rounded-3xl p-5 text-left transition-all duration-300 cursor-pointer flex flex-col justify-between gap-4 ${createMode === "quiz"
                  ? "bg-gradient-to-br from-[#6949FF] via-[#7C3AED] to-[#EC4899] text-white shadow-[0_14px_32px_-4px_rgba(105,73,255,0.48)] ring-2 ring-[#C4B5FD]/80 dark:ring-[#A78BFA]/70 -translate-y-1"
                  : "bg-gradient-to-br from-[#F3EFFF] via-[#EDE9FE] to-[#FCE7F3] dark:from-[#261E4D] dark:via-[#2E2157] dark:to-[#3D1E47] border border-[#6949FF]/25 dark:border-[#9D85FF]/30 text-slate-900 dark:text-white shadow-[0_6px_18px_rgba(105,73,255,0.10)] hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(105,73,255,0.18)] hover:border-[#6949FF]/45"
                }`}
            >
              {/* Decorative Ornaments */}
              <div
                aria-hidden="true"
                className={`pointer-events-none select-none absolute -top-10 -right-10 w-36 h-36 rounded-full blur-2xl transition-opacity ${createMode === "quiz"
                    ? "bg-pink-300/35 opacity-100"
                    : "bg-[#8B5CF6]/20 dark:bg-[#A78BFA]/20 opacity-90"
                  }`}
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 120 120"
                className={`pointer-events-none select-none absolute -bottom-3 -right-3 w-28 h-28 transition-transform duration-300 group-hover:scale-105 ${createMode === "quiz"
                    ? "text-white/15"
                    : "text-[#6949FF]/15 dark:text-[#C4B5FF]/15"
                  }`}
                fill="none"
              >
                <rect
                  x="44"
                  y="36"
                  width="54"
                  height="64"
                  rx="12"
                  transform="rotate(10 44 36)"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <rect
                  x="30"
                  y="46"
                  width="52"
                  height="60"
                  rx="12"
                  transform="rotate(-8 30 46)"
                  fill="currentColor"
                  fillOpacity="0.35"
                />
                <path
                  d="M28 24L31 32L39 35L31 38L28 46L25 38L17 35L25 32L28 24Z"
                  fill="currentColor"
                />
                <circle cx="96" cy="24" r="5" fill="currentColor" />
              </svg>

              <div className="relative z-10 flex items-start justify-between gap-2">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-transform duration-300 group-hover:scale-105 ${createMode === "quiz"
                      ? "bg-white/20 text-white backdrop-blur-sm ring-1 ring-white/30 shadow-inner"
                      : "bg-gradient-to-br from-[#6949FF] to-[#9333EA] text-white shadow-[0_4px_12px_rgba(105,73,255,0.3)]"
                    }`}
                >
                  <BookOpen className="w-6 h-6" />
                </div>
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition ${createMode === "quiz"
                      ? "bg-white text-[#6949FF] shadow-md scale-105"
                      : "border-2 border-[#6949FF]/35 dark:border-[#C4B5FF]/35 bg-white/70 dark:bg-white/10"
                    }`}
                >
                  {createMode === "quiz" && <CheckCircle2 className="w-4 h-4" />}
                </span>
              </div>
              <div className="relative z-10 space-y-1.5">
                <div className="text-base font-black">
                  {t("Mode Kuis", "Quiz Mode")}
                </div>
                <p
                  className={`text-xs leading-relaxed ${createMode === "quiz"
                      ? "text-white/90"
                      : "text-slate-600 dark:text-slate-300"
                    }`}
                >
                  {t(
                    "Langsung buat 1 set kuis siap main (jumlah soal bebas atau 100% materi) lengkap dengan Study Sheet & Flashcard.",
                    "Instantly create 1 ready-to-play quiz set (custom count or 100% material) complete with Study Sheet & Flashcards."
                  )}
                </p>
              </div>
              <div className="relative z-10 flex flex-wrap gap-1.5">
                <span
                  className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full ${createMode === "quiz"
                      ? "bg-white/22 text-white"
                      : "bg-[#6949FF]/15 dark:bg-[#8B5CF6]/25 text-[#5B3DF5] dark:text-[#DDD6FE]"
                    }`}
                >
                  {t("Cepat & Langsung", "Fast & Direct")}
                </span>
                <span
                  className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full ${createMode === "quiz"
                      ? "bg-white/15 text-white/95"
                      : "bg-[#EC4899]/12 dark:bg-[#EC4899]/20 text-[#BE185D] dark:text-[#FBCFE8]"
                    }`}
                >
                  {t("100% Materi", "100% Material")}
                </span>
              </div>
            </button>

            {/* Mode Journey (Playful Tactile Gradient Card) */}
            <button
              type="button"
              onClick={() => setCreateMode("journey")}
              className={`group relative overflow-hidden rounded-3xl p-5 text-left transition-all duration-300 cursor-pointer flex flex-col justify-between gap-4 ${createMode === "journey"
                  ? "bg-gradient-to-br from-[#FCD34D] via-[#F59E0B] to-[#FB923C] text-slate-950 shadow-[0_14px_32px_-4px_rgba(245,158,11,0.48)] ring-2 ring-[#FDE68A] dark:ring-[#FBBF24]/80 -translate-y-1"
                  : "bg-gradient-to-br from-[#FFFBEB] via-[#FEF3C7] to-[#FFEDD5] dark:from-[#3B2612] dark:via-[#422813] dark:to-[#4A1F24] border border-amber-500/30 dark:border-amber-400/30 text-slate-900 dark:text-white shadow-[0_6px_18px_rgba(245,158,11,0.12)] hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(245,158,11,0.2)] hover:border-amber-500/50"
                }`}
            >
              {/* Decorative Ornaments */}
              <div
                aria-hidden="true"
                className={`pointer-events-none select-none absolute -top-10 -right-10 w-36 h-36 rounded-full blur-2xl transition-opacity ${createMode === "journey"
                    ? "bg-yellow-100/50 opacity-100"
                    : "bg-amber-400/25 dark:bg-amber-500/20 opacity-90"
                  }`}
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 120 120"
                className={`pointer-events-none select-none absolute -bottom-2 -right-2 w-28 h-28 transition-transform duration-300 group-hover:scale-105 ${createMode === "journey"
                    ? "text-slate-950/15"
                    : "text-amber-500/20 dark:text-amber-400/15"
                  }`}
                fill="none"
              >
                <path
                  d="M18 96C34 72 52 84 68 60C82 40 94 46 104 22"
                  stroke="currentColor"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray="8 8"
                />
                <circle cx="24" cy="90" r="6" fill="currentColor" />
                <circle cx="66" cy="62" r="7" fill="currentColor" />
                <path
                  d="M100 14L103 21L110 24L103 27L100 34L97 27L90 24L97 21L100 14Z"
                  fill="currentColor"
                />
                <circle cx="44" cy="30" r="4" fill="currentColor" />
              </svg>

              <div className="relative z-10 flex items-start justify-between gap-2">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-transform duration-300 group-hover:scale-105 ${createMode === "journey"
                      ? "bg-slate-950/15 text-slate-950 backdrop-blur-sm ring-1 ring-slate-950/15 shadow-inner"
                      : "bg-gradient-to-br from-[#F59E0B] to-[#EA580C] text-white shadow-[0_4px_12px_rgba(245,158,11,0.35)]"
                    }`}
                >
                  <Compass className="w-6 h-6" />
                </div>
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition ${createMode === "journey"
                      ? "bg-slate-950 text-[#FBBF24] shadow-md scale-105"
                      : "border-2 border-amber-500/40 dark:border-amber-400/40 bg-white/70 dark:bg-white/10"
                    }`}
                >
                  {createMode === "journey" && <CheckCircle2 className="w-4 h-4" />}
                </span>
              </div>
              <div className="relative z-10 space-y-1.5">
                <div className="text-base font-black">
                  {t("Mode Journey", "Journey Mode")}
                </div>
                <p
                  className={`text-xs leading-relaxed ${createMode === "journey"
                      ? "text-slate-950/85 font-medium"
                      : "text-slate-600 dark:text-slate-300"
                    }`}
                >
                  {t(
                    "Pecah materi besar jadi beberapa Stage berprogres ala Duolingo + Boss Stage akhir. Cocok untuk belajar bertahap!",
                    "Split large materials into progressive Duolingo-style Stages + a final Boss Stage. Great for step-by-step learning!"
                  )}
                </p>
              </div>
              <div className="relative z-10 flex flex-wrap gap-1.5">
                <span
                  className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full ${createMode === "journey"
                      ? "bg-slate-950/15 text-slate-950"
                      : "bg-amber-500/18 dark:bg-amber-500/25 text-amber-800 dark:text-amber-200"
                    }`}
                >
                  {t("Bertahap per Stage", "Step-by-Step Stages")}
                </span>
                <span
                  className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full ${createMode === "journey"
                      ? "bg-white/45 text-slate-950"
                      : "bg-orange-500/15 dark:bg-rose-500/20 text-orange-800 dark:text-orange-200"
                    }`}
                >
                  {t("Bintang & Boss", "Stars & Boss")}
                </span>
              </div>
            </button>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => navigateStep(2)}
              className={`w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold cursor-pointer ${createMode === "journey" ? "btn-pill-amber" : "btn-pill-primary"
                }`}
            >
              <span>
                {t("Lanjut Input Materi", "Continue to Material Input")} (
                {createMode === "journey" ? t("Mode Journey", "Journey Mode") : t("Mode Kuis", "Quiz Mode")})
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== STEP 2: INPUT MATERI ==================== */}
      {step === 2 && (
        <div className="card-surface rounded-3xl p-5 sm:p-7 space-y-5">
          <div className="space-y-1">
            <div className="flex flex-row justify-between">
              <button
                type="button"
                onClick={() => navigateStep(1)}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-[#6949FF] transition cursor-pointer mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>
                  {t("Kembali", "Back")}
                </span>
              </button>
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#6949FF] dark:text-[#9D85FF]">
                <FileText className="w-4 h-4" />
                <span>{t("Langkah 2 dari 3", "Step 2 of 3")}</span>
              </div>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              {createMode === "journey"
                ? t("Materi apa yang mau dijadikan Journey?", "What material do you want to turn into a Journey?")
                : t("Materi apa yang mau kamu latih?", "What material do you want to practice?")}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t(
                "Drag & drop dokumen belajarmu atau tempel catatan langsung di bawah.",
                "Drag & drop your study documents or paste your notes directly below."
              )}
            </p>
          </div>

          {/* Drag & Drop File Zone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragging(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!isDragging) setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              setIsDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragging(false);
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                handleFilesSelected(e.dataTransfer.files);
              }
            }}
            className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition ${isDragging
                ? "border-[#6949FF] bg-[#6949FF]/15 scale-[1.01]"
                : "border-[#DAD8EE] dark:border-[#343154] hover:border-[#6949FF] bg-[#F8F9FE] dark:bg-[#141326]"
              }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv"
              className="hidden"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#6949FF]/15 text-[#6949FF] dark:text-[#9D85FF] flex items-center justify-center mb-3">
              <Upload
                className={`w-6 h-6 transition-transform ${isDragging ? "scale-110" : ""}`}
              />
            </div>
            <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
              {isDragging
                ? t("Lepaskan file di sini", "Drop files here")
                : t("Tarik file ke sini, atau klik untuk pilih", "Drag files here, or click to browse")}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t(
                "PDF, DOCX, PPTX, XLSX, TXT, MD, CSV · Bisa unggah beberapa file sekaligus",
                "PDF, DOCX, PPTX, XLSX, TXT, MD, CSV · Upload multiple files at once"
              )}
            </p>
          </div>

          {parsing && (
            <div className="flex items-center gap-2 text-xs text-[#6949FF] dark:text-[#B9ABFF] font-bold">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t("Mengekstrak teks dan gambar dari dokumen...", "Extracting text and images from documents...")}</span>
            </div>
          )}

          {files.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#6949FF]/10 border border-[#6949FF]/30 text-xs font-bold text-[#6949FF] dark:text-[#C4B5FF]"
                  >
                    <span className="truncate max-w-[180px]">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="text-rose-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              {pdfImages.length > 0 && (
                <div className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{pdfImages.length} gambar PDF siap dipakai untuk visual soal</span>
                </div>
              )}
              {parseWarnings.map((w, i) => (
                <p key={i} className="text-xs text-amber-600 dark:text-amber-400">
                  ⚠️ {w}
                </p>
              ))}
            </div>
          )}

          {/* Paste Textarea */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                {t("Atau tempel catatan / teks materi langsung", "Or paste your notes / study text directly")}
              </label>
              {charCount > 0 && (
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {parsedPages > 0 ? `${parsedPages} ${t("halaman", "pages")} · ` : ""}
                  {charCount.toLocaleString(isEn ? "en-US" : "id-ID")} {t("karakter siap", "chars ready")}
                </span>
              )}
            </div>
            <textarea
              rows={6}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder={t(
                "Tempel ringkasan kuliah, bab buku, rumus matematika, atau catatan belajarmu di sini...",
                "Paste lecture notes, book chapters, math formulas, or study material here..."
              )}
              className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
            />
          </div>

          <div className="pt-1">
            <button
              type="button"
              disabled={parsing || charCount === 0}
              onClick={handleNextToStep3}
              className={`w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold disabled:opacity-45 cursor-pointer ${createMode === "journey" ? "btn-pill-amber" : "btn-pill-primary"
                }`}
            >
              <span>
                {createMode === "journey"
                  ? t("Lanjut ke Detail Journey", "Continue to Journey Details")
                  : t("Lanjut ke Detail Kuis", "Continue to Quiz Details")}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== STEP 3: DETAIL KUIS / JOURNEY ==================== */}
      {step === 3 && (
        <div className="card-surface rounded-3xl p-5 sm:p-7 space-y-8">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => navigateStep(2)}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-[#6949FF] transition cursor-pointer mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>
                  {t("Ubah Materi", "Edit Material")} ({charCount.toLocaleString(isEn ? "en-US" : "id-ID")} {t("karakter", "chars")})
                </span>
              </button>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                {createMode === "journey"
                  ? t("Atur gaya Journey yang kamu mau", "Customize your Journey style")
                  : t("Atur gaya kuis yang kamu mau", "Customize your quiz style")}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {t("Cukup pilih 4 hal utama ini, lalu langsung mulai!", "Just pick these 4 key options and start!")}
              </p>
            </div>
          </div>

          {/* 1. Tipe Soal (4 friendly checkboxes) */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t("1. Tipe Soal (Bisa pilih lebih dari 1)", "1. Question Types (Select 1 or more)")}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {QUESTION_TYPE_OPTIONS.map((opt) => {
                const checked = questionTypes.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleQuestionType(opt.id)}
                    className={`flex items-start gap-2.5 p-3.5 rounded-2xl border-2 text-left transition cursor-pointer ${checked
                        ? "border-[#6949FF] bg-[#6949FF]/10 text-slate-900 dark:text-white"
                        : "border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-400 hover:border-[#6949FF]/40"
                      }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-[#6949FF] shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="text-xs sm:text-sm font-extrabold">
                        {isEn ? opt.labelEn : opt.labelId}
                      </div>
                      <div className="text-[11px] opacity-75">
                        {isEn ? opt.descEn : opt.descId}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Jumlah Stage & Soal (Side-by-side for Journey with distinct illustrations & controls) & 3. Timer */}
          <div className="grid grid-cols-1 space-y-8">
            {createMode === "journey" ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-stretch">
                  {/* LEFT CARD: Jumlah Stage (Amber + Mini Node Path Illustration + Stepper & Quick Presets) */}
                  <div className="flex flex-col gap-2.5">
                      <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t("2a. Jumlah Stage", "2a. Stage Count")}
                      </label>
                    <div
                      onClick={() => setJourneyTotalStageMode("manual")}
                      className={`flex-1 rounded-2xl border-2 p-4 flex flex-col justify-between gap-3.5 transition cursor-pointer ${
                        journeyTotalStageMode === "manual"
                          ? "border-amber-500 bg-amber-500/8"
                          : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] opacity-65 hover:opacity-90"
                      }`}
                    >
                      {/* Static Continuous Stage-to-Boss Cable Illustration */}
                      <div className="relative rounded-xl bg-white/80 dark:bg-[#1B1A2E]/90 border border-amber-500/20 px-3.5 py-3 flex items-center justify-between">
                        {/* Continuous connecting cable spanning node 1 all the way into Boss */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute left-5 right-6 top-1/2 -translate-y-1/2 h-0.5 rounded-full bg-gradient-to-r from-amber-500 via-amber-400/75 to-rose-500"
                        />
                        {[0, 1, 2, 3, 4].map((idx) => (
                          <span
                            key={idx}
                            className={`relative z-10 w-3.5 h-3.5 rounded-full shrink-0 border-2 ${
                              idx === 0
                                ? "bg-amber-500 border-amber-200 shadow-[0_0_8px_rgba(245,158,11,0.6)]"
                                : "bg-white dark:bg-[#1B1A2E] border-amber-500"
                            }`}
                          />
                        ))}
                        <span className="relative z-10 w-6 h-6 rounded-lg bg-gradient-to-br from-rose-500 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <Crown className="w-3.5 h-3.5" />
                        </span>
                      </div>

                      {/* 3D Press-and-Hold Stepper Control */}
                      <div className="flex items-center justify-between gap-2 select-none">
                        <button
                          type="button"
                          onClick={(e) => e.stopPropagation()}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            startStageHold(-1);
                          }}
                          onPointerUp={stopStageHold}
                          onPointerLeave={stopStageHold}
                          onPointerCancel={stopStageHold}
                          disabled={journeyTotalStages <= 2}
                          className="w-11 h-11 rounded-xl bg-white dark:bg-[#1B1A2E] border border-[#ECECF6] dark:border-[#2B2944] shadow-[0_3px_0_#E2E8F0] dark:shadow-[0_3px_0_#0F0E1B] active:translate-y-0.5 flex items-center justify-center text-slate-700 dark:text-white cursor-pointer disabled:opacity-40 touch-none"
                          aria-label="Kurangi jumlah stage"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <div className="text-center">
                          <div className="text-2xl font-black text-slate-900 dark:text-white leading-none">
                            {journeyTotalStages}
                          </div>
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-300 mt-1">
                            Stage + Boss
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => e.stopPropagation()}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            startStageHold(1);
                          }}
                          onPointerUp={stopStageHold}
                          onPointerLeave={stopStageHold}
                          onPointerCancel={stopStageHold}
                          disabled={journeyTotalStages >= maxManualStages}
                          className="w-11 h-11 rounded-xl bg-white dark:bg-[#1B1A2E] border border-[#ECECF6] dark:border-[#2B2944] shadow-[0_3px_0_#E2E8F0] dark:shadow-[0_3px_0_#0F0E1B] active:translate-y-0.5 flex items-center justify-center text-slate-700 dark:text-white cursor-pointer disabled:opacity-40 touch-none"
                          aria-label="Tambah jumlah stage"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 text-center">
                        {t(
                          `Tahan + / − untuk ubah cepat · Maks ${maxManualStages} stage`,
                          `Hold + / − to adjust fast · Max ${maxManualStages} stages`
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setJourneyTotalStageMode((m) => (m === "auto" ? "manual" : "auto"))
                      }
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl text-xs font-extrabold border-2 transition cursor-pointer ${
                        journeyTotalStageMode === "auto"
                          ? "bg-amber-500 border-amber-500 text-slate-950 shadow-sm shadow-amber-500/30"
                          : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] text-slate-500 dark:text-slate-400 opacity-50 hover:opacity-80"
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t("Otomatis (Sesuai Materi)", "Auto (Based on Material)")}</span>
                    </button>
                  </div>

                  {/* RIGHT CARD: Soal per Stage (Violet + Mini Question Card Stack Illustration + Slider) */}
                  <div className="flex flex-col gap-2.5">
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {t("2b. Soal per Stage", "2b. Questions per Stage")}
                    </label>
                    <div
                      onClick={() => setJourneyCountMode("manual")}
                      className={`flex-1 rounded-2xl border-2 p-4 flex flex-col justify-between gap-3.5 transition cursor-pointer ${
                        journeyCountMode === "manual"
                          ? "border-[#6949FF] bg-[#6949FF]/8"
                          : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] opacity-65 hover:opacity-90"
                      }`}
                    >
                      {/* Mini Question Sheet / Card Stack Illustration */}
                      <div className="rounded-xl bg-white/80 dark:bg-[#1B1A2E]/90 border border-[#6949FF]/20 px-3 py-2 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div className="relative w-8 h-9 shrink-0">
                            <span className="absolute inset-0 translate-x-1 -translate-y-0.5 rotate-6 rounded-md bg-[#6949FF]/20 border border-[#6949FF]/30" />
                            <span className="relative w-8 h-9 rounded-md bg-gradient-to-br from-[#6949FF] to-[#8B5CF6] text-white flex flex-col items-center justify-center gap-1 p-1.5 shadow-xs">
                              <span className="w-full h-0.5 rounded-full bg-white/90" />
                              <span className="w-3/4 h-0.5 rounded-full bg-white/75 self-start" />
                              <span className="w-full h-0.5 rounded-full bg-white/60" />
                            </span>
                          </div>
                          <div className="text-left">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                              {t("Kepadatan", "Density")}
                            </div>
                            <div className="text-xs font-black text-slate-800 dark:text-white">
                              {journeyStageCount <= 7
                                ? t("Ringan", "Light")
                                : journeyStageCount <= 14
                                ? t("Seimbang", "Balanced")
                                : t("Padat", "Dense")}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-xl text-xs font-black ${
                            journeyCountMode === "manual"
                              ? "bg-[#6949FF] text-white"
                              : "bg-slate-200 dark:bg-[#2B2944] text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {journeyStageCount} {t("Soal", "Questions")}
                        </span>
                      </div>

                      {/* Slider Control */}
                      <div className="space-y-2 py-1">
                        <input
                          type="range"
                          min={3}
                          max={25}
                          step={1}
                          value={journeyStageCount}
                          onChange={(e) => {
                            setJourneyCountMode("manual");
                            setJourneyStageCount(Number(e.target.value));
                          }}
                          className="w-full h-2 rounded-full accent-[#6949FF] cursor-pointer"
                        />
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                          <span>3 soal</span>
                          <span>14 soal</span>
                          <span>25 soal</span>
                        </div>
                      </div>

                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 text-center">
                        {t("Berlaku untuk tiap Stage reguler", "Applies to each regular Stage")}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setJourneyCountMode((m) => (m === "auto" ? "manual" : "auto"))
                      }
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl text-xs font-extrabold border-2 transition cursor-pointer ${
                        journeyCountMode === "auto"
                          ? "bg-[#6949FF] border-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                          : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] text-slate-500 dark:text-slate-400 opacity-50 hover:opacity-80"
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t("Otomatis (AI)", "Auto (AI)")}</span>
                    </button>
                  </div>
                </div>

                {/* Live Summary Pill */}
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {journeyTotalStageMode === "auto" && journeyCountMode === "auto"
                    ? t(
                        "AI otomatis membagi materi tanpa batas stage dan menyesuaikan jumlah soal tiap Stage (+ Boss Stage).",
                        "AI automatically splits the material into stages and adapts questions per Stage (+ Boss Stage)."
                      )
                    : journeyTotalStageMode === "manual" && journeyCountMode === "manual"
                    ? t(
                        `Ringkasan: ${journeyTotalStages} Stage reguler × ${journeyStageCount} soal = ~${journeyTotalStages * journeyStageCount} soal (+ Boss Stage).`,
                        `Summary: ${journeyTotalStages} regular Stages × ${journeyStageCount} questions = ~${journeyTotalStages * journeyStageCount} questions (+ Boss Stage).`
                      )
                    : journeyTotalStageMode === "manual"
                    ? t(
                        `Materi dibagi rata menjadi ${journeyTotalStages} Stage reguler (+ Boss Stage) dengan jumlah soal otomatis per stage.`,
                        `Material split evenly into ${journeyTotalStages} regular Stages (+ Boss Stage) with automatic question count per stage.`
                      )
                    : t(
                        `Jumlah Stage mengikuti banyaknya materi; tiap Stage reguler berisi ${journeyStageCount} soal (+ Boss Stage).`,
                        `Stage count follows material length; each regular Stage contains ${journeyStageCount} questions (+ Boss Stage).`
                      )}
                </p>
              </div>
            ) : (
            <div className="space-y-2">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t("2. Jumlah Soal", "2. Question Count")}
              </label>

              {(
                <div className="flex flex-col gap-2.5">
                  <div
                    onClick={() => setCountMode("fixed")}
                    className={`rounded-2xl border-2 p-3.5 space-y-2.5 transition cursor-pointer ${countMode === "fixed"
                        ? "border-[#6949FF] bg-[#6949FF]/8"
                        : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] opacity-60 hover:opacity-85"
                      }`}
                  >
                    <div className="flex items-center justify-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-black ${countMode === "fixed"
                            ? "bg-[#6949FF] text-white"
                            : "bg-slate-200 dark:bg-[#2B2944] text-slate-600 dark:text-slate-300"
                          }`}
                      >
                        {questionCount} {t("Soal", "Questions")}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={50}
                      step={1}
                      value={Math.max(1, Math.min(50, questionCount))}
                      onChange={(e) => {
                        setCountMode("fixed");
                        setQuestionCount(Number(e.target.value));
                      }}
                      className="w-full h-2 rounded-full accent-[#6949FF] cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                      <span>1</span>
                      <span>25</span>
                      <span>50</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setCountMode((m) => (m === "all_material" ? "fixed" : "all_material"))
                    }
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl text-xs font-extrabold border-2 transition cursor-pointer ${countMode === "all_material"
                        ? "bg-[#6949FF] border-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                        : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] text-slate-500 dark:text-slate-400 opacity-50 hover:opacity-80"
                      }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{t("100% Materi", "100% Material")}</span>
                  </button>

                  {countMode === "all_material" ? (
                    <p className="text-[11px] font-semibold text-[#6949FF] dark:text-[#B9ABFF]">
                      {t(
                        "Semua sub-topik dari seluruh materi akan dianalisis ke Blueprint dulu (tanpa batasan jumlah).",
                        "All sub-topics across the material will be analyzed into a Blueprint first (no limit)."
                      )}
                    </p>
                  ) : sourceCount >= 2 ? (
                    <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      {t(
                        `✓ ${questionCount} soal otomatis dibagi sama rata ke ${sourceCount} sumber materi.`,
                        `✓ ${questionCount} questions automatically divided equally across ${sourceCount} sources.`
                      )}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#6949FF]" />
                <span>{t("3. Pengaturan Waktu", "3. Timer Settings")}</span>
              </label>
              <TimerSelector
                timerSeconds={timerSeconds}
                timerMode={timerMode}
                totalLabel={
                  createMode === "journey"
                    ? t("Total 1 Stage", "Total per Stage")
                    : t("Total 1 Kuis", "Total per Quiz")
                }
                onChange={(sec, mode) => {
                  setTimerSeconds(sec);
                  setTimerMode(mode);
                }}
              />
            </div>
          </div>

          {/* 4. Cakupan Materi */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t("4. Cakupan Materi", "4. Material Scope")}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSourceMode("strict")}
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${sourceMode === "strict"
                    ? "border-[#6949FF] bg-[#6949FF]/10 text-slate-900 dark:text-white"
                    : "border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-400"
                  }`}
              >
                <div className="text-xs sm:text-sm font-extrabold">
                  {t("Khusus Materi", "Material Only")}
                </div>
                <div className="text-[11px] opacity-75">
                  {t("100% dari sumber + kutipan asli", "100% from source + excerpts")}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("enriched")}
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${sourceMode === "enriched"
                    ? "border-[#6949FF] bg-[#6949FF]/10 text-slate-900 dark:text-white"
                    : "border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-400"
                  }`}
              >
                <div className="text-xs sm:text-sm font-extrabold">
                  {t("Materi + Pengayaan", "Material + Enrichment")}
                </div>
                <div className="text-[11px] opacity-75">
                  {t("Boleh tambah studi kasus relevan", "May add relevant case studies")}
                </div>
              </button>
            </div>
          </div>

          {/* Collapsible Opsi Lanjutan (Anti-Overwhelm) */}
          <div className="rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#6949FF]" />
                <span>Opsi Lanjutan (Judul, Kesulitan, Visual, Instruksi Khusus)</span>
              </span>
              {showAdvanced ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {showAdvanced && (
              <div className="px-4 pb-4 pt-2 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                    {createMode === "journey"
                      ? t("Judul Journey (Opsional)", "Journey Title (Optional)")
                      : t("Judul Kuis (Opsional)", "Quiz Title (Optional)")}
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t("Otomatis dibuat AI jika kosong", "Auto-generated by AI if left blank")}
                    className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                      {t("Tingkat Kesulitan", "Difficulty Level")}
                    </label>
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                      className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs font-semibold"
                    >
                      <option value="easy">{t("Mudah", "Easy")}</option>
                      <option value="medium">{t("Sedang", "Medium")}</option>
                      <option value="hard">{t("Sulit", "Hard")}</option>
                      <option value="mixed">{t("Campuran", "Mixed")}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                      {t("Visual Soal", "Question Visuals")}
                    </label>
                    <select
                      value={visualMode}
                      onChange={(e) => setVisualMode(e.target.value as VisualMode)}
                      className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs font-semibold"
                    >
                      <option value="auto">{t("Otomatis (Grafik + SVG + PDF)", "Auto (Charts + SVG + PDF)")}</option>
                      <option value="charts_svg">{t("Grafik Matplotlib & SVG saja", "Matplotlib Charts & SVG only")}</option>
                      <option value="pdf_only">{t("Hanya Gambar PDF", "PDF Images Only")}</option>
                      <option value="none">{t("Tanpa Visual (KaTeX saja)", "No Visuals (KaTeX only)")}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                    {t("Bahasa Hasil Generate", "Generated Output Language")}
                  </label>
                  <select
                    value={outputLanguage}
                    onChange={(e) => setOutputLanguage(e.target.value as OutputLanguage)}
                    className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs font-semibold"
                  >
                    <option value="auto">
                      {t("Ikuti Bahasa Materi (Default)", "Follow Material Language (Default)")}
                    </option>
                    <option value="id">Indonesia</option>
                    <option value="en">English</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                    {t("Instruksi Khusus", "Custom Instructions")}
                  </label>
                  <input
                    type="text"
                    value={customInstructions}
                    onChange={(e) => setCustomInstructions(e.target.value)}
                    placeholder={t(
                      "Contoh: Fokus bab integral, buat soal hitungan...",
                      "e.g., Focus on chapter 3, include calculation problems..."
                    )}
                    className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {QUICK_CHIPS.map((chip) => {
                      const active = customInstructions.includes(chip);
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => toggleQuickChip(chip)}
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-full border transition cursor-pointer ${active
                              ? "bg-[#6949FF] border-[#6949FF] text-white"
                              : "border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-300"
                            }`}
                        >
                          + {chip}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Single Clean Primary Action Button */}
          <div className="pt-1">
            {createMode === "journey" ? (
              <button
                type="button"
                onClick={() => handleCreateJourney(false)}
                className="btn-pill-amber w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>{t("Buat Peta Journey (Bertahap per Stage)", "Create Journey Map (Step-by-Step Stages)")}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : countMode === "all_material" ? (
              <button
                type="button"
                onClick={() => handlePlanBlueprint(false)}
                className="btn-pill-primary w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold cursor-pointer"
              >
                <Layers className="w-4 h-4" />
                <span>{t("Lanjut ke Review Blueprint (100% Materi)", "Continue to Blueprint Review (100% Material)")}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleGenerate(null)}
                className="btn-pill-primary w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>{t(`Generate ${questionCount} Soal Sekarang`, `Generate ${questionCount} Questions Now`)}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ==================== STEP 4: BLUEPRINT REVIEW / GENERATING ==================== */}
      {step === 4 && (
        <div className="space-y-5">
          {/* Planning / Creating Journey Spinner */}
          {(planning || creatingJourney) && (
            <div className="card-surface rounded-3xl p-8 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#6949FF]/15 text-[#6949FF] flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  {creatingJourney
                    ? t("Menyusun Peta Journey & Stage...", "Building Journey Map & Stages...")
                    : t("Menganalisis 100% Materi...", "Analyzing 100% of Material...")}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {creatingJourney
                    ? t(
                        "AI sedang memecah materimu menjadi Stage-stage berurutan lengkap dengan ringkasan inti materi & Boss Stage.",
                        "AI is splitting your material into sequential Stages complete with summaries & a Boss Stage."
                      )
                    : t(
                        "AI sedang memetakan seluruh sub-topik dan poin kunci agar tidak ada yang terlewat.",
                        "AI is mapping all sub-topics and key points so nothing is missed."
                      )}
                </p>
                {(() => {
                  const eta = getPlanningEta();
                  return (
                    <div className="pt-2 flex flex-col items-center gap-2.5">
                      <div className="inline-flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F8F9FE] dark:bg-[#141326] border border-[#ECECF6] dark:border-[#2B2944] text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        <Clock className="w-3.5 h-3.5 text-[#6949FF] dark:text-[#C4B5FF]" />
                        <span>{t("Berjalan", "Elapsed")} {formatClock(elapsedSec)}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-[#6949FF] dark:text-[#C4B5FF]">
                          {eta.remainingSec > 0
                            ? `${t("Estimasi sisa", "Est. left")} ${formatRemaining(eta.remainingSec)}`
                            : t("Hampir selesai...", "Almost done...")}
                        </span>
                        {eta.hasHistory && (
                          <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            {t("(kecepatan riil)", "(actual speed)")}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleCancelPlanning}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer transition"
                      >
                        <StopCircle className="w-3.5 h-3.5" />
                        <span>{t("Batalkan", "Cancel")}</span>
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* SSE Progress Panel */}
          {generating && progress && (
            <div className="card-surface rounded-3xl p-6 sm:p-8 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[#6949FF]/15 text-[#6949FF] flex items-center justify-center shrink-0">
                    <Loader2 className="w-6 h-6 animate-spin" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base">
                      {progress.message}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Batch {progress.batch}/{progress.total_batches} ·{" "}
                      {progress.generated_so_far} / {progress.target_total}{" "}
                      {t("soal selesai", "questions done")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCancelGeneration}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer shrink-0"
                >
                  <StopCircle className="w-4 h-4" />
                  <span>{t("Berhenti", "Stop")}</span>
                </button>
              </div>

              <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-[#2B2944] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#6949FF] to-[#A48BFF] transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(
                        8,
                        Math.round(
                          (progress.generated_so_far / Math.max(1, progress.target_total)) *
                          100
                        )
                      )
                    )}%`,
                  }}
                />
              </div>

              {(() => {
                const eta = getGeneratingEta();
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    <div className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#6949FF] dark:text-[#C4B5FF]" />
                      <span>{t("Berjalan", "Elapsed")} {formatClock(elapsedSec)}</span>
                    </div>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-[#6949FF] dark:text-[#C4B5FF]">
                        {eta.remainingSec > 0
                          ? `${t("Estimasi sisa", "Est. left")} ${formatRemaining(eta.remainingSec)}`
                          : t("Hampir selesai...", "Almost done...")}
                      </span>
                      {eta.calibrated && (
                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          {t("(riil)", "(live)")}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {partialQuestions.length > 0 && (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {t(
                    `✓ ${partialQuestions.length} soal sudah aman tersimpan di memori — jika kamu berhenti, kamu bisa melanjutkannya nanti atau langsung menyimpannya.`,
                    `✓ ${partialQuestions.length} questions safely stored in memory — if you stop, you can resume later or save them right away.`
                  )}
                </p>
              )}
            </div>
          )}

          {/* Interactive Blueprint Review */}
          {blueprint && !generating && !planning && (
            <div className="card-surface rounded-3xl p-5 sm:p-6 space-y-5 border-2 border-[#6949FF]/40">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#9D85FF] mb-1">
                    <Layers className="w-4 h-4" />
                    <span>Review Blueprint (100% Materi)</span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                    {blueprint.suggested_title}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {blueprint.summary}
                  </p>
                </div>
                <span className="px-3.5 py-1.5 rounded-full bg-[#6949FF]/15 text-[#6949FF] dark:text-[#C4B5FF] text-xs font-extrabold shrink-0">
                  Total: {blueprint.total_questions} Soal
                </span>
              </div>

              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {blueprint.topics.map((topic) => (
                  <div
                    key={topic.id}
                    className={`rounded-2xl border p-4 transition ${topic.enabled
                        ? "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326]"
                        : "border-transparent bg-slate-100/50 dark:bg-[#141326]/40 opacity-50"
                      }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => toggleTopic(topic.id)}
                        className="flex items-start gap-2.5 text-left cursor-pointer flex-1 min-w-0"
                      >
                        {topic.enabled ? (
                          <CheckSquare className="w-5 h-5 text-[#6949FF] shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="font-extrabold text-sm text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                            <span>{topic.title}</span>
                            {topic.suggest_visual && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-300 font-bold">
                                Visual
                              </span>
                            )}
                          </div>
                          <ul className="mt-1.5 flex flex-wrap gap-1.5">
                            {topic.key_points.map((kp, i) => (
                              <li
                                key={i}
                                className="text-[11px] px-2 py-0.5 rounded-md bg-white dark:bg-[#1B1A2E] text-slate-600 dark:text-slate-300"
                              >
                                {kp}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => adjustTopicCount(topic.id, -1)}
                          disabled={!topic.enabled || topic.question_count <= 1}
                          className="w-8 h-8 rounded-full bg-slate-200 dark:bg-[#2B2944] flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center font-extrabold text-sm">
                          {topic.question_count}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustTopicCount(topic.id, 1)}
                          disabled={!topic.enabled}
                          className="w-8 h-8 rounded-full bg-slate-200 dark:bg-[#2B2944] flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-[#ECECF6] dark:border-[#2B2944]">
                <button
                  type="button"
                  onClick={() => {
                    setBlueprint(null);
                    navigateStep(3);
                  }}
                  className="btn-pill-soft px-5 py-2.5 text-xs font-extrabold cursor-pointer"
                >
                  ← {t("Kembali ke Detail", "Back to Details")}
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerate(blueprint)}
                  className="btn-pill-primary inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-extrabold cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{t(`Generate ${blueprint.total_questions} Soal`, `Generate ${blueprint.total_questions} Questions`)}</span>
                </button>
              </div>
            </div>
          )}

          {/* Back button when stopped/errored without blueprint */}
          {!generating && !planning && !creatingJourney && !blueprint && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => navigateStep(3)}
                className="btn-pill-soft inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-extrabold cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t("Kembali ke Pengaturan Detail", "Back to Detail Settings")}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Auto-Journey Verification Pop-up when material exceeds threshold */}
      {journeyVerifyOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                <Compass className="w-6 h-6" />
              </div>
              <button
                type="button"
                onClick={() => setJourneyVerifyOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
                {t("Materi Cukup Panjang", "Long Material Detected")}
              </span>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-snug">
                {t("Disarankan pindah ke Mode Journey", "Journey Mode Recommended")}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  `Materimu berisi ${parsedPages > 0 ? `${parsedPages} halaman & ` : ""}${charCount.toLocaleString("id-ID")} karakter (melebihi batas ideal kuis tunggal ${AUTO_JOURNEY_PAGE_LIMIT} halaman / ${AUTO_JOURNEY_CHAR_LIMIT.toLocaleString("id-ID")} karakter). Dengan Mode Journey, materi otomatis dipecah jadi beberapa Stage bertahap agar lebih mudah dipahami.`,
                  `Your material has ${parsedPages > 0 ? `${parsedPages} pages & ` : ""}${charCount.toLocaleString("en-US")} characters (exceeding the single-quiz sweet spot of ${AUTO_JOURNEY_PAGE_LIMIT} pages / ${AUTO_JOURNEY_CHAR_LIMIT.toLocaleString("en-US")} chars). Journey Mode splits it into progressive Stages for easier learning.`
                )}
              </p>
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCreateMode("journey");
                  setJourneyVerifyOpen(false);
                  navigateStep(3);
                }}
                className="btn-pill-amber w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-extrabold cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>{t("Ya, Gunakan Mode Journey", "Yes, Use Journey Mode")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setJourneyVerifyOpen(false);
                  navigateStep(3);
                }}
                className="btn-pill-soft w-full h-11 inline-flex items-center justify-center gap-2 text-xs font-extrabold cursor-pointer"
              >
                <span>{t("Tetap Lanjut Mode Kuis", "Continue with Quiz Mode")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
