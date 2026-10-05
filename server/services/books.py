from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, status

from schemas import BookMeta, BookSummary
from services.pdf import extract_pages, title_from_pdf
import storage


def list_books() -> list[BookSummary]:
    progress = storage.load_progress()
    summaries: list[BookSummary] = []
    for meta in storage.list_book_metas():
        book_progress = storage.book_progress_for(progress, meta.id)
        summaries.append(
            BookSummary(
                id=meta.id,
                title=meta.title,
                filename=meta.filename,
                page_count=meta.page_count,
                readable_page_count=meta.readable_page_count,
                created_at=meta.created_at,
                completed_count=len(book_progress.completed_pages),
                current_page=book_progress.current_page,
            )
        )
    summaries.sort(key=lambda item: item.created_at, reverse=True)
    return summaries


def create_book(pdf_path: Path, filename: str) -> BookMeta:
    pages = extract_pages(pdf_path)
    if not pages:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This PDF has no pages.",
        )

    readable_pages = [page for page in pages if page.readable]
    if not readable_pages:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "This PDF looks like a scan (almost no selectable text). "
                "OCR is not supported yet — try a PDF with real text."
            ),
        )

    meta = BookMeta(
        id=uuid4().hex,
        title=title_from_pdf(pdf_path, filename),
        filename=filename,
        page_count=len(pages),
        readable_page_count=len(readable_pages),
        created_at=datetime.now(timezone.utc),
    )
    storage.save_book(meta, pages)
    return meta


def delete_book(book_id: str) -> None:
    deleted = storage.delete_book(book_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found.",
        )
