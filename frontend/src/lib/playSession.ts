import type { AttemptAnswer, PlayConfig, QuizQuestion } from "./types";

const PREFIX = "bilearn_play_session_";

function getSessionKey(userId: string, quizId: string): string {
  return `${PREFIX}${userId}_${quizId}`;
}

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
  totalTimeLeft?: number;
  updatedAt: string;
}

export function savePlaySession(session: SavedPlaySession, userId?: string | null): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    localStorage.setItem(getSessionKey(userId, session.quizId), JSON.stringify(session));
  } catch {
    // ignore quota errors
  }
}

export function loadPlaySession(quizId: string, userId?: string | null): SavedPlaySession | null {
  if (typeof window === "undefined" || !userId) return null;
  try {
    const raw = localStorage.getItem(getSessionKey(userId, quizId));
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

export function clearPlaySession(quizId: string, userId?: string | null): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    localStorage.removeItem(getSessionKey(userId, quizId));
  } catch {
    // ignore
  }
}

export function listSavedPlaySessions(userId?: string | null): Record<string, SavedPlaySession> {
  if (typeof window === "undefined" || !userId) return {};
  const map: Record<string, SavedPlaySession> = {};
  const userPrefix = `${PREFIX}${userId}_`;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(userPrefix)) continue;
      const quizId = key.slice(userPrefix.length);
      const session = loadPlaySession(quizId, userId);
      if (session) {
        map[quizId] = session;
      }
    }
  } catch {
    // ignore
  }
  return map;
}
