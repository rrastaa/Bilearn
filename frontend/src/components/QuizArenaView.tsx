"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  Clock,
  Edit3,
  Flame,
  Loader2,
  Pause,
  Quote,
  Send,
  Sparkles,
  Square,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { MathText } from "./MathText";
import { ExplanationImages, hasQuestionVisual, QuestionVisual } from "./QuestionVisual";
import { gradeEssayAnswer } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  clearPlaySession,
  savePlaySession,
  type SavedPlaySession,
} from "@/lib/playSession";
import { sfx } from "@/lib/sfx";
import { matchShortAnswer } from "@/lib/shortAnswerMatcher";
import type {
  AttemptAnswer,
  GradeEssayResponse,
  PlayConfig,
  QuizQuestion,
} from "@/lib/types";

interface QuizArenaViewProps {
  userId?: string | null;
  quizId: string;
  quizTitle: string;
  questions: QuizQuestion[];
  playConfig: PlayConfig;
  initialSession?: SavedPlaySession | null;
  isJourneyMode?: boolean;
  onExit: () => void;
  onFinish: (result: {
    score: number;
    correctCount: number;
    totalCount: number;
    maxStreak: number;
    answers: AttemptAnswer[];
  }) => void;
}

// Rich, vibrant Bilearn 4-color solid-fill palette (non-pale, high contrast)
const OPTION_STYLES = [
  {
    letter: "A",
    base: "bg-[#6949FF] hover:bg-[#7B5FFF] border-[#4728D6] text-white",
    dim: "bg-[#6949FF]/20 border-[#4728D6]/30 text-slate-400 opacity-45",
  },
  {
    letter: "B",
    base: "bg-[#0D9488] hover:bg-[#14B8A6] border-[#0A665E] text-white",
    dim: "bg-[#0D9488]/20 border-[#0A665E]/30 text-slate-400 opacity-45",
  },
  {
    letter: "C",
    base: "bg-[#EA580C] hover:bg-[#F97316] border-[#9A3412] text-white",
    dim: "bg-[#EA580C]/20 border-[#9A3412]/30 text-slate-400 opacity-45",
  },
  {
    letter: "D",
    base: "bg-[#C026D3] hover:bg-[#D946EF] border-[#86198F] text-white",
    dim: "bg-[#C026D3]/20 border-[#86198F]/30 text-slate-400 opacity-45",
  },
];

// Sweet-spot Accept / Reject palette for True / False questions
const TRUE_FALSE_STYLES = [
  {
    letter: "✓",
    base: "bg-[#1F9D6B] hover:bg-[#25B37A] border-[#14704B] text-white",
    dim: "bg-[#1F9D6B]/20 border-[#14704B]/30 text-slate-400 opacity-45",
  },
  {
    letter: "✕",
    base: "bg-[#D63B59] hover:bg-[#E54A68] border-[#A1243D] text-white",
    dim: "bg-[#D63B59]/20 border-[#A1243D]/30 text-slate-400 opacity-45",
  },
];

function getTimerForQuestion(q: QuizQuestion | undefined, baseSeconds: number): number {
  if (baseSeconds <= 0) return 0;
  if (q?.question_type === "essay") {
    return Math.max(90, baseSeconds * 3);
  }
  if (q?.question_type === "short_answer") {
    return Math.max(30, Math.round(baseSeconds * 1.5));
  }
  return baseSeconds;
}

export function QuizArenaView({
  userId,
  quizId,
  quizTitle,
  questions,
  playConfig,
  initialSession,
  isJourneyMode = false,
  onExit,
  onFinish,
}: QuizArenaViewProps) {
  const { lang, t } = useI18n();
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(initialSession?.currentIdx ?? 0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [score, setScore] = useState(initialSession?.score ?? 0);
  const [streak, setStreak] = useState(initialSession?.streak ?? 0);
  const [maxStreak, setMaxStreak] = useState(initialSession?.maxStreak ?? 0);
  const [lastPoints, setLastPoints] = useState(0);
  const [sfxOn, setSfxOn] = useState(playConfig.sfx_enabled);
  const [answers, setAnswers] = useState<AttemptAnswer[]>(initialSession?.answers ?? []);

  // Essay & Short Answer state
  const [essayInput, setEssayInput] = useState("");
  const [gradingEssay, setGradingEssay] = useState(false);
  const [essayResult, setEssayResult] = useState<GradeEssayResponse | null>(null);
  const [manualMode, setManualMode] = useState(false);
  const [manualChecks, setManualChecks] = useState<boolean[]>([]);
  const [essayError, setEssayError] = useState<string | null>(null);
  const [shortInput, setShortInput] = useState("");
  const [shortCorrect, setShortCorrect] = useState(false);
  const [shortNote, setShortNote] = useState<string | null>(null);
  const [checkingShortAI, setCheckingShortAI] = useState(false);
  const preAnswerStateRef = useRef({ score: 0, streak: 0, maxStreak: 0, timeLeft: 0 });

  const currentQ = questions[currentIdx];
  const isEssay = currentQ?.question_type === "essay";
  const isShortAnswer = currentQ?.question_type === "short_answer";
  const isVisual = currentQ ? hasQuestionVisual(currentQ) : false;

  const isTotalTimerMode = playConfig.timer_mode === "total";
  const timerDuration = isTotalTimerMode
    ? Math.max(0, playConfig.timer_seconds)
    : getTimerForQuestion(currentQ, playConfig.timer_seconds);
  const [timeLeft, setTimeLeft] = useState(() =>
    isTotalTimerMode && initialSession?.totalTimeLeft !== undefined
      ? initialSession.totalTimeLeft
      : timerDuration
  );
  const questionStartRef = useRef<number>(Date.now());
  const isTimerPaused = timerDuration > 0 && (answered || gradingEssay);

  // Auto-save play session to localStorage after each answered question
  useEffect(() => {
    if (!answered) return;
    const nextIdx = currentIdx + 1;
    if (nextIdx < questions.length) {
      savePlaySession(
        {
          quizId,
          quizTitle,
          questions,
          currentIdx: nextIdx,
          score,
          streak,
          maxStreak,
          answers,
          playConfig: { ...playConfig, sfx_enabled: sfxOn },
          totalTimeLeft: isTotalTimerMode ? timeLeft : undefined,
          updatedAt: new Date().toISOString(),
        },
        userId
      );
    } else {
      clearPlaySession(quizId, userId);
    }
  }, [answered, answers, currentIdx, isTotalTimerMode, maxStreak, playConfig, questions, quizId, quizTitle, score, sfxOn, streak, timeLeft, userId]);

  const computeEssayPoints = useCallback(
    (scorePct: number, prevStreak: number, remainingSec: number) => {
      const isPass = scorePct >= 70;
      const nextStreak = isPass ? prevStreak + 1 : 0;
      const basePoints = 1000;
      let speedBonus = 0;
      if (playConfig.speed_scoring && timerDuration > 0 && scorePct > 0) {
        const ratio = Math.max(0, Math.min(1, remainingSec / timerDuration));
        speedBonus = Math.round(500 * ratio);
      }
      const streakMultiplier = isPass ? 1 + Math.min(nextStreak - 1, 5) * 0.1 : 1;
      const earned = Math.round((basePoints + speedBonus) * (scorePct / 100) * streakMultiplier);
      return { earned, isPass, nextStreak };
    },
    [playConfig.speed_scoring, timerDuration]
  );

  const finalizeEssayGrade = useCallback(
    (
      grade: GradeEssayResponse,
      rawAnswer: string,
      elapsedMs: number,
      isOverride = false
    ) => {
      if (!currentQ) return;
      const snap = preAnswerStateRef.current;
      const { earned, isPass, nextStreak } = computeEssayPoints(
        grade.score_pct,
        snap.streak,
        snap.timeLeft
      );
      const nextMaxStreak = Math.max(snap.maxStreak, nextStreak);

      if (!isOverride) {
        if (isPass) {
          if (sfxOn) sfx.correct(nextStreak);
        } else {
          if (sfxOn) sfx.wrong();
        }
      }

      setEssayResult(grade);
      setManualChecks(grade.matched_rubric);
      setAnswered(true);
      setLastPoints(earned);
      setScore(snap.score + earned);
      setStreak(nextStreak);
      setMaxStreak(nextMaxStreak);

      const record: AttemptAnswer = {
        question_id: currentQ.id,
        selected_index: null,
        correct_index: 0,
        is_correct: isPass,
        time_spent_ms: elapsedMs,
        points_earned: earned,
        essay_answer: rawAnswer,
        essay_score_pct: grade.score_pct,
        essay_feedback: grade.feedback,
      };

      setAnswers((prev) => {
        if (isOverride && prev.length > 0 && prev[prev.length - 1].question_id === currentQ.id) {
          return [...prev.slice(0, -1), record];
        }
        return [...prev, record];
      });
    },
    [computeEssayPoints, currentQ, sfxOn]
  );

  const submitEssay = useCallback(
    async (forceManual = false) => {
      if (answered || gradingEssay || !currentQ) return;
      const elapsedMs = Date.now() - questionStartRef.current;
      preAnswerStateRef.current = { score, streak, maxStreak, timeLeft };
      const rubric =
        currentQ.rubric_points && currentQ.rubric_points.length > 0
          ? currentQ.rubric_points
          : ["Menjelaskan konsep utama dengan tepat."];

      if (forceManual) {
        setEssayError(null);
        setManualMode(true);
        const initialChecks = rubric.map(() => false);
        setManualChecks(initialChecks);
        finalizeEssayGrade(
          {
            score_pct: 0,
            is_pass: false,
            feedback: "Mode penilaian mandiri aktif. Centang poin rubrik yang berhasil kamu jawab.",
            matched_rubric: initialChecks,
            graded_by: "manual",
          },
          essayInput.trim(),
          elapsedMs,
          false
        );
        return;
      }

      setGradingEssay(true);
      setEssayError(null);
      try {
        const res = await gradeEssayAnswer({
          question: currentQ.question,
          user_answer: essayInput.trim(),
          model_answer: currentQ.model_answer || currentQ.explanation,
          rubric_points: rubric,
          source_excerpt: currentQ.source_excerpt,
        });
        setManualMode(false);
        finalizeEssayGrade(res, essayInput.trim(), elapsedMs, false);
      } catch (err) {
        // Automatic fallback to Self-Assessment rubric checklist
        const msg = err instanceof Error ? err.message : "AI sedang sibuk/rate-limit.";
        setEssayError(`AI Grading tidak tersedia (${msg}). Beralih otomatis ke Penilaian Mandiri.`);
        setManualMode(true);
        const initialChecks = rubric.map(() => false);
        setManualChecks(initialChecks);
        finalizeEssayGrade(
          {
            score_pct: 0,
            is_pass: false,
            feedback: "Centang poin rubrik di bawah yang sesuai dengan jawabanmu.",
            matched_rubric: initialChecks,
            graded_by: "manual",
          },
          essayInput.trim(),
          elapsedMs,
          false
        );
      } finally {
        setGradingEssay(false);
      }
    },
    [
      answered,
      currentQ,
      essayInput,
      finalizeEssayGrade,
      gradingEssay,
      maxStreak,
      score,
      streak,
      timeLeft,
    ]
  );

  const toggleManualRubric = (idx: number) => {
    if (!currentQ) return;
    const nextChecks = manualChecks.map((val, i) => (i === idx ? !val : val));
    const total = Math.max(1, nextChecks.length);
    const checkedCount = nextChecks.filter(Boolean).length;
    const scorePct = Math.round((checkedCount / total) * 100);
    const elapsedMs = Date.now() - questionStartRef.current;

    finalizeEssayGrade(
      {
        score_pct: scorePct,
        is_pass: scorePct >= 70,
        feedback: `Penilaian mandiri: ${checkedCount}/${total} poin kunci terpenuhi (${scorePct}%).`,
        matched_rubric: nextChecks,
        graded_by: "manual",
      },
      essayInput.trim(),
      elapsedMs,
      true
    );
  };

  const submitShortAnswer = useCallback(() => {
    if (answered || !currentQ || currentQ.question_type !== "short_answer") return;
    const elapsedMs = Date.now() - questionStartRef.current;
    preAnswerStateRef.current = { score, streak, maxStreak, timeLeft };

    const raw = shortInput.trim();
    const { matched, viaTypo } = matchShortAnswer(
      raw,
      currentQ.accepted_answers || [],
      currentQ.model_answer
    );

    let earned = 0;
    let nextStreak = 0;
    if (matched) {
      nextStreak = streak + 1;
      const basePoints = 1000;
      let speedBonus = 0;
      if (playConfig.speed_scoring && timerDuration > 0) {
        const ratio = Math.max(0, Math.min(1, timeLeft / timerDuration));
        speedBonus = Math.round(500 * ratio);
      }
      const streakMultiplier = 1 + Math.min(nextStreak - 1, 5) * 0.1;
      earned = Math.round((basePoints + speedBonus) * streakMultiplier);
      if (sfxOn) sfx.correct(nextStreak);
    } else {
      nextStreak = 0;
      if (sfxOn) sfx.wrong();
    }

    const nextMaxStreak = Math.max(maxStreak, nextStreak);
    setShortCorrect(matched);
    setShortNote(viaTypo ? "Cocok dengan toleransi typo ringan." : null);
    setAnswered(true);
    setLastPoints(earned);
    setScore(score + earned);
    setStreak(nextStreak);
    setMaxStreak(nextMaxStreak);

    const record: AttemptAnswer = {
      question_id: currentQ.id,
      selected_index: null,
      correct_index: 0,
      is_correct: matched,
      time_spent_ms: elapsedMs,
      points_earned: earned,
      essay_answer: raw,
    };
    setAnswers((prev) => [...prev, record]);
  }, [answered, currentQ, maxStreak, playConfig.speed_scoring, score, sfxOn, shortInput, streak, timeLeft, timerDuration]);

  const handleCheckShortWithAI = async () => {
    if (!currentQ || checkingShortAI || shortCorrect) return;
    setCheckingShortAI(true);
    try {
      const accepted = currentQ.accepted_answers?.length
        ? currentQ.accepted_answers.join(" / ")
        : currentQ.model_answer || "";
      const res = await gradeEssayAnswer({
        question: currentQ.question,
        user_answer: shortInput.trim(),
        model_answer: currentQ.model_answer || accepted,
        rubric_points: [`Jawaban setara secara makna atau rumus dengan: ${accepted}`],
        source_excerpt: currentQ.source_excerpt,
      });

      if (res.is_pass) {
        const snap = preAnswerStateRef.current;
        const nextStreak = snap.streak + 1;
        const basePoints = 1000;
        let speedBonus = 0;
        if (playConfig.speed_scoring && timerDuration > 0) {
          const ratio = Math.max(0, Math.min(1, snap.timeLeft / timerDuration));
          speedBonus = Math.round(500 * ratio);
        }
        const streakMultiplier = 1 + Math.min(nextStreak - 1, 5) * 0.1;
        const earned = Math.round((basePoints + speedBonus) * streakMultiplier);

        if (sfxOn) sfx.correct(nextStreak);
        setShortCorrect(true);
        setShortNote(`Diverifikasi benar oleh AI: ${res.feedback}`);
        setLastPoints(earned);
        setScore(snap.score + earned);
        setStreak(nextStreak);
        setMaxStreak(Math.max(snap.maxStreak, nextStreak));

        setAnswers((prev) => {
          if (prev.length === 0 || prev[prev.length - 1].question_id !== currentQ.id) return prev;
          const updated: AttemptAnswer = {
            ...prev[prev.length - 1],
            is_correct: true,
            points_earned: earned,
            essay_feedback: res.feedback,
          };
          return [...prev.slice(0, -1), updated];
        });
      } else {
        setShortNote(`AI menilai belum tepat: ${res.feedback}`);
      }
    } catch (err) {
      setShortNote(
        `Gagal cek dengan AI: ${err instanceof Error ? err.message : "rate-limit"}`
      );
    } finally {
      setCheckingShortAI(false);
    }
  };

  const submitAnswer = useCallback(
    (choiceIdx: number | null) => {
      if (answered || !currentQ || currentQ.question_type === "essay" || currentQ.question_type === "short_answer") return;
      const elapsedMs = Date.now() - questionStartRef.current;
      const isCorrect = choiceIdx !== null && choiceIdx === currentQ.correct_index;

      let earned = 0;
      let nextStreak = 0;

      if (isCorrect) {
        nextStreak = streak + 1;
        const basePoints = 1000;
        let speedBonus = 0;
        if (playConfig.speed_scoring && timerDuration > 0) {
          const ratio = Math.max(0, Math.min(1, timeLeft / timerDuration));
          speedBonus = Math.round(500 * ratio);
        }
        const streakMultiplier = 1 + Math.min(nextStreak - 1, 5) * 0.1;
        earned = Math.round((basePoints + speedBonus) * streakMultiplier);
        if (sfxOn) sfx.correct(nextStreak);
      } else {
        nextStreak = 0;
        if (sfxOn) sfx.wrong();
      }

      const nextMaxStreak = Math.max(maxStreak, nextStreak);
      setSelectedIdx(choiceIdx);
      setAnswered(true);
      setLastPoints(earned);
      setScore((s) => s + earned);
      setStreak(nextStreak);
      setMaxStreak(nextMaxStreak);

      const record: AttemptAnswer = {
        question_id: currentQ.id,
        selected_index: choiceIdx,
        correct_index: currentQ.correct_index,
        is_correct: isCorrect,
        time_spent_ms: elapsedMs,
        points_earned: earned,
      };
      setAnswers((prev) => [...prev, record]);
    },
    [answered, currentQ, maxStreak, playConfig.speed_scoring, sfxOn, streak, timeLeft, timerDuration]
  );

  const handleNext = useCallback(() => {
    if (!answered) return;
    if (currentIdx + 1 >= questions.length) {
      clearPlaySession(quizId);
      if (sfxOn) sfx.finish();
      const correctCount = answers.filter((a) => a.is_correct).length;
      onFinish({
        score,
        correctCount,
        totalCount: questions.length,
        maxStreak,
        answers,
      });
      return;
    }
    const nextIdx = currentIdx + 1;
    const nextQ = questions[nextIdx];
    setCurrentIdx(nextIdx);
    setSelectedIdx(null);
    setAnswered(false);
    setLastPoints(0);
    setEssayInput("");
    setEssayResult(null);
    setManualMode(false);
    setManualChecks([]);
    setEssayError(null);
    setShortInput("");
    setShortCorrect(false);
    setShortNote(null);
    if (!isTotalTimerMode) {
      setTimeLeft(getTimerForQuestion(nextQ, playConfig.timer_seconds));
    }
    questionStartRef.current = Date.now();
  }, [
    answered,
    answers,
    currentIdx,
    isTotalTimerMode,
    maxStreak,
    onFinish,
    playConfig.timer_seconds,
    questions,
    score,
    sfxOn,
  ]);

  // Countdown timer
  useEffect(() => {
    if (timerDuration <= 0 || answered || gradingEssay) return;
    if (timeLeft <= 0) {
      if (isTotalTimerMode) {
        const answeredIds = new Set(answers.map((a) => a.question_id));
        const remainingTimeoutAnswers = questions
          .slice(currentIdx)
          .filter((q) => !answeredIds.has(q.id))
          .map((q) => ({
            question_id: q.id,
            selected_index: null,
            correct_index: q.correct_index ?? 0,
            is_correct: false,
            time_spent_ms: 0,
            points_earned: 0,
          }));
        const finalAnswers = [...answers, ...remainingTimeoutAnswers];
        clearPlaySession(quizId, userId);
        onFinish({
          score,
          correctCount: finalAnswers.filter((a) => a.is_correct).length,
          totalCount: questions.length,
          maxStreak,
          answers: finalAnswers,
        });
        return;
      }
      if (isEssay) {
        submitEssay(false);
      } else if (isShortAnswer) {
        submitShortAnswer();
      } else {
        submitAnswer(null);
      }
      return;
    }
    const id = setTimeout(() => {
      setTimeLeft((t) => {
        const next = t - 1;
        if (sfxOn && next > 0 && next <= 5) {
          sfx.tick(next <= 3);
        }
        return next;
      });
    }, 1000);
    return () => clearTimeout(id);
  }, [
    answers,
    answered,
    currentIdx,
    gradingEssay,
    isEssay,
    isShortAnswer,
    isTotalTimerMode,
    maxStreak,
    onFinish,
    questions,
    quizId,
    score,
    sfxOn,
    submitAnswer,
    submitEssay,
    submitShortAnswer,
    timeLeft,
    timerDuration,
    userId,
  ]);

  // Keyboard shortcuts: 1-4 for MCQ/TF, Enter/Space to continue after answered
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (isEssay && !answered && !gradingEssay && (e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          submitEssay(false);
        } else if (isShortAnswer && !answered && e.key === "Enter") {
          e.preventDefault();
          submitShortAnswer();
        }
        return;
      }
      if (!answered && currentQ && !isEssay && !isShortAnswer) {
        const num = Number(e.key);
        if (num >= 1 && num <= currentQ.options.length) {
          e.preventDefault();
          submitAnswer(num - 1);
        }
      } else if (answered && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [answered, currentQ, gradingEssay, handleNext, isEssay, isShortAnswer, submitAnswer, submitEssay, submitShortAnswer]);

  if (!currentQ) return null;

  const progressPct = Math.round(((currentIdx + (answered ? 1 : 0)) / questions.length) * 100);
  const rubricList =
    currentQ.rubric_points && currentQ.rubric_points.length > 0
      ? currentQ.rubric_points
      : ["Menjelaskan konsep utama dengan tepat."];

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Top HUD */}
      <div className="card-surface rounded-3xl p-3 sm:p-4 space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (isJourneyMode) {
                  setExitConfirmOpen(true);
                } else {
                  onExit();
                }
              }}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              title={t("Keluar arena", "Exit arena")}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate max-w-[180px] sm:max-w-xs">
                {quizTitle}
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                <span>
                  {t("Soal", "Question")} {currentIdx + 1} / {questions.length}
                </span>
                {isEssay && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300">
                    Essay
                  </span>
                )}
                {isShortAnswer && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-300">
                    {t("Isian Singkat", "Short Answer")}
                  </span>
                )}
                {currentQ.topic_title && (
                  <span className="hidden sm:inline text-xs font-medium px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                    {currentQ.topic_title}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            {timerDuration > 0 && (
              <div
                title={
                  isTimerPaused
                    ? t("Timer dijeda saat melihat pembahasan / penilaian", "Timer paused while viewing explanation / grading")
                    : isTotalTimerMode
                      ? t("Timer Menyeluruh (1 Kuis/Stage)", "Total Timer (Whole Quiz/Stage)")
                      : t("Timer per Soal", "Timer per Question")
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl font-bold text-xs sm:text-sm transition-all ${
                  isTimerPaused
                    ? "bg-amber-500/20 text-amber-600 dark:text-amber-300 ring-2 ring-amber-400/50 animate-pulse"
                    : timeLeft <= (isTotalTimerMode ? 10 : 5)
                      ? "bg-rose-500/20 text-rose-500 animate-pulse"
                      : isTotalTimerMode
                        ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                }`}
              >
                {isTimerPaused ? (
                  <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-bounce" />
                ) : (
                  <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-[spin_6s_linear_infinite]" />
                )}
                <span>
                  {timeLeft >= 60
                    ? `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, "0")}`
                    : `${timeLeft}s`}
                </span>
                {isTimerPaused && (
                  <span className="hidden sm:inline text-[10px] font-black uppercase tracking-wider opacity-90">
                    {t("Jeda", "Paused")}
                  </span>
                )}
              </div>
            )}

            <div className="inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs sm:text-sm">
              <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>{streak}x</span>
            </div>

            <div className="inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-bold text-xs sm:text-sm">
              <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>{score.toLocaleString(lang === "en" ? "en-US" : "id-ID")}</span>
            </div>

            <button
              type="button"
              onClick={() => setSfxOn((v) => !v)}
              className="p-1.5 sm:p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title={sfxOn ? t("Matikan SFX", "Mute SFX") : t("Aktifkan SFX", "Unmute SFX")}
            >
              {sfxOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-[#2B2944] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#6949FF] to-[#A48BFF] rounded-full transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Question Card: Auto 2-column if visual exists */}
      <div className="card-surface rounded-3xl p-4 sm:p-6">
        <div
          className={
            isVisual
              ? "grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-center"
              : "max-w-3xl mx-auto text-left sm:text-center py-2 sm:py-4"
          }
        >
          <div className={isVisual ? "max-h-[280px] sm:max-h-[340px] overflow-y-auto pr-1 sm:pr-2" : ""}>
            <div className="text-base sm:text-xl font-bold text-slate-900 dark:text-white leading-relaxed">
              <MathText text={currentQ.question} />
            </div>
          </div>
          {isVisual && <QuestionVisual question={currentQ} />}
        </div>
      </div>

      {/* Answer Area: Short Answer OR Essay OR Kahoot Color Cards */}
      {isShortAnswer ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t("Ketik Jawaban Singkatmu", "Type Your Short Answer")}
            </label>
            {!answered && (
              <span className="hidden sm:inline text-[11px] text-slate-400">
                {t("Tekan", "Press")} <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">Enter</kbd>{" "}
                {t("untuk kirim", "to submit")}
              </span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              autoFocus
              disabled={answered}
              value={shortInput}
              onChange={(e) => setShortInput(e.target.value)}
              placeholder={t("Contoh: Mitokondria, 42, H2O, ...", "e.g., Mitochondria, 42, H2O, ...")}
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-base font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-75"
            />
            {!answered && (
              <button
                type="button"
                disabled={!shortInput.trim()}
                onClick={submitShortAnswer}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold shadow-md transition disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{t("Kirim", "Submit")}</span>
              </button>
            )}
          </div>
        </div>
      ) : isEssay ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t("Jawaban Essay (Bebas gunakan bahasamu sendiri)", "Essay Answer (Write in your own words)")}
            </label>
            {!answered && (
              <span className="hidden sm:inline text-[11px] text-slate-400">
                {t("Tekan", "Press")} <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">⌘/Ctrl + Enter</kbd>{" "}
                {t("untuk kirim", "to submit")}
              </span>
            )}
          </div>

          <textarea
            rows={5}
            disabled={answered || gradingEssay}
            value={essayInput}
            onChange={(e) => setEssayInput(e.target.value)}
            placeholder={t(
              "Tuliskan penjelasan, langkah penyelesaian, atau argumenmu di sini...",
              "Write your explanation, solution steps, or argument here..."
            )}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-75"
          />

          {!answered && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={gradingEssay}
                onClick={() => submitEssay(true)}
                className="text-xs font-semibold text-slate-500 hover:text-indigo-500 dark:text-slate-400 dark:hover:text-indigo-300 cursor-pointer"
              >
                {t("Nilai Mandiri (Rubrik) tanpa AI", "Self-Grade (Rubric) without AI")}
              </button>

              <button
                type="button"
                disabled={gradingEssay || !essayInput.trim()}
                onClick={() => submitEssay(false)}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold shadow-md transition disabled:opacity-50 cursor-pointer"
              >
                {gradingEssay ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t("Menilai secara semantik...", "Grading semantically...")}</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>{t("Kirim & Nilai dengan AI", "Submit & Grade with AI")}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {currentQ.options.map((opt, idx) => {
            const isTF = currentQ.question_type === "true_false";
            const style = isTF
              ? TRUE_FALSE_STYLES[idx % TRUE_FALSE_STYLES.length]
              : OPTION_STYLES[idx % OPTION_STYLES.length];
            const isCorrect = idx === currentQ.correct_index;
            const isChosen = idx === selectedIdx;

            let cardClass = style.base;
            if (answered) {
              if (isCorrect) {
                cardClass =
                  "bg-emerald-500 border-emerald-700 text-white ring-4 ring-emerald-400/40 scale-[1.01]";
              } else if (isChosen && !isCorrect) {
                cardClass =
                  "bg-rose-600 border-rose-800 text-white ring-4 ring-rose-400/40";
              } else {
                cardClass = style.dim;
              }
            }

            const badgeLabel = style.letter;

            return (
              <button
                key={idx}
                type="button"
                data-no-sfx
                disabled={answered}
                onClick={() => submitAnswer(idx)}
                className={`group relative rounded-2xl border-b-4 border-x border-t p-4 sm:p-5 text-left transition-all duration-200 flex items-center gap-3.5 shadow-md ${cardClass} ${
                  answered ? "cursor-default" : "cursor-pointer active:translate-y-0.5"
                }`}
              >
                <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center font-black text-sm shrink-0">
                  {badgeLabel}
                </div>
                <div className="flex-1 font-bold text-sm sm:text-base leading-snug">
                  <MathText text={opt} inline />
                </div>
                <span className="hidden sm:inline text-[11px] font-bold px-2 py-0.5 rounded-full bg-black/20 shrink-0">
                  {idx + 1}
                </span>
                {answered && isCorrect && (
                  <CheckCircle2 className="w-6 h-6 text-white shrink-0" />
                )}
                {answered && isChosen && !isCorrect && (
                  <XCircle className="w-6 h-6 text-white shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Instant Feedback & Explanation */}
      {answered && (
        <div className="card-surface rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {(isEssay
                ? essayResult?.is_pass
                : isShortAnswer
                ? shortCorrect
                : selectedIdx === currentQ.correct_index) ? (
                <>
                  <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                  <span className="font-extrabold text-emerald-600 dark:text-emerald-400 text-lg">
                    {isEssay
                      ? `${t("Lulus", "Passed")} (${essayResult?.score_pct ?? 0}%) · +${lastPoints.toLocaleString(lang === "en" ? "en-US" : "id-ID")} ${t("poin", "pts")}`
                      : `${t("Benar!", "Correct!")} +${lastPoints.toLocaleString(lang === "en" ? "en-US" : "id-ID")} ${t("poin", "pts")}`}
                  </span>
                </>
              ) : (
                <>
                  <XCircle className="w-6 h-6 text-rose-500" />
                  <span className="font-extrabold text-rose-600 dark:text-rose-400 text-lg">
                    {isEssay
                      ? `${t("Skor", "Score")} ${essayResult?.score_pct ?? 0}% (${t("Perlu ≥ 70%", "Needs ≥ 70%")}) · +${lastPoints.toLocaleString(lang === "en" ? "en-US" : "id-ID")} ${t("poin", "pts")}`
                      : isShortAnswer
                      ? shortInput.trim()
                        ? t("Belum Cocok", "Not Matched")
                        : t("Waktu Habis!", "Time's Up!")
                      : selectedIdx === null
                      ? t("Waktu Habis!", "Time's Up!")
                      : t("Kurang Tepat", "Incorrect")}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {isShortAnswer && !shortCorrect && shortInput.trim() && (
                <button
                  type="button"
                  disabled={checkingShortAI}
                  onClick={handleCheckShortWithAI}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-500/50 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {checkingShortAI ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{checkingShortAI ? t("Mengecek...", "Checking...") : t("Cek dengan AI", "Check with AI")}</span>
                </button>
              )}
              {isEssay && (
                <button
                  type="button"
                  onClick={() => setManualMode((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{manualMode ? t("Selesai Koreksi", "Done Grading") : t("Koreksi Manual", "Manual Grade")}</span>
                </button>
              )}

              {/* <button
                type="button"
                onClick={handleNext}
                className="btn-pill-primary inline-flex items-center gap-2 px-6 py-2.5 font-extrabold cursor-pointer"
              >
                <span>
                  {currentIdx + 1 >= questions.length ? "Lihat Hasil" : "Soal Berikutnya"}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button> */}
            </div>
          </div>

          {/* Short Answer Key & Note */}
          {isShortAnswer && (
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-800 dark:text-emerald-200">
                <strong>{t("Kunci Jawaban: ", "Answer Key: ")}</strong>
                <span className="font-bold">
                  {currentQ.model_answer || currentQ.accepted_answers?.[0] || "-"}
                </span>
                {currentQ.accepted_answers && currentQ.accepted_answers.length > 1 && (
                  <div className="text-xs opacity-85 mt-1">
                    {t("Variasi diterima:", "Accepted variations:")}{" "}
                    {currentQ.accepted_answers.join(" · ")}
                  </div>
                )}
              </div>
              {shortNote && (
                <div className="text-xs text-indigo-600 dark:text-indigo-300 font-medium">
                  ℹ️ {shortNote}
                </div>
              )}
            </div>
          )}

          {/* Essay Feedback, Rubric Checklist, and Model Answer */}
          {isEssay && essayResult && (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
              {essayError && (
                <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                  ⚠️ {essayError}
                </p>
              )}

              <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/30 p-3 text-indigo-800 dark:text-indigo-200">
                <strong>Feedback ({essayResult.graded_by === "ai" ? "AI" : "Manual"}): </strong>
                {essayResult.feedback}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {t("Poin Kunci Rubrik", "Key Rubric Points")}{" "}
                  {manualMode && (
                    <span className="text-indigo-500 font-normal">
                      {t("(klik untuk centang / hapus centang)", "(click to check / uncheck)")}
                    </span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {rubricList.map((pt, i) => {
                    const checked = Boolean(manualChecks[i]);
                    return (
                      <button
                        key={i}
                        type="button"
                        disabled={!manualMode}
                        onClick={() => toggleManualRubric(i)}
                        className={`w-full flex items-start gap-2 text-left text-xs p-2 rounded-lg transition ${
                          manualMode
                            ? "hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                            : "cursor-default"
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <span
                          className={
                            checked
                              ? "text-emerald-700 dark:text-emerald-300 font-medium"
                              : "text-slate-600 dark:text-slate-400"
                          }
                        >
                          {pt}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {currentQ.model_answer && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-emerald-800 dark:text-emerald-200">
                  <div className="text-xs font-bold uppercase tracking-wider mb-1">
                    {t("Jawaban Ideal (Referensi)", "Model Answer (Reference)")}
                  </div>
                  <MathText text={currentQ.model_answer} />
                </div>
              )}
            </div>
          )}

          {playConfig.instant_explanation && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2 text-sm text-slate-700 dark:text-slate-300">
              <div>
                <span className="font-bold text-slate-900 dark:text-white">
                  {t("Pembahasan: ", "Explanation: ")}
                </span>
                <MathText text={currentQ.explanation} />
                <ExplanationImages images={currentQ.explanation_images} />
              </div>
              {currentQ.source_excerpt && (
                <div className="rounded-xl bg-slate-100 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2">
                  <Quote className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {t("Kutipan Materi: ", "Source Excerpt: ")}
                    </span>
                    <MathText text={currentQ.source_excerpt} inline />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="hidden sm:block text-[11px] text-slate-400 text-right">
            Tip: {t("Tekan", "Press")} <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">Enter</kbd>{" "}
            {t("atau", "or")}{" "}
            <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">Space</kbd>{" "}
            {t("untuk lanjut", "to continue")}
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Next Button after answering */}
      {answered && (
        <div className="lg:px-32 fixed bottom-0 inset-x-0 z-30 border-t border-[#ECECF6] dark:border-[#2B2944] bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md p-3 md:pb-4">
          <button
            type="button"
            onClick={handleNext}
            className="btn-pill-primary w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 font-extrabold cursor-pointer"
          >
            <span>
              {currentIdx + 1 >= questions.length
                ? t("Lihat Hasil", "View Results")
                : t("Soal Berikutnya", "Next Question")}
            </span>
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      )}
      {/* Journey Stage Exit Confirmation Modal */}
      {exitConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setExitConfirmOpen(false)}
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
                {t("Tinggalkan Stage?", "Leave Stage?")}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  "Yakin ingin keluar dan kembali ke Peta Journey yang sedang dikerjakan?",
                  "Are you sure you want to exit and return to the Journey Map?"
                )}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setExitConfirmOpen(false)}
                className="btn-pill-soft h-10 text-xs font-extrabold cursor-pointer"
              >
                {t("Tidak", "Stay")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitConfirmOpen(false);
                  onExit();
                }}
                className="btn-pill-amber h-10 text-xs font-extrabold cursor-pointer"
              >
                {t("Ya, Tinggalkan", "Yes, Leave")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
