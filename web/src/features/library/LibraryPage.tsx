import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ServerStatus } from '../../components/ServerStatus';
import { useLibraryStore } from '../../stores/libraryStore';
import type { BookSummary } from '../../types';
import { BookCard } from './BookCard';
import { UploadDropzone } from './UploadDropzone';
import styles from './LibraryPage.module.css';

export function LibraryPage() {
  const books = useLibraryStore((state) => state.books);
  const loading = useLibraryStore((state) => state.loading);
  const error = useLibraryStore((state) => state.error);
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
        <ServerStatus />
      </header>

      <UploadDropzone />

      {error ? (
        <p className={styles.error} role="alert">
          {error}
          <button type="button" className={styles.dismiss} onClick={clearError}>
            Dismiss
          </button>
        </p>
      ) : null}

      <section className={styles.list} aria-live="polite">
        <h2>Your books</h2>
        {loading && books.length === 0 ? <p>Loading library…</p> : null}
        {!loading && books.length === 0 ? (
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
