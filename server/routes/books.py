from __future__ import annotations

import tempfile
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile, status

from schemas import BookMeta, BookProgress, BookSummary, PageRecord
from services import books as books_service
import storage

router = APIRouter()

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
    response_model=BookProgress,
)
def complete_page(book_id: str, page_number: int) -> BookProgress:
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
        return book_progress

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
    storage.save_progress(progress)
    return updated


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
