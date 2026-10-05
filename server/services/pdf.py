"""Extract and clean selectable text from a PDF."""

from __future__ import annotations

import re
from pathlib import Path

import fitz

from schemas import PageRecord

READABLE_MIN_CHARS = 200

_HYPHEN_BREAK = re.compile(r"(\w)-\s*\n\s*(\w)")
_MULTI_SPACE = re.compile(r"[ \t]+")


def clean_page_text(raw: str) -> str:
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    # PDFs often split words with a hyphen at the end of a line.
    text = _HYPHEN_BREAK.sub(r"\1\2", text)
    paragraphs = re.split(r"\n\s*\n", text)
    cleaned: list[str] = []
    for paragraph in paragraphs:
        collapsed = paragraph.replace("\n", " ")
        collapsed = _MULTI_SPACE.sub(" ", collapsed).strip()
        if collapsed:
            cleaned.append(collapsed)
    return "\n\n".join(cleaned)


def extract_pages(pdf_path: Path) -> list[PageRecord]:
    document = fitz.open(pdf_path)
    try:
        pages: list[PageRecord] = []
        for index, page in enumerate(document, start=1):
            text = clean_page_text(page.get_text("text") or "")
            char_count = len(text)
            pages.append(
                PageRecord(
                    page_number=index,
                    text=text,
                    char_count=char_count,
                    readable=char_count >= READABLE_MIN_CHARS,
                )
            )
        return pages
    finally:
        document.close()


def title_from_pdf(pdf_path: Path, fallback_filename: str) -> str:
    document = fitz.open(pdf_path)
    try:
        meta = document.metadata or {}
        title = str(meta.get("title") or "").strip()
        if title:
            return title
    finally:
        document.close()
    return Path(fallback_filename).stem or "Untitled book"
