from __future__ import annotations

from datetime import datetime, timezone
import logging
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, status
import pymupdf

from schemas import BookMeta, BookProgress, BookSummary, Chapter, PageRecord
from services.pdf import (
    detect_chapters,
    detect_chapters_from_pages,
    extract_pages,
    mark_contents_pages,
    pdf_metadata,
    render_cover_jpeg,
)
import storage

logger = logging.getLogger(__name__)


def _redetect_chapters(book_id: str, pages: list[PageRecord]) -> list[Chapter]:
    """Re-detect chapters the way upload does; use saved text if the PDF is unusable."""
    source_pdf_path = storage.book_source_pdf_path(book_id)
    if source_pdf_path is not None:
        try:
            return detect_chapters(source_pdf_path, pages)
        except (OSError, pymupdf.FileDataError, RuntimeError, ValueError) as error:
            logger.warning("Could not read source PDF for book %s: %s", book_id, error)
    return detect_chapters_from_pages(pages)


def list_books() -> list[BookSummary]:
    progress = storage.load_progress()
    summaries: list[BookSummary] = []
    for meta in storage.list_book_metas():
        book_progress = storage.book_progress_for(progress, meta.id)
        summaries.append(
            BookSummary(
                id=meta.id,
                title=meta.title,
                author=meta.author,
                filename=meta.filename,
                page_count=meta.page_count,
                readable_page_count=meta.readable_page_count,
                chapter_count=meta.chapter_count,
                created_at=meta.created_at,
                completed_count=len(book_progress.completed_pages),
                current_page=book_progress.current_page,
                custom_cover=storage.has_custom_cover(meta.id),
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

    pages, _ = mark_contents_pages(pages)
    readable_pages = [page for page in pages if page.readable]
    if not readable_pages:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "This PDF looks like a scan (almost no selectable text). "
                "OCR is not supported yet — try a PDF with real text."
            ),
        )

    chapters = detect_chapters(pdf_path, pages)
    pdf_info = pdf_metadata(pdf_path, filename)
    meta = BookMeta(
        id=uuid4().hex,
        title=pdf_info.title,
        author=pdf_info.author,
        filename=filename,
        page_count=len(pages),
        readable_page_count=len(readable_pages),
        chapter_count=len(chapters),
        detection_version=storage.CHAPTER_DETECTION_VERSION,
        text_version=1,
        created_at=datetime.now(timezone.utc),
    )
    try:
        cover_jpeg = render_cover_jpeg(pdf_path)
    except (pymupdf.FileDataError, RuntimeError, ValueError) as error:
        logger.warning("Could not render cover for uploaded book %s: %s", filename, error)
        cover_jpeg = None
    storage.save_book(
        meta,
        pages,
        chapters,
        cover_jpeg=cover_jpeg,
        source_pdf_path=pdf_path,
    )
    return meta


def migrate_contents_pages() -> None:
    progress = storage.load_progress()
    progress_changed = False
    for meta in storage.list_book_metas():
        text_updated = False
        source_pdf_path = storage.book_source_pdf_path(meta.id)
        if meta.text_version < 1 and source_pdf_path is not None:
            pages = extract_pages(source_pdf_path)
            updated_pages, contents_pages = mark_contents_pages(pages)
            chapters = detect_chapters(source_pdf_path, updated_pages)
            storage.save_book_text(meta.id, updated_pages, chapters, text_version=1)
            text_updated = True
            newly_hidden = False
        else:
            if meta.text_version < 1:
                logger.warning(
                    "Cannot re-extract book %s: source PDF is missing; re-upload is required.",
                    meta.title,
                )
            pages = storage.load_book_pages(meta.id)
            updated_pages, contents_pages = mark_contents_pages(pages)
            newly_hidden = any(
                page.readable and page.page_number in contents_pages
                for page in pages
            )

        readable_page_count = sum(page.readable for page in updated_pages)
        if not text_updated and (
            newly_hidden
            or meta.readable_page_count != readable_page_count
        ):
            storage.save_book_pages(meta.id, updated_pages)
        if not text_updated and newly_hidden:
            storage.save_book_chapters(meta.id, _redetect_chapters(meta.id, updated_pages))
        if not contents_pages and not text_updated:
            continue

        book_progress = progress.books.get(meta.id)
        if book_progress is None:
            book_progress = BookProgress(
                current_page=next(
                    (page.page_number for page in pages if page.readable),
                    1,
                )
            )
        completed_pages = [
            page_number
            for page_number in book_progress.completed_pages
            if page_number not in contents_pages
        ]
        readable_pages = [page.page_number for page in updated_pages if page.readable]
        current_page = book_progress.current_page
        if current_page in contents_pages:
            current_page = next(
                (
                    page_number
                    for page_number in readable_pages
                    if page_number > current_page
                    and page_number not in completed_pages
                ),
                next(
                    (page_number for page_number in readable_pages if page_number not in completed_pages),
                    readable_pages[-1] if readable_pages else 1,
                ),
            )
        if (
            completed_pages != book_progress.completed_pages
            or current_page != book_progress.current_page
        ):
            progress.books[meta.id] = BookProgress(
                completed_pages=completed_pages,
                current_page=current_page,
            )
            progress_changed = True

    if progress_changed:
        storage.save_progress(progress)


def ensure_book_cover(book_id: str) -> Path | None:
    with storage.book_cover_lock(book_id):
        cover_path = storage.book_cover_path(book_id)
        if cover_path is not None:
            return cover_path

        source_pdf_path = storage.book_source_pdf_path(book_id)
        if source_pdf_path is None:
            logger.warning(
                "Cannot regenerate missing cover for book %s: source PDF is missing.",
                book_id,
            )
            return None

        try:
            cover_jpeg = render_cover_jpeg(source_pdf_path)
        except (OSError, pymupdf.FileDataError, RuntimeError, ValueError) as error:
            logger.warning("Could not regenerate cover for book %s: %s", book_id, error)
            return None
        if cover_jpeg is None:
            logger.warning(
                "Could not regenerate cover for book %s: source has no renderable cover.",
                book_id,
            )
            return None

        try:
            storage.save_book_cover(book_id, cover_jpeg)
        except OSError as error:
            logger.warning("Could not save regenerated cover for book %s: %s", book_id, error)
            return None
        return storage.book_cover_path(book_id)


def backfill_missing_book_covers() -> None:
    for meta in storage.list_book_metas():
        if storage.book_cover_path(meta.id) is None:
            ensure_book_cover(meta.id)


def get_book_chapters(book_id: str) -> tuple[BookMeta, list[Chapter]]:
    meta = storage.load_book_meta(book_id)
    if meta is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found.",
        )

    cached_version, chapters = storage.load_book_chapters(book_id)
    if (
        cached_version != storage.CHAPTER_DETECTION_VERSION
        or meta.detection_version != storage.CHAPTER_DETECTION_VERSION
        or chapters is None
    ):
        chapters = _redetect_chapters(book_id, storage.load_book_pages(book_id))
        storage.save_book_chapters(book_id, chapters)
        meta.chapter_count = len(chapters)
        meta.detection_version = storage.CHAPTER_DETECTION_VERSION
    return meta, chapters


def delete_book(book_id: str) -> None:
    deleted = storage.delete_book(book_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found.",
        )
