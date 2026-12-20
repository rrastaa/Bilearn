"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Moon,
  Save,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  User,
  UserPlus,
} from "lucide-react";
import { updateProfile, updateSettings } from "@/lib/api";
import type { AppSettings, AuthUser } from "@/lib/types";

interface AccountViewProps {
  user: AuthUser;
  settings: AppSettings;
  darkMode: boolean;
  onToggleTheme: (nextDark: boolean) => void;
  onOpenSettings: () => void;
  onUserUpdated: (nextUser: AuthUser) => void;
  onSettingsSaved: (next: AppSettings) => void;
  onSwitchToAuth: () => void;
  onLogout: () => void;
}

export function AccountView({
  user,
  settings,
  darkMode,
  onToggleTheme,
  onOpenSettings,
  onUserUpdated,
  onSettingsSaved,
  onSwitchToAuth,
  onLogout,
}: AccountViewProps) {
  const [displayName, setDisplayName] = useState(
    user.display_name || settings.display_name || ""
  );
  const [email, setEmail] = useState(user.email || "");
  const [dailyGoal, setDailyGoal] = useState<number>(settings.daily_goal_questions ?? 10);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const initials = (user.display_name || "P")
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const providerBadge =
    user.provider === "google"
      ? { label: "Akun Google", cls: "bg-rose-500/15 text-rose-500" }
      : user.provider === "apple"
      ? { label: "Akun Apple", cls: "bg-slate-500/15 text-slate-600 dark:text-slate-300" }
      : user.is_guest
      ? { label: "Mode Tamu (Guest)", cls: "bg-amber-500/15 text-amber-600 dark:text-amber-300" }
      : { label: "Akun Bilearn", cls: "bg-[#6949FF]/15 text-[#6949FF] dark:text-[#C4B5FF]" };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      const updatedUser = await updateProfile({
        display_name: displayName.trim() || user.display_name,
        email: user.provider === "email" ? email.trim() : undefined,
        current_password: newPassword ? currentPassword : undefined,
        new_password: newPassword || undefined,
      });
      onUserUpdated(updatedUser);

      const nextSettings: AppSettings = {
        ...settings,
        display_name: updatedUser.display_name,
        daily_goal_questions: Math.max(5, Math.min(100, dailyGoal || 10)),
      };
      const savedSettings = await updateSettings(nextSettings);
      onSettingsSaved(savedSettings);

      setCurrentPassword("");
      setNewPassword("");
      setSavedMsg("Pengaturan akun berhasil disimpan.");
      setTimeout(() => setSavedMsg(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan pengaturan akun.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-12">
      {/* Top Bar: Title + Light/Dark Mode Button + Settings Button */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">Akun</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Kelola profil, target belajar, dan preferensi aplikasimu.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onToggleTheme(!darkMode)}
            className="w-10 h-10 rounded-full border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] text-slate-700 dark:text-slate-200 hover:border-[#6949FF]/50 hover:text-[#6949FF] flex items-center justify-center transition cursor-pointer"
            title={darkMode ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"}
            aria-label="Ganti Tema"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] text-slate-700 dark:text-slate-200 hover:border-[#6949FF]/50 hover:text-[#6949FF] text-xs font-extrabold transition cursor-pointer"
            title="Buka Pengaturan Kuis & AI"
          >
            <SettingsIcon className="w-4 h-4" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* Profile Hero Card */}
      <div className="card-surface rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {user.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatar_url}
              alt={user.display_name}
              className="w-14 h-14 rounded-2xl object-cover border border-[#ECECF6] dark:border-[#2B2944] shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#6949FF] to-[#9D85FF] text-white font-black text-xl flex items-center justify-center shadow-md shadow-[#6949FF]/30 shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-black text-slate-900 dark:text-white truncate">
                {user.display_name}
              </h2>
              <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${providerBadge.cls}`}>
                {providerBadge.label}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {user.email || (user.is_guest ? "Sesi tamu tersimpan di perangkat ini" : user.id)}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-full">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Login Permanen Aktif</span>
        </div>
      </div>

      {/* Upgrade Guest Banner */}
      {user.is_guest && (
        <div className="rounded-3xl border-2 border-amber-500/35 bg-amber-500/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-600 dark:text-amber-300">
              <Sparkles className="w-4 h-4" />
              <span>Sedang Menggunakan Mode Tamu</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Daftarkan akun atau masuk dengan Google/Apple agar semua kuis &amp; Journey tamu milikmu langsung dipindahkan dan aman selamanya.
            </p>
          </div>
          <button
            type="button"
            onClick={onSwitchToAuth}
            className="btn-pill-amber shrink-0 px-4 py-2.5 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Masuk / Daftar Akun</span>
          </button>
        </div>
      )}

      {/* User Settings Form */}
      <form onSubmit={handleSaveProfile} className="card-surface rounded-3xl p-5 sm:p-6 space-y-4">
        <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
          <User className="w-4 h-4 text-[#6949FF]" />
          <span>Pengaturan Pengguna</span>
        </h3>

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {savedMsg && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
              Nama Panggilan
            </label>
            <input
              type="text"
              name="display_name"
              autoComplete="off"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Nama kamu"
              className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
              <Target className="w-3.5 h-3.5 text-[#6949FF]" />
              <span>Target Soal Harian</span>
            </label>
            <input
              type="number"
              name="daily_goal_questions"
              autoComplete="off"
              min={5}
              max={100}
              value={dailyGoal}
              onChange={(e) => setDailyGoal(Math.max(5, Math.min(100, Number(e.target.value) || 5)))}
              className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
            />
          </div>
        </div>

        {user.provider === "email" && (
          <>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                <Mail className="w-3.5 h-3.5 text-[#6949FF]" />
                <span>Email Akun</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
              />
            </div>

            <div className="pt-2 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-2.5">
              <div className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#6949FF]" />
                <span>Ubah Password (Opsional)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Password saat ini"
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2 text-xs font-semibold"
                />
                <input
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Password baru (min. 6 karakter)"
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2 text-xs font-semibold"
                />
              </div>
            </div>
          </>
        )}

        <div className="pt-1 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="btn-pill-primary px-6 py-2.5 text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Simpan Profil</span>
          </button>
        </div>
      </form>

      {/* Logout / Switch Account */}
      <div className="card-surface rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-extrabold text-slate-900 dark:text-white">
            Keluar atau Ganti Akun
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Sesi login sekarang akan dihapus dari perangkat ini.
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-extrabold transition cursor-pointer shrink-0"
        >
          <LogOut className="w-4 h-4" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );
}
