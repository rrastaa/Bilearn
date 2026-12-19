import type { AttemptAnswer, PlayConfig, QuizQuestion } from "./types";

const PREFIX = "bylearnly_play_session_";

export interface SavedPlaySession {
  quizId: string;
  quizTitle: string;
  questions: QuizQuestion[];
  currentIdx: number;
  score: number;
  streak: number;
  maxStreak: number;
  answers: AttemptAnswer[];
  playConfig: PlayConfig;
  updatedAt: string;
}

export function savePlaySession(session: SavedPlaySession): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`${PREFIX}${session.quizId}`, JSON.stringify(session));
  } catch {
    // ignore quota errors
  }
}

export function loadPlaySession(quizId: string): SavedPlaySession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${PREFIX}${quizId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedPlaySession;
    if (
      !parsed ||
      !Array.isArray(parsed.questions) ||
      parsed.currentIdx >= parsed.questions.length
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPlaySession(quizId: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(`${PREFIX}${quizId}`);
  } catch {
    // ignore
  }
}

export function listSavedPlaySessions(): Record<string, SavedPlaySession> {
  if (typeof window === "undefined") return {};
  const map: Record<string, SavedPlaySession> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(PREFIX)) continue;
      const quizId = key.slice(PREFIX.length);
      const session = loadPlaySession(quizId);
      if (session) {
        map[quizId] = session;
      }
    }
  } catch {
    // ignore
  }
  return map;
}
