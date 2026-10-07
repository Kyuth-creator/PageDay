"""File-backed storage with a process lock and atomic replaces."""

from __future__ import annotations

import json
import os
import shutil
import tempfile
import threading
from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel

from schemas import BookMeta, BookProgress, PageRecord, PageQuiz, Progress

T = TypeVar("T", bound=BaseModel)

_lock = threading.Lock()

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
BOOKS_DIR = DATA_DIR / "books"
PROGRESS_PATH = DATA_DIR / "progress.json"


def _atomic_write_bytes(path: Path, payload: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def _write_json(path: Path, data: object) -> None:
    payload = json.dumps(data, indent=2, ensure_ascii=False, default=str).encode("utf-8")
    _atomic_write_bytes(path, payload)


def _read_json(path: Path) -> object | None:
    if not path.exists():
        return None
    with path.open("r", encoding="utf-8") as handle:
        return json.loads(handle.read())


def _book_dir(book_id: str) -> Path:
    return BOOKS_DIR / book_id


def ensure_layout() -> None:
    BOOKS_DIR.mkdir(parents=True, exist_ok=True)


def load_progress() -> Progress:
    with _lock:
        ensure_layout()
        raw = _read_json(PROGRESS_PATH)
        if raw is None:
            progress = Progress()
            _write_json(PROGRESS_PATH, progress.model_dump())
            return progress
        return Progress.model_validate(raw)


def save_progress(progress: Progress) -> None:
    with _lock:
        ensure_layout()
        _write_json(PROGRESS_PATH, progress.model_dump())


def save_book(meta: BookMeta, pages: list[PageRecord]) -> None:
    folder = _book_dir(meta.id)
    with _lock:
        folder.mkdir(parents=True, exist_ok=True)
        _write_json(folder / "pages.json", [page.model_dump() for page in pages])
        _write_json(folder / "quizzes.json", {})
        _write_json(folder / "meta.json", meta.model_dump())


def load_book_meta(book_id: str) -> BookMeta | None:
    path = _book_dir(book_id) / "meta.json"
    with _lock:
        raw = _read_json(path)
    if raw is None:
        return None
    return BookMeta.model_validate(raw)


def load_book_pages(book_id: str) -> list[PageRecord]:
    path = _book_dir(book_id) / "pages.json"
    with _lock:
        raw = _read_json(path)
    if raw is None:
        return []
    return [PageRecord.model_validate(page) for page in raw]


def load_cached_quiz(book_id: str, page_number: int) -> PageQuiz | None:
    path = _book_dir(book_id) / "quizzes.json"
    with _lock:
        raw = _read_json(path)
    if raw is None:
        return None
    quiz = raw.get(str(page_number))
    if quiz is None:
        return None
    return PageQuiz.model_validate(quiz)


def save_cached_quiz(book_id: str, page_number: int, quiz: PageQuiz) -> None:
    path = _book_dir(book_id) / "quizzes.json"
    with _lock:
        raw = _read_json(path) or {}
        raw[str(page_number)] = quiz.model_dump()
        _write_json(path, raw)


def list_book_metas() -> list[BookMeta]:
    with _lock:
        ensure_layout()
        metas: list[BookMeta] = []
        if not BOOKS_DIR.exists():
            return metas
        for folder in sorted(BOOKS_DIR.iterdir()):
            if not folder.is_dir():
                continue
            raw = _read_json(folder / "meta.json")
            if raw is None:
                continue
            metas.append(BookMeta.model_validate(raw))
        return metas


def delete_book(book_id: str) -> bool:
    folder = _book_dir(book_id)
    with _lock:
        if not folder.exists():
            return False
        shutil.rmtree(folder)
        raw = _read_json(PROGRESS_PATH)
        if raw is not None:
            progress = Progress.model_validate(raw)
            progress.books.pop(book_id, None)
            _write_json(PROGRESS_PATH, progress.model_dump())
        return True


def book_progress_for(progress: Progress, book_id: str) -> BookProgress:
    return progress.books.get(book_id, BookProgress())
