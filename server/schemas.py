from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class PageRecord(BaseModel):
    page_number: int
    text: str
    char_count: int
    readable: bool


class BookMeta(BaseModel):
    id: str
    title: str
    filename: str
    page_count: int
    readable_page_count: int
    created_at: datetime


class Streak(BaseModel):
    current: int = 0
    longest: int = 0
    last_completed_date: str | None = None


class BookProgress(BaseModel):
    completed_pages: list[int] = Field(default_factory=list)
    current_page: int = 1


class Settings(BaseModel):
    streak_mode: Literal["testing", "daily"] = "testing"


class Progress(BaseModel):
    streak: Streak = Field(default_factory=Streak)
    books: dict[str, BookProgress] = Field(default_factory=dict)
    settings: Settings = Field(default_factory=Settings)


class BookSummary(BaseModel):
    id: str
    title: str
    filename: str
    page_count: int
    readable_page_count: int
    created_at: datetime
    completed_count: int
    current_page: int


class ProgressResponse(Progress):
    pass
