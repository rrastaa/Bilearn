export type SourceMode = "strict" | "enriched";
export type Difficulty = "easy" | "medium" | "hard" | "mixed";
export type QuestionTypeItem = "mcq" | "true_false" | "short_answer" | "essay";
export type QuestionTypeMode = string;
export type VisualMode = "auto" | "charts_svg" | "pdf_only" | "none";
export type VisualKind = "matplotlib" | "svg" | "pdf_image";
export type AIProvider = "gemini" | "groq" | "openrouter" | "ollama" | "custom";
export type UILanguage = "id" | "en";
export type OutputLanguage = "auto" | "id" | "en";

export interface ExtractedImage {
  id: string;
  url: string;
  page: number;
  source_file: string;
  caption_hint: string;
  width: number;
  height: number;
}

export interface SourceSection {
  name: string;
  text: string;
  char_count: number;
}

export interface ParsedDocumentResult {
  combined_text: string;
  char_count: number;
  total_pages?: number;
  file_names: string[];
  source_sections?: SourceSection[];
  pdf_images: ExtractedImage[];
  warnings: string[];
}

export interface QuizQuestion {
  id: string;
  question: string;
  question_type: "mcq" | "true_false" | "short_answer" | "essay";
  options: string[];
  correct_index: number;
  model_answer?: string | null;
  accepted_answers?: string[];
  rubric_points?: string[];
  explanation: string;
  source_excerpt?: string | null;
  topic_title?: string | null;
  visual_kind?: VisualKind | null;
  visual_data_url?: string | null;
  visual_urls?: string[];
  visual_svg?: string | null;
  visual_caption?: string | null;
  explanation_images?: string[];
}

export interface QuizSet {
  id: string;
  title: string;
  source_mode: SourceMode;
  source_summary: string;
  difficulty: Difficulty;
  question_type: QuestionTypeMode;
  questions: QuizQuestion[];
  best_score: number;
  best_accuracy: number;
  play_count: number;
  created_at: string;
  updated_at: string;
}

export interface QuizSetSummary {
  id: string;
  title: string;
  source_mode: SourceMode;
  source_summary: string;
  difficulty: Difficulty;
  question_type: QuestionTypeMode;
  question_count: number;
  best_score: number;
  best_accuracy: number;
  play_count: number;
  created_at: string;
  updated_at: string;
}

export interface BlueprintTopic {
  id: string;
  title: string;
  key_points: string[];
  question_count: number;
  suggest_visual: boolean;
  enabled: boolean;
  source_name?: string | null;
}

export interface QuizBlueprint {
  suggested_title: string;
  total_questions: number;
  summary: string;
  pdf_image_count: number;
  topics: BlueprintTopic[];
}

export interface AttemptAnswer {
  question_id: string;
  selected_index: number | null;
  correct_index: number;
  is_correct: boolean;
  time_spent_ms: number;
  points_earned: number;
  essay_answer?: string | null;
  essay_score_pct?: number | null;
  essay_feedback?: string | null;
}

export interface GradeEssayResponse {
  score_pct: number;
  is_pass: boolean;
  feedback: string;
  matched_rubric: boolean[];
  graded_by: "ai" | "manual";
}

export interface QuizAttempt {
  id: string;
  quiz_id: string;
  score: number;
  correct_count: number;
  total_count: number;
  max_streak: number;
  answers: AttemptAnswer[];
  completed_at: string;
}

export interface DashboardStats {
  total_quizzes: number;
  total_questions_answered: number;
  total_attempts: number;
  average_accuracy: number;
  highest_score: number;
  today_questions_answered: number;
  daily_streak: number;
  recent_quizzes: QuizSetSummary[];
  weak_quizzes: QuizSetSummary[];
}

export type TimerMode = "per_question" | "total";

export interface AppSettings {
  display_name?: string;
  daily_goal_questions?: number;
  source_mode: SourceMode;
  question_count: number;
  visual_mode: VisualMode;
  difficulty: Difficulty;
  question_type: QuestionTypeMode;
  question_types?: QuestionTypeItem[];
  timer_seconds: number;
  timer_mode?: TimerMode;
  speed_scoring: boolean;
  sfx_enabled: boolean;
  instant_explanation: boolean;
  ai_provider: AIProvider;
  ai_model: string;
  custom_api_key: string;
  custom_base_url?: string;
  ollama_base_url: string;
  ui_language?: UILanguage;
  output_language?: OutputLanguage;
}

export interface PlayConfig {
  timer_seconds: number;
  timer_mode?: TimerMode;
  speed_scoring: boolean;
  sfx_enabled: boolean;
  instant_explanation: boolean;
}

export interface ProviderInfo {
  label: string;
  models: string[];
  requires_key: boolean;
}

export interface ProvidersResponse {
  providers: Record<AIProvider, ProviderInfo>;
  env_configured: Record<AIProvider, boolean>;
}

export interface GenerateProgressEvent {
  batch: number;
  total_batches: number;
  label: string;
  generated_so_far: number;
  target_total: number;
  message: string;
}

export interface JourneyStage {
  id: string;
  journey_id: string;
  stage_order: number;
  title: string;
  stage_type: "regular" | "boss";
  summary: string;
  key_points: string[];
  question_count: number;
  quiz_id?: string | null;
  status: "locked" | "unlocked" | "completed";
  stars: number;
  best_accuracy: number;
  best_score: number;
  play_count: number;
}

export interface Journey {
  id: string;
  title: string;
  summary: string;
  source_mode: SourceMode;
  difficulty: Difficulty;
  question_type: QuestionTypeMode;
  visual_mode: VisualMode;
  questions_per_stage: number;
  total_stages: number;
  completed_stages: number;
  total_stars: number;
  max_stars: number;
  stages: JourneyStage[];
  created_at: string;
  updated_at: string;
}

export interface JourneySummary {
  id: string;
  title: string;
  summary: string;
  total_stages: number;
  completed_stages: number;
  total_stars: number;
  max_stars: number;
  next_stage_order: number;
  next_stage_title: string;
  created_at: string;
  updated_at: string;
}

export interface AuthUser {
  id: string;
  username?: string | null;
  email?: string | null;
  display_name: string;
  provider: "email" | "google" | "apple" | "guest" | string;
  avatar_url?: string | null;
  is_guest: boolean;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface AuthProvidersConfig {
  google_configured: boolean;
  apple_configured: boolean;
  google_client_id?: string;
  apple_client_id?: string;
  supabase_url?: string;
}

export interface FriendItem {
  id: string;
  username?: string | null;
  display_name: string;
  email?: string | null;
  avatar_url?: string | null;
  created_at?: string;
}

export interface UserSearchItem {
  id: string;
  username?: string | null;
  display_name: string;
  avatar_url?: string | null;
  relation: "none" | "accepted" | "pending_out" | "pending_in";
}

export interface FriendRequestItem extends FriendItem {
  request_id: string;
}

export interface FriendsListResponse {
  my_code: string;
  my_username?: string | null;
  friends: FriendItem[];
  incoming_requests?: FriendRequestItem[];
  outgoing_requests?: FriendRequestItem[];
}

export interface FriendProfileResponse {
  user: FriendItem;
  stats: {
    total_quizzes: number;
    total_questions_answered: number;
    average_accuracy: number;
    highest_score: number;
    daily_streak: number;
  };
  quizzes: {
    id: string;
    title: string;
    source_summary: string;
    difficulty: string;
    question_count: number;
    created_at: string;
  }[];
}

export interface SharedQuizPreview {
  share_code: string;
  owner_name: string;
  quiz: QuizSet;
}

export interface ShareInboxItem {
  share_code: string;
  quiz_id: string;
  quiz_title: string;
  question_count: number;
  sender_name: string;
  created_at: string;
}
