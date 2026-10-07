from __future__ import annotations

import logging
import tempfile
import threading
from datetime import datetime, timedelta
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile, status
from google.genai.errors import APIError

import ai
from schemas import (
    BookMeta,
    BookProgress,
    BookSummary,
    PageCompletion,
    PageCompletionResult,
    PageQuiz,
    PageRecord,
    Progress,
)
from services import books as books_service
import storage

router = APIRouter()
logger = logging.getLogger(__name__)
_quiz_generation_lock = threading.Lock()

MAX_UPLOAD_BYTES = 100 * 1024 * 1024
PDF_MAGIC = b"%PDF"


@router.get("/books", response_model=list[BookSummary])
def list_books() -> list[BookSummary]:
    return books_service.list_books()


@router.get("/books/{book_id}/pages", response_model=list[PageRecord])
def list_readable_pages(book_id: str) -> list[PageRecord]:
    if storage.load_book_meta(book_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")
    return [page for page in storage.load_book_pages(book_id) if page.readable]


@router.post(
    "/books/{book_id}/pages/{page_number}/complete",
    response_model=PageCompletionResult,
)
def complete_page(
    book_id: str,
    page_number: int,
    completion: PageCompletion,
) -> PageCompletionResult:
    if completion.score < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A score of at least 2 out of 3 is required to complete this page.",
        )
    if storage.load_book_meta(book_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")

    readable_pages = [
        page.page_number
        for page in storage.load_book_pages(book_id)
        if page.readable
    ]
    if page_number not in readable_pages:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Readable page not found.",
        )

    progress = storage.load_progress()
    book_progress = storage.book_progress_for(progress, book_id)
    completed = set(book_progress.completed_pages)
    if page_number in completed:
        return PageCompletionResult(
            book_progress=book_progress,
            streak=progress.streak,
            previous_streak=progress.streak.current,
            streak_increased=False,
            streak_mode=progress.settings.streak_mode,
        )

    next_page = next((page for page in readable_pages if page not in completed), None)
    if page_number != next_page:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Finish the current page before unlocking another.",
        )

    completed.add(page_number)
    next_page = next((page for page in readable_pages if page not in completed), None)
    updated = BookProgress(
        completed_pages=sorted(completed),
        current_page=next_page if next_page is not None else page_number,
    )
    progress.books[book_id] = updated
    previous_streak = progress.streak.current
    _record_completed_page(progress)
    storage.save_progress(progress)
    return PageCompletionResult(
        book_progress=updated,
        streak=progress.streak,
        previous_streak=previous_streak,
        streak_increased=progress.streak.current > previous_streak,
        streak_mode=progress.settings.streak_mode,
    )


def _record_completed_page(progress: Progress) -> None:
    today = datetime.now().astimezone().date()
    today_string = today.isoformat()
    streak = progress.streak

    if progress.settings.streak_mode == "testing":
        streak.current += 1
    elif streak.last_completed_date == today_string:
        pass
    elif streak.last_completed_date == (today - timedelta(days=1)).isoformat():
        streak.current += 1
    else:
        streak.current = 1

    streak.longest = max(streak.longest, streak.current)
    streak.last_completed_date = today_string


@router.post(
    "/books/{book_id}/pages/{page_number}/quiz",
    response_model=PageQuiz,
)
def get_page_quiz(book_id: str, page_number: int) -> PageQuiz:
    if storage.load_book_meta(book_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")

    readable_pages = [
        item for item in storage.load_book_pages(book_id) if item.readable
    ]
    page = next(
        (item for item in readable_pages if item.page_number == page_number),
        None,
    )
    if page is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Readable page not found.",
        )

    progress = storage.load_progress()
    book_progress = storage.book_progress_for(progress, book_id)
    completed = set(book_progress.completed_pages)
    next_page = next(
        (
            item.page_number
            for item in readable_pages
            if item.page_number not in completed
        ),
        None,
    )
    if page_number not in completed and page_number != next_page:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Finish the current page before opening its quiz.",
        )

    with _quiz_generation_lock:
        cached = storage.load_cached_quiz(book_id, page_number)
        if cached is not None:
            return cached

        try:
            quiz = ai.generate_quiz(page.text)
        except ai.QuizGenerationError as error:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(error),
            ) from error
        except APIError as error:
            if error.code in (429, 503):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail=ai.AI_BUSY_MESSAGE,
                ) from error
            logger.exception(
                "Gemini quiz generation failed for book %s page %s.",
                book_id,
                page_number,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Quiz generation failed. Please try again.",
            ) from error

        storage.save_cached_quiz(book_id, page_number, quiz)
        return quiz


@router.post("/books", response_model=BookMeta)
async def upload_book(file: UploadFile = File(...)) -> BookMeta:
    filename = Path(file.filename or "book.pdf").name
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload a PDF file.",
        )

    size = 0
    header = b""
    with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
        tmp_path = Path(tmp.name)
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            if len(header) < 5:
                header += chunk[:5]
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                tmp_path.unlink(missing_ok=True)
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="That file is too large. Please upload a PDF under 100 MB.",
                )
            tmp.write(chunk)

    if size == 0 or not header.startswith(PDF_MAGIC):
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload a PDF file.",
        )

    try:
        return books_service.create_book(tmp_path, filename)
    finally:
        tmp_path.unlink(missing_ok=True)


@router.delete("/books/{book_id}")
def delete_book(book_id: str) -> dict[str, bool]:
    books_service.delete_book(book_id)
    return {"ok": True}
