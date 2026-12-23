"""Extract and clean selectable text from a PDF."""

from __future__ import annotations

import re
from collections import Counter
from pathlib import Path
from statistics import median
from typing import NamedTuple

import pymupdf as fitz

from schemas import Chapter, PageRecord

READABLE_MIN_CHARS = 200
CONTENTS_SCAN_PAGE_LIMIT = 20

_HYPHEN_BREAK = re.compile(r"(\w)-\s*\n\s*(\w)")
_MULTI_SPACE = re.compile(r"[ \t]+")
COVER_WIDTH = 400
COVER_QUALITY = 85
BLANK_DARK_PIXEL_RATIO = 0.003
_CHAPTER_LINE = re.compile(
    r"^(chapter\s+(?:\d+|[ivxlcdm]+|[a-z]+))(?:\s*[:.\-–—]\s*|\s+)?(.*)$",
    re.IGNORECASE,
)
_NUMBER_ONLY_HEADING = re.compile(r"^(?:\d+|[ivxlcdm]+)[.)]?$", re.IGNORECASE)
_NAMED_HEADING = re.compile(
    r"^(prologue|epilogue|interlude|appendix|dedication)\b.*$",
    re.IGNORECASE,
)
_NUMBERED_HEADING = re.compile(
    r"^((?:part|book)\s+(?:\d+|[ivxlcdm]+|[a-z]+))\b.*$",
    re.IGNORECASE,
)
_CONTENTS_TITLE = re.compile(r"\b(?:table\s+of\s+)?contents?\b", re.IGNORECASE)
_CONTENTS_LEADER = re.compile(r"(?:\.{2,}|\s{2,})\s*\d{1,4}\s*$")


class PdfMetadata(NamedTuple):
    title: str
    author: str


def pdf_metadata(pdf_path: Path, fallback_filename: str) -> PdfMetadata:
    document = fitz.open(pdf_path)
    try:
        metadata = document.metadata or {}
        title = str(metadata.get("title") or "").strip()
        author = str(metadata.get("author") or "").strip()
        return PdfMetadata(
            title=title or Path(fallback_filename).stem or "Untitled book",
            author=author,
        )
    finally:
        document.close()


def render_cover_jpeg(pdf_path: Path) -> bytes | None:
    document = fitz.open(pdf_path)
    try:
        if document.page_count == 0:
            return None
        page = document.load_page(0)
        if page.rect.width <= 0:
            return None

        scale = COVER_WIDTH / page.rect.width
        pixmap = page.get_pixmap(
            matrix=fitz.Matrix(scale, scale),
            colorspace=fitz.csRGB,
            alpha=False,
        )
        if _is_almost_blank(pixmap):
            return None

        return pixmap.tobytes("jpeg", jpg_quality=COVER_QUALITY)
    finally:
        document.close()


def render_uploaded_cover_jpeg(image_data: bytes, filetype: str) -> bytes | None:
    document = fitz.open(stream=image_data, filetype=filetype)
    try:
        if document.page_count == 0:
            return None
        page = document.load_page(0)
        if page.rect.width <= 0:
            return None
        scale = min(COVER_WIDTH / page.rect.width, 1)
        pixmap = page.get_pixmap(
            matrix=fitz.Matrix(scale, scale),
            colorspace=fitz.csRGB,
            alpha=False,
        )
        if _is_almost_blank(pixmap):
            return None
        return pixmap.tobytes("jpeg", jpg_quality=COVER_QUALITY)
    finally:
        document.close()


def _is_almost_blank(pixmap: fitz.Pixmap) -> bool:
    samples = pixmap.samples
    dark_pixels = sum(
        1
        for offset in range(0, len(samples), pixmap.n)
        if samples[offset] + samples[offset + 1] + samples[offset + 2] < 3 * 245
    )
    pixel_count = pixmap.width * pixmap.height
    return pixel_count == 0 or dark_pixels / pixel_count < BLANK_DARK_PIXEL_RATIO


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
            text = _extract_page_paragraphs(page)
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


def _line_text(line: dict[str, object]) -> str:
    spans = line.get("spans", [])
    if not isinstance(spans, list):
        return ""
    parts: list[str] = []
    previous_x1: float | None = None
    for span in spans:
        if not isinstance(span, dict):
            continue
        content = str(span.get("text", ""))
        if not content:
            continue
        bbox = span.get("bbox")
        x0 = float(bbox[0]) if isinstance(bbox, (list, tuple)) and len(bbox) >= 4 else None
        x1 = float(bbox[2]) if isinstance(bbox, (list, tuple)) and len(bbox) >= 4 else None
        size = float(span.get("size", 0)) if isinstance(span.get("size"), (int, float)) else 0
        if (
            parts
            and previous_x1 is not None
            and x0 is not None
            and x0 - previous_x1 > max(1, size * 0.18)
            and not parts[-1].endswith((" ", "\t"))
            and not content.startswith((" ", "\t"))
        ):
            parts.append(" ")
        parts.append(content)
        previous_x1 = x1
    text = _MULTI_SPACE.sub(" ", "".join(parts)).strip()
    return _fix_drop_cap_spacing(text)


class _TextLine(NamedTuple):
    text: str
    x0: float
    x1: float
    y0: float
    y1: float
    font_size: float


def _page_text_lines(page: fitz.Page) -> list[_TextLine]:
    text_dict = page.get_text("dict")
    result: list[_TextLine] = []
    for block in text_dict.get("blocks", []):
        if not isinstance(block, dict):
            continue
        block_lines = block.get("lines", [])
        if not isinstance(block_lines, list):
            continue
        for line in block_lines:
            if not isinstance(line, dict):
                continue
            text = _line_text(line)
            bbox = line.get("bbox")
            if not text or not isinstance(bbox, (list, tuple)) or len(bbox) < 4:
                continue
            spans = line.get("spans", [])
            sizes = [
                float(span["size"])
                for span in spans
                if isinstance(span, dict)
                and isinstance(span.get("size"), (int, float))
                and float(span["size"]) > 0
            ] if isinstance(spans, list) else []
            result.append(
                _TextLine(
                    text=text,
                    x0=float(bbox[0]),
                    x1=float(bbox[2]),
                    y0=float(bbox[1]),
                    y1=float(bbox[3]),
                    font_size=median(sizes) if sizes else 0,
                )
            )
    return result


def _fix_drop_cap_spacing(text: str) -> str:
    return re.sub(r"^([A-Z])\s+([A-Z]{2,})\b", r"\1\2", text)


def _typical_edge(values: list[float], bucket_size: float) -> float:
    buckets = Counter(round(value / bucket_size) for value in values)
    bucket = buckets.most_common(1)[0][0]
    return bucket * bucket_size


def _is_paragraph_heading(
    line: _TextLine,
    line_index: int,
    body_font_size: float,
    page_top: float,
    page_height: float,
) -> bool:
    text = line.text.strip()
    if _explicit_heading(text) is not None or _NUMBER_ONLY_HEADING.fullmatch(text):
        return True
    if (
        body_font_size > 0
        and line.font_size >= body_font_size * 1.2
        and len(text) <= 100
    ):
        return True
    at_page_top = line.y0 <= page_top + page_height * 0.18
    return (
        at_page_top
        and (line_index == 0 or len(text) <= 80)
        and len(text) <= 100
        and not re.search(r"[.!?][\"'”’»)\]}]*$", text)
    )


def _extract_page_paragraphs(page: fitz.Page) -> str:
    lines = _page_text_lines(page)
    if not lines:
        return ""

    left_margin = _typical_edge([line.x0 for line in lines], 4)
    right_edge = _typical_edge([line.x1 for line in lines], 8)
    font_sizes = [line.font_size for line in lines if line.font_size > 0]
    body_font_size = median(font_sizes) if font_sizes else 0
    line_gaps = [
        max(0, current.y0 - previous.y1)
        for previous, current in zip(lines, lines[1:])
        if current.y0 >= previous.y0
    ]
    normal_gap = median(line_gaps) if line_gaps else 0
    page_top = float(page.rect.y0)
    page_height = float(page.rect.height)

    paragraphs: list[str] = []
    current = ""
    previous_line: _TextLine | None = None
    previous_was_heading = False
    for index, line in enumerate(lines):
        is_heading = _is_paragraph_heading(
            line, index, body_font_size, page_top, page_height
        )
        starts_paragraph = not current
        if previous_line is not None and current:
            vertical_gap = max(0, line.y0 - previous_line.y1)
            indented = line.x0 > left_margin + 1.2 * max(line.font_size, 1)
            previous_is_short_sentence = (
                previous_line.x1
                < right_edge
                - max(2 * max(previous_line.font_size, 1), page.rect.width * 0.04)
                and bool(re.search(r"[.!?][\"'”’»)\]}]*$", previous_line.text.strip()))
            )
            large_gap = vertical_gap > normal_gap + max(
                0.5 * max(previous_line.font_size, 1), 2
            )
            starts_paragraph = (
                indented
                or previous_is_short_sentence
                or large_gap
                or is_heading
                or previous_was_heading
            )

        if starts_paragraph and current:
            paragraphs.append(current.strip())
            current = ""

        line_text = _fix_drop_cap_spacing(line.text).strip()
        if current.endswith("-"):
            current = current[:-1] + line_text
        else:
            current = f"{current} {line_text}".strip() if current else line_text
        previous_line = line
        previous_was_heading = is_heading

    if current:
        paragraphs.append(current.strip())
    return "\n\n".join(paragraph for paragraph in paragraphs if paragraph)


def _page_lines(page: fitz.Page) -> tuple[list[str], float | None]:
    lines = _page_text_lines(page)
    sizes = [line.font_size for line in lines if line.font_size > 0]
    return [line.text for line in lines], median(sizes) if sizes else None


def _explicit_heading(text: str) -> tuple[str, bool] | None:
    chapter_match = _CHAPTER_LINE.match(text.strip())
    if chapter_match:
        label = chapter_match.group(1).strip()
        return label, False
    named_match = _NAMED_HEADING.match(text.strip())
    if named_match:
        return named_match.group(1), False
    numbered_heading_match = _NUMBERED_HEADING.match(text.strip())
    if numbered_heading_match:
        return numbered_heading_match.group(1), False
    return None


def _merge_chapters(chapters: list[Chapter], page_count: int) -> list[Chapter]:
    unique: dict[int, Chapter] = {}
    for chapter in sorted(chapters, key=lambda item: item.start_page):
        title = chapter.title.strip()
        if not title or not 1 <= chapter.start_page <= page_count:
            continue
        unique.setdefault(chapter.start_page, Chapter(title=title, start_page=chapter.start_page))
    return list(unique.values())


def _is_contents_page(lines: list[str]) -> bool:
    if any(_CONTENTS_TITLE.search(line) for line in lines[:3]):
        return True
    if sum(_explicit_heading(line) is not None for line in lines) >= 4:
        return True
    return sum(_has_contents_leader(line) for line in lines) >= 3


def mark_contents_pages(pages: list[PageRecord]) -> tuple[list[PageRecord], set[int]]:
    contents_pages = {
        page.page_number
        for page in pages
        if page.page_number <= CONTENTS_SCAN_PAGE_LIMIT
        and _is_contents_page([line.strip() for line in page.text.splitlines() if line.strip()])
    }
    return (
        [
            page.model_copy(update={"readable": False})
            if page.page_number in contents_pages
            else page
            for page in pages
        ],
        contents_pages,
    )


def _has_contents_leader(line: str) -> bool:
    chapter_match = _CHAPTER_LINE.match(line.strip())
    if chapter_match and not chapter_match.group(2).strip(" :.-–—"):
        return False
    if _NUMBERED_HEADING.fullmatch(line.strip()):
        return False
    return _CONTENTS_LEADER.search(line) is not None


def _finalize_chapters(
    chapters: list[Chapter],
    page_count: int,
    contents_pages: set[int],
) -> list[Chapter]:
    by_page = _merge_chapters(
        [chapter for chapter in chapters if chapter.start_page not in contents_pages],
        page_count,
    )
    latest_by_title: dict[str, Chapter] = {}
    for chapter in by_page:
        latest_by_title[chapter.title.casefold()] = chapter

    ordered = sorted(latest_by_title.values(), key=lambda chapter: chapter.start_page)
    clusters: list[list[Chapter]] = []
    for chapter in ordered:
        if clusters and chapter.start_page - clusters[-1][-1].start_page <= 1:
            clusters[-1].append(chapter)
        else:
            clusters.append([chapter])
    detected = [cluster[-1] for cluster in clusters]
    labels: list[Chapter] = []
    chapter_number = 0
    for index, chapter in enumerate(detected, start=1):
        numbered_match = _CHAPTER_LINE.match(chapter.title.strip())
        if numbered_match:
            chapter_number += 1
            title = f"CHAPTER {chapter_number}"
        else:
            title = " ".join(chapter.title.split()[:3])
            if len(title) > 30:
                title = f"CHAPTER {index}"
        labels.append(Chapter(title=title, start_page=chapter.start_page))
    return labels


def detect_chapters_from_pages(pages: list[PageRecord]) -> list[Chapter]:
    """Detect explicit chapter headings in saved page text."""
    page_lines = {
        page.page_number: [line.strip() for line in page.text.splitlines() if line.strip()]
        for page in pages
    }
    contents_pages = {
        page_number
        for page_number, lines in page_lines.items()
        if page_number <= CONTENTS_SCAN_PAGE_LIMIT
        if _is_contents_page(lines)
    }
    candidates: list[Chapter] = []
    for page in pages:
        if not page.readable or page.page_number in contents_pages:
            continue
        all_lines = page_lines[page.page_number]
        heading_matches = [
            (index, _explicit_heading(line))
            for index, line in enumerate(all_lines)
            if _explicit_heading(line) is not None
        ]
        if len(heading_matches) > 1:
            continue
        lines = all_lines[:3]
        for line in lines:
            heading = _explicit_heading(line)
            if heading is None:
                continue
            title, _ = heading
            candidates.append(Chapter(title=title, start_page=page.page_number))
            break
    line_frequencies = Counter(
        line.casefold()
        for page_number, lines in page_lines.items()
        if page_number not in contents_pages
        for line in lines[:3]
        if len(line) < 60
    )
    page_total = max(1, len(pages))
    candidates = [
        chapter
        for chapter in candidates
        if line_frequencies[chapter.title.casefold()] <= 1
        or line_frequencies[chapter.title.casefold()] / page_total <= 0.15
    ]
    return _finalize_chapters(
        candidates,
        page_count=max((page.page_number for page in pages), default=0),
        contents_pages=contents_pages,
    )


def detect_chapters(pdf_path: Path, pages: list[PageRecord]) -> list[Chapter]:
    document = fitz.open(pdf_path)
    try:
        page_count = document.page_count
        toc = document.get_toc()
        top_level_count = sum(1 for row in toc if len(row) >= 3 and row[0] == 1)
        allowed_levels = {1} if top_level_count >= 3 else {1, 2}
        toc_chapters = _merge_chapters(
            [
                Chapter(title=str(title).strip(), start_page=int(page_number))
                for row in toc
                if len(row) >= 3
                for level, title, page_number, *_ in [row]
                if level in allowed_levels
                and str(title).strip()
                and isinstance(page_number, int)
            ],
            page_count,
        )

        page_headers: list[tuple[int, list[str], float | None]] = []
        for page in document:
            page_number = page.number + 1
            lines, body_median = _page_lines(page)
            page_headers.append((page_number, lines, body_median))

        contents_pages = {
            page_number
            for page_number, lines, _ in page_headers
            if page_number <= CONTENTS_SCAN_PAGE_LIMIT
            if _is_contents_page(lines)
        }

        heading_frequencies = Counter(
            line.casefold()
            for page_number, lines, _ in page_headers
            if page_number not in contents_pages
            for line in lines[:3]
            if len(line) < 60
        )
        fallback: list[Chapter] = []
        for page_number, lines, body_median in page_headers:
            record = next(
                (item for item in pages if item.page_number == page_number and item.readable),
                None,
            )
            if record is None or page_number in contents_pages:
                continue
            heading_matches = [
                line for line in lines if _explicit_heading(line) is not None
            ]
            if len(heading_matches) > 1:
                continue
            top_lines = lines[:3]
            for line in top_lines:
                if len(line) >= 60:
                    continue
                explicit = _explicit_heading(line)
                if explicit is not None:
                    title, _ = explicit
                    heading = title
                else:
                    heading = line
                    if body_median is None or not _line_is_larger_heading(
                        document[page_number - 1], line, body_median
                    ):
                        continue
                line_frequency = heading_frequencies[line.casefold()]
                if line_frequency > 1 and line_frequency / max(1, page_count) > 0.15:
                    continue
                fallback.append(Chapter(title=heading, start_page=page_number))
                break

        return _finalize_chapters(
            [*toc_chapters, *fallback],
            page_count,
            contents_pages,
        )
    finally:
        document.close()


def _line_is_larger_heading(page: fitz.Page, target: str, body_median: float) -> bool:
    text_dict = page.get_text("dict")
    for block in text_dict.get("blocks", []):
        if not isinstance(block, dict):
            continue
        lines = block.get("lines", [])
        if not isinstance(lines, list):
            continue
        for line in lines:
            if not isinstance(line, dict) or _line_text(line) != target:
                continue
            spans = line.get("spans", [])
            sizes = [
                float(span["size"])
                for span in spans
                if isinstance(span, dict)
                and isinstance(span.get("size"), (int, float))
                and float(span["size"]) > 0
            ]
            return bool(sizes) and median(sizes) >= body_median * 1.25
    return False
