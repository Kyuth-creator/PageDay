import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ServerStatus } from '../../components/ServerStatus';
import { StreakBadge } from '../../components/StreakBadge';
import { useLibraryStore } from '../../stores/libraryStore';
import type { BookSummary } from '../../types';
import { Link } from 'react-router-dom';
import { BookCard } from './BookCard';
import { UploadDropzone } from './UploadDropzone';
import styles from './LibraryPage.module.css';

export function LibraryPage() {
  const books = useLibraryStore((state) => state.books);
  const loading = useLibraryStore((state) => state.loading);
  const error = useLibraryStore((state) => state.error);
  const errorSource = useLibraryStore((state) => state.errorSource);
  const fetchBooks = useLibraryStore((state) => state.fetchBooks);
  const removeBook = useLibraryStore((state) => state.removeBook);
  const clearError = useLibraryStore((state) => state.clearError);
  const [pendingDelete, setPendingDelete] = useState<BookSummary | null>(null);

  useEffect(() => {
    void fetchBooks();
  }, [fetchBooks]);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>PageADay</h1>
          <p>Upload a book and read it one page at a time.</p>
        </div>
        <div className={styles.headerActions}>
          <StreakBadge />
          <ServerStatus />
          <Link className={styles.settingsLink} to="/settings">
            Settings
          </Link>
        </div>
      </header>

      <UploadDropzone />

      {error ? (
        <div className={styles.error} role="alert">
          <span>{error}</span>
          {errorSource === 'upload' ? (
            <span className={styles.errorHint}>
              Choose another PDF or select the same file to try again.
            </span>
          ) : null}
          <div className={styles.errorActions}>
            {errorSource === 'library' ? (
              <button type="button" className={styles.dismiss} onClick={() => void fetchBooks()}>
                Try again
              </button>
            ) : null}
            <button type="button" className={styles.dismiss} onClick={clearError}>
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      <section className={styles.list} aria-live="polite">
        <h2>Your books</h2>
        {loading && books.length === 0 ? <p>Loading library…</p> : null}
        {loading && books.length > 0 ? <p className={styles.loading}>Refreshing library…</p> : null}
        {!loading && !error && books.length === 0 ? (
          <p className={styles.empty}>No books yet. Drop a PDF to start your path.</p>
        ) : null}
        <ul>
          {books.map((book) => (
            <li key={book.id}>
              <BookCard book={book} onDelete={setPendingDelete} />
            </li>
          ))}
        </ul>
      </section>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this book?"
        message={
          pendingDelete
            ? `“${pendingDelete.title}” and its progress will be removed. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            void removeBook(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
