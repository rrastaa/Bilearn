import type { TimerMode } from "./types";

export interface SavedTimerPref {
  timer_seconds: number;
  timer_mode: TimerMode;
}

const PREFIX = "bilearn_timer_pref_";

function getKey(
  kind: "quiz" | "journey",
  id: string,
  userId?: string | null
): string {
  return `${PREFIX}${userId || "anon"}_${kind}_${id}`;
}

export function saveTimerPref(
  kind: "quiz" | "journey",
  id: string,
  pref: SavedTimerPref,
  userId?: string | null
): void {
  if (typeof window === "undefined" || !id) return;
  try {
    localStorage.setItem(getKey(kind, id, userId), JSON.stringify(pref));
  } catch {
    // ignore quota errors
  }
}

export function loadTimerPref(
  kind: "quiz" | "journey",
  id: string,
  userId?: string | null
): SavedTimerPref | null {
  if (typeof window === "undefined" || !id) return null;
  try {
    const raw = localStorage.getItem(getKey(kind, id, userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedTimerPref>;
    if (typeof parsed.timer_seconds !== "number") return null;
    return {
      timer_seconds: Math.max(0, parsed.timer_seconds),
      timer_mode: parsed.timer_mode === "total" ? "total" : "per_question",
    };
  } catch {
    return null;
  }
}
