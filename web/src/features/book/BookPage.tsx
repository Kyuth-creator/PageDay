import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { completeBookPage, getBookPages, getProgress, listBooks } from '../../api/client';
import type { BookProgress, BookSummary, PageRecord } from '../../types';
import styles from './BookPage.module.css';

type StepState = 'completed' | 'current' | 'locked';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export function BookPage() {
  const { bookId = '' } = useParams();
  const [book, setBook] = useState<BookSummary | null>(null);
  const [pages, setPages] = useState<PageRecord[]>([]);
  const [progress, setProgress] = useState<BookProgress>({
    completed_pages: [],
    current_page: 1,
  });
  const [selectedPage, setSelectedPage] = useState<PageRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadBook() {
      setLoading(true);
      setError(null);
      setBook(null);
      setPages([]);
      setProgress({ completed_pages: [], current_page: 1 });
      setSelectedPage(null);
      try {
        const [books, readablePages, savedProgress] = await Promise.all([
          listBooks(),
          getBookPages(bookId),
          getProgress(),
        ]);
        if (cancelled) {
          return;
        }
        const matchingBook = books.find((item) => item.id === bookId);
        if (!matchingBook) {
          throw new Error('Book not found. It may have been deleted.');
        }
        setBook(matchingBook);
        setPages(readablePages);
        setProgress(
          savedProgress.books[bookId] ?? {
            completed_pages: [],
            current_page: readablePages[0]?.page_number ?? 1,
          },
        );
      } catch (loadError) {
        if (!cancelled) {
          setError(errorMessage(loadError));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadBook();
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  const completedPages = useMemo(
    () => new Set(progress.completed_pages),
    [progress.completed_pages],
  );
  const currentPage = pages.find((page) => !completedPages.has(page.page_number))?.page_number;

  async function finishReading() {
    if (!selectedPage) {
      return;
    }
    if (completedPages.has(selectedPage.page_number)) {
      setSelectedPage(null);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await completeBookPage(bookId, selectedPage.page_number);
      setProgress(updated);
      setSelectedPage(null);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className={styles.page}>
      <Link className={styles.backLink} to="/">
        <span aria-hidden="true">←</span> Your books
      </Link>

      {loading ? <p className={styles.notice}>Loading your reading path…</p> : null}
      {error && !book ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {!loading && !error && book && !selectedPage ? (
        <>
          <header className={styles.header}>
            <p className={styles.eyebrow}>YOUR READING PATH</p>
            <h1>{book.title}</h1>
            <p>
              {completedPages.size} of {pages.length} readable pages complete
            </p>
          </header>

          {pages.length === 0 ? (
            <p className={styles.notice}>This book has no readable pages.</p>
          ) : (
            <ol className={styles.path} aria-label="Readable pages">
              {pages.map((page, index) => {
                const state: StepState = completedPages.has(page.page_number)
                  ? 'completed'
                  : page.page_number === currentPage
                    ? 'current'
                    : 'locked';
                return (
                  <li className={styles.step} data-state={state} key={page.page_number}>
                    <button
                      className={styles.node}
                      type="button"
                      disabled={state === 'locked'}
                      aria-label={`Page ${page.page_number}, ${state}`}
                      aria-current={state === 'current' ? 'step' : undefined}
                      onClick={() => setSelectedPage(page)}
                    >
                      {state === 'completed' ? (
                        <span aria-hidden="true">✓</span>
                      ) : state === 'locked' ? (
                        <span aria-hidden="true">🔒</span>
                      ) : (
                        <span>{index + 1}</span>
                      )}
                    </button>
                    <span className={styles.stepLabel}>Page {page.page_number}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      ) : null}

      {!loading && !error && book && selectedPage ? (
        <section className={styles.reader} aria-labelledby="reader-title">
          <p className={styles.eyebrow}>
            {book.title} <span aria-hidden="true">·</span> Page {selectedPage.page_number}
          </p>
          <h1 id="reader-title">A little reading, a little progress.</h1>
          <article className={styles.readingText}>
            {selectedPage.text.split(/\n\s*\n/).map((paragraph, index) => (
              <p key={`${selectedPage.page_number}-${index}`}>{paragraph}</p>
            ))}
          </article>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.readerActions}>
            <Button variant="ghost" onClick={() => setSelectedPage(null)} disabled={saving}>
              Back to path
            </Button>
            <Button onClick={() => void finishReading()} disabled={saving}>
              {saving ? 'Saving…' : 'Done reading'}
            </Button>
          </div>
        </section>
      ) : null}
    </main>
  );
}
