import type {
  AppSettings,
  AttemptAnswer,
  DashboardStats,
  Difficulty,
  ExtractedImage,
  GenerateProgressEvent,
  GradeEssayResponse,
  Journey,
  JourneySummary,
  ParsedDocumentResult,
  ProvidersResponse,
  QuestionTypeItem,
  QuestionTypeMode,
  QuizAttempt,
  QuizBlueprint,
  QuizQuestion,
  QuizSet,
  QuizSetSummary,
  SourceMode,
  SourceSection,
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

  const res = await fetch(`${getApiBase()}/api/documents/parse`, {
    method: "POST",
    body: form,
  });
  return handleJson<ParsedDocumentResult>(res);
}

export async function planBlueprint(payload: {
  source_text: string;
  source_sections?: SourceSection[];
  source_mode: SourceMode;
  difficulty: Difficulty;
  question_type: QuestionTypeMode;
  question_types?: QuestionTypeItem[];
  visual_mode: VisualMode;
  custom_instructions: string;
  pdf_images: ExtractedImage[];
}): Promise<QuizBlueprint> {
  const res = await fetch(`${getApiBase()}/api/quizzes/blueprint`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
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
  const res = await fetch(`${getApiBase()}/api/quizzes/grade-essay`, {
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
  const res = await fetch(`${getApiBase()}/api/quizzes/generate`, {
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
  const res = await fetch(`${getApiBase()}/api/quizzes/save-partial`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson<QuizSet>(res);
}

export async function listQuizzes(): Promise<QuizSetSummary[]> {
  const res = await fetch(`${getApiBase()}/api/quizzes`);
  return handleJson<QuizSetSummary[]>(res);
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const res = await fetch(`${getApiBase()}/api/quizzes/stats`);
  return handleJson<DashboardStats>(res);
}

export async function getQuiz(quizId: string): Promise<QuizSet> {
  const res = await fetch(`${getApiBase()}/api/quizzes/${quizId}`);
  return handleJson<QuizSet>(res);
}

export async function deleteQuiz(quizId: string): Promise<void> {
  const res = await fetch(`${getApiBase()}/api/quizzes/${quizId}`, {
    method: "DELETE",
  });
  await handleJson(res);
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
  const res = await fetch(`${getApiBase()}/api/quizzes/${quizId}/attempts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson<QuizAttempt>(res);
}

export async function getSettings(): Promise<AppSettings> {
  const res = await fetch(`${getApiBase()}/api/settings`);
  return handleJson<AppSettings>(res);
}

export async function updateSettings(settings: AppSettings): Promise<AppSettings> {
  const res = await fetch(`${getApiBase()}/api/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  return handleJson<AppSettings>(res);
}

export async function getProviders(): Promise<ProvidersResponse> {
  const res = await fetch(`${getApiBase()}/api/settings/providers`);
  return handleJson<ProvidersResponse>(res);
}

export async function listJourneys(): Promise<JourneySummary[]> {
  const res = await fetch(`${getApiBase()}/api/journeys`);
  return handleJson<JourneySummary[]>(res);
}

export async function getJourney(journeyId: string): Promise<Journey> {
  const res = await fetch(`${getApiBase()}/api/journeys/${journeyId}`);
  return handleJson<Journey>(res);
}

export async function deleteJourney(journeyId: string): Promise<void> {
  const res = await fetch(`${getApiBase()}/api/journeys/${journeyId}`, {
    method: "DELETE",
  });
  await handleJson(res);
}

export async function createJourney(payload: {
  title?: string;
  source_text: string;
  source_sections?: SourceSection[];
  source_mode: SourceMode;
  difficulty: Difficulty;
  question_type: QuestionTypeMode;
  question_types?: QuestionTypeItem[];
  visual_mode: VisualMode;
  questions_per_stage: number;
  custom_instructions: string;
  pdf_images: ExtractedImage[];
}): Promise<Journey> {
  const res = await fetch(`${getApiBase()}/api/journeys`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson<Journey>(res);
}

export async function startJourneyStage(
  journeyId: string,
  stageId: string
): Promise<QuizSet> {
  const res = await fetch(
    `${getApiBase()}/api/journeys/${journeyId}/stages/${stageId}/start`,
    { method: "POST" }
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
  const res = await fetch(
    `${getApiBase()}/api/journeys/${journeyId}/stages/${stageId}/complete`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleJson<Journey>(res);
}
