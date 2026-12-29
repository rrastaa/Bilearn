"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Flame,
  Inbox,
  Loader2,
  LogIn,
  Moon,
  Pencil,
  Plus,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  AvatarCharacter,
  DEFAULT_AVATAR,
  parseAvatarConfig,
  type AvatarConfig,
} from "./AvatarBuilder";
import { useI18n } from "@/lib/i18n";
import {
  acceptFriendRequest,
  addFriend,
  cloneFriendQuiz,
  getFriendProfile,
  importSharedQuiz,
  listFriends,
  listShareInbox,
  rejectFriendRequest,
  removeFriend,
  searchUsersForFriend,
} from "@/lib/api";
import type {
  AppSettings,
  AuthUser,
  DashboardStats,
  FriendItem,
  FriendProfileResponse,
  FriendRequestItem,
  JourneySummary,
  QuizSet,
  ShareInboxItem,
  UserSearchItem,
} from "@/lib/types";

interface AccountViewProps {
  user: AuthUser;
  settings: AppSettings;
  stats: DashboardStats | null;
  journeys: JourneySummary[];
  darkMode: boolean;
  onToggleTheme: (nextDark: boolean) => void;
  onOpenSettings: () => void;
  onOpenAvatarStudio: () => void;
  onOpenImportedQuiz: (quiz: QuizSet) => void;
  onSwitchToAuth: () => void;
}

export function AccountView({
  user,
  settings,
  stats,
  journeys,
  darkMode,
  onToggleTheme,
  onOpenSettings,
  onOpenAvatarStudio,
  onOpenImportedQuiz,
  onSwitchToAuth,
}: AccountViewProps) {
  const { lang, t } = useI18n();
  const [avatarConfig, setAvatarConfig] = useState<AvatarConfig>(DEFAULT_AVATAR);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestItem[]>([]);
  const [myUsername, setMyUsername] = useState<string>(user.username || user.id);
  const [inbox, setInbox] = useState<ShareInboxItem[]>([]);

  // Add Friend Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<UserSearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [sendingToId, setSendingToId] = useState<string | null>(null);
  const [friendError, setFriendError] = useState<string | null>(null);
  const [friendSuccess, setFriendSuccess] = useState<string | null>(null);
  const [copiedUsername, setCopiedUsername] = useState(false);

  const [importingCode, setImportingCode] = useState<string | null>(null);
  const [friendProfile, setFriendProfile] = useState<FriendProfileResponse | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [cloningQuizId, setCloningQuizId] = useState<string | null>(null);

  useEffect(() => {
    setAvatarConfig(parseAvatarConfig(user.avatar_url, user.id) || DEFAULT_AVATAR);
  }, [user.avatar_url, user.id]);

  const loadSocial = useCallback(async () => {
    try {
      const [fRes, iRes] = await Promise.all([listFriends(), listShareInbox()]);
      setMyUsername(fRes.my_username || user.username || fRes.my_code || user.id);
      setFriends(fRes.friends || []);
      setIncoming(fRes.incoming_requests || []);
      setOutgoing(fRes.outgoing_requests || []);
      setInbox(iRes.items || []);
    } catch {
      // ignore if offline or unauthenticated
    }
  }, [user.id, user.username]);

  useEffect(() => {
    loadSocial();
  }, [loadSocial]);

  // Live search users by display_name or @username inside Add Friend modal
  useEffect(() => {
    if (!addModalOpen) return;
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const t = setTimeout(() => {
      searchUsersForFriend(q)
        .then((res) => {
          if (active) setSearchResults(res.users || []);
        })
        .catch(() => {
          if (active) setSearchResults([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [addModalOpen, searchQuery]);

  const handleCopyUsername = async () => {
    const label = myUsername.startsWith("@") ? myUsername : `@${myUsername}`;
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(label);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = label;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-9999px";
        ta.style.left = "-9999px";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, label.length);
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedUsername(true);
      setTimeout(() => setCopiedUsername(false), 2000);
    }
  };

  const handleInviteUser = async (target: UserSearchItem) => {
    setFriendError(null);
    setFriendSuccess(null);
    setSendingToId(target.id);
    try {
      const res = await addFriend(target.username || target.id);
      setSearchResults((prev) =>
        prev.map((u) =>
          u.id === target.id
            ? { ...u, relation: res.status === "accepted" ? "accepted" : "pending_out" }
            : u
        )
      );
      setFriendSuccess(
        res.status === "accepted"
          ? `Berhasil berteman dengan ${target.display_name}!`
          : `Ajakan pertemanan dikirim ke ${target.display_name} (menunggu persetujuan).`
      );
      setTimeout(() => setFriendSuccess(null), 3500);
      loadSocial();
    } catch (err) {
      setFriendError(
        err instanceof Error ? err.message : "Gagal mengirim ajakan pertemanan."
      );
    } finally {
      setSendingToId(null);
    }
  };

  const handleAccept = async (reqId: string) => {
    try {
      await acceptFriendRequest(reqId);
      setFriendSuccess("Ajakan pertemanan disetujui!");
      setTimeout(() => setFriendSuccess(null), 3000);
      loadSocial();
    } catch {
      // ignore
    }
  };

  const handleReject = async (reqId: string) => {
    try {
      await rejectFriendRequest(reqId);
      loadSocial();
    } catch {
      // ignore
    }
  };

  const handleRemoveFriend = async (id: string) => {
    try {
      await removeFriend(id);
      setFriends((prev) => prev.filter((f) => f.id !== id));
      if (friendProfile?.user.id === id) {
        setFriendProfile(null);
      }
    } catch {
      // ignore
    }
  };

  const handleOpenFriendProfile = async (friendId: string) => {
    setLoadingProfile(true);
    setFriendProfile(null);
    try {
      const prof = await getFriendProfile(friendId);
      setFriendProfile(prof);
    } catch (err) {
      setFriendError(
        err instanceof Error ? err.message : "Gagal memuat profil teman."
      );
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleCloneFriendQuiz = async (friendId: string, quizId: string) => {
    setCloningQuizId(quizId);
    try {
      const cloned = await cloneFriendQuiz(friendId, quizId);
      setFriendProfile(null);
      onOpenImportedQuiz(cloned);
    } catch (err) {
      setFriendError(
        err instanceof Error ? err.message : "Gagal menambahkan materi teman."
      );
    } finally {
      setCloningQuizId(null);
    }
  };

  const handleImportFromInbox = async (shareCode: string) => {
    setImportingCode(shareCode);
    try {
      const quiz = await importSharedQuiz(shareCode);
      onOpenImportedQuiz(quiz);
    } catch (err) {
      setFriendError(
        err instanceof Error ? err.message : "Gagal mengimpor materi."
      );
    } finally {
      setImportingCode(null);
    }
  };

  const providerBadge =
    user.provider === "google"
      ? { label: t("Akun Google", "Google Account"), cls: "bg-white/20 text-white" }
      : user.provider === "apple"
        ? { label: t("Akun Apple", "Apple Account"), cls: "bg-white/20 text-white" }
        : user.is_guest
          ? { label: t("Mode Tamu", "Guest Mode"), cls: "bg-amber-400/25 text-amber-100" }
          : { label: t("Akun Bilearn", "Bilearn Account"), cls: "bg-white/20 text-white" };

  const dailyGoal = settings.daily_goal_questions ?? 10;
  const todayAnswered = stats?.today_questions_answered ?? 0;
  const dailyPct = Math.min(100, Math.round((todayAnswered / Math.max(1, dailyGoal)) * 100));
  const completedJourneys = journeys.filter(
    (j) => j.total_stages > 0 && j.completed_stages >= j.total_stages
  ).length;

  const achievements = [
    {
      title: t("Pemula Rajin", "Quick Starter"),
      desc: t("Buat minimal 1 kuis", "Create at least 1 quiz"),
      unlocked: (stats?.total_quizzes ?? 0) >= 1,
      Icon: BookOpen,
      color: "text-[#6949FF] bg-[#6949FF]/15",
    },
    {
      title: t("Api Konsisten", "Steady Flame"),
      desc: t("Capai streak 3 hari", "Reach a 3-day streak"),
      unlocked: (stats?.daily_streak ?? 0) >= 3,
      Icon: Flame,
      color: "text-amber-500 bg-amber-500/15",
    },
    {
      title: t("Akurasi Tajam", "Sharp Accuracy"),
      desc: t("Rata-rata akurasi ≥ 85%", "Average accuracy ≥ 85%"),
      unlocked: (stats?.average_accuracy ?? 0) >= 85 && (stats?.total_attempts ?? 0) > 0,
      Icon: Zap,
      color: "text-emerald-500 bg-emerald-500/15",
    },
    {
      title: t("Penakluk Journey", "Journey Conqueror"),
      desc: t("Selesaikan 1 Journey", "Complete 1 Journey"),
      unlocked: completedJourneys >= 1,
      Icon: Compass,
      color: "text-rose-500 bg-rose-500/15",
    },
  ];

  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-24 sm:pb-12">
      {/* Duolingo-style Big Avatar Hero Card */}
      <div className="card-surface rounded-3xl overflow-hidden">
        <div
          style={{ backgroundColor: avatarConfig.bg }}
          className="relative h-32 sm:h-36 px-5 pt-4 flex items-start justify-between"
        >
          <span className={`text-[11px] font-extrabold px-3 py-1 rounded-full backdrop-blur-sm ${providerBadge.cls}`}>
            {providerBadge.label}
          </span>


          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-black/20 hover:bg-black/30 backdrop-blur-sm text-white text-xs font-extrabold transition cursor-pointer"
            title={
              user.is_guest
                ? t("Pengaturan & Daftar Akun", "Settings & Create Account")
                : t("Ubah Profil, Pengaturan, atau Keluar", "Edit Profile, Settings, or Log Out")
            }
          >
            <SettingsIcon className="w-3.5 h-3.5" />
            <span>{t("Pengaturan", "Settings")}</span>
          </button>

        </div>

        <div className="px-5 pb-5 sm:px-6 sm:pb-6 -mt-16 flex flex-col items-center text-center">
          <button
            type="button"
            onClick={onOpenAvatarStudio}
            className="relative group cursor-pointer"
            title={t("Kustom Monster Avatar", "Customize Monster Avatar")}
          >
            <div className="p-1.5 rounded-[34px] bg-white dark:bg-[#1B1A2E] shadow-xl">
              <AvatarCharacter config={avatarConfig} size={120} />
            </div>
            <span className="absolute bottom-1 right-1 w-8 h-8 rounded-full bg-[#6949FF] text-white flex items-center justify-center shadow-lg border-2 border-white dark:border-[#1B1A2E] group-hover:scale-110 transition">
              <Pencil className="w-3.5 h-3.5" />
            </span>
          </button>

          <h1 className="mt-3 text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            {user.display_name}
          </h1>

          {!user.is_guest ? (
            <p className="text-xs font-bold text-[#6949FF] dark:text-[#C4B5FF]">
              @{myUsername.replace(/^@/, "")}
            </p>
          ) : (
            <p className="text-xs font-bold text-[#6949FF] dark:text-[#C4B5FF]">
              {t("Mode Tamu", "Guest Mode")}
            </p>
          )}


        </div>
      </div>

      {/* Upgrade Guest Banner */}
      {user.is_guest && (
        <div className="rounded-3xl border-2 border-amber-500/35 bg-amber-500/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-600 dark:text-amber-300">
              <Sparkles className="w-4 h-4" />
              <span>{t("Sedang Menggunakan Mode Tamu", "Using Guest Mode")}</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {t(
                "Daftarkan akun agar kuis, monster avatar, dan daftar temanmu aman tersimpan.",
                "Register an account to keep your quizzes, monster avatar, and friends list safe."
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onSwitchToAuth}
            className="btn-pill-amber shrink-0 px-4 py-2.5 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t("Masuk / Daftar", "Sign In / Register")}</span>
          </button>
        </div>
      )}

      {/* 4 Learning Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="card-surface rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            <span>Streak</span>
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            {stats?.daily_streak ?? 0} {t("Hari", "Days")}
          </div>
        </div>

        <div className="card-surface rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Zap className="w-3.5 h-3.5 text-[#6949FF]" />
            <span>{t("Dijawab", "Answered")}</span>
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            {(stats?.total_questions_answered ?? 0).toLocaleString(lang === "en" ? "en-US" : "id-ID")}
          </div>
        </div>

        <div className="card-surface rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Target className="w-3.5 h-3.5 text-emerald-500" />
            <span>{t("Akurasi", "Accuracy")}</span>
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            {stats?.average_accuracy ?? 0}%
          </div>
        </div>

        <div className="card-surface rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>{t("Skor Terbaik", "Best Score")}</span>
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            {(stats?.highest_score ?? 0).toLocaleString(lang === "en" ? "en-US" : "id-ID")}
          </div>
        </div>
      </div>

      {/* Daily Goal Progress */}
      <div className="card-surface rounded-3xl p-5 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-extrabold">
          <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Target className="w-4 h-4 text-[#6949FF]" />
            {t("Target Belajar Hari Ini", "Today's Learning Goal")}
          </span>
          <span className="text-[#6949FF] dark:text-[#C4B5FF]">
            {todayAnswered} / {dailyGoal} {t("soal", "questions")} ({dailyPct}%)
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-[#2B2944] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#6949FF] to-[#A48BFF] transition-all duration-500"
            style={{ width: `${Math.max(4, dailyPct)}%` }}
          />
        </div>
      </div>

      {/* Achievements */}
      <div className="card-surface rounded-3xl p-5 space-y-3.5">
        <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-500" />
          <span>{t("Pencapaian", "Achievements")}</span>
        </h3>
        <div className="grid grid-cols-2 gap-2.5">
          {achievements.map((ach) => (
            <div
              key={ach.title}
              className={`rounded-2xl border p-3 flex items-center gap-2.5 transition ${ach.unlocked
                ? "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326]"
                : "border-[#ECECF6]/60 dark:border-[#2B2944]/60 bg-[#F8F9FE]/40 dark:bg-[#141326]/40 opacity-50 grayscale"
                }`}
            >
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${ach.color}`}>
                <ach.Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {ach.title}
                </div>
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {ach.desc}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Clean Friends Card (Only '+ Tambah' Button + Friends List + Shared Inbox) */}
      <div className="card-surface rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-[#6949FF]" />
            <span>{t("Teman", "Friends")} ({friends.length})</span>
          </h3>
          {!user.is_guest && (
            <button
              type="button"
              onClick={() => {
                setFriendError(null);
                setFriendSuccess(null);
                setSearchQuery("");
                setSearchResults([]);
                setAddModalOpen(true);
              }}
              className="btn-pill-primary px-3.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t("Tambah", "Add")}</span>
            </button>
          )}
        </div>

        {user.is_guest ? (
          <div className="rounded-2xl border border-dashed border-[#6949FF]/35 bg-[#6949FF]/5 dark:bg-[#6949FF]/10 p-4 text-center space-y-2.5">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {t("Login untuk menambah teman", "Sign in to add friends")}
            </p>
            <button
              type="button"
              onClick={onSwitchToAuth}
              className="btn-pill-primary px-4 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{t("Login / Daftar", "Sign In / Register")}</span>
            </button>
          </div>
        ) : (
          <>
            {outgoing.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{t("Menunggu Persetujuan", "Pending Approval")} ({outgoing.length})</span>
                </div>
                {outgoing.map((req) => (
                  <div
                    key={req.request_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE]/60 dark:bg-[#141326]/60 px-3 py-2 text-xs"
                  >
                    <span className="font-bold text-slate-700 dark:text-slate-300 truncate">
                      {req.display_name}{" "}
                      {req.username && (
                        <span className="text-slate-400 font-semibold">@{req.username}</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleReject(req.request_id)}
                      className="text-[11px] font-bold text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                    >
                      {t("Batalkan", "Cancel")}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {friends.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-2">
                {t(
                  "Belum ada teman. Tekan tombol + Tambah untuk mencari teman!",
                  "No friends yet. Tap + Add to find friends!"
                )}
              </p>
            ) : (
              <div className="space-y-2">
                {friends.map((f) => {
                  const fAvatar = parseAvatarConfig(f.avatar_url) || DEFAULT_AVATAR;
                  return (
                    <div
                      key={f.id}
                      onClick={() => handleOpenFriendProfile(f.id)}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] hover:border-[#6949FF]/45 px-3.5 py-2.5 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AvatarCharacter config={fAvatar} size={40} className="rounded-xl shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {f.display_name}
                          </div>
                          <div className="text-[10px] text-[#6949FF] dark:text-[#C4B5FF] font-bold truncate">
                            {f.username ? `@${f.username} ` : ""}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveFriend(f.id);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                        title="Hapus teman"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Shared Materials Inbox from Friends */}
            {inbox.length > 0 && (
              <div className="pt-3 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-2">
                <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Inbox className="w-3.5 h-3.5 text-amber-500" />
                  <span>{t("Materi Dikirim Teman", "Shared by Friends")} ({inbox.length})</span>
                </div>
                {inbox.map((item) => (
                  <div
                    key={item.share_code}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {item.quiz_title}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {t(`Dari ${item.sender_name}`, `From ${item.sender_name}`)} · {item.question_count}{" "}
                        {t("soal", "questions")}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={importingCode === item.share_code}
                      onClick={() => handleImportFromInbox(item.share_code)}
                      className="btn-pill-primary px-3 py-1.5 text-[11px] font-extrabold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {importingCode === item.share_code ? t("Memuat...", "Loading...") : t("Buka", "Open")}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>


      {incoming.length > 0 && (
        /* Bottom Section: Ajakan Pertemanan */
        <div className="card-surface rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-amber-500" />
              <span>{t("Ajakan Pertemanan", "Friend Requests")}</span>
            </h3>

            <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-black">
              {incoming.length} {t("Baru", "New")}
            </span>
          </div>

          <div className="space-y-2">
            {incoming.map((req) => {
              const reqAvatar =
                parseAvatarConfig(req.avatar_url) || DEFAULT_AVATAR;

              return (
                <div
                  key={req.request_id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AvatarCharacter
                      config={reqAvatar}
                      size={38}
                      className="rounded-xl shrink-0"
                    />

                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {req.display_name}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {req.username ? `@${req.username} · ` : ""}
                        {t("Ingin berteman", "Wants to be friends")}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleAccept(req.request_id)}
                      className="px-3 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-extrabold cursor-pointer"
                    >
                      {t("Terima", "Accept")}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleReject(req.request_id)}
                      className="px-3 py-1.5 rounded-full bg-slate-200 dark:bg-[#2B2944] text-slate-700 dark:text-slate-200 text-[11px] font-extrabold cursor-pointer"
                    >
                      {t("Tolak", "Decline")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}


      {/* Add Friend Pop-Up Modal (Title, Salin Username, Live Search by Nama/Username) */}
      {addModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAddModalOpen(false)}
        >
          <div
            className="w-full max-w-md card-surface rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#6949FF]/15 text-[#6949FF] flex items-center justify-center shrink-0">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {t("Tambah Teman", "Add Friend")}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t(
                      "Cari pakai nama panggilan atau @username unik",
                      "Search by display name or unique @username"
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Salin Username Box */}
            <div className="rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t("Username Kamu", "Your Username")}
                </div>
                <div className="text-xs font-black text-[#6949FF] dark:text-[#C4B5FF] truncate">
                  @{myUsername.replace(/^@/, "")}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyUsername}
                className="btn-pill-soft px-3 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedUsername ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedUsername ? t("Disalin!", "Copied!") : t("Salin Username", "Copy Username")}</span>
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                name="search_friend"
                autoComplete="off"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(
                  "Ketik nama atau @username (min. 2 huruf)...",
                  "Type name or @username (min. 2 chars)..."
                )}
                className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] pl-10 pr-4 py-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
              />
            </div>

            {friendError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{friendError}</span>
              </div>
            )}
            {friendSuccess && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{friendSuccess}</span>
              </div>
            )}

            {/* Search Results */}
            <div className="overflow-y-auto space-y-2 min-h-[120px]">
              {searching ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#6949FF]" />
                  <span>{t("Mencari pengguna...", "Searching users...")}</span>
                </div>
              ) : searchQuery.trim().length < 2 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  {t(
                    "Ketik minimal 2 karakter untuk mencari teman.",
                    "Type at least 2 characters to search for friends."
                  )}
                </p>
              ) : searchResults.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  {t(
                    `Tidak ada pengguna yang cocok dengan "${searchQuery}".`,
                    `No users matching "${searchQuery}".`
                  )}
                </p>
              ) : (
                searchResults.map((u) => {
                  const uAvatar = parseAvatarConfig(u.avatar_url) || DEFAULT_AVATAR;
                  return (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarCharacter config={uAvatar} size={38} className="rounded-xl shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {u.display_name}
                          </div>
                          <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
                            @{u.username || u.id}
                          </div>
                        </div>
                      </div>
                      {u.relation === "accepted" ? (
                        <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[11px] font-extrabold shrink-0">
                          {t("Teman", "Friend")}
                        </span>
                      ) : u.relation === "pending_out" ? (
                        <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[11px] font-extrabold shrink-0">
                          {t("Menunggu", "Pending")}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={sendingToId === u.id}
                          onClick={() => handleInviteUser(u)}
                          className="btn-pill-primary px-3.5 py-1.5 text-[11px] font-extrabold shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {sendingToId === u.id
                            ? "..."
                            : u.relation === "pending_in"
                              ? t("Terima", "Accept")
                              : t("Tambah", "Add")}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Friend Profile Modal */}
      {(loadingProfile || friendProfile) && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!loadingProfile) setFriendProfile(null);
          }}
        >
          <div
            className="w-full max-w-md card-surface rounded-3xl overflow-hidden shadow-2xl max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {loadingProfile ? (
              <div className="p-10 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-[#6949FF]" />
                <span>{t("Memuat profil teman...", "Loading friend profile...")}</span>
              </div>
            ) : friendProfile ? (
              <>
                {(() => {
                  const fCfg = parseAvatarConfig(friendProfile.user.avatar_url) || DEFAULT_AVATAR;
                  return (
                    <div
                      style={{ backgroundColor: fCfg.bg }}
                      className="relative h-24 px-4 pt-3 flex justify-end items-start shrink-0"
                    >
                      <button
                        type="button"
                        onClick={() => setFriendProfile(null)}
                        className="w-8 h-8 rounded-full bg-black/25 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })()}

                <div className="px-5 pb-5 -mt-12 overflow-y-auto space-y-4">
                  <div className="flex flex-col items-center text-center">
                    <div className="p-1.5 z-50 rounded-[28px] bg-white dark:bg-[#1B1A2E] shadow-lg">
                      <AvatarCharacter
                        config={parseAvatarConfig(friendProfile.user.avatar_url) || DEFAULT_AVATAR}
                        size={88}
                      />
                    </div>
                    <h3 className="mt-2 text-lg font-black text-slate-900 dark:text-white">
                      {friendProfile.user.display_name}
                    </h3>

                    {friendProfile.user.username && (
                      <p className="text-xs font-bold text-[#6949FF] dark:text-[#C4B5FF]">
                        @{friendProfile.user.username}
                      </p>
                    )}
                  </div>

                  {/* Friend Stats */}
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-2xl bg-[#F8F9FE] dark:bg-[#141326] p-2.5 border border-[#ECECF6] dark:border-[#2B2944]">
                      <div className="text-[10px] font-bold text-slate-400">Streak</div>
                      <div className="text-sm font-black text-amber-500">
                        {friendProfile.stats.daily_streak}d
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#F8F9FE] dark:bg-[#141326] p-2.5 border border-[#ECECF6] dark:border-[#2B2944]">
                      <div className="text-[10px] font-bold text-slate-400">{t("Akurasi", "Accuracy")}</div>
                      <div className="text-sm font-black text-emerald-500">
                        {friendProfile.stats.average_accuracy}%
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#F8F9FE] dark:bg-[#141326] p-2.5 border border-[#ECECF6] dark:border-[#2B2944]">
                      <div className="text-[10px] font-bold text-slate-400">{t("Skor Top", "Top Score")}</div>
                      <div className="text-sm font-black text-[#6949FF]">
                        {friendProfile.stats.highest_score.toLocaleString(lang === "en" ? "en-US" : "id-ID")}
                      </div>
                    </div>
                  </div>

                  {/* Friend's Shared Quizzes (Only quizzes shared with current user) */}
                  <div className="space-y-2">
                    <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                      {t("Materi yang Dibagikan ke Kamu", "Materials Shared With You")} ({friendProfile.quizzes.length})
                    </div>
                    {friendProfile.quizzes.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-2 text-center">
                        {t(
                          "Teman ini belum membagikan materi ke kamu.",
                          "This friend hasn't shared any materials with you yet."
                        )}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {friendProfile.quizzes.map((q) => (
                          <div
                            key={q.id}
                            className="flex items-center justify-between gap-2 rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                {q.title}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                {q.question_count} {t("soal", "questions")} · {q.difficulty}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={cloningQuizId === q.id}
                              onClick={() => handleCloneFriendQuiz(friendProfile.user.id, q.id)}
                              className="btn-pill-primary px-3 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              <Plus className="w-3 h-3" />
                              <span>{cloningQuizId === q.id ? "..." : t("Ambil", "Import")}</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
