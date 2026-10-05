import { Button } from '../../components/Button';
import type { BookSummary } from '../../types';
import styles from './BookCard.module.css';
import { Link } from 'react-router-dom';

type BookCardProps = {
  book: BookSummary;
  onDelete: (book: BookSummary) => void;
};

export function BookCard({ book, onDelete }: BookCardProps) {
  const total = Math.max(book.readable_page_count, 1);
  const percent = Math.min(100, Math.round((book.completed_count / total) * 100));
  const label = `${book.completed_count} of ${book.readable_page_count} readable pages`;

  return (
    <article className={styles.card}>
      <div className={styles.body}>
        <h2>{book.title}</h2>
        <p className={styles.filename}>{book.filename}</p>
        <div
          className={styles.bar}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label={label}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        <p className={styles.meta}>
          {label} · {book.page_count} PDF pages
        </p>
      </div>
      <div className={styles.actions}>
        <Link className={styles.readLink} to={`/books/${book.id}`}>
          {book.completed_count > 0 ? 'Continue reading' : 'Read book'}
        </Link>
        <Button variant="danger" onClick={() => onDelete(book)}>
          Delete
        </Button>
      </div>
    </article>
  );
}
