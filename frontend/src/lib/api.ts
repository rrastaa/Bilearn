import type {
  AppSettings,
  AttemptAnswer,
  AuthProvidersConfig,
  AuthResponse,
  AuthUser,
  DashboardStats,
  Difficulty,
  ExtractedImage,
  FriendProfileResponse,
  FriendsListResponse,
  GenerateProgressEvent,
  GradeEssayResponse,
  Journey,
  JourneySummary,
  OutputLanguage,
  ParsedDocumentResult,
  ProvidersResponse,
  QuestionTypeItem,
  QuestionTypeMode,
  QuizAttempt,
  QuizBlueprint,
  QuizQuestion,
  QuizSet,
  QuizSetSummary,
  ShareInboxItem,
  SharedQuizPreview,
  SourceMode,
  SourceSection,
  UserSearchItem,
  VisualMode,
} from "./types";

export function getApiBase(): string {
  if (process.env.NEXT_PUBLIC_API_BASE) {
    return process.env.NEXT_PUBLIC_API_BASE;
  }
  if (typeof window !== "undefined" && window.location.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:8000`;
  }
  return "http://localhost:8000";
}

export const API_BASE = getApiBase();

const AUTH_TOKEN_KEY = "bilearn_auth_token";
const GUEST_ID_KEY = "bilearn_guest_id";

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(AUTH_TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  }
}

export function getSavedGuestId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(GUEST_ID_KEY);
}

export function setSavedGuestId(guestId: string | null): void {
  if (typeof window === "undefined") return;
  if (guestId) {
    localStorage.setItem(GUEST_ID_KEY, guestId);
  } else {
    localStorage.removeItem(GUEST_ID_KEY);
  }
}

export function getAuthHeaders(extra?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = {};
  if (extra) {
    const h = new Headers(extra);
    h.forEach((v, k) => {
      headers[k] = v;
    });
  }
  const token = getAuthToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const guestId = getSavedGuestId();
  if (guestId) {
    headers["X-Guest-Id"] = guestId;
  }
  return headers;
}

async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: getAuthHeaders(init.headers),
  });
  if (res.status === 401 && typeof window !== "undefined") {
    const headerReplaced = res.headers.get("X-Session-Replaced") === "1";
    let bodyReplaced = false;
    if (!headerReplaced) {
      try {
        const text = await res.clone().text();
        bodyReplaced = text.includes("SESSION_REPLACED");
      } catch {
        // ignore clone errors
      }
    }
    if (headerReplaced || bodyReplaced) {
      window.dispatchEvent(new CustomEvent("bilearn:session-replaced"));
    }
  }
  return res;
}

export async function getAuthProviders(): Promise<AuthProvidersConfig> {
  const res = await authFetch(`${getApiBase()}/api/auth/providers`);
  return handleJson<AuthProvidersConfig>(res);
}

export async function getMe(): Promise<AuthUser> {
  const res = await authFetch(`${getApiBase()}/api/auth/me`);
  return handleJson<AuthUser>(res);
}

export async function updateProfile(payload: {
  display_name?: string;
  username?: string;
  email?: string;
  avatar_url?: string;
  current_password?: string;
  new_password?: string;
}): Promise<AuthUser> {
  const res = await authFetch(`${getApiBase()}/api/auth/me`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson<AuthUser>(res);
}

export async function registerAccount(payload: {
  email: string;
  display_name: string;
  password: string;
}): Promise<AuthResponse> {
  const guestId = getSavedGuestId();
  const res = await authFetch(`${getApiBase()}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, guest_id: guestId || undefined }),
  });
  const data = await handleJson<AuthResponse>(res);
  setAuthToken(data.token);
  setSavedGuestId(null);
  return data;
}

export async function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const guestId = getSavedGuestId();
  const res = await authFetch(`${getApiBase()}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, guest_id: guestId || undefined }),
  });
  const data = await handleJson<AuthResponse>(res);
  setAuthToken(data.token);
  setSavedGuestId(null);
  return data;
}

export async function loginGuest(displayName?: string): Promise<AuthResponse> {
  const existingGuestId = getSavedGuestId();
  const res = await authFetch(`${getApiBase()}/api/auth/guest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      guest_id: existingGuestId || undefined,
      display_name: displayName,
    }),
  });
  const data = await handleJson<AuthResponse>(res);
  setAuthToken(data.token);
  setSavedGuestId(data.user.id);
  return data;
}

export async function loginOAuth(
  provider: "google" | "apple",
  payload: { id_token?: string; access_token?: string }
): Promise<AuthResponse> {
  const guestId = getSavedGuestId();
  const res = await authFetch(`${getApiBase()}/api/auth/oauth/${provider}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, guest_id: guestId || undefined }),
  });
  const data = await handleJson<AuthResponse>(res);
  setAuthToken(data.token);
  setSavedGuestId(null);
  return data;
}

export async function logoutAccount(): Promise<void> {
  try {
    await authFetch(`${getApiBase()}/api/auth/logout`, { method: "POST" });
  } catch {
    // ignore network error on logout
  }
  setAuthToken(null);
  setSavedGuestId(null);
}

export function resolveAssetUrl(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("data:")) {
    return url;
  }
  return `${getApiBase()}${url.startsWith("/") ? "" : "/"}${url}`;
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body.detail || body.message || detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json();
}

export async function parseDocuments(
  files: File[],
  pastedText: string
): Promise<ParsedDocumentResult> {
  const form = new FormData();
  for (const file of files) {
    form.append("files", file);
  }
  form.append("pasted_text", pastedText);

  const res = await authFetch(`${getApiBase()}/api/documents/parse`, {
    method: "POST",
    body: form,
  });
  return handleJson<ParsedDocumentResult>(res);
}

export async function planBlueprint(
  payload: {
    source_text: string;
    source_sections?: SourceSection[];
    source_mode: SourceMode;
    difficulty: Difficulty;
    question_type: QuestionTypeMode;
    question_types?: QuestionTypeItem[];
    visual_mode: VisualMode;
    custom_instructions: string;
    pdf_images: ExtractedImage[];
    output_language?: OutputLanguage;
  },
  signal?: AbortSignal
): Promise<QuizBlueprint> {
  const res = await authFetch(`${getApiBase()}/api/quizzes/blueprint`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  return handleJson<QuizBlueprint>(res);
}

export async function gradeEssayAnswer(payload: {
  question: string;
  user_answer: string;
  model_answer: string;
  rubric_points: string[];
  source_excerpt?: string | null;
}): Promise<GradeEssayResponse> {
  const res = await authFetch(`${getApiBase()}/api/quizzes/grade-essay`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson<GradeEssayResponse>(res);
}

export async function streamGenerateQuiz(
  payload: {
    title?: string;
    source_text: string;
    source_sections?: SourceSection[];
    source_mode: SourceMode;
    difficulty: Difficulty;
    question_type: QuestionTypeMode;
    question_types?: QuestionTypeItem[];
    visual_mode: VisualMode;
    question_count: number;
    custom_instructions: string;
    pdf_images: ExtractedImage[];
    blueprint?: QuizBlueprint | null;
    existing_questions?: QuizQuestion[];
    start_batch?: number;
    output_language?: OutputLanguage;
  },
  callbacks: {
    onProgress: (ev: GenerateProgressEvent) => void;
    onBatchQuestions: (data: {
      batch: number;
      total_batches: number;
      generated_so_far: number;
      target_total: number;
      title: string;
      summary: string;
      questions: QuizQuestion[];
    }) => void;
    onComplete: (quiz: QuizSet) => void;
    onError: (err: { message: string; partial_count: number; title?: string; summary?: string }) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const res = await authFetch(`${getApiBase()}/api/quizzes/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok || !res.body) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body.detail || detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";

    for (const chunk of chunks) {
      if (!chunk.trim()) continue;
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of chunk.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (!dataLines.length) continue;
      const parsed = JSON.parse(dataLines.join("\n"));

      if (eventName === "progress") {
        callbacks.onProgress(parsed);
      } else if (eventName === "batch_questions") {
        callbacks.onBatchQuestions(parsed);
      } else if (eventName === "complete") {
        callbacks.onComplete(parsed.quiz);
      } else if (eventName === "error") {
        callbacks.onError(parsed);
      }
    }
  }
}

export async function savePartialQuiz(payload: {
  title: string;
  source_mode: SourceMode;
  source_summary: string;
  difficulty: Difficulty;
  question_type: QuestionTypeMode;
  questions: QuizQuestion[];
}): Promise<QuizSet> {
  const res = await authFetch(`${getApiBase()}/api/quizzes/save-partial`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson<QuizSet>(res);
}

export async function listQuizzes(): Promise<QuizSetSummary[]> {
  const res = await authFetch(`${getApiBase()}/api/quizzes`);
  return handleJson<QuizSetSummary[]>(res);
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const res = await authFetch(`${getApiBase()}/api/quizzes/stats`);
  return handleJson<DashboardStats>(res);
}

export async function getQuiz(quizId: string): Promise<QuizSet> {
  const res = await authFetch(`${getApiBase()}/api/quizzes/${quizId}`);
  return handleJson<QuizSet>(res);
}

export async function deleteQuiz(quizId: string): Promise<void> {
  const res = await authFetch(`${getApiBase()}/api/quizzes/${quizId}`, {
    method: "DELETE",
  });
  await handleJson(res);
}

export async function updateQuiz(
  quizId: string,
  payload: {
    title?: string;
    source_summary?: string;
    questions: QuizQuestion[];
  }
): Promise<QuizSet> {
  const res = await authFetch(`${getApiBase()}/api/quizzes/${quizId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson<QuizSet>(res);
}

export async function uploadQuestionImage(file: File): Promise<{ url: string }> {
  const form = new FormData();
  form.append("file", file);
  const res = await authFetch(`${getApiBase()}/api/quizzes/upload-image`, {
    method: "POST",
    body: form,
  });
  return handleJson<{ url: string }>(res);
}

export async function recordAttempt(
  quizId: string,
  payload: {
    score: number;
    correct_count: number;
    total_count: number;
    max_streak: number;
    answers: AttemptAnswer[];
  }
): Promise<QuizAttempt> {
  const res = await authFetch(`${getApiBase()}/api/quizzes/${quizId}/attempts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson<QuizAttempt>(res);
}

export async function getSettings(): Promise<AppSettings> {
  const res = await authFetch(`${getApiBase()}/api/settings`);
  return handleJson<AppSettings>(res);
}

export async function updateSettings(settings: AppSettings): Promise<AppSettings> {
  const res = await authFetch(`${getApiBase()}/api/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  return handleJson<AppSettings>(res);
}

export async function getProviders(): Promise<ProvidersResponse> {
  const res = await authFetch(`${getApiBase()}/api/settings/providers`);
  return handleJson<ProvidersResponse>(res);
}

export async function listJourneys(): Promise<JourneySummary[]> {
  const res = await authFetch(`${getApiBase()}/api/journeys`);
  return handleJson<JourneySummary[]>(res);
}

export async function getJourney(journeyId: string): Promise<Journey> {
  const res = await authFetch(`${getApiBase()}/api/journeys/${journeyId}`);
  return handleJson<Journey>(res);
}

export async function deleteJourney(journeyId: string): Promise<void> {
  const res = await authFetch(`${getApiBase()}/api/journeys/${journeyId}`, {
    method: "DELETE",
  });
  await handleJson(res);
}

export async function createJourney(
  payload: {
    title?: string;
    source_text: string;
    source_sections?: SourceSection[];
    source_mode: SourceMode;
    difficulty: Difficulty;
    question_type: QuestionTypeMode;
    question_types?: QuestionTypeItem[];
    visual_mode: VisualMode;
    questions_per_stage: number;
    stage_count?: number;
    custom_instructions: string;
    pdf_images: ExtractedImage[];
    output_language?: OutputLanguage;
  },
  signal?: AbortSignal
): Promise<Journey> {
  const res = await authFetch(`${getApiBase()}/api/journeys`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  return handleJson<Journey>(res);
}

export async function startJourneyStage(
  journeyId: string,
  stageId: string,
  signal?: AbortSignal
): Promise<QuizSet> {
  const res = await authFetch(
    `${getApiBase()}/api/journeys/${journeyId}/stages/${stageId}/start`,
    { method: "POST", signal }
  );
  return handleJson<QuizSet>(res);
}

export async function completeJourneyStage(
  journeyId: string,
  stageId: string,
  payload: {
    score: number;
    correct_count: number;
    total_count: number;
    max_streak: number;
    answers: AttemptAnswer[];
  }
): Promise<Journey> {
  const res = await authFetch(
    `${getApiBase()}/api/journeys/${journeyId}/stages/${stageId}/complete`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleJson<Journey>(res);
}

// ==================== FRIENDS & SHARE ====================

export async function listFriends(): Promise<FriendsListResponse> {
  const res = await authFetch(`${getApiBase()}/api/friends`);
  return handleJson<FriendsListResponse>(res);
}

export async function searchUsersForFriend(q: string): Promise<{ users: UserSearchItem[] }> {
  const res = await authFetch(
    `${getApiBase()}/api/friends/search?q=${encodeURIComponent(q)}`
  );
  return handleJson<{ users: UserSearchItem[] }>(res);
}

export async function addFriend(identifier: string): Promise<{ status: "pending" | "accepted"; friend: { id: string; display_name: string; email?: string | null; avatar_url?: string | null } }> {
  const res = await authFetch(`${getApiBase()}/api/friends/add`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier }),
  });
  return handleJson(res);
}

export async function acceptFriendRequest(requestId: string): Promise<void> {
  const res = await authFetch(
    `${getApiBase()}/api/friends/requests/${encodeURIComponent(requestId)}/accept`,
    { method: "POST" }
  );
  await handleJson<{ ok: boolean }>(res);
}

export async function rejectFriendRequest(requestId: string): Promise<void> {
  const res = await authFetch(
    `${getApiBase()}/api/friends/requests/${encodeURIComponent(requestId)}/reject`,
    { method: "POST" }
  );
  await handleJson<{ ok: boolean }>(res);
}

export async function getFriendProfile(friendUserId: string): Promise<FriendProfileResponse> {
  const res = await authFetch(
    `${getApiBase()}/api/friends/${encodeURIComponent(friendUserId)}/profile`
  );
  return handleJson<FriendProfileResponse>(res);
}

export async function cloneFriendQuiz(
  friendUserId: string,
  quizId: string
): Promise<QuizSet> {
  const res = await authFetch(
    `${getApiBase()}/api/friends/${encodeURIComponent(friendUserId)}/clone-quiz/${encodeURIComponent(quizId)}`,
    { method: "POST" }
  );
  return handleJson<QuizSet>(res);
}

export async function removeFriend(friendUserId: string): Promise<void> {
  const res = await authFetch(`${getApiBase()}/api/friends/${friendUserId}`, {
    method: "DELETE",
  });
  await handleJson<{ ok: boolean }>(res);
}

export async function createShareLink(
  quizId: string,
  recipientUserId?: string
): Promise<{ share_code: string; quiz_id: string }> {
  const res = await authFetch(`${getApiBase()}/api/share/quiz/${quizId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipient_user_id: recipientUserId || null }),
  });
  return handleJson(res);
}

export async function getSharedQuiz(shareCode: string): Promise<SharedQuizPreview> {
  const res = await fetch(`${getApiBase()}/api/share/${encodeURIComponent(shareCode)}`);
  return handleJson<SharedQuizPreview>(res);
}

export async function importSharedQuiz(shareCode: string): Promise<QuizSet> {
  const res = await authFetch(
    `${getApiBase()}/api/share/${encodeURIComponent(shareCode)}/import`,
    { method: "POST" }
  );
  return handleJson<QuizSet>(res);
}

export async function listShareInbox(): Promise<{ items: ShareInboxItem[] }> {
  const res = await authFetch(`${getApiBase()}/api/share/inbox/list`);
  return handleJson(res);
}
