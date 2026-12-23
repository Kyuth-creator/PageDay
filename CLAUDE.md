# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

PageADay is a local reading app with a separate library per device. You upload a text PDF, read it one page at a time, and pass a 3-question Gemini quiz (2/3 to pass) to unlock the next page. Completed pages build a streak. There are no accounts, passwords or database; everything is stored as files under `data/`.

FastAPI server in `server/`, React 18 + TypeScript + Vite client in `web/`. Vite proxies `/api` to `localhost:8000`.

## Commands

Run from the project root. Setup is in `README.md`.

```sh
npm run dev              # web and server together
npm run dev:server       # uvicorn on :8000 with reload
npm --prefix web run dev
npm --prefix web run build   # tsc -b && vite build
npm --prefix web run lint    # oxlint
```

Tests use Node's built-in runner (there is no `test` script) and import `.ts` directly, so they need a Node version with type stripping:

```sh
cd web && node --test tests/scrollCards.test.mjs
cd web && node --test --test-name-pattern="short final card" tests/scrollCards.test.mjs
```

There are no server tests or server linter. Python dependencies live in `server/.venv`. Server modules import each other as top-level (`import storage`, `from services import books`), so run Python from `server/`.

## Server

Layers: `routes/` (HTTP, and the unlock and streak rules in `routes/books.py`) → `services/` (`books.py` for orchestration and migrations, `pdf.py` for extraction) → `storage.py` (all disk access). `ai.py` is the only Gemini caller. `schemas.py` defines both the API and the on-disk shapes.

**Libraries.** The `pageaday_device` cookie holds a code (`XXXX-XXXX-XXXX`) that names `data/users/<code>/` and doubles as the recovery code (`GET`/`PUT /api/device`, shown in Settings). Middleware in `main.py` wraps each request in `storage.use_user`; anything outside a request (startup, threads) must do the same. Reads must not create folders, so new visitors leave nothing behind. `storage.migrate_shared_data` moves pre-library data into a folder at startup and writes its code to `data/recovery-code.txt`.

**Storage.** In each library, `progress.json` holds streak, per-book progress and settings, and `books/<id>/` holds `meta.json`, `pages.json`, `chapters.json`, `quizzes.json`, `cover.jpg` and `source.pdf`. Writes are atomic (temp file + `os.replace`). The storage lock covers single calls only, not a route's load-modify-save.

**Existing data must keep working.** Two version numbers drive migrations:

- `text_version`: at startup, `migrate_contents_pages` re-extracts books below 1 from `source.pdf`, which also clears their cached quizzes.
- `CHAPTER_DETECTION_VERSION` (in `storage.py`): bump it when chapter detection changes. Stale books are re-detected the next time their chapters are requested.

Re-detection goes through `_redetect_chapters` in `services/books.py`, which reads `source.pdf` as upload does. It falls back to `detect_chapters_from_pages` (saved text only, finds fewer chapters) when the PDF is missing or unreadable.

**PDF text.** `pages.json` stores paragraphs separated by `\n\n`, rebuilt from line geometry. Chapter and contents detection on saved text therefore sees paragraphs as "lines". Pages under 200 characters, and contents pages in the first 20, are marked unreadable and never shown. There is no OCR.

**Page numbers** are 1-based PDF page numbers, so the readable ones have gaps. "Next page" means the first readable page not yet completed.

**Rules enforced by the server.** Quiz and completion requests for locked pages return 409. Quizzes are cached per page in `quizzes.json`. The score is reported by the client, and with quiz mode off the client sends 3. `streak_mode` is `testing` (every page counts) or `daily`.

## Web

- Routes: `/` library, `/books/:bookId`, `/settings`.
- All requests go through `src/api/client.ts`. `src/types.ts` mirrors `server/schemas.py` by hand, so update both.
- Only the library list is in Zustand (`stores/libraryStore.ts`). Other pages fetch into local state.
- `features/book/BookPage.tsx` holds the reading path, chapter list, reader and quiz state machine (`QuizState`).
- `reading_view` chooses the full-page reader or `ScrollReader`, whose card splitting is the pure, tested `scrollCards.ts`.
- A streak increase is broadcast to `StreakBadge` with the `pageaday:streak-increased` window event.
- Keyboard shortcuts in the quiz find buttons by their `aria-keyshortcuts` attribute.
- `BookPage.tsx` has its own heading regex for styling; it parallels the ones in `services/pdf.py`.
- Styling is CSS Modules, with shared variables in `index.css`.
- `vite.config.ts` sets `host: true`, so the dev app, including upload and delete, is reachable from the local network without authentication.

## Secrets

`server/.env` holds `GEMINI_API_KEY` and optionally `AI_MODEL`. Don't print or commit it.
