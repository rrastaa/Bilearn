"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Cpu,
  Gamepad2,
  Lock,
  LogOut,
  Mail,
  Moon,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Square,
  Sun,
  User,
  UserPlus,
} from "lucide-react";
import { getProviders, updateProfile, updateSettings } from "@/lib/api";
import { TimerSelector } from "./TimerSelector";
import type {
  AIProvider,
  AppSettings,
  AuthUser,
  Difficulty,
  ProvidersResponse,
  QuestionTypeItem,
  SourceMode,
  TimerMode,
  VisualMode,
} from "@/lib/types";

const TYPE_OPTIONS: { id: QuestionTypeItem; label: string }[] = [
  { id: "mcq", label: "Pilihan Ganda" },
  { id: "true_false", label: "Benar / Salah" },
  { id: "short_answer", label: "Isian Singkat" },
  { id: "essay", label: "Essay" },
];

type SectionKey = "profile" | "gameplay" | "generation" | "ai";

interface SettingsViewProps {
  settings: AppSettings;
  user?: AuthUser | null;
  darkMode: boolean;
  onToggleTheme: (nextDark: boolean) => void;
  onSettingsSaved: (next: AppSettings) => void;
  onUserUpdated?: (next: AuthUser) => void;
  onLogout?: () => void;
  onRegisterAccount?: () => void;
  onBack?: () => void;
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-4 py-2.5 text-left cursor-pointer"
    >
      <div>
        <div className="text-sm font-bold text-slate-900 dark:text-white">{label}</div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{description}</div>
      </div>
      <div
        className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
          checked ? "bg-[#6949FF]" : "bg-slate-300 dark:bg-[#2B2944]"
        }`}
      >
        <div
          className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </div>
    </button>
  );
}

export function SettingsView({
  settings,
  user,
  darkMode,
  onToggleTheme,
  onSettingsSaved,
  onUserUpdated,
  onLogout,
  onRegisterAccount,
  onBack,
}: SettingsViewProps) {
  const [form, setForm] = useState<AppSettings>(settings);
  const [usernameInput, setUsernameInput] = useState(user?.username || "");
  const [emailInput, setEmailInput] = useState(user?.email || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<ProvidersResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [openSection, setOpenSection] = useState<SectionKey | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    setUsernameInput(user?.username || "");
    setEmailInput(user?.email || "");
  }, [user?.email, user?.username]);

  const hasChanges = useMemo(() => {
    const norm = (s: AppSettings) =>
      JSON.stringify({
        display_name: s.display_name || "",
        daily_goal_questions: s.daily_goal_questions ?? 10,
        source_mode: s.source_mode,
        question_count: s.question_count,
        visual_mode: s.visual_mode,
        difficulty: s.difficulty,
        question_type: s.question_type,
        question_types: s.question_types || [],
        timer_seconds: s.timer_seconds,
        timer_mode: s.timer_mode || "per_question",
        speed_scoring: s.speed_scoring,
        sfx_enabled: s.sfx_enabled,
        instant_explanation: s.instant_explanation,
        ai_provider: s.ai_provider,
        ai_model: s.ai_model,
        custom_api_key: s.custom_api_key || "",
        custom_base_url: s.custom_base_url || "",
        ollama_base_url: s.ollama_base_url || "",
      });
    const profileChanged =
      (user && usernameInput.trim().replace(/^@/, "").toLowerCase() !== (user.username || "")) ||
      (user?.provider === "email" && emailInput.trim() !== (user?.email || "")) ||
      Boolean(newPassword);
    return norm(form) !== norm(settings) || profileChanged;
  }, [emailInput, form, newPassword, settings, user, usernameInput]);

  const handleDiscard = () => {
    setForm(settings);
    setUsernameInput(user?.username || "");
    setEmailInput(user?.email || "");
    setCurrentPassword("");
    setNewPassword("");
    setProfileError(null);
  };

  useEffect(() => {
    getProviders()
      .then(setCatalog)
      .catch(() => {});
  }, []);

  const handleProviderChange = (provider: AIProvider) => {
    const models = catalog?.providers[provider]?.models || [];
    setForm({
      ...form,
      ai_provider: provider,
      ai_model: models[0] || form.ai_model,
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setProfileError(null);
    try {
      if (user) {
        const nameChanged = (form.display_name || "").trim() !== (user.display_name || "");
        const unameClean = usernameInput.trim().replace(/^@/, "").toLowerCase();
        const usernameChanged = unameClean !== (user.username || "");
        const emailChanged = user.provider === "email" && emailInput.trim() !== (user.email || "");
        if (nameChanged || usernameChanged || emailChanged || newPassword) {
          const updatedUser = await updateProfile({
            display_name: (form.display_name || "").trim() || user.display_name,
            username: unameClean || undefined,
            email: user.provider === "email" ? emailInput.trim() : undefined,
            current_password: newPassword ? currentPassword : undefined,
            new_password: newPassword || undefined,
          });
          onUserUpdated?.(updatedUser);
          setCurrentPassword("");
          setNewPassword("");
        }
      }
      const updated = await updateSettings(form);
      onSettingsSaved(updated);
      setSavedNotice(true);
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      savedTimerRef.current = setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Gagal menyimpan perubahan.");
    } finally {
      setSaving(false);
    }
  };

  const toggleSection = (key: SectionKey) => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  const currentProviderModels = catalog?.providers[form.ai_provider]?.models || [];
  const envHasKey = catalog?.env_configured[form.ai_provider];

  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-20">
      {/* Header */}
      <div>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-500 hover:text-[#6949FF] transition cursor-pointer mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Akun</span>
          </button>
        )}
        <h1 className="text-2xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
          <span>Pengaturan</span>
        </h1>
        <p className="text-sm sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Pilih kategori di bawah untuk menyesuaikan profil, gameplay, atau koneksi AI.
        </p>
      </div>

      {/* 1. Profil & Tampilan (Open by default) */}
      <div className="card-surface rounded-3xl overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection("profile")}
          className="w-full p-5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#6949FF]/5 transition"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#6949FF]/15 text-[#6949FF] dark:text-[#9D85FF] flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900 dark:text-white">
                Profil &amp; Tampilan
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {form.display_name ? `${form.display_name} · ` : ""}
                Target {form.daily_goal_questions ?? 10} soal/hari ·{" "}
                {darkMode ? "Mode Gelap" : "Mode Terang"}
              </div>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-300 ease-out ${
              openSection === "profile" ? "rotate-180" : ""
            }`}
          />
        </button>

        <div
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
            openSection === "profile"
              ? "grid-rows-[1fr] opacity-100"
              : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
        >
          <div className="overflow-hidden">
          <div className="px-5 pb-5 pt-1 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-4">
            {/* Theme Picker */}
            <div className="pt-3">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-2">
                Tema Aplikasi
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onToggleTheme(true)}
                  className={`p-3.5 rounded-2xl border-2 flex items-center gap-3 transition cursor-pointer ${
                    darkMode
                      ? "border-[#6949FF] bg-[#6949FF]/10 text-slate-900 dark:text-white"
                      : "border-[#ECECF6] dark:border-[#2B2944] text-slate-500"
                  }`}
                >
                  <div className="w-9 h-9 rounded-xl text-[#9D85FF] flex items-center justify-center">
                    <Moon className="w-6 h-6" />
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-extrabold">Gelap</div>
                    <div className="text-[11px] opacity-75">Nyaman di malam hari</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleTheme(false)}
                  className={`p-3.5 rounded-2xl border-2 flex items-center gap-3 transition cursor-pointer ${
                    !darkMode
                      ? "border-[#6949FF] bg-[#6949FF]/10 text-slate-900 dark:text-white"
                      : "border-[#ECECF6] dark:border-[#2B2944] text-slate-400"
                  }`}
                >
                  <div className="w-9 h-9 rounded-xl  text-amber-500 flex items-center justify-center">
                    <Sun className="w-6 h-6" />
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-extrabold">Terang</div>
                    <div className="text-[11px] opacity-75">Cerah &amp; bersih</div>
                  </div>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Nama Panggilan
                </label>
                <input
                  type="text"
                  name="display_name"
                  autoComplete="off"
                  value={form.display_name || ""}
                  onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                  placeholder="Contoh: Fajar, Dina..."
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Target Soal per Hari
                </label>
                <input
                  type="number"
                  name="daily_goal_questions"
                  autoComplete="off"
                  min={1}
                  max={200}
                  value={form.daily_goal_questions ?? 10}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      daily_goal_questions: Math.max(
                        1,
                        Math.min(200, Number(e.target.value) || 10)
                      ),
                    })
                  }
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
                />
              </div>
            </div>

            {(user&&!user?.is_guest) && (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Username Unik
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                    @
                  </span>
                  <input
                    type="text"
                    name="account_username"
                    autoComplete="off"
                    value={usernameInput.replace(/^@/, "")}
                    onChange={(e) =>
                      setUsernameInput(
                        e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "")
                      )
                    }
                    placeholder="username_unik"
                    className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] pl-8 pr-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
                  />
                </div>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  Huruf kecil, angka, atau underscore (3–32 karakter). Dipakai teman untuk mencarimu.
                </p>
              </div>
            )}

            {user?.provider === "email" && (
              <div className="pt-3 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-[#6949FF]" />
                    <span>Email Akun</span>
                  </label>
                  <input
                    type="email"
                    name="account_email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
                  />
                </div>
                <div className="space-y-2">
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
              </div>
            )}

            {profileError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300">
                {profileError}
              </div>
            )}
          </div>
          </div>
        </div>
      </div>

      {/* 2. Pengalaman Bermain */}
      <div className="card-surface rounded-3xl overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection("gameplay")}
          className="w-full p-5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#6949FF]/5 transition"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900 dark:text-white">
                Pengalaman Bermain
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Timer{" "}
                {form.timer_seconds === 0
                  ? "Tanpa Timer"
                  : `${form.timer_seconds}d (${form.timer_mode === "total" ? "Total" : "Per Soal"})`}{" "}
                · SFX {form.sfx_enabled ? "Aktif" : "Mati"}
              </div>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-300 ease-out ${
              openSection === "gameplay" ? "rotate-180" : ""
            }`}
          />
        </button>

        <div
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
            openSection === "gameplay"
              ? "grid-rows-[1fr] opacity-100"
              : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
        >
          <div className="overflow-hidden">
          <div className="px-5 pb-5 pt-3 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                Timer Default
              </label>
              <TimerSelector
                timerSeconds={form.timer_seconds}
                timerMode={(form.timer_mode as TimerMode) || "per_question"}
                onChange={(sec, mode) =>
                  setForm({ ...form, timer_seconds: sec, timer_mode: mode })
                }
              />
            </div>

            <div className="divide-y divide-[#ECECF6] dark:divide-[#2B2944]">
              <ToggleRow
                label="Skor Berbasis Kecepatan"
                description="Bonus poin lebih besar jika menjawab lebih cepat"
                checked={form.speed_scoring}
                onChange={(v) => setForm({ ...form, speed_scoring: v })}
              />
              <ToggleRow
                label="Efek Suara (SFX)"
                description="Suara ringan saat menjawab benar, salah, atau selesai"
                checked={form.sfx_enabled}
                onChange={(v) => setForm({ ...form, sfx_enabled: v })}
              />
              <ToggleRow
                label="Pembahasan Instan"
                description="Langsung tampilkan penjelasan singkat setelah memilih jawaban"
                checked={form.instant_explanation}
                onChange={(v) => setForm({ ...form, instant_explanation: v })}
              />
            </div>
          </div>
          </div>
        </div>
      </div>

      {/* 3. Default Pembuatan Kuis */}
      <div className="card-surface rounded-3xl overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection("generation")}
          className="w-full p-5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#6949FF]/5 transition"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900 dark:text-white">
                Default Pembuatan Kuis
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {form.question_count} soal · {form.source_mode === "strict" ? "Strict" : "Enriched"} ·
                Visual {form.visual_mode}
              </div>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-300 ease-out ${
              openSection === "generation" ? "rotate-180" : ""
            }`}
          />
        </button>

        <div
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
            openSection === "generation"
              ? "grid-rows-[1fr] opacity-100"
              : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
        >
          <div className="overflow-hidden">
          <div className="px-5 pb-5 pt-3 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Cakupan Materi
                </label>
                <select
                  value={form.source_mode}
                  onChange={(e) =>
                    setForm({ ...form, source_mode: e.target.value as SourceMode })
                  }
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                >
                  <option value="strict">Strict (Khusus Materi)</option>
                  <option value="enriched">Enriched (Materi + Pengayaan)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Jumlah Soal Default
                </label>
                <input
                  type="number"
                  name="daily_goal_questions"
                  autoComplete="off"
                  min={1}
                  max={200}
                  value={form.question_count}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      question_count: Math.max(1, Number(e.target.value) || 10),
                    })
                  }
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Visual Soal
                </label>
                <select
                  value={form.visual_mode}
                  onChange={(e) =>
                    setForm({ ...form, visual_mode: e.target.value as VisualMode })
                  }
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                >
                  <option value="auto">Otomatis</option>
                  <option value="charts_svg">Grafik Matplotlib &amp; SVG</option>
                  <option value="pdf_only">Gambar PDF saja</option>
                  <option value="none">Tanpa Visual</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Kesulitan
                </label>
                <select
                  value={form.difficulty}
                  onChange={(e) =>
                    setForm({ ...form, difficulty: e.target.value as Difficulty })
                  }
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                >
                  <option value="easy">Mudah</option>
                  <option value="medium">Sedang</option>
                  <option value="hard">Sulit</option>
                  <option value="mixed">Campuran</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-2">
                Tipe Soal Default
              </label>
              <div className="grid grid-cols-2 gap-2">
                {TYPE_OPTIONS.map((opt) => {
                  const currentList = form.question_types?.length
                    ? form.question_types
                    : (["mcq", "true_false"] as QuestionTypeItem[]);
                  const checked = currentList.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const next = checked
                          ? currentList.length === 1
                            ? currentList
                            : currentList.filter((i) => i !== opt.id)
                          : [...currentList, opt.id];
                        setForm({
                          ...form,
                          question_types: next,
                          question_type: next.join(","),
                        });
                      }}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-2xl border text-xs font-bold transition cursor-pointer ${
                        checked
                          ? "border-[#6949FF] bg-[#6949FF]/15 text-[#6949FF] dark:text-[#C4B5FF]"
                          : "border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-[#6949FF] shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          </div>
        </div>
      </div>

      {/* 4. Koneksi AI (Lanjutan — Collapsed by default) */}
      <div className="card-surface rounded-3xl overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection("ai")}
          className="w-full p-5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#6949FF]/5 transition"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Koneksi AI</span>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-[#2B2944] text-slate-600 dark:text-slate-300">
                  Lanjutan
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Aktif: {form.ai_provider.toUpperCase()} · {form.ai_model}
              </div>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-300 ease-out ${
              openSection === "ai" ? "rotate-180" : ""
            }`}
          />
        </button>

        <div
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
            openSection === "ai"
              ? "grid-rows-[1fr] opacity-100"
              : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
        >
          <div className="overflow-hidden">
          <div className="px-5 pb-5 pt-3 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Provider AI
                </label>
                <select
                  value={form.ai_provider}
                  onChange={(e) => handleProviderChange(e.target.value as AIProvider)}
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                >
                  <option value="gemini">Google Gemini (Free Tier)</option>
                  <option value="groq">Groq (Free Tier)</option>
                  <option value="openrouter">OpenRouter (:free / Paid)</option>
                  <option value="custom">Custom (OpenAI-Compatible / Token Murah)</option>
                  <option value="ollama">Ollama (Lokal)</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  Status di backend/.env:{" "}
                  <strong className={envHasKey ? "text-emerald-500" : "text-amber-500"}>
                    {envHasKey ? "Terdeteksi" : "Belum diisi"}
                  </strong>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Model AI
                </label>
                <input
                  type="text"
                  list="ai-model-suggestions"
                  value={form.ai_model}
                  onChange={(e) => setForm({ ...form, ai_model: e.target.value })}
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                />
                <datalist id="ai-model-suggestions">
                  {currentProviderModels.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
            </div>

            {form.ai_provider === "ollama" ? (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Ollama Base URL
                </label>
                <input
                  type="text"
                  value={form.ollama_base_url}
                  onChange={(e) => setForm({ ...form, ollama_base_url: e.target.value })}
                  placeholder="http://localhost:11434"
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                />
              </div>
            ) : (
              <div className="space-y-3">
                {form.ai_provider === "custom" && (
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Custom Base URL (Opsional jika sudah di backend/.env)
                    </label>
                    <input
                      type="text"
                      value={form.custom_base_url || ""}
                      onChange={(e) =>
                        setForm({ ...form, custom_base_url: e.target.value })
                      }
                      placeholder="https://tokenmurah.id/v1"
                      className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                    API Key Opsional (Kosongkan untuk pakai dari backend/.env)
                  </label>
                  <input
                    type="password"
                    value={form.custom_api_key}
                    onChange={(e) =>
                      setForm({ ...form, custom_api_key: e.target.value })
                    }
                    placeholder="Biarkan kosong jika sudah diatur di backend/.env"
                    className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            )}
          </div>
          </div>
        </div>
      </div>

      {/* 5. Daftar Akun (Guest) atau Keluar / Ganti Akun (User Terdaftar) */}
      {user?.is_guest ? (
        onRegisterAccount && (
          <div className="rounded-3xl border-2 border-amber-500/35 bg-amber-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                Simpan Progres dengan Daftar Akun
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Daftarkan akun agar kuis, journey, dan progres Mode Tamu kamu tidak hilang.
              </div>
            </div>
            <button
              type="button"
              onClick={onRegisterAccount}
              className="btn-pill-amber inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-extrabold transition cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>Daftar Akun</span>
            </button>
          </div>
        )
      ) : (
        onLogout && (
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
              onClick={() => setLogoutConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-extrabold transition cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar</span>
            </button>
          </div>
        )
      )}

      {/* Smooth Fixed Bottom Dock: Saved Toast (stacks above when editing) + 2-Col Save/Discard Bar */}
      <div className="fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:bottom-6 z-[45] px-4 flex flex-col items-center gap-2.5 pointer-events-none">
        {/* Saved Toast Pill */}
        <div
          aria-live="polite"
          className={`transition-all duration-300 ease-out ${
            savedNotice
              ? "opacity-100 translate-y-0 max-h-16"
              : "opacity-0 translate-y-4 max-h-0 overflow-hidden"
          }`}
        >
          <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 dark:bg-emerald-950/90 backdrop-blur-md text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-extrabold shadow-[0_8px_24px_rgba(16,185,129,0.2)]">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Pengaturan berhasil disimpan!</span>
          </div>
        </div>

        {/* 2-Column Batalkan / Simpan Bar */}
        <div
          aria-hidden={!hasChanges}
          className={`w-full max-w-md transition-all duration-300 ease-out ${
            hasChanges
              ? "opacity-100 translate-y-0 max-h-24 pointer-events-auto"
              : "opacity-0 translate-y-6 max-h-0 overflow-hidden pointer-events-none"
          }`}
        >
          <div className="rounded-full border border-[#6949FF]/40 bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md shadow-[0_12px_36px_rgba(18,17,33,0.35)] p-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleDiscard}
              className="btn-pill-soft h-11 inline-flex items-center justify-center gap-1.5 px-4 text-sm font-extrabold cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Batalkan</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="btn-pill-primary h-11 inline-flex items-center justify-center gap-1.5 px-4 text-sm font-extrabold cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? "Menyimpan..." : "Simpan"}</span>
            </button>
          </div>
        </div>
      </div>
      {/* Logout Confirmation Modal */}
      {!user?.is_guest && logoutConfirmOpen && onLogout && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLogoutConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm card-surface rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
              <LogOut className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                Yakin ingin keluar?
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Sesi login kamu di perangkat ini akan dihapus dan kamu perlu masuk kembali untuk melanjutkan.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="btn-pill-soft h-10 text-xs font-extrabold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutConfirmOpen(false);
                  onLogout();
                }}
                className="h-10 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-xs font-extrabold transition cursor-pointer shadow-sm shadow-rose-500/30"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
