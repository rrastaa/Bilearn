from typing import Literal, Optional
from pydantic import BaseModel, Field


SourceMode = Literal["strict", "enriched"]
Difficulty = Literal["easy", "medium", "hard", "mixed"]
QuestionTypeItem = Literal["mcq", "true_false", "short_answer", "essay"]
QuestionTypeMode = str
VisualMode = Literal["auto", "charts_svg", "pdf_only", "none"]
VisualKind = Literal["matplotlib", "svg", "pdf_image"]
AIProvider = Literal["gemini", "groq", "openrouter", "ollama", "custom"]
UILanguage = Literal["id", "en"]
OutputLanguage = Literal["auto", "id", "en"]


class ExtractedImage(BaseModel):
    id: str
    url: str
    page: int
    source_file: str
    caption_hint: str = ""
    width: int = 0
    height: int = 0


class SourceSection(BaseModel):
    name: str
    text: str
    char_count: int = 0


class ParsedDocumentResult(BaseModel):
    combined_text: str
    char_count: int
    total_pages: int = 0
    file_names: list[str]
    source_sections: list[SourceSection] = Field(default_factory=list)
    pdf_images: list[ExtractedImage] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class QuizQuestion(BaseModel):
    id: str
    question: str
    question_type: Literal["mcq", "true_false", "short_answer", "essay"] = "mcq"
    options: list[str] = Field(default_factory=list)
    correct_index: int = 0
    model_answer: Optional[str] = None
    accepted_answers: list[str] = Field(default_factory=list)
    rubric_points: list[str] = Field(default_factory=list)
    explanation: str
    source_excerpt: Optional[str] = None
    topic_title: Optional[str] = None
    visual_kind: Optional[VisualKind] = None
    visual_data_url: Optional[str] = None
    visual_urls: list[str] = Field(default_factory=list)
    visual_svg: Optional[str] = None
    visual_caption: Optional[str] = None
    explanation_images: list[str] = Field(default_factory=list)


class QuizSet(BaseModel):
    id: str
    title: str
    source_mode: SourceMode = "strict"
    source_summary: str = ""
    difficulty: Difficulty = "medium"
    question_type: QuestionTypeMode = "mixed"
    questions: list[QuizQuestion] = Field(default_factory=list)
    best_score: int = 0
    best_accuracy: float = 0.0
    play_count: int = 0
    created_at: str
    updated_at: str


class QuizSetSummary(BaseModel):
    id: str
    title: str
    source_mode: SourceMode
    source_summary: str
    difficulty: Difficulty
    question_type: QuestionTypeMode
    question_count: int
    best_score: int
    best_accuracy: float
    play_count: int
    created_at: str
    updated_at: str


class DashboardStats(BaseModel):
    total_quizzes: int = 0
    total_questions_answered: int = 0
    total_attempts: int = 0
    average_accuracy: float = 0.0
    highest_score: int = 0
    today_questions_answered: int = 0
    daily_streak: int = 0
    recent_quizzes: list[QuizSetSummary] = Field(default_factory=list)
    weak_quizzes: list[QuizSetSummary] = Field(default_factory=list)


class BlueprintTopic(BaseModel):
    id: str
    title: str
    key_points: list[str] = Field(default_factory=list)
    question_count: int = 3
    suggest_visual: bool = False
    enabled: bool = True
    source_name: Optional[str] = None


class QuizBlueprint(BaseModel):
    suggested_title: str
    total_questions: int
    summary: str
    pdf_image_count: int = 0
    topics: list[BlueprintTopic] = Field(default_factory=list)


class BlueprintRequest(BaseModel):
    source_text: str
    source_sections: list[SourceSection] = Field(default_factory=list)
    source_mode: SourceMode = "strict"
    difficulty: Difficulty = "medium"
    question_type: QuestionTypeMode = "mixed"
    question_types: list[QuestionTypeItem] = Field(default_factory=lambda: ["mcq", "true_false"])
    visual_mode: VisualMode = "auto"
    custom_instructions: str = ""
    pdf_images: list[ExtractedImage] = Field(default_factory=list)
    output_language: Optional[OutputLanguage] = None


class GenerateQuizRequest(BaseModel):
    title: Optional[str] = None
    source_text: str
    source_sections: list[SourceSection] = Field(default_factory=list)
    source_mode: SourceMode = "strict"
    difficulty: Difficulty = "medium"
    question_type: QuestionTypeMode = "mixed"
    question_types: list[QuestionTypeItem] = Field(default_factory=lambda: ["mcq", "true_false"])
    visual_mode: VisualMode = "auto"
    question_count: int = 10
    custom_instructions: str = ""
    pdf_images: list[ExtractedImage] = Field(default_factory=list)
    blueprint: Optional[QuizBlueprint] = None
    existing_questions: list[QuizQuestion] = Field(default_factory=list)
    start_batch: int = 1
    output_language: Optional[OutputLanguage] = None


class AttemptAnswer(BaseModel):
    question_id: str
    selected_index: Optional[int] = None
    correct_index: int = 0
    is_correct: bool
    time_spent_ms: int = 0
    points_earned: int = 0
    essay_answer: Optional[str] = None
    essay_score_pct: Optional[int] = None
    essay_feedback: Optional[str] = None


class GradeEssayRequest(BaseModel):
    question: str
    user_answer: str
    model_answer: str = ""
    rubric_points: list[str] = Field(default_factory=list)
    source_excerpt: Optional[str] = None
    output_language: Optional[OutputLanguage] = None


class GradeEssayResponse(BaseModel):
    score_pct: int
    is_pass: bool
    feedback: str
    matched_rubric: list[bool] = Field(default_factory=list)
    graded_by: Literal["ai", "manual"] = "ai"


class CreateAttemptRequest(BaseModel):
    score: int
    correct_count: int
    total_count: int
    max_streak: int
    answers: list[AttemptAnswer] = Field(default_factory=list)


class QuizAttempt(BaseModel):
    id: str
    quiz_id: str
    score: int
    correct_count: int
    total_count: int
    max_streak: int
    answers: list[AttemptAnswer] = Field(default_factory=list)
    completed_at: str


class AppSettings(BaseModel):
    display_name: str = ""
    daily_goal_questions: int = 10
    source_mode: SourceMode = "strict"
    question_count: int = 10
    visual_mode: VisualMode = "auto"
    difficulty: Difficulty = "medium"
    question_type: QuestionTypeMode = "mixed"
    question_types: list[QuestionTypeItem] = Field(default_factory=lambda: ["mcq", "true_false"])
    timer_seconds: int = 30  # 0 = Tanpa Timer
    speed_scoring: bool = True
    sfx_enabled: bool = True
    instant_explanation: bool = True
    ai_provider: AIProvider = "gemini"
    ai_model: str = "gemini-3.5-flash-lite"
    custom_api_key: str = ""
    custom_base_url: str = ""
    ollama_base_url: str = "http://localhost:11434"
    ui_language: UILanguage = "id"
    output_language: OutputLanguage = "auto"


class JourneyStage(BaseModel):
    id: str
    journey_id: str
    stage_order: int
    title: str
    stage_type: Literal["regular", "boss"] = "regular"
    summary: str = ""
    key_points: list[str] = Field(default_factory=list)
    question_count: int = 8
    quiz_id: Optional[str] = None
    status: Literal["locked", "unlocked", "completed"] = "locked"
    stars: int = 0
    best_accuracy: float = 0.0
    best_score: int = 0
    play_count: int = 0


class Journey(BaseModel):
    id: str
    title: str
    summary: str = ""
    source_mode: SourceMode = "strict"
    difficulty: Difficulty = "medium"
    question_type: QuestionTypeMode = "mcq,true_false"
    visual_mode: VisualMode = "auto"
    questions_per_stage: int = 8
    total_stages: int = 0
    completed_stages: int = 0
    total_stars: int = 0
    max_stars: int = 0
    stages: list[JourneyStage] = Field(default_factory=list)
    created_at: str
    updated_at: str


class JourneySummary(BaseModel):
    id: str
    title: str
    summary: str = ""
    total_stages: int = 0
    completed_stages: int = 0
    total_stars: int = 0
    max_stars: int = 0
    next_stage_order: int = 1
    next_stage_title: str = ""
    created_at: str
    updated_at: str


class CreateJourneyRequest(BaseModel):
    title: Optional[str] = None
    source_text: str
    source_sections: list[SourceSection] = Field(default_factory=list)
    source_mode: SourceMode = "strict"
    difficulty: Difficulty = "medium"
    question_type: QuestionTypeMode = "mcq,true_false"
    question_types: list[QuestionTypeItem] = Field(default_factory=lambda: ["mcq", "true_false"])
    visual_mode: VisualMode = "auto"
    questions_per_stage: int = 8
    stage_count: int = 0
    custom_instructions: str = ""
    pdf_images: list[ExtractedImage] = Field(default_factory=list)
    output_language: Optional[OutputLanguage] = None


class CompleteStageRequest(BaseModel):
    score: int
    correct_count: int
    total_count: int
    max_streak: int
    answers: list[AttemptAnswer] = Field(default_factory=list)
