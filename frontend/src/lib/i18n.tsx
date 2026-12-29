"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { UILanguage } from "./types";

const UI_LANG_STORAGE_KEY = "bilearn_ui_language";

export function getSavedUILanguage(): UILanguage {
  if (typeof window === "undefined") return "id";
  const raw = localStorage.getItem(UI_LANG_STORAGE_KEY);
  return raw === "en" ? "en" : "id";
}

export function setSavedUILanguage(lang: UILanguage): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(UI_LANG_STORAGE_KEY, lang);
  document.documentElement.lang = lang;
}

interface I18nContextValue {
  lang: UILanguage;
  setLang: (next: UILanguage) => void;
  t: (idText: string, enText: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "id",
  setLang: () => {},
  t: (idText) => idText,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<UILanguage>(() => getSavedUILanguage());

  const setLang = useCallback((next: UILanguage) => {
    setLangState(next);
    setSavedUILanguage(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback(
    (idText: string, enText: string) => (lang === "en" ? enText : idText),
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
