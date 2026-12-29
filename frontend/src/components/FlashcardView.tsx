"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Layers,
  Lightbulb,
  Plus,
  Quote,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
} from "lucide-react";
import { MathText } from "./MathText";
import { QuizCoverIcon } from "./QuizCoverIcon";
import { hasQuestionVisual, QuestionVisual } from "./QuestionVisual";
import { getQuiz } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { getQuizCover } from "@/lib/quizCover";
import type { QuizQuestion, QuizSet, QuizSetSummary } from "@/lib/types";

interface FlashcardViewProps {
  quizzes: QuizSetSummary[];
  loading: boolean;
  onCreateNew: () => void;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const CARD_FRONT_THEMES = [
  "from-[#6949FF] via-[#7A5BFF] to-[#9472FF] shadow-[#6949FF]/30",
  "from-[#2563EB] via-[#3B82F6] to-[#0EA5E9] shadow-blue-500/30",
  "from-[#EA580C] via-[#F97316] to-[#F59E0B] shadow-orange-500/30",
  "from-[#059669] via-[#10B981] to-[#14B8A6] shadow-emerald-500/30",
  "from-[#E11D48] via-[#EC4899] to-[#F43F5E] shadow-rose-500/30",
  "from-[#4F46E5] via-[#6366F1] to-[#8B5CF6] shadow-indigo-500/30",
];

const EDITORIAL_ACCENTS = [
  { text: "text-[#FF7A2F]", bar: "bg-[#FF7A2F] text-slate-950" },
  { text: "text-[#2563EB] dark:text-[#60A5FA]", bar: "bg-[#2563EB] text-white" },
  { text: "text-[#EF4444] dark:text-[#F87171]", bar: "bg-[#EF4444] text-white" },
  { text: "text-[#059669] dark:text-[#34D399]", bar: "bg-[#10B981] text-slate-950" },
  { text: "text-[#7C3AED] dark:text-[#A78BFA]", bar: "bg-[#7C3AED] text-white" },
];

function getPrimaryAnswer(q: QuizQuestion): string {
  if (q.question_type === "essay" || q.question_type === "short_answer") {
    return q.model_answer || q.accepted_answers?.[0] || q.explanation;
  }
  return q.options[q.correct_index] || "-";
}

export function FlashcardView({
  quizzes,
  loading,
  onCreateNew,
}: FlashcardViewProps) {
  const { t } = useI18n();
  const [selectedQuiz, setSelectedQuiz] = useState<QuizSet | null>(null);
  const [loadingDeck, setLoadingDeck] = useState(false);

  // Study queue state (Anki/Quizlet-style repeat loop)
  const [queue, setQueue] = useState<QuizQuestion[]>([]);
  const [queueIdx, setQueueIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knownIds, setKnownIds] = useState<Set<string>>(new Set());
  const [reviewLater, setReviewLater] = useState<QuizQuestion[]>([]);
  const [round, setRound] = useState(1);
  const [finished, setFinished] = useState(false);

  // Swipe / slide transition state
  const [dragX, setDragX] = useState(0);
  const [isDraggingCard, setIsDraggingCard] = useState(false);
  const [exitDir, setExitDir] = useState<"left" | "right" | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);

  const startDeck = useCallback((quiz: QuizSet, shouldShuffle = false) => {
    const cards = shouldShuffle ? shuffleArray(quiz.questions) : [...quiz.questions];
    setSelectedQuiz(quiz);
    setQueue(cards);
    setQueueIdx(0);
    setFlipped(false);
    setKnownIds(new Set());
    setReviewLater([]);
    setRound(1);
    setFinished(false);
  }, []);

  const handleSelectQuiz = async (quizId: string) => {
    setLoadingDeck(true);
    try {
      const full = await getQuiz(quizId);
      startDeck(full, false);
    } finally {
      setLoadingDeck(false);
    }
  };

  const currentCard = queue[queueIdx];
  const totalUnique = selectedQuiz?.questions.length ?? 0;

  const advanceCard = useCallback(
    (markedKnown: boolean) => {
      if (!currentCard || exitDir) return;

      setExitDir(markedKnown ? "right" : "left");

      setTimeout(() => {
        const nextKnown = new Set(knownIds);
        const nextReview = [...reviewLater];

        if (markedKnown) {
          nextKnown.add(currentCard.id);
        } else {
          if (!nextReview.some((c) => c.id === currentCard.id)) {
            nextReview.push(currentCard);
          }
        }

        setKnownIds(nextKnown);

        if (queueIdx + 1 < queue.length) {
          setReviewLater(nextReview);
          setQueueIdx((i) => i + 1);
          setFlipped(false);
        } else if (nextReview.length > 0) {
          setQueue(nextReview);
          setQueueIdx(0);
          setReviewLater([]);
          setRound((r) => r + 1);
          setFlipped(false);
        } else {
          setReviewLater([]);
          setFinished(true);
        }
        setDragX(0);
        setExitDir(null);
      }, 220);
    },
    [currentCard, exitDir, knownIds, queue.length, queueIdx, reviewLater]
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!flipped || exitDir) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
    didSwipeRef.current = false;
    setIsDraggingCard(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || !flipped || exitDir) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
      didSwipeRef.current = true;
      setDragX(dx);
    }
  };

  const handleTouchEnd = () => {
    if (!touchStartRef.current) return;
    touchStartRef.current = null;
    setIsDraggingCard(false);
    if (dragX > 85) {
      advanceCard(true);
    } else if (dragX < -85) {
      advanceCard(false);
    } else {
      setDragX(0);
    }
  };

  // Keyboard shortcuts: Space to flip, Left Arrow = Masih Lupa, Right Arrow = Sudah Hafal
  useEffect(() => {
    if (!selectedQuiz || finished) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && e.key === "ArrowLeft") {
        e.preventDefault();
        advanceCard(false);
      } else if (flipped && e.key === "ArrowRight") {
        e.preventDefault();
        advanceCard(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [advanceCard, finished, flipped, selectedQuiz]);

  // --- Deck Picker View ---
  if (!selectedQuiz) {
    return (
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
             
              <span>{t("Flashcard Hafalan", "Study Flashcards")}</span>
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t(
                "Pilih kuis dari Library untuk langsung berubah menjadi deck kartu balik santai — tanpa biaya AI tambahan.",
                "Pick any quiz from your Library to turn it into a flip-card deck — no extra AI tokens needed."
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateNew}
            className="w-full md:w-fit justify-center btn-pill-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-extrabold cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.75]" />
            <span>{t("Buat Kuis Baru", "Create New Quiz")}</span>
          </button>
        </div>

        {loading || loadingDeck ? (
          <div className="text-center py-12 text-sm text-slate-500 dark:text-slate-400">
            {loadingDeck
              ? t("Menyiapkan kartu flashcard...", "Preparing flashcards...")
              : t("Memuat daftar deck...", "Loading decks...")}
          </div>
        ) : quizzes.length === 0 ? (
          <div className="card-surface rounded-3xl border-dashed p-12 text-center space-y-3">
            <Sparkles className="w-10 h-10 mx-auto text-[#6949FF]" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t(
                "Belum ada kuis untuk dijadikan Flashcard. Buat satu kuis dulu dari catatan atau PDF-mu!",
                "No quizzes yet to turn into Flashcards. Create one from your notes or PDF first!"
              )}
            </p>
            <button
              type="button"
              onClick={onCreateNew}
              className="btn-pill-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-extrabold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t("Buat Kuis Pertama", "Create First Quiz")}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {quizzes.map((quiz) => {
              const cover = getQuizCover(quiz.id, quiz.title);
              return (
                <button
                  key={quiz.id}
                  type="button"
                  onClick={() => handleSelectQuiz(quiz.id)}
                  className="group text-left card-surface rounded-3xl overflow-hidden hover:border-[#6949FF]/60 hover:-translate-y-0.5 transition cursor-pointer flex flex-col"
                >
                  <div
                    className={`relative h-24 bg-gradient-to-br ${cover.gradient} p-4 flex items-center justify-between overflow-hidden`}
                  >
                    <div className="pointer-events-none absolute -right-5 -top-5 w-20 h-20 rounded-full bg-white/15" />
                    <div className="relative w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center group-hover:scale-105 transition">
                      <QuizCoverIcon emoji={cover.emoji} variant="banner" className="w-6 h-6" />
                    </div>
                    <span className="relative text-xs font-extrabold px-3 py-1 rounded-full bg-black/25 text-white backdrop-blur-sm">
                      {quiz.question_count} {t("Kartu", "Cards")}
                    </span>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                    <div className="font-extrabold text-sm text-slate-900 dark:text-white line-clamp-2">
                      {quiz.title}
                    </div>
                    <div className="text-xs font-bold text-[#6949FF] dark:text-[#9D85FF]">
                      {t("Mulai Hafalan →", "Start Studying →")}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // --- Celebration Screen ---
  if (finished) {
    return (
      <div className="max-w-xl mx-auto">
        <div className="card-surface rounded-3xl p-8 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
            <Trophy className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-2xl font-black text-slate-900 dark:text-white">
              <span className="inline-flex items-center justify-center gap-2">
                <span>{t("Semua Kartu Sudah Hafal!", "All Cards Mastered!")}</span>
                <QuizCoverIcon iconKey="party" variant="surface" className="w-6 h-6" />
              </span>
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t(
                `Kamu menuntaskan ${totalUnique} kartu dari ${selectedQuiz.title} dalam ${round} putaran.`,
                `You completed ${totalUnique} cards from ${selectedQuiz.title} in ${round} round(s).`
              )}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => startDeck(selectedQuiz, true)}
              className="btn-pill-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-extrabold cursor-pointer"
            >
              <Shuffle className="w-4 h-4" />
              <span>{t("Ulangi (Acak Kartu)", "Repeat (Shuffle)")}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedQuiz(null)}
              className="btn-pill-soft w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t("Pilih Deck Lain", "Choose Another Deck")}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- Active Flashcard Study View ---
  const masteryPct =
    totalUnique > 0 ? Math.round((knownIds.size / totalUnique) * 100) : 0;
  const frontTheme =
    CARD_FRONT_THEMES[(queueIdx + (round - 1)) % CARD_FRONT_THEMES.length];

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setSelectedQuiz(null)}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-[#6949FF] transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t("Semua Deck", "All Decks")}</span>
        </button>

        <div className="flex items-center gap-2">
          <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-[#6949FF]/15 text-[#6949FF] dark:text-[#B9ABFF]">
            {t(`Putaran ${round} · Kartu ${queueIdx + 1}/${queue.length}`, `Round ${round} · Card ${queueIdx + 1}/${queue.length}`)}
          </span>
          <button
            type="button"
            onClick={() => startDeck(selectedQuiz, true)}
            className="p-2 rounded-full border border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-300 hover:bg-[#6949FF]/10 hover:text-[#6949FF] transition cursor-pointer"
            title={t("Acak ulang kartu", "Shuffle cards")}
          >
            <Shuffle className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mastery Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
          <span className="truncate max-w-[70%]">{selectedQuiz.title}</span>
          <span>
            {t("Hafal", "Mastered")} {knownIds.size}/{totalUnique} ({masteryPct}%)
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-[#2B2944] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#6949FF] to-emerald-400 transition-all duration-300"
            style={{ width: `${masteryPct}%` }}
          />
        </div>
      </div>

      {/* Real 3D Flip Card with Fanned Deck Stack & Swipe/Slide Transition */}
      {currentCard && (() => {
        const remainingAfter = Math.max(0, queue.length - queueIdx - 1);
        const stackCount = Math.min(4, remainingAfter);
        const stackTransforms = [
          { rot: -3, tx: -9, ty: 5, scale: 0.98 },
          { rot: 3.2, tx: 10, ty: 8, scale: 0.96 },
          { rot: -5, tx: -14, ty: 11, scale: 0.94 },
          { rot: 4.8, tx: 14, ty: 13, scale: 0.92 },
        ];

        return (
        <div
          className="flashcard-scene select-none relative px-2 sm:px-4 pb-3"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          {/* Fanned / Stacked Deck Cards behind the active card (always front-facing, 0 when only 1 remains!) */}
          {Array.from({ length: stackCount }, (_, idx) => stackCount - idx).map((layer) => {
            const tf = stackTransforms[layer - 1] || stackTransforms[0];
            const layerCard = queue[queueIdx + layer];
            const layerTheme = CARD_FRONT_THEMES[(queueIdx + layer) % CARD_FRONT_THEMES.length];
            const isNextUp = layer === 1 && Boolean(exitDir);
            return (
              <div
                key={`stack-${layer}`}
                aria-hidden="true"
                style={{
                  transform: isNextUp
                    ? "translate(0px, 0px) rotate(0deg) scale(1)"
                    : `translate(${tf.tx}px, ${tf.ty}px) rotate(${tf.rot}deg) scale(${tf.scale})`,
                  zIndex: 10 - layer,
                }}
                className={`pointer-events-none absolute inset-x-2 sm:inset-x-4 top-0 bottom-3 rounded-3xl overflow-hidden bg-gradient-to-br ${layerTheme} text-white shadow-lg transition-[transform,filter] duration-200 ease-out ${
                  isNextUp ? "blur-0" : layer === 1 ? "blur-[3px]" : "blur-[2px]"
                }`}
              >
                {layer === 1 && layerCard && (
                  <div className="h-full p-6 sm:p-8 flex flex-col justify-between gap-6 relative">
                    <div className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full bg-white/10" />
                    <div className="pointer-events-none absolute -left-8 -bottom-12 w-32 h-32 rounded-full bg-white/10" />

                    <div className="relative flex items-center justify-between text-xs">
                      <span className="font-extrabold px-3 py-1 rounded-full bg-white/20 text-white backdrop-blur-sm">
                        {t("Pertanyaan", "Question")}
                      </span>
                      {layerCard.topic_title && (
                        <span className="text-white/85 font-semibold truncate max-w-[180px]">
                          {layerCard.topic_title}
                        </span>
                      )}
                    </div>

                    <div className="relative flex-1 flex flex-col items-center justify-center text-center space-y-4 py-2">
                      <div className="text-lg sm:text-xl font-extrabold text-white leading-relaxed">
                        <MathText text={layerCard.question} />
                      </div>
                    </div>

                    <div className="relative text-center text-xs font-bold text-white/75">
                      {t("Ketuk kartu (atau tekan Space) untuk membalik", "Tap card (or press Space) to flip")}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <div
            key={`${round}-${currentCard.id}`}
            className="relative z-20"
            style={{
              transform:
                exitDir === "right"
                  ? "translateX(115%) rotate(10deg)"
                  : exitDir === "left"
                  ? "translateX(-115%) rotate(-10deg)"
                  : `translateX(${dragX}px) rotate(${dragX * 0.03}deg)`,
              opacity: exitDir ? 0 : 1,
              transition: isDraggingCard
                ? "none"
                : "transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease",
            }}
          >
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (didSwipeRef.current) {
                  didSwipeRef.current = false;
                  return;
                }
                setFlipped((f) => !f);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setFlipped((f) => !f);
                }
              }}
              className={`flashcard-inner grid grid-cols-1 grid-rows-1 cursor-pointer ${
                flipped ? "is-flipped" : ""
              }`}
            >
              {/* FRONT FACE (Question — Rotating 6 Quizzo Gradients) */}
              <div
                className={`flashcard-face col-start-1 row-start-1 relative overflow-hidden rounded-3xl bg-gradient-to-br ${frontTheme} text-white shadow-xl p-6 sm:p-8 min-h-[340px] flex flex-col justify-between gap-6`}
              >
                <div className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full bg-white/10" />
                <div className="pointer-events-none absolute -left-8 -bottom-12 w-32 h-32 rounded-full bg-white/10" />

                <div className="relative flex items-center justify-between text-xs">
                  <span className="font-extrabold px-3 py-1 rounded-full bg-white/20 text-white backdrop-blur-sm">
                    {t("Pertanyaan", "Question")}
                  </span>
                  {currentCard.topic_title && (
                    <span className="text-white/85 font-semibold truncate max-w-[180px]">
                      {currentCard.topic_title}
                    </span>
                  )}
                </div>

                <div className="relative flex-1 flex flex-col items-center justify-center text-center space-y-4 py-2">
                  <div className="text-lg sm:text-xl font-extrabold text-white leading-relaxed">
                    <MathText text={currentCard.question} />
                  </div>
                  {hasQuestionVisual(currentCard) && (
                    <div
                      className="w-full max-w-md"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <QuestionVisual question={currentCard} compact />
                    </div>
                  )}
                </div>

                <div className="relative text-center text-xs font-bold text-white/75">
                  {t("Ketuk kartu (atau tekan Space) untuk membalik", "Tap card (or press Space) to flip")}
                </div>
              </div>

              {/* BACK FACE (Swiss Editorial Deck Design with Multi-Stripe Color Footer) */}
              {(() => {
                const ed = EDITORIAL_ACCENTS[queueIdx % EDITORIAL_ACCENTS.length];
                const primaryAns = getPrimaryAnswer(currentCard);
                const plainLen = primaryAns.replace(/\$+/g, "").trim().length;
                const ansSizeClass =
                  plainLen <= 14
                    ? "text-4xl sm:text-5xl font-black tracking-tight leading-tight"
                    : plainLen <= 36
                    ? "text-2xl sm:text-3xl font-black tracking-tight leading-snug"
                    : plainLen <= 75
                    ? "text-xl sm:text-2xl font-black leading-snug"
                    : "text-lg sm:text-xl font-extrabold leading-snug";

                return (
                  <div className="flashcard-face flashcard-back col-start-1 row-start-1 rounded-3xl bg-[#FAF6EE] dark:bg-[#191828] text-[#1A1918] dark:text-[#F5F2EB] border border-[#E6DEC8] dark:border-[#2E2C47] min-h-[340px] flex flex-col justify-between relative overflow-hidden shadow-xl">
                    {/* Live Swipe Feedback Badges */}
                    {dragX > 35 && (
                      <div className="pointer-events-none absolute top-11 right-5 z-20 px-3 py-1 rounded-full bg-emerald-500 text-white text-xs font-black shadow-md">
                        {t("Sudah Hafal ✓", "Got It ✓")}
                      </div>
                    )}
                    {dragX < -35 && (
                      <div className="pointer-events-none absolute top-11 left-5 z-20 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black shadow-md">
                        {t("Masih Lupa ↻", "Still Learning ↻")}
                      </div>
                    )}

                    {/* Top Micro-Metadata Row */}
                    <div className="px-6 sm:px-7 pt-5 flex items-center justify-between gap-3 text-[10px] sm:text-[11px] font-bold tracking-[0.12em] uppercase text-[#1A1918]/65 dark:text-[#F5F2EB]/60">
                      <span className="truncate max-w-[65%]">
                        {currentCard.topic_title || t("JAWABAN", "ANSWER")}
                      </span>
                      <span className="shrink-0 font-mono">
                        {t("KARTU", "CARD")} {queueIdx + 1}/{queue.length}
                      </span>
                    </div>

                    {/* Editorial Bold Answer Headline + Explanation */}
                    <div className="flex-1 px-6 sm:px-7 py-4 flex flex-col justify-center text-left space-y-3.5">
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#1A1918]/50 dark:text-[#F5F2EB]/50">
                          {t("Kunci Jawaban", "Answer Key")}
                        </div>
                        <div className={`${ansSizeClass} ${ed.text} break-words`}>
                          <MathText text={primaryAns} />
                        </div>
                        {currentCard.accepted_answers && currentCard.accepted_answers.length > 1 && (
                          <div className="text-xs font-semibold text-[#1A1918]/65 dark:text-[#F5F2EB]/65 pt-0.5">
                            {t("Variasi:", "Variations:")} {currentCard.accepted_answers.join(" · ")}
                          </div>
                        )}
                      </div>

                      <div className="text-sm leading-relaxed font-medium text-[#1A1918]/85 dark:text-[#F5F2EB]/85">
                        <MathText text={currentCard.explanation} />
                      </div>

                      {currentCard.source_excerpt && (
                        <div className="text-xs italic text-[#1A1918]/60 dark:text-[#F5F2EB]/55 border-l-2 border-[#1A1918]/20 dark:border-[#F5F2EB]/20 pl-3">
                          {currentCard.source_excerpt}
                        </div>
                      )}
                    </div>

                    {/* Iconic Multi-Stripe Color Footer */}
                    <div className="mt-2 select-none">
                      <div
                        className={`px-6 sm:px-7 py-2.5 flex items-center justify-between text-[10px] sm:text-[11px] font-black tracking-[0.1em] uppercase ${ed.bar}`}
                      >
                        <span>
                          NO. {String(queueIdx + 1).padStart(2, "0")}, {t("SISA", "LEFT")} {remainingAfter}
                        </span>
                        <span>
                          {t("PUTARAN", "ROUND")} {round}
                        </span>
                      </div>
                      <div className="h-[5px] w-full bg-[#22C55E]" />
                      <div className="h-[5px] w-full bg-[#3B82F6]" />
                      <div className="h-[5px] w-full bg-[#6366F1]" />
                      <div className="h-[5px] w-full bg-[#A855F7]" />
                      <div className="h-[5px] w-full bg-[#F97316]" />
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
        );
      })()}

      {/* Evaluation Buttons */}
      {flipped ? (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => advanceCard(false)}
            className="btn-pill-amber h-12 inline-flex items-center justify-center gap-2 px-4 text-sm font-extrabold cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t("Masih Lupa", "Still Learning")}</span>
          </button>
          <button
            type="button"
            onClick={() => advanceCard(true)}
            className="h-12 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white shadow-[0_4px_0_#047857] active:translate-y-0.5 transition inline-flex items-center justify-center gap-2 px-4 text-sm font-extrabold cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{t("Sudah Hafal", "Got It")}</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setFlipped(true)}
          className="btn-pill-primary w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold cursor-pointer"
        >
          <span>{t("Balik Kartu & Lihat Jawaban", "Flip Card & Show Answer")}</span>
        </button>
      )}
    </div>
  );
}
