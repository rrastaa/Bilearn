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
  Languages,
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
import { useI18n } from "@/lib/i18n";
import { TimerSelector } from "./TimerSelector";
import type {
  AIProvider,
  AppSettings,
  AuthUser,
  Difficulty,
  OutputLanguage,
  ProvidersResponse,
  QuestionTypeItem,
  SourceMode,
  TimerMode,
  UILanguage,
  VisualMode,
} from "@/lib/types";

const TYPE_OPTIONS: { id: QuestionTypeItem; labelId: string; labelEn: string }[] = [
  { id: "mcq", labelId: "Pilihan Ganda", labelEn: "Multiple Choice" },
  { id: "true_false", labelId: "Benar / Salah", labelEn: "True / False" },
  { id: "short_answer", labelId: "Isian Singkat", labelEn: "Short Answer" },
  { id: "essay", labelId: "Essay", labelEn: "Essay" },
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
  const { lang, setLang, t } = useI18n();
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
        ui_language: s.ui_language || "id",
        output_language: s.output_language || "auto",
      });
    const profileChanged =
      (user && usernameInput.trim().replace(/^@/, "").toLowerCase() !== (user.username || "")) ||
      (user?.provider === "email" && emailInput.trim() !== (user?.email || "")) ||
      Boolean(newPassword);
    return norm(form) !== norm(settings) || profileChanged;
  }, [emailInput, form, newPassword, settings, user, usernameInput]);

  const handleDiscard = () => {
    setForm(settings);
    setLang((settings.ui_language as UILanguage) || "id");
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
      setProfileError(err instanceof Error ? err.message : t("Gagal menyimpan perubahan.", "Failed to save changes."));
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
            <span>{t("Kembali ke Akun", "Back to Account")}</span>
          </button>
        )}
        <h1 className="text-2xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
          <span>{t("Pengaturan", "Settings")}</span>
        </h1>
        <p className="text-sm sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {t(
            "Pilih kategori di bawah untuk menyesuaikan profil, bahasa, gameplay, atau koneksi AI.",
            "Choose a category below to customize your profile, language, gameplay, or AI connection."
          )}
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
                {t("Profil, Bahasa & Tampilan", "Profile, Language & Appearance")}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {form.display_name ? `${form.display_name} · ` : ""}
                {t(
                  `Target ${form.daily_goal_questions ?? 10} soal/hari`,
                  `Goal ${form.daily_goal_questions ?? 10} questions/day`
                )}{" "}
                · {darkMode ? t("Mode Gelap", "Dark Mode") : t("Mode Terang", "Light Mode")} ·{" "}
                {(form.ui_language || lang) === "en" ? "English" : "Indonesia"}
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
                {t("Tema Aplikasi", "App Theme")}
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
                    <div className="text-sm font-extrabold">{t("Gelap", "Dark")}</div>
                    <div className="text-[11px] opacity-75">
                      {t("Nyaman di malam hari", "Comfortable at night")}
                    </div>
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
                    <div className="text-sm font-extrabold">{t("Terang", "Light")}</div>
                    <div className="text-[11px] opacity-75">
                      {t("Cerah & bersih", "Bright & crisp")}
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* UI Language Picker */}
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-2 flex items-center gap-1.5">
                <Languages className="w-3.5 h-3.5 text-[#6949FF]" />
                <span>{t("Bahasa Tampilan", "Display Language")}</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                {([
                  { id: "id", label: "Indonesia", sub: "Bahasa Indonesia" },
                  { id: "en", label: "English", sub: "English (US/UK)" },
                ] as const).map((opt) => {
                  const active = (form.ui_language || lang) === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setLang(opt.id);
                        setForm({ ...form, ui_language: opt.id });
                      }}
                      className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                        active
                          ? "border-[#6949FF] bg-[#6949FF]/10 text-slate-900 dark:text-white"
                          : "border-[#ECECF6] dark:border-[#2B2944] text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      <div className="text-sm font-extrabold">{opt.label}</div>
                      <div className="text-[11px] opacity-75">{opt.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  {t("Nama Panggilan", "Display Name")}
                </label>
                <input
                  type="text"
                  name="display_name"
                  autoComplete="off"
                  value={form.display_name || ""}
                  onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                  placeholder={t("Contoh: Fajar, Dina...", "e.g., Alex, Sam...")}
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  {t("Target Soal per Hari", "Daily Question Goal")}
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
                  {t("Username Unik", "Unique Username")}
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
                  {t(
                    "Huruf kecil, angka, atau underscore (3–32 karakter). Dipakai teman untuk mencarimu.",
                    "Lowercase letters, numbers, or underscore (3–32 chars). Used by friends to find you."
                  )}
                </p>
              </div>
            )}

            {user?.provider === "email" && (
              <div className="pt-3 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-[#6949FF]" />
                    <span>{t("Email Akun", "Account Email")}</span>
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
                    <span>{t("Ubah Password (Opsional)", "Change Password (Optional)")}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder={t("Password saat ini", "Current password")}
                      className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2 text-xs font-semibold"
                    />
                    <input
                      type="password"
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={t("Password baru (min. 6 karakter)", "New password (min. 6 chars)")}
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
                {t("Pengalaman Bermain", "Gameplay Experience")}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Timer{" "}
                {form.timer_seconds === 0
                  ? t("Tanpa Timer", "No Timer")
                  : `${form.timer_seconds}${t("d", "s")} (${
                      form.timer_mode === "total" ? "Total" : t("Per Soal", "Per Question")
                    })`}{" "}
                · SFX {form.sfx_enabled ? t("Aktif", "On") : t("Mati", "Off")}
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
                {t("Timer Default", "Default Timer")}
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
                label={t("Skor Berbasis Kecepatan", "Speed-Based Scoring")}
                description={t(
                  "Bonus poin lebih besar jika menjawab lebih cepat",
                  "Higher bonus points for faster answers"
                )}
                checked={form.speed_scoring}
                onChange={(v) => setForm({ ...form, speed_scoring: v })}
              />
              <ToggleRow
                label={t("Efek Suara (SFX)", "Sound Effects (SFX)")}
                description={t(
                  "Suara ringan saat menjawab benar, salah, atau selesai",
                  "Subtle audio cues on right, wrong, or finished answers"
                )}
                checked={form.sfx_enabled}
                onChange={(v) => setForm({ ...form, sfx_enabled: v })}
              />
              <ToggleRow
                label={t("Pembahasan Instan", "Instant Explanation")}
                description={t(
                  "Langsung tampilkan penjelasan singkat setelah memilih jawaban",
                  "Immediately show a short explanation after selecting an answer"
                )}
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
                {t("Default Pembuatan Kuis", "Quiz Generation Defaults")}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {form.question_count} {t("soal", "questions")} ·{" "}
                {form.source_mode === "strict" ? "Strict" : "Enriched"} ·{" "}
                {(form.output_language || "auto") === "auto"
                  ? t("Bahasa Materi", "Material Language")
                  : (form.output_language || "auto") === "en"
                  ? "English"
                  : "Indonesia"}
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
            {/* Output Language for AI Generation */}
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                {t("Bahasa Hasil Generate AI", "AI Generated Output Language")}
              </label>
              <select
                value={form.output_language || "auto"}
                onChange={(e) =>
                  setForm({ ...form, output_language: e.target.value as OutputLanguage })
                }
                className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
              >
                <option value="auto">
                  {t(
                    "Ikuti Bahasa Materi (Default)",
                    "Follow Material Language (Default)"
                  )}
                </option>
                <option value="id">Indonesia</option>
                <option value="en">English</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  {t("Cakupan Materi", "Material Scope")}
                </label>
                <select
                  value={form.source_mode}
                  onChange={(e) =>
                    setForm({ ...form, source_mode: e.target.value as SourceMode })
                  }
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                >
                  <option value="strict">{t("Strict (Khusus Materi)", "Strict (Material Only)")}</option>
                  <option value="enriched">{t("Enriched (Materi + Pengayaan)", "Enriched (Material + Enrichment)")}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  {t("Jumlah Soal Default", "Default Question Count")}
                </label>
                <input
                  type="number"
                  name="default_question_count"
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
                  {t("Visual Soal", "Question Visuals")}
                </label>
                <select
                  value={form.visual_mode}
                  onChange={(e) =>
                    setForm({ ...form, visual_mode: e.target.value as VisualMode })
                  }
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                >
                  <option value="auto">{t("Otomatis", "Auto")}</option>
                  <option value="charts_svg">{t("Grafik Matplotlib & SVG", "Matplotlib Charts & SVG")}</option>
                  <option value="pdf_only">{t("Gambar PDF saja", "PDF Images Only")}</option>
                  <option value="none">{t("Tanpa Visual", "No Visuals")}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  {t("Kesulitan", "Difficulty")}
                </label>
                <select
                  value={form.difficulty}
                  onChange={(e) =>
                    setForm({ ...form, difficulty: e.target.value as Difficulty })
                  }
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                >
                  <option value="easy">{t("Mudah", "Easy")}</option>
                  <option value="medium">{t("Sedang", "Medium")}</option>
                  <option value="hard">{t("Sulit", "Hard")}</option>
                  <option value="mixed">{t("Campuran", "Mixed")}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-2">
                {t("Tipe Soal Default", "Default Question Types")}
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
                      <span>{lang === "en" ? opt.labelEn : opt.labelId}</span>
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
                <span>{t("Koneksi AI", "AI Connection")}</span>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-[#2B2944] text-slate-600 dark:text-slate-300">
                  {t("Lanjutan", "Advanced")}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {t("Aktif", "Active")}: {form.ai_provider.toUpperCase()} · {form.ai_model}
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
                  {t("Provider AI", "AI Provider")}
                </label>
                <select
                  value={form.ai_provider}
                  onChange={(e) => handleProviderChange(e.target.value as AIProvider)}
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm"
                >
                  <option value="gemini">Google Gemini (Free Tier)</option>
                  <option value="groq">Groq (Free Tier)</option>
                  <option value="openrouter">OpenRouter (:free / Paid)</option>
                  <option value="custom">Custom (OpenAI-Compatible)</option>
                  <option value="ollama">Ollama ({t("Lokal", "Local")})</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {t("Status di backend/.env:", "Status in backend/.env:")}{" "}
                  <strong className={envHasKey ? "text-emerald-500" : "text-amber-500"}>
                    {envHasKey ? t("Terdeteksi", "Detected") : t("Belum diisi", "Not set")}
                  </strong>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  {t("Model AI", "AI Model")}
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
                      {t("Custom Base URL (Opsional jika sudah di backend/.env)", "Custom Base URL (Optional if set in backend/.env)")}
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
                    {t(
                      "API Key Opsional (Kosongkan untuk pakai dari backend/.env)",
                      "Optional API Key (Leave blank to use backend/.env)"
                    )}
                  </label>
                  <input
                    type="password"
                    value={form.custom_api_key}
                    onChange={(e) =>
                      setForm({ ...form, custom_api_key: e.target.value })
                    }
                    placeholder={t(
                      "Biarkan kosong jika sudah diatur di backend/.env",
                      "Leave blank if already configured in backend/.env"
                    )}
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
                {t("Simpan Progres dengan Daftar Akun", "Save Progress by Registering an Account")}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  "Daftarkan akun agar kuis, journey, dan progres Mode Tamu kamu tidak hilang.",
                  "Register an account so your quizzes, journeys, and Guest Mode progress won't be lost."
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onRegisterAccount}
              className="btn-pill-amber inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-extrabold transition cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>{t("Daftar Akun", "Register Account")}</span>
            </button>
          </div>
        )
      ) : (
        onLogout && (
          <div className="card-surface rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                {t("Keluar atau Ganti Akun", "Log Out or Switch Account")}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  "Sesi login sekarang akan dihapus dari perangkat ini.",
                  "Your current login session will be removed from this device."
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLogoutConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-extrabold transition cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span>{t("Keluar", "Log Out")}</span>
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
            <span>{t("Pengaturan berhasil disimpan!", "Settings saved successfully!")}</span>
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
              <span>{t("Batalkan", "Discard")}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="btn-pill-primary h-11 inline-flex items-center justify-center gap-1.5 px-4 text-sm font-extrabold cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? t("Menyimpan...", "Saving...") : t("Simpan", "Save")}</span>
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
                {t("Yakin ingin keluar?", "Are you sure you want to log out?")}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  "Sesi login kamu di perangkat ini akan dihapus dan kamu perlu masuk kembali untuk melanjutkan.",
                  "Your login session on this device will be removed and you'll need to sign in again to continue."
                )}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="btn-pill-soft h-10 text-xs font-extrabold cursor-pointer"
              >
                {t("Batal", "Cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutConfirmOpen(false);
                  onLogout();
                }}
                className="h-10 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-xs font-extrabold transition cursor-pointer shadow-sm shadow-rose-500/30"
              >
                {t("Ya, Keluar", "Yes, Log Out")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
