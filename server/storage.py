"""File-backed storage with a process lock and atomic replaces."""

from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import tempfile
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel

from schemas import BookMeta, BookProgress, Chapter, PageRecord, PageQuiz, Progress

T = TypeVar("T", bound=BaseModel)
CHAPTER_DETECTION_VERSION = 4

_lock = threading.Lock()
_cover_locks_guard = threading.Lock()
_cover_locks: dict[str, threading.Lock] = {}

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
USERS_DIR = DATA_DIR / "users"

# No 0/O or 1/I/L, so a code is easy to copy by hand.
_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
_DEVICE_CODE = re.compile(f"[{_CODE_ALPHABET}]{{4}}(?:-[{_CODE_ALPHABET}]{{4}}){{2}}")
_current_user: ContextVar[str] = ContextVar("current_user")


def new_device_code() -> str:
    return "-".join(
        "".join(secrets.choice(_CODE_ALPHABET) for _ in range(4)) for _ in range(3)
    )


def is_device_code(value: str) -> bool:
    # The code names a folder, so nothing else may get through.
    return _DEVICE_CODE.fullmatch(value) is not None


@contextmanager
def use_user(code: str) -> Iterator[None]:
    if not is_device_code(code):
        raise ValueError("Invalid device code.")
    token = _current_user.set(code)
    try:
        yield
    finally:
        _current_user.reset(token)


def user_exists(code: str) -> bool:
    return is_device_code(code) and (USERS_DIR / code).is_dir()


def list_user_codes() -> list[str]:
    if not USERS_DIR.is_dir():
        return []
    return sorted(path.name for path in USERS_DIR.iterdir() if user_exists(path.name))


def _user_dir() -> Path:
    return USERS_DIR / _current_user.get()


def _books_dir() -> Path:
    return _user_dir() / "books"


def _progress_path() -> Path:
    return _user_dir() / "progress.json"


def migrate_shared_data() -> str | None:
    """Move data saved before per-device folders into a new folder; return its code."""
    old_paths = [
        path for path in (DATA_DIR / "books", DATA_DIR / "progress.json") if path.exists()
    ]
    if not old_paths or list_user_codes():
        return None
    code = new_device_code()
    folder = USERS_DIR / code
    folder.mkdir(parents=True)
    for path in old_paths:
        os.rename(path, folder / path.name)
    _atomic_write_bytes(DATA_DIR / "recovery-code.txt", f"{code}\n".encode())
    return code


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


def _atomic_copy_file(source: Path, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp-", dir=destination.parent)
    try:
        with os.fdopen(fd, "wb") as target, source.open("rb") as source_file:
            shutil.copyfileobj(source_file, target)
            target.flush()
            os.fsync(target.fileno())
        os.replace(tmp_name, destination)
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
    return _books_dir() / book_id


def book_cover_lock(book_id: str) -> threading.Lock:
    with _cover_locks_guard:
        return _cover_locks.setdefault(book_id, threading.Lock())


def ensure_layout() -> None:
    USERS_DIR.mkdir(parents=True, exist_ok=True)


def load_progress() -> Progress:
    with _lock:
        raw = _read_json(_progress_path())
        if raw is None:
            return Progress()
        return Progress.model_validate(raw)


def save_progress(progress: Progress) -> None:
    with _lock:
        _write_json(_progress_path(), progress.model_dump())


def save_book(
    meta: BookMeta,
    pages: list[PageRecord],
    chapters: list[Chapter],
    cover_jpeg: bytes | None = None,
    source_pdf_path: Path | None = None,
) -> None:
    folder = _book_dir(meta.id)
    with _lock:
        folder.mkdir(parents=True, exist_ok=True)
        _write_json(folder / "pages.json", [page.model_dump() for page in pages])
        _write_json(
            folder / "chapters.json",
            {
                "detection_version": CHAPTER_DETECTION_VERSION,
                "chapters": [chapter.model_dump() for chapter in chapters],
            },
        )
        _write_json(folder / "quizzes.json", {})
        meta_data = meta.model_dump()
        meta_data["detection_version"] = CHAPTER_DETECTION_VERSION
        _write_json(folder / "meta.json", meta_data)
        if cover_jpeg is not None:
            _atomic_write_bytes(folder / "cover.jpg", cover_jpeg)
        if source_pdf_path is not None:
            _atomic_copy_file(source_pdf_path, folder / "source.pdf")


def book_cover_path(book_id: str) -> Path | None:
    path = _book_dir(book_id) / "cover.jpg"
    with _lock:
        return path if path.is_file() else None


def book_source_pdf_path(book_id: str) -> Path | None:
    path = _book_dir(book_id) / "source.pdf"
    with _lock:
        return path if path.is_file() else None


def save_book_cover(book_id: str, cover_jpeg: bytes) -> None:
    path = _book_dir(book_id) / "cover.jpg"
    with _lock:
        if not path.parent.is_dir():
            raise FileNotFoundError(f"Book directory does not exist: {book_id}")
        _atomic_write_bytes(path, cover_jpeg)


def mark_custom_cover(book_id: str) -> None:
    with _lock:
        (_book_dir(book_id) / "cover.custom").touch()


def has_custom_cover(book_id: str) -> bool:
    return (_book_dir(book_id) / "cover.custom").is_file()


def delete_book_cover(book_id: str) -> None:
    with _lock:
        (_book_dir(book_id) / "cover.jpg").unlink(missing_ok=True)
        (_book_dir(book_id) / "cover.custom").unlink(missing_ok=True)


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


def save_book_pages(book_id: str, pages: list[PageRecord]) -> None:
    folder = _book_dir(book_id)
    with _lock:
        if not folder.is_dir():
            raise FileNotFoundError(f"Book directory does not exist: {book_id}")
        _write_json(folder / "pages.json", [page.model_dump() for page in pages])
        meta_raw = _read_json(folder / "meta.json")
        if not isinstance(meta_raw, dict):
            raise FileNotFoundError(f"Book metadata does not exist: {book_id}")
        meta_raw["readable_page_count"] = sum(page.readable for page in pages)
        _write_json(folder / "meta.json", meta_raw)


def save_book_text(
    book_id: str,
    pages: list[PageRecord],
    chapters: list[Chapter],
    text_version: int,
) -> None:
    folder = _book_dir(book_id)
    with _lock:
        if not folder.is_dir():
            raise FileNotFoundError(f"Book directory does not exist: {book_id}")
        _write_json(folder / "pages.json", [page.model_dump() for page in pages])
        _write_json(
            folder / "chapters.json",
            {
                "detection_version": CHAPTER_DETECTION_VERSION,
                "chapters": [chapter.model_dump() for chapter in chapters],
            },
        )
        _write_json(folder / "quizzes.json", {})
        meta_raw = _read_json(folder / "meta.json")
        if not isinstance(meta_raw, dict):
            raise FileNotFoundError(f"Book metadata does not exist: {book_id}")
        meta_raw["readable_page_count"] = sum(page.readable for page in pages)
        meta_raw["chapter_count"] = len(chapters)
        meta_raw["detection_version"] = CHAPTER_DETECTION_VERSION
        meta_raw["text_version"] = text_version
        _write_json(folder / "meta.json", meta_raw)


def load_book_chapters(book_id: str) -> tuple[int | None, list[Chapter] | None]:
    path = _book_dir(book_id) / "chapters.json"
    with _lock:
        raw = _read_json(path)
    if raw is None:
        return None, None
    if isinstance(raw, list):
        return None, [Chapter.model_validate(chapter) for chapter in raw]
    if not isinstance(raw, dict) or not isinstance(raw.get("chapters"), list):
        return None, None
    version = raw.get("detection_version")
    return (
        version if isinstance(version, int) else None,
        [Chapter.model_validate(chapter) for chapter in raw["chapters"]],
    )


def save_book_chapters(book_id: str, chapters: list[Chapter]) -> None:
    folder = _book_dir(book_id)
    with _lock:
        if not folder.is_dir():
            raise FileNotFoundError(f"Book directory does not exist: {book_id}")
        _write_json(
            folder / "chapters.json",
            {
                "detection_version": CHAPTER_DETECTION_VERSION,
                "chapters": [chapter.model_dump() for chapter in chapters],
            },
        )
        meta_raw = _read_json(folder / "meta.json")
        if not isinstance(meta_raw, dict):
            raise FileNotFoundError(f"Book metadata does not exist: {book_id}")
        meta_raw["chapter_count"] = len(chapters)
        meta_raw["detection_version"] = CHAPTER_DETECTION_VERSION
        _write_json(folder / "meta.json", meta_raw)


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
        metas: list[BookMeta] = []
        books_dir = _books_dir()
        if not books_dir.exists():
            return metas
        for folder in sorted(books_dir.iterdir()):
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
        raw = _read_json(_progress_path())
        if raw is not None:
            progress = Progress.model_validate(raw)
            progress.books.pop(book_id, None)
            _write_json(_progress_path(), progress.model_dump())
        return True


def book_progress_for(progress: Progress, book_id: str) -> BookProgress:
    return progress.books.get(book_id, BookProgress())
