"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Lock,
  Mail,
  Sparkles,
  User,
  Zap,
} from "lucide-react";
import {
  getAuthProviders,
  loginAccount,
  loginGuest,
  loginOAuth,
  registerAccount,
} from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { AuthProvidersConfig, AuthUser } from "@/lib/types";

interface AuthGateViewProps {
  onAuthenticated: (user: AuthUser) => void;
  initialMode?: "login" | "register";
  subtitle?: string;
  onCancelToGuest?: () => void;
}

export function AuthGateView({
  onAuthenticated,
  initialMode = "login",
  subtitle,
  onCancelToGuest,
}: AuthGateViewProps) {
  const { lang, setLang, t } = useI18n();
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<AuthProvidersConfig | null>(null);

  useEffect(() => {
    getAuthProviders()
      .then(setProviders)
      .catch(() => { });

    // Handle Direct Google OAuth (#id_token=...) or Supabase OAuth (#access_token=...)
    if (typeof window !== "undefined" && window.location.hash) {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const idToken = hash.get("id_token");
      const accessToken = hash.get("access_token");
      const providerHint =
        (localStorage.getItem("bilearn_oauth_provider") as "google" | "apple" | null) ||
        "google";
      if (idToken) {
        setLoading(true);
        loginOAuth("google", { id_token: idToken })
          .then((res) => {
            window.history.replaceState(null, "", window.location.pathname);
            localStorage.removeItem("bilearn_oauth_provider");
            onAuthenticated(res.user);
          })
          .catch((e) => {
            setError(e instanceof Error ? e.message : "Gagal menyelesaikan login Google.");
          })
          .finally(() => setLoading(false));
      } else if (accessToken) {
        setLoading(true);
        loginOAuth(providerHint, { access_token: accessToken })
          .then((res) => {
            window.history.replaceState(null, "", window.location.pathname);
            localStorage.removeItem("bilearn_oauth_provider");
            onAuthenticated(res.user);
          })
          .catch((e) => {
            setError(e instanceof Error ? e.message : "Gagal menyelesaikan login OAuth.");
          })
          .finally(() => setLoading(false));
      }
    }
  }, [onAuthenticated]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Isi email dan password terlebih dahulu.");
      return;
    }
    setLoading(true);
    try {
      const res =
        mode === "register"
          ? await registerAccount({
            email: email.trim(),
            display_name: displayName.trim() || email.trim().split("@")[0],
            password,
          })
          : await loginAccount({
            email: email.trim(),
            password,
          });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Autentikasi gagal.");
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = async () => {
    setError(null);
    setGuestLoading(true);
    try {
      const res = await loginGuest();
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal masuk sebagai tamu.");
    } finally {
      setGuestLoading(false);
    }
  };

  const handleOAuthClick = async (provider: "google" | "apple") => {
    setError(null);
    // Prefer Direct Google OAuth when GOOGLE_CLIENT_ID is configured so Google shows bilearn.online (not supabase.co)
    if (provider === "google" && providers?.google_client_id) {
      localStorage.setItem("bilearn_oauth_provider", "google");
      const nonce =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const params = new URLSearchParams({
        client_id: providers.google_client_id,
        redirect_uri: window.location.origin,
        response_type: "id_token",
        scope: "openid email profile",
        nonce,
        prompt: "select_account",
      });
      window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
      return;
    }

    if (providers?.supabase_url) {
      localStorage.setItem("bilearn_oauth_provider", provider);
      const redirectTo = encodeURIComponent(window.location.origin);
      window.location.href = `${providers.supabase_url.replace(
        /\/$/,
        ""
      )}/auth/v1/authorize?provider=${provider}&redirect_to=${redirectTo}`;
      return;
    }

    // Trigger backend endpoint so clear configuration guidance is returned if OAuth isn't wired yet
    setLoading(true);
    try {
      const res = await loginOAuth(provider, {});
      onAuthenticated(res.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Login ${provider === "google" ? "Google" : "Apple"} belum dikonfigurasi.`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8 bg-[#F8F9FE] dark:bg-[#121121]">
      <div className="w-full max-w-md space-y-6">
        {/* Compact ID / EN Toggle */}
        <div className="flex justify-end">
          <div className="inline-flex items-center p-1 rounded-full border border-[#ECECF6] dark:border-[#2B2944] bg-white/90 dark:bg-[#1B1A2E]/90 shadow-xs">
            {(["id", "en"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-black uppercase transition cursor-pointer ${
                  lang === code
                    ? "bg-[#6949FF] text-white shadow-xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>

        {/* Brand Header */}
        <div className="text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-3xl bg-[#6949FF] flex items-center justify-center text-white shadow-lg shadow-[#6949FF]/35">
            <Zap className="w-7 h-7 fill-white" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
              {t("Selamat datang di Bilearn", "Welcome to Bilearn")}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {subtitle ||
                t(
                  "Masuk sekali tanpa batas waktu agar kuis, Journey & progresmu tersimpan aman.",
                  "Sign in once with no session timeout so your quizzes, Journeys & progress stay safe."
                )}
            </p>
          </div>
        </div>

        {/* Auth Card */}
        <div className="card-surface rounded-3xl p-5 sm:p-7 space-y-5 shadow-[0_20px_50px_rgba(18,17,33,0.16)]">
          {/* Segmented Login / Register */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#EFEFF8] dark:bg-[#141326]">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer ${mode === "login"
                  ? "bg-[#6949FF] text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-300"
                }`}
            >
              {t("Masuk", "Sign In")}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer ${mode === "register"
                  ? "bg-[#6949FF] text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-300"
                }`}
            >
              {t("Daftar Akun", "Create Account")}
            </button>
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "register" && (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {t("Nama Panggilan", "Display Name")}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    name="nickname"
                    autoComplete="nickname"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t("Contoh: Rasti fans munchen ㅋㅋㅋ", "e.g., Alex, Sam...")}
                    className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] pl-10 pr-4 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                {mode === "login" ? t("Email atau Username", "Email or Username") : "Email"}
              </label>
              <div className="relative">
                {mode === "login" ? (
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                ) : (
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                )}
                <input
                  type={mode === "login" ? "text" : "email"}
                  name={mode === "login" ? "username" : "email"}
                  autoComplete={mode === "login" ? "username" : "email"}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    mode === "login"
                      ? t("kamu@email.com atau @username", "you@email.com or @username")
                      : t("kamu@email.com", "you@email.com")
                  }
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] pl-10 pr-4 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("Minimal 6 karakter", "At least 6 characters")}
                  className="w-full rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] pl-10 pr-4 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#6949FF]/60"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || guestLoading}
              className="btn-pill-primary w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-extrabold disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>
                    {mode === "register"
                      ? t("Buat Akun & Masuk", "Create Account & Sign In")
                      : t("Masuk Sekarang", "Sign In Now")}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* OAuth Divider */}
          <div className="relative flex items-center py-1">
            <div className="flex-1 border-t border-[#ECECF6] dark:border-[#2B2944]" />
            <span className="px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              {t("atau", "or")}
            </span>
            <div className="flex-1 border-t border-[#ECECF6] dark:border-[#2B2944]" />
          </div>

          {/* Google & Apple Buttons */}
          <div className="grid grid-cols-1 gap-2.5">

            <button
              type="button"
              disabled={loading || guestLoading}
              onClick={() => handleOAuthClick("google")}
              className="h-11 w-full rounded-lg border border-[#747775] dark:border-[#8E918F] bg-white dark:bg-white hover:bg-[#F8FAFD] text-[#1F1F1F] text-sm font-medium inline-flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <svg
                className="w-5 h-5 shrink-0"
                viewBox="0 0 48 48"
                aria-hidden="true"
              >
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.72 7.18l7.28 5.65c4.25-3.93 6.7-9.72 6.7-17.3z" />
                <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.28-5.65c-2.02 1.35-4.6 2.15-8.62 2.15-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>

              <span>Continue with Google</span>
            </button>


            {/* <button
              type="button"
              disabled={loading || guestLoading}
              onClick={() => handleOAuthClick("apple")}
              className="h-11 rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-950 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M16.4 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.1.8-.7 0-1.7-.7-2.8-.7-1.4 0-2.8.8-3.5 2.1-1.5 2.6-.4 6.4 1.1 8.5.7 1 1.6 2.2 2.7 2.1 1.1 0 1.5-.7 2.8-.7s1.7.7 2.8.7c1.2 0 1.9-1 2.6-2 .8-1.2 1.2-2.4 1.2-2.5-.1 0-2.6-1-2.6-3.4zm-2-6.2c.6-.7 1-1.7.9-2.7-.9 0-2 .6-2.6 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.6-1.2z" />
              </svg>
              <span>Apple</span>
            </button> */}
          </div>

          {/* Guest Button / Back to Guest Mode */}
          {onCancelToGuest ? (
            <button
              type="button"
              disabled={loading}
              onClick={onCancelToGuest}
              className="w-full h-11 rounded-2xl bg-[#EFEFF8] dark:bg-[#232138] hover:bg-[#E5E4F4] dark:hover:bg-[#2C2946] text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              <ArrowLeft className="w-4 h-4 text-[#6949FF] dark:text-[#9D85FF]" />
              <span>{t("Kembali ke Mode Tamu", "Back to Guest Mode")}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={loading || guestLoading}
              onClick={handleGuest}
              className="w-full h-11 rounded-2xl bg-[#EFEFF8] dark:bg-[#232138] hover:bg-[#E5E4F4] dark:hover:bg-[#2C2946] text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              {guestLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-[#6949FF] dark:text-[#9D85FF]" />
                  <span>{t("Masuk sebagai Tamu (Guest)", "Continue as Guest")}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
