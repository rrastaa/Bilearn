"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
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
} from "lucide-react";
import {
  createJourney,
  parseDocuments,
  planBlueprint,
  savePartialQuiz,
  streamGenerateQuiz,
} from "@/lib/api";
import type {
  AppSettings,
  Difficulty,
  ExtractedImage,
  GenerateProgressEvent,
  Journey,
  QuestionTypeItem,
  QuizBlueprint,
  QuizQuestion,
  QuizSet,
  SourceMode,
  SourceSection,
  VisualMode,
} from "@/lib/types";

const QUESTION_TYPE_OPTIONS: {
  id: QuestionTypeItem;
  label: string;
  desc: string;
}[] = [
  { id: "mcq", label: "Pilihan Ganda", desc: "4 opsi A–D" },
  { id: "true_false", label: "Benar / Salah", desc: "Cepat & tajam" },
  { id: "short_answer", label: "Isian Singkat", desc: "1–4 kata/angka" },
  { id: "essay", label: "Essay", desc: "Nilai AI + rubrik" },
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

export interface BackgroundGenStatus {
  active: boolean;
  label: string;
  generated: number;
  target: number;
  hasError: boolean;
}

interface QuizGeneratorViewProps {
  settings: AppSettings;
  presetTypes?: QuestionTypeItem[] | null;
  onStatusChange?: (status: BackgroundGenStatus) => void;
  onQuizGenerated: (quiz: QuizSet, timerSeconds: number) => void;
  onJourneyCreated?: (journey: Journey) => void;
}

const PRESET_COUNTS = [5, 10, 15, 20];
const QUICK_CHIPS = [
  "Soal teori saja",
  "Semua soal pakai grafik/diagram",
  "Fokus hitungan & studi kasus",
  "Fokus konsep penting & pengecoh realistis",
];

type WizardStep = 1 | 2 | 3;

export function QuizGeneratorView({
  settings,
  presetTypes,
  onStatusChange,
  onQuizGenerated,
  onJourneyCreated,
}: QuizGeneratorViewProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Step 1: Material
  const [pastedText, setPastedText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [parsedText, setParsedText] = useState("");
  const [parsedFileSections, setParsedFileSections] = useState<SourceSection[]>([]);
  const [pdfImages, setPdfImages] = useState<ExtractedImage[]>([]);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [parsing, setParsing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Step 2: Quiz details
  const [title, setTitle] = useState("");
  const [sourceMode, setSourceMode] = useState<SourceMode>(settings.source_mode);
  const [difficulty, setDifficulty] = useState<Difficulty>(settings.difficulty);
  const [questionTypes, setQuestionTypes] = useState<QuestionTypeItem[]>(() =>
    resolveInitialTypes(settings)
  );
  const [visualMode, setVisualMode] = useState<VisualMode>(settings.visual_mode);
  const [questionCount, setQuestionCount] = useState<number>(settings.question_count);
  const [countMode, setCountMode] = useState<"fixed" | "all_material" | "journey">("fixed");
  const [creatingJourney, setCreatingJourney] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState<number>(settings.timer_seconds);
  const [customInstructions, setCustomInstructions] = useState("");

  useEffect(() => {
    setTimerSeconds(settings.timer_seconds);
  }, [settings.timer_seconds]);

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

  // Step 3: Auto-Plan Blueprint & SSE Generation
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
  const [lastAction, setLastAction] = useState<"blueprint" | "generate" | null>(null);
  const [autoRetry, setAutoRetry] = useState(false);
  const [retryCountdown, setRetryCountdown] = useState<number | null>(null);
  const [retryAttempt, setRetryAttempt] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync live generation / planning status to parent for background floating pill
  useEffect(() => {
    if (!onStatusChange) return;
    if (planning) {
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
    await runParse(nextFiles, pastedText);
  };

  const removeFile = async (idx: number) => {
    const nextFiles = files.filter((_, i) => i !== idx);
    setFiles(nextFiles);
    if (nextFiles.length === 0) {
      setParsedText("");
      setParsedFileSections([]);
      setPdfImages([]);
      setParseWarnings([]);
    } else {
      await runParse(nextFiles, pastedText);
    }
  };

  const runParse = async (targetFiles: File[], text: string) => {
    if (targetFiles.length === 0) return;
    setParsing(true);
    setError(null);
    try {
      // Parse only uploaded files so pastedText stays dynamically synced as its own section
      const res = await parseDocuments(targetFiles, "");
      setParsedText(res.combined_text);
      setParsedFileSections(res.source_sections || []);
      setPdfImages(res.pdf_images);
      setParseWarnings(res.warnings);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membaca file.");
    } finally {
      setParsing(false);
    }
  };

  const getEffectiveSourceSections = (): SourceSection[] => {
    const list: SourceSection[] = [];
    if (pastedText.trim()) {
      list.push({
        name: "Catatan Teks",
        text: pastedText.trim(),
        char_count: pastedText.trim().length,
      });
    }
    list.push(...parsedFileSections);
    return list;
  };

  const getEffectiveSourceText = (): string => {
    const secs = getEffectiveSourceSections();
    if (secs.length > 0) {
      return secs.map((s) => s.text).join("\n\n");
    }
    if (files.length > 0 && parsedText.trim()) {
      return parsedText.trim();
    }
    return pastedText.trim();
  };

  const handleNextToStep2 = () => {
    setError(null);
    if (!getEffectiveSourceText()) {
      setError("Upload minimal 1 dokumen atau tempel teks materi terlebih dahulu.");
      return;
    }
    setStep(2);
  };

  const handleCreateJourney = async () => {
    setError(null);
    const source = getEffectiveSourceText();
    if (!source) {
      setError("Materi masih kosong.");
      setStep(1);
      return;
    }
    setStep(3);
    setCreatingJourney(true);
    try {
      const journey = await createJourney({
        title: title.trim() || undefined,
        source_text: source,
        source_sections: getEffectiveSourceSections(),
        source_mode: sourceMode,
        difficulty,
        question_type: questionTypes.join(","),
        question_types: questionTypes,
        visual_mode: visualMode,
        questions_per_stage: Math.max(5, Math.min(15, questionCount || 8)),
        custom_instructions: customInstructions,
        pdf_images: pdfImages,
      });
      setStep(1);
      onJourneyCreated?.(journey);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuat Peta Journey.");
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
      setStep(1);
      return;
    }

    setLastAction("blueprint");
    if (!isRetry) setRetryAttempt(0);
    setStep(3);
    setPlanning(true);
    try {
      const bp = await planBlueprint({
        source_text: source,
        source_sections: getEffectiveSourceSections(),
        source_mode: sourceMode,
        difficulty,
        question_type: questionTypes.join(","),
        question_types: questionTypes,
        visual_mode: visualMode,
        custom_instructions: customInstructions,
        pdf_images: pdfImages,
      });
      setBlueprint(bp);
      setAutoRetry(false);
      setRetryCountdown(null);
      if (!title.trim() && bp.suggested_title) {
        setTitle(bp.suggested_title);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuat blueprint materi.");
      if (autoRetry) {
        setRetryCountdown(5);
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

  const handleGenerate = async (useBlueprint: QuizBlueprint | null, isResume = false) => {
    setError(null);
    setRetryCountdown(null);
    const source = getEffectiveSourceText();
    if (!source) {
      setError("Masukkan teks materi atau upload dokumen terlebih dahulu.");
      setStep(1);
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
    if (!isResume) setRetryAttempt(0);
    setStep(3);
    const controller = new AbortController();
    abortRef.current = controller;
    setGenerating(true);

    const existingQs = isResume ? [...partialQuestions] : [];
    const startBatch = isResume && resumeContext ? resumeContext.nextBatch : 1;
    const targetTotal = useBlueprint ? useBlueprint.total_questions : questionCount;

    if (!isResume) {
      setPartialQuestions([]);
      setPartialMeta({
        title: title || useBlueprint?.suggested_title || "Kuis Latihan",
        summary: useBlueprint?.summary || "",
      });
      setResumeContext({
        nextBatch: 1,
        totalBatches: Math.max(1, Math.ceil(targetTotal / (useBlueprint ? 15 : 20))),
        targetTotal,
        blueprint: useBlueprint,
      });
    }

    setProgress({
      batch: startBatch,
      total_batches: resumeContext?.totalBatches || 1,
      label: isResume ? `Melanjutkan dari batch ${startBatch}...` : "Menghubungkan ke AI...",
      generated_so_far: existingQs.length,
      target_total: targetTotal,
      message: isResume
        ? `Melanjutkan generate dari batch ${startBatch} (${existingQs.length}/${targetTotal} soal sudah siap)...`
        : "Memulai proses pembuatan soal...",
    });

    const collected: QuizQuestion[] = [...existingQs];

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
          question_count: targetTotal,
          custom_instructions: customInstructions,
          pdf_images: pdfImages,
          blueprint: useBlueprint,
          existing_questions: existingQs,
          start_batch: startBatch,
        },
        {
          onProgress: (ev) => {
            setProgress(ev);
            setResumeContext((prev) => ({
              nextBatch: ev.batch,
              totalBatches: ev.total_batches,
              targetTotal: ev.target_total,
              blueprint: useBlueprint ?? prev?.blueprint ?? null,
            }));
          },
          onBatchQuestions: (data) => {
            collected.push(...data.questions);
            setPartialQuestions([...collected]);
            setPartialMeta({ title: data.title, summary: data.summary });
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
            setGenerating(false);
            setProgress(null);
            setBlueprint(null);
            setPartialQuestions([]);
            setResumeContext(null);
            setAutoRetry(false);
            setRetryCountdown(null);
            onQuizGenerated(quiz, timerSeconds);
          },
          onError: (err) => {
            setGenerating(false);
            setError(err.message || "Terjadi kesalahan saat generate kuis.");
            if (autoRetry) {
              setRetryCountdown(5);
            }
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
        setError(e instanceof Error ? e.message : "Gagal terhubung ke server.");
        if (autoRetry) {
          setRetryCountdown(5);
        }
      }
      setGenerating(false);
    }
  };

  const handleRetryNow = () => {
    setRetryAttempt((n) => n + 1);
    if (lastAction === "blueprint") {
      handlePlanBlueprint(true);
    } else if (lastAction === "generate") {
      handleGenerate(resumeContext?.blueprint ?? blueprint, Boolean(resumeContext));
    }
  };

  // Auto-retry countdown effect (every 5 seconds until success or user stops)
  useEffect(() => {
    if (!autoRetry || retryCountdown === null || generating || planning) return;
    if (retryCountdown <= 0) {
      setRetryCountdown(null);
      setRetryAttempt((n) => n + 1);
      if (lastAction === "blueprint") {
        handlePlanBlueprint(true);
      } else if (lastAction === "generate") {
        handleGenerate(resumeContext?.blueprint ?? blueprint, Boolean(resumeContext));
      }
      return;
    }
    const id = setTimeout(() => {
      setRetryCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRetry, retryCountdown, generating, planning]);

  const handleCancelGeneration = () => {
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
      setPartialQuestions([]);
      setResumeContext(null);
      setError(null);
      onQuizGenerated(saved, timerSeconds);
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
  const sourceCount = getEffectiveSourceSections().length;
  const stepLabels = [
    { num: 1 as WizardStep, title: "Materi" },
    { num: 2 as WizardStep, title: "Detail Kuis" },
    { num: 3 as WizardStep, title: "Generate" },
  ];

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Sticky Guided Wizard Progress Header (always follows on scroll) */}
      <div className="sticky top-14 sm:top-16 z-20 -mx-3 sm:-mx-4 px-3 sm:px-4 py-3 bg-[#F8F9FE]/92 dark:bg-[#121121]/92 backdrop-blur-md border-b border-[#ECECF6] dark:border-[#2B2944] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          {stepLabels.map((s) => {
            const isCurrent = step === s.num;
            const isDone = step > s.num;
            const canJump =
              !generating &&
              !planning &&
              (s.num === 1 || (s.num === 2 && charCount > 0));
            return (
              <button
                key={s.num}
                type="button"
                disabled={!canJump}
                onClick={() => canJump && setStep(s.num)}
                className={`flex items-center gap-2 text-xs font-extrabold transition ${
                  canJump ? "cursor-pointer" : "cursor-default"
                } ${
                  isCurrent
                    ? "text-[#6949FF] dark:text-[#B9ABFF]"
                    : isDone
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-slate-400"
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black ${
                    isCurrent
                      ? "bg-[#6949FF] text-white shadow-sm shadow-[#6949FF]/40"
                      : isDone
                      ? "bg-emerald-500 text-white"
                      : "bg-slate-200 dark:bg-[#2B2944] text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {isDone ? "✓" : s.num}
                </span>
                <span>{s.title}</span>
              </button>
            );
          })}
        </div>
        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-[#2B2944] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#6949FF] to-[#A48BFF] transition-all duration-300"
            style={{ width: `${(step / 3) * 100}%` }}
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
          {!generating && !planning && (
            <div className="flex flex-wrap items-center gap-2">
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
                      setAutoRetry(false);
                      setRetryCountdown(null);
                    } else {
                      setAutoRetry(true);
                      setRetryCountdown(5);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-extrabold transition cursor-pointer ${
                    autoRetry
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

      {/* ==================== STEP 1: INPUT MATERI ==================== */}
      {step === 1 && (
        <div className="card-surface rounded-3xl p-5 sm:p-7 space-y-5">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#6949FF] dark:text-[#9D85FF]">
              <FileText className="w-4 h-4" />
              <span>Langkah 1 dari 2</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              Materi apa yang mau kamu latih?
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Drag &amp; drop dokumen belajarmu atau tempel catatan langsung di bawah.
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
            className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition ${
              isDragging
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
                ? "Lepaskan file di sini"
                : "Tarik file ke sini, atau klik untuk pilih"}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              PDF, DOCX, PPTX, XLSX, TXT, MD, CSV · Bisa unggah beberapa file sekaligus
            </p>
          </div>

          {parsing && (
            <div className="flex items-center gap-2 text-xs text-[#6949FF] dark:text-[#B9ABFF] font-bold">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Mengekstrak teks dan gambar dari dokumen...</span>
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
                Atau tempel catatan / teks materi langsung
              </label>
              {charCount > 0 && (
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {charCount.toLocaleString("id-ID")} karakter siap
                </span>
              )}
            </div>
            <textarea
              rows={6}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Tempel ringkasan kuliah, bab buku, rumus matematika, atau catatan belajarmu di sini..."
              className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
            />
          </div>

          <div className="pt-1">
            <button
              type="button"
              disabled={parsing || charCount === 0}
              onClick={handleNextToStep2}
              className="btn-pill-primary w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold disabled:opacity-45 cursor-pointer"
            >
              <span>Lanjut ke Detail Kuis</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== STEP 2: DETAIL KUIS ==================== */}
      {step === 2 && (
        <div className="card-surface rounded-3xl p-5 sm:p-7 space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-[#6949FF] transition cursor-pointer mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Ubah Materi ({charCount.toLocaleString("id-ID")} karakter)</span>
              </button>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                Atur gaya kuis yang kamu mau
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Cukup pilih 4 hal utama ini, lalu langsung mulai!
              </p>
            </div>
          </div>

          {/* 1. Tipe Soal (4 friendly checkboxes) */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              1. Tipe Soal (Bisa pilih lebih dari 1)
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {QUESTION_TYPE_OPTIONS.map((opt) => {
                const checked = questionTypes.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleQuestionType(opt.id)}
                    className={`flex items-start gap-2.5 p-3.5 rounded-2xl border-2 text-left transition cursor-pointer ${
                      checked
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
                      <div className="text-xs sm:text-sm font-extrabold">{opt.label}</div>
                      <div className="text-[11px] opacity-75">{opt.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Jumlah Soal & 3. Timer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                2. Jumlah Soal
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {PRESET_COUNTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      setCountMode("fixed");
                      setQuestionCount(n);
                    }}
                    className={`px-3 py-2 rounded-full text-xs font-extrabold border transition cursor-pointer ${
                      countMode === "fixed" && questionCount === n
                        ? "bg-[#6949FF] border-[#6949FF] text-white"
                        : "border-[#ECECF6] dark:border-[#2B2944] text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={questionCount}
                  onFocus={() => setCountMode("fixed")}
                  onChange={(e) => {
                    setCountMode("fixed");
                    setQuestionCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)));
                  }}
                  className={`w-16 rounded-full border px-2 py-2 text-xs font-extrabold text-center transition ${
                    countMode === "fixed" && !PRESET_COUNTS.includes(questionCount)
                      ? "border-[#6949FF] bg-[#6949FF]/10 text-[#6949FF] dark:text-[#C4B5FF]"
                      : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326]"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setCountMode("all_material")}
                  className={`inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-extrabold border transition cursor-pointer ${
                    countMode === "all_material"
                      ? "bg-[#6949FF] border-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                      : "border-[#6949FF]/40 bg-[#6949FF]/10 text-[#6949FF] dark:text-[#C4B5FF] hover:bg-[#6949FF]/20"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>100% Materi</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCountMode("journey")}
                  className={`inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-extrabold border transition cursor-pointer ${
                    countMode === "journey"
                      ? "bg-amber-500 border-amber-500 text-slate-950 shadow-sm shadow-amber-500/30"
                      : "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20"
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Mode Journey</span>
                </button>
              </div>
              {countMode === "journey" ? (
                <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                  Materi dipecah jadi beberapa Stage berprogres (+ Boss Stage). Soal dibuat on-demand saat mulai tiap Stage!
                </p>
              ) : countMode === "all_material" ? (
                <p className="text-[11px] font-semibold text-[#6949FF] dark:text-[#B9ABFF]">
                  Semua sub-topik dari seluruh materi akan dianalisis ke Blueprint dulu (tanpa batasan jumlah).
                </p>
              ) : sourceCount >= 2 ? (
                <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  ✓ {questionCount} soal otomatis dibagi sama rata ke {sourceCount} sumber materi.
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#6949FF]" />
                <span>3. Waktu per Soal</span>
              </label>
              <select
                value={timerSeconds}
                onChange={(e) => setTimerSeconds(Number(e.target.value))}
                className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-xs font-bold"
              >
                <option value={0}>Tanpa Timer (Santai)</option>
                <option value={15}>15 detik</option>
                <option value={20}>20 detik</option>
                <option value={30}>30 detik</option>
                <option value={45}>45 detik</option>
                <option value={60}>60 detik</option>
                <option value={90}>90 detik</option>
              </select>
            </div>
          </div>

          {/* 4. Cakupan Materi */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              4. Cakupan Materi
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSourceMode("strict")}
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                  sourceMode === "strict"
                    ? "border-[#6949FF] bg-[#6949FF]/10 text-slate-900 dark:text-white"
                    : "border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-400"
                }`}
              >
                <div className="text-xs sm:text-sm font-extrabold">Khusus Materi</div>
                <div className="text-[11px] opacity-75">100% dari sumber + kutipan asli</div>
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("enriched")}
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                  sourceMode === "enriched"
                    ? "border-[#6949FF] bg-[#6949FF]/10 text-slate-900 dark:text-white"
                    : "border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-400"
                }`}
              >
                <div className="text-xs sm:text-sm font-extrabold">Materi + Pengayaan</div>
                <div className="text-[11px] opacity-75">Boleh tambah studi kasus relevan</div>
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
                    Judul Kuis (Opsional)
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Otomatis dibuat AI jika kosong"
                    className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Tingkat Kesulitan
                    </label>
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                      className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs font-semibold"
                    >
                      <option value="easy">Mudah</option>
                      <option value="medium">Sedang</option>
                      <option value="hard">Sulit</option>
                      <option value="mixed">Campuran</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Visual Soal
                    </label>
                    <select
                      value={visualMode}
                      onChange={(e) => setVisualMode(e.target.value as VisualMode)}
                      className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs font-semibold"
                    >
                      <option value="auto">Otomatis (Grafik + SVG + PDF)</option>
                      <option value="charts_svg">Grafik Matplotlib &amp; SVG saja</option>
                      <option value="pdf_only">Hanya Gambar PDF</option>
                      <option value="none">Tanpa Visual (KaTeX saja)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Instruksi Khusus
                  </label>
                  <input
                    type="text"
                    value={customInstructions}
                    onChange={(e) => setCustomInstructions(e.target.value)}
                    placeholder="Contoh: Fokus bab integral, buat soal hitungan..."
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
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-full border transition cursor-pointer ${
                            active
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
            {countMode === "journey" ? (
              <button
                type="button"
                onClick={handleCreateJourney}
                className="btn-pill-amber w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>Buat Peta Journey (Bertahap per Stage)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : countMode === "all_material" ? (
              <button
                type="button"
                onClick={() => handlePlanBlueprint(false)}
                className="btn-pill-primary w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold cursor-pointer"
              >
                <Layers className="w-4 h-4" />
                <span>Lanjut ke Review Blueprint (100% Materi)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleGenerate(null)}
                className="btn-pill-primary w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Generate {questionCount} Soal Sekarang</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ==================== STEP 3: BLUEPRINT REVIEW / GENERATING ==================== */}
      {step === 3 && (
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
                    ? "Menyusun Peta Journey & Stage..."
                    : "Menganalisis 100% Materi..."}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {creatingJourney
                    ? "AI sedang memecah materimu menjadi Stage-stage berurutan lengkap dengan ringkasan inti materi & Boss Stage."
                    : "AI sedang memetakan seluruh sub-topik dan poin kunci agar tidak ada yang terlewat."}
                </p>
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
                      {progress.generated_so_far} / {progress.target_total} soal selesai
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCancelGeneration}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer shrink-0"
                >
                  <StopCircle className="w-4 h-4" />
                  <span>Berhenti</span>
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

              {partialQuestions.length > 0 && (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  ✓ {partialQuestions.length} soal sudah aman tersimpan di memori — jika kamu
                  berhenti, kamu bisa melanjutkannya nanti atau langsung menyimpannya.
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
                    className={`rounded-2xl border p-4 transition ${
                      topic.enabled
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
                    setStep(2);
                  }}
                  className="btn-pill-soft px-5 py-2.5 text-xs font-extrabold cursor-pointer"
                >
                  ← Kembali ke Detail
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerate(blueprint)}
                  className="btn-pill-primary inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-extrabold cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Generate {blueprint.total_questions} Soal</span>
                </button>
              </div>
            </div>
          )}

          {/* Back button when stopped/errored without blueprint */}
          {!generating && !planning && !blueprint && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="btn-pill-soft inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-extrabold cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali ke Pengaturan Detail</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
