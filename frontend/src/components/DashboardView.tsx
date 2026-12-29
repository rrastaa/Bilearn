"use client";

import { useEffect, useState } from "react";
import { QuizCoverIcon } from "./QuizCoverIcon";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  FileSpreadsheet,
  Flame,
  Layers,
  PenLine,
  Play,
  Plus,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
} from "lucide-react";
import type { SavedPlaySession } from "@/lib/playSession";
import { useI18n } from "@/lib/i18n";
import { getQuizCover } from "@/lib/quizCover";
import type {
  AppSettings,
  DashboardStats,
  JourneySummary,
  QuestionTypeItem,
} from "@/lib/types";

interface DashboardViewProps {
  settings: AppSettings;
  stats: DashboardStats | null;
  journeys: JourneySummary[];
  savedSessions: Record<string, SavedPlaySession>;
  onCreateNew: (presetTypes?: QuestionTypeItem[]) => void;
  onPlayQuiz: (quizId: string) => void;
  onResumeQuiz: (quizId: string) => void;
  onOpenStudySheet: (quizId: string) => void;
  onOpenJourney: (journeyId: string) => void;
  onOpenLibrary: (tab?: "quizzes" | "journeys") => void;
}

function getGreeting(isEn: boolean): { salutation: string; subtitle: string } {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 11) {
    return {
      salutation: isEn ? "Good morning" : "Selamat pagi",
      subtitle: isEn
        ? "Warm up your mind with a quick practice before starting your day."
        : "Yuk panaskan pikiranmu dengan latihan ringan sebelum beraktivitas.",
    };
  }
  if (hour >= 11 && hour < 15) {
    return {
      salutation: isEn ? "Good afternoon" : "Selamat siang",
      subtitle: isEn
        ? "Take a short break and review 1–2 topics so the material sticks."
        : "Istirahat sejenak sambil mengulas 1–2 topik biar materi makin nempel.",
    };
  }
  if (hour >= 15 && hour < 19) {
    return {
      salutation: isEn ? "Good evening" : "Selamat sore",
      subtitle: isEn
        ? "A great time to casually review what you learned today."
        : "Waktu yang pas buat evaluasi materi hari ini secara santai.",
    };
  }
  return {
    salutation: isEn ? "Good night" : "Selamat malam",
    subtitle: isEn
      ? "Ready for a relaxing 5-minute practice before wrapping up the day?"
      : "Siap latihan santai 5 menit sebelum tutup hari?",
  };
}

function getAccuracyTone(acc: number, isEn: boolean): string {
  if (acc >= 85) return isEn ? "Awesome!" : "Luar biasa!";
  if (acc >= 70) return isEn ? "Pretty good" : "Sudah bagus";
  if (acc > 0) return isEn ? "Keep improving" : "Terus tingkatkan";
  return isEn ? "No data yet" : "Belum ada data";
}

export function DashboardView({
  settings,
  stats,
  journeys,
  savedSessions,
  onCreateNew,
  onPlayQuiz,
  onResumeQuiz,
  onOpenStudySheet,
  onOpenJourney,
  onOpenLibrary,
}: DashboardViewProps) {
  const { lang, t } = useI18n();
  const isEn = lang === "en";
  const [greeting, setGreeting] = useState(() => getGreeting(isEn));

  useEffect(() => {
    setGreeting(getGreeting(isEn));
  }, [isEn]);

  const { salutation, subtitle } = greeting;
  const displayName = (settings.display_name || "").trim();
  const dailyGoal = Math.max(1, settings.daily_goal_questions || 10);

  const todayDone = stats?.today_questions_answered ?? 0;
  const goalPct = Math.min(100, Math.round((todayDone / dailyGoal) * 100));
  const goalReached = todayDone >= dailyGoal;
  const streak = stats?.daily_streak ?? 0;

  // Most recently updated in-progress session
  const pendingSessions = Object.values(savedSessions).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
  const latestPending = pendingSessions[0] || null;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Warm Human Greeting Hero (Quizzo Royal Violet) */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#6949FF] via-[#7A5BFF] to-[#9B72FF] p-5 sm:p-8 text-white shadow-xl shadow-[#6949FF]/25">
        <div className="pointer-events-none absolute -right-10 -top-10 w-44 h-44 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute right-12 -bottom-14 w-32 h-32 rounded-full bg-white/10" />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-xs font-bold">
              <Flame className="w-3.5 h-3.5 text-amber-300" />
              <span>
                {streak > 0
                  ? t(
                      `Streak belajar ${streak} hari berturut-turut!`,
                      `${streak}-day learning streak!`
                    )
                  : t("Mulai streak belajarmu hari ini", "Start your learning streak today")}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              {salutation}
              {displayName ? `, ${displayName}` : ""}!
            </h1>
            <p className="text-white/90 text-sm sm:text-base max-w-xl">{subtitle}</p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
            {latestPending && (
              <button
                type="button"
                onClick={() => onResumeQuiz(latestPending.quizId)}
                className="btn-pill-amber inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-extrabold cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{t("Lanjutkan Sesi", "Resume Session")}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onCreateNew()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-white hover:bg-[#F3F0FF] text-[#6949FF] text-sm font-extrabold shadow-[0_4px_0_rgba(40,20,120,0.28)] active:translate-y-0.5 transition cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.75]" />
              <span>{t("Buat Kuis Baru", "Create New Quiz")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Resume In-Progress Session Card (if any) */}
      {latestPending && (
        <div className="rounded-2xl border-2 border-amber-500/40 bg-amber-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              {t("Sedang Berjalan · Belum Selesai", "In Progress · Unfinished")}
            </div>
            <h2 className="font-bold text-slate-900 dark:text-white text-base">
              {latestPending.quizTitle}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <span>
                {t(
                  `Soal ${latestPending.currentIdx + 1} dari ${latestPending.questions.length}`,
                  `Question ${latestPending.currentIdx + 1} of ${latestPending.questions.length}`
                )}
              </span>
              <span>•</span>
              <span>
                {t("Skor sementara:", "Current score:")}{" "}
                {latestPending.score.toLocaleString(isEn ? "en-US" : "id-ID")}
              </span>
            </div>
            <div className="w-full max-w-md h-2 rounded-full bg-amber-950/15 dark:bg-amber-950/50 overflow-hidden mt-1">
              <div
                className="h-full bg-amber-500 rounded-full transition-all"
                style={{
                  width: `${Math.round(
                    (latestPending.currentIdx / Math.max(1, latestPending.questions.length)) * 100
                  )}%`,
                }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onResumeQuiz(latestPending.quizId)}
            className="btn-pill-amber w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-extrabold cursor-pointer shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{t("Lanjutkan Main", "Resume")}</span>
          </button>
        </div>
      )}

      {/* Active Journeys Section */}
      {journeys.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-[#6949FF] dark:text-[#9D85FF]" />
              <span>{t("Journey Aktifmu", "Your Active Journeys")}</span>
            </h2>
            <button
              type="button"
              onClick={() => onOpenLibrary("journeys")}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#6949FF] dark:text-[#9D85FF] hover:underline cursor-pointer"
            >
              <span>{t("Lihat semua", "See all")}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div
            className={`grid grid-cols-1 ${journeys.length < 2 ? "sm:grid-cols-1" : "sm:grid-cols-2"
              } gap-3.5`}
          >
            {journeys.slice(0, 2).map((j) => {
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
                  className="card-surface rounded-3xl p-4 flex items-center justify-between gap-3 hover:border-[#6949FF]/60 transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${cover.gradient} flex items-center justify-center shrink-0 shadow-sm`}
                    >
                      <QuizCoverIcon emoji={cover.emoji} variant="banner" className="w-6 h-6" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                        {j.title}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        <span>
                          Stage {j.completed_stages}/{j.total_stages}
                        </span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-500">
                          <Star className="w-3 h-3 fill-amber-400" />
                          {j.total_stars}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[#2B2944] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#6949FF]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  <span className="btn-pill-soft px-3 py-1.5 text-xs font-extrabold shrink-0">
                    {t("Lanjut →", "Continue →")}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Daily Goal + 4 Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Daily Goal Card */}
        <div className="lg:col-span-5 card-surface rounded-3xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#9D85FF]">
                {t("Target Harian", "Daily Goal")}
              </div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                {goalReached
                  ? t("Target hari ini tercapai! ", "Today's goal reached! ")
                  : t(
                      `${dailyGoal - todayDone} soal lagi menuju target`,
                      `${dailyGoal - todayDone} more questions to goal`
                    )}
              </h3>
            </div>
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${goalReached
                  ? "bg-emerald-500/15 text-emerald-500"
                  : "bg-[#6949FF]/15 text-[#6949FF] dark:text-[#9D85FF]"
                }`}
            >
              {goalReached ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <Target className="w-5 h-5" />
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
              <span>
                {t(`${todayDone} soal dijawab hari ini`, `${todayDone} answered today`)}
              </span>
              <span>
                {t("Target:", "Goal:")} {dailyGoal}
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-[#2B2944] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${goalReached
                    ? "bg-gradient-to-r from-emerald-500 to-teal-400"
                    : "bg-gradient-to-r from-[#6949FF] to-[#A48BFF]"
                  }`}
                style={{ width: `${goalPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* 4 Mini Stats */}
        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="card-surface rounded-3xl p-4 flex flex-col justify-between">
            <div className="w-9 h-9 rounded-2xl bg-[#6949FF]/15 text-[#6949FF] dark:text-[#9D85FF] flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div className="mt-3">
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {stats?.total_quizzes ?? 0}
              </div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t("Total Kuis", "Total Quizzes")}
              </div>
            </div>
          </div>

          <div className="card-surface rounded-3xl p-4 flex flex-col justify-between">
            <div className="w-9 h-9 rounded-2xl bg-sky-500/15 text-sky-500 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="mt-3">
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {stats?.total_questions_answered ?? 0}
              </div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t("Soal Terlatih", "Questions Practiced")}
              </div>
            </div>
          </div>

          <div className="card-surface rounded-3xl p-4 flex flex-col justify-between">
            <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div className="mt-3">
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {stats?.average_accuracy ?? 0}%
              </div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {getAccuracyTone(stats?.average_accuracy ?? 0, isEn)}
              </div>
            </div>
          </div>

          <div className="card-surface rounded-3xl p-4 flex flex-col justify-between">
            <div className="w-9 h-9 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <Trophy className="w-4 h-4" />
            </div>
            <div className="mt-3">
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {(stats?.highest_score ?? 0).toLocaleString(isEn ? "en-US" : "id-ID")}
              </div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t("Skor Terbaik", "Best Score")}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2-Column Quick Access: Recent Quizzes & Weak Spots */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Quizzes */}
        <div className="card-surface rounded-3xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-slate-900 dark:text-white">
              {t("Kuis Terbaru", "Recent Quizzes")}
            </h2>
            <button
              type="button"
              onClick={() => onOpenLibrary("quizzes")}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#6949FF] dark:text-[#9D85FF] hover:underline cursor-pointer"
            >
              <span>{t("Lihat semua", "See all")}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stats && stats.recent_quizzes.length > 0 ? (
            <div className="space-y-2.5">
              {stats.recent_quizzes.map((q) => {
                const cover = getQuizCover(q.id, q.title);
                return (
                  <div
                    key={q.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenStudySheet(q.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpenStudySheet(q.id);
                      }
                    }}
                    className="rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] hover:border-[#6949FF]/60 p-3 flex items-center justify-between gap-3 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${cover.gradient} flex items-center justify-center shadow-sm shrink-0`}
                      >
                        <QuizCoverIcon emoji={cover.emoji} variant="banner" className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {q.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {q.question_count} {t("soal", "questions")} · Best {q.best_accuracy}% ·{" "}
                          {q.play_count}x {t("main", "plays")}
                        </div>
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenStudySheet(q.id)}
                        className="p-2 rounded-full border border-[#ECECF6] dark:border-[#2B2944] hover:bg-[#6949FF]/10 hover:text-[#6949FF] cursor-pointer"
                        title="Study Sheet"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPlayQuiz(q.id)}
                        className="btn-pill-primary inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-extrabold cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>{t("Main", "Play")}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-[#2B2944] p-6 text-center space-y-2.5">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t(
                  "Belum ada kuis yang dibuat. Yuk mulai dari catatan atau file pertamamu!",
                  "No quizzes yet. Start from your first note or file!"
                )}
              </p>
              <button
                type="button"
                onClick={() => onCreateNew()}
                className="btn-pill-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs font-extrabold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t("Buat Kuis Pertama", "Create First Quiz")}</span>
              </button>
            </div>
          )}
        </div>

        {/* Weak Spots / Perlu Diperkuat */}
        <div className="card-surface rounded-3xl p-5 space-y-3.5">
          <div>
            <h2 className="font-extrabold text-slate-900 dark:text-white">
              {t("Perlu Diperkuat", "Needs Practice")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t(
                "Kuis dengan akurasi terbaik masih di bawah 75%",
                "Quizzes with best accuracy still below 75%"
              )}
            </p>
          </div>

          {stats && stats.weak_quizzes.length > 0 ? (
            <div className="space-y-2.5">
              {stats.weak_quizzes.map((q) => (
                <div
                  key={q.id}
                  className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {q.title}
                    </div>
                    <div className="text-xs text-rose-600 dark:text-rose-400 font-semibold mt-0.5">
                      {t(
                        `Akurasi terbaik ${q.best_accuracy}% — yuk taklukkan lagi!`,
                        `Best accuracy ${q.best_accuracy}% — let's conquer it again!`
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPlayQuiz(q.id)}
                    className="shrink-0 inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold shadow-[0_3px_0_#9f1239] active:translate-y-0.5 transition cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>{t("Ulangi", "Retry")}</span>
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-6 text-center space-y-1.5">
              <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {stats && stats.total_attempts > 0
                  ? t(
                      "Keren! Semua kuis yang kamu mainkan sudah ≥ 75%",
                      "Awesome! All quizzes you played are ≥ 75%"
                    )
                  : t("Belum ada kuis yang perlu diulang", "No quizzes need a retry yet")}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  "Kuis dengan akurasi rendah akan otomatis muncul di sini biar mudah kamu fokuskan.",
                  "Quizzes with lower accuracy will automatically appear here so you can focus on them."
                )}
              </p>
            </div>
          )}
        </div>
      </div>



    </div>
  );
}
