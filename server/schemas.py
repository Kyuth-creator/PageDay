from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class PageRecord(BaseModel):
    page_number: int
    text: str
    char_count: int
    readable: bool


class Chapter(BaseModel):
    title: str
    start_page: int


class ChapterProgress(Chapter):
    completed_pages: int
    total_pages: int


class QuizQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=500)
    choices: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str = Field(min_length=1, max_length=300)

    @field_validator("question", "explanation", mode="before")
    @classmethod
    def trim_text(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("choices")
    @classmethod
    def validate_choices(cls, choices: list[str]) -> list[str]:
        normalized = [choice.strip().casefold() for choice in choices]
        if any(not choice for choice in normalized) or len(set(normalized)) != 4:
            raise ValueError("Choices must be non-empty and distinct.")
        return [choice.strip() for choice in choices]


class PageQuiz(BaseModel):
    model_config = ConfigDict(extra="forbid")

    questions: list[QuizQuestion] = Field(min_length=3, max_length=3)


class PageCompletion(BaseModel):
    score: int = Field(ge=0, le=3)


class BookMeta(BaseModel):
    id: str
    title: str
    author: str = ""
    filename: str
    page_count: int
    readable_page_count: int
    chapter_count: int = 0
    detection_version: int = 0
    text_version: int = 0
    created_at: datetime


class Streak(BaseModel):
    current: int = 0
    longest: int = 0
    last_completed_date: str | None = None


class BookProgress(BaseModel):
    completed_pages: list[int] = Field(default_factory=list)
    current_page: int = 1


class PageCompletionResult(BaseModel):
    book_progress: BookProgress
    streak: Streak
    previous_streak: int
    streak_increased: bool
    streak_mode: Literal["testing", "daily"]


class Settings(BaseModel):
    streak_mode: Literal["testing", "daily"] = "testing"
    quiz_mode: bool = True
    reading_view: Literal["page", "scroll"] = "page"


class SettingsUpdate(BaseModel):
    quiz_mode: bool | None = Field(default=None, strict=True)
    streak_mode: Literal["testing", "daily"] | None = None
    reading_view: Literal["page", "scroll"] | None = None

    @model_validator(mode="after")
    def require_setting(self) -> "SettingsUpdate":
        if (
            self.quiz_mode is None
            and self.streak_mode is None
            and self.reading_view is None
        ):
            raise ValueError("At least one setting must be provided.")
        return self


class Progress(BaseModel):
    streak: Streak = Field(default_factory=Streak)
    books: dict[str, BookProgress] = Field(default_factory=dict)
    settings: Settings = Field(default_factory=Settings)


class BookSummary(BaseModel):
    id: str
    title: str
    author: str = ""
    filename: str
    page_count: int
    readable_page_count: int
    chapter_count: int = 0
    created_at: datetime
    completed_count: int
    current_page: int
    custom_cover: bool = False


class ProgressResponse(Progress):
    pass
