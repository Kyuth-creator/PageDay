import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { uploadBookCover, resetBookCover, getProgress } from '../../api/client';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ServerStatus } from '../../components/ServerStatus';
import { useLibraryStore } from '../../stores/libraryStore';
import type { BookSummary } from '../../types';
import styles from './LibraryPage.module.css';

function Icon({
  name,
  className,
}: {
  name: 'flame' | 'upload' | 'settings' | 'cover' | 'reset' | 'more';
  className?: string;
}) {
  const common = {
    className,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  };

  if (name === 'flame') {
    return (
      <svg {...common}>
        <path d="M12 22c4.2 0 7-2.8 7-6.8 0-3.1-1.7-5.4-4.5-8.2-.1 2-1 3.2-2.1 4C11.8 7 9.8 4.7 6.8 2 7.4 6.7 5 8.9 5 13.8 5 18.8 7.9 22 12 22Z" />
        <path d="M12 19.2c1.8 0 3-1.3 3-3.1 0-1-.4-1.8-1.4-2.8-.2 1-.9 1.7-1.6 2-.1-1.2-.7-2.1-1.8-3.2.1 1.9-1.2 2.8-1.2 4.2 0 1.7 1.2 2.9 3 2.9Z" />
      </svg>
    );
  }
  if (name === 'upload') {
    return (
      <svg {...common}>
        <path d="M12 16V3" />
        <path d="m7 8 5-5 5 5" />
        <path d="M5 14v6h14v-6" />
      </svg>
    );
  }
  if (name === 'settings') {
    return (
      <svg {...common}>
        <path d="M10.75 2.5h2.5l.55 2.18c.54.16 1.05.37 1.53.64l1.97-1.09 1.77 1.77-1.09 1.97c.27.48.48.99.64 1.53l2.18.55v2.5l-2.18.55a7.7 7.7 0 0 1-.64 1.53l1.09 1.97-1.77 1.77-1.97-1.09a7.7 7.7 0 0 1-1.53.64l-.55 2.18h-2.5l-.55-2.18a7.7 7.7 0 0 1-1.53-.64L6.7 19.77l-1.77-1.77 1.09-1.97a7.7 7.7 0 0 1-.64-1.53L3.2 13.95v-2.5l2.18-.55c.16-.54.37-1.05.64-1.53L4.93 7.4 6.7 5.63l1.97 1.09c.48-.27.99-.48 1.53-.64l.55-2.18Z" />
        <circle cx="12" cy="12" r="3.15" />
      </svg>
    );
  }
  if (name === 'reset') {
    return (
      <svg {...common}>
        <path d="M4 12a8 8 0 1 0 2.5-5.8" />
        <path d="M4 3v5h5" />
      </svg>
    );
  }
  if (name === 'cover') {
    return (
      <svg {...common}>
        <path d="M12 16V4" />
        <path d="m8 8 4-4 4 4" />
        <path d="M5 13v6h14v-6" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

type CoverSlideProps = {
  book: BookSummary;
  coverUrl: string;
  isFocused: boolean;
  coverUploading: boolean;
  setCoverRef: (element: HTMLDivElement | null) => void;
  coverInputRef: RefObject<HTMLInputElement>;
  onCoverFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onActivate: (bookId: string, isFocused: boolean) => void;
  onUpload: (bookId: string) => void;
  onReset: (bookId: string) => void;
};

const CoverSlide = memo(function CoverSlide({
  book,
  coverUrl,
  isFocused,
  coverUploading,
  setCoverRef,
  coverInputRef,
  onCoverFileChange,
  onActivate,
  onUpload,
  onReset,
}: CoverSlideProps) {
  const [imageState, setImageState] = useState({
    url: coverUrl,
    retryCount: 0,
    loaded: false,
    failed: false,
  });
  const retryTimerRef = useRef<number | null>(null);
  const currentImageState =
    imageState.url === coverUrl
      ? imageState
      : { url: coverUrl, retryCount: 0, loaded: false, failed: false };

  useEffect(() => {
    return () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [coverUrl]);

  function onImageError() {
    if (retryTimerRef.current !== null) return;
    const retryDelays = [500, 1000, 2000];
    const delay = retryDelays[currentImageState.retryCount];
    if (delay === undefined) {
      setImageState({
        ...currentImageState,
        failed: true,
      });
      return;
    }
    const nextRetryCount = currentImageState.retryCount + 1;
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null;
      setImageState({
        url: coverUrl,
        retryCount: nextRetryCount,
        loaded: false,
        failed: false,
      });
    }, delay);
  }

  const imageUrl = currentImageState.retryCount
    ? `${coverUrl}${coverUrl.includes('?') ? '&' : '?'}retry=${currentImageState.retryCount}`
    : coverUrl;

  return (
    <div
      ref={setCoverRef}
      className={styles.coverFrame}
      aria-current={isFocused ? 'true' : undefined}
    >
      <button
        type="button"
        className={styles.coverButton}
        onClick={() => onActivate(book.id, isFocused)}
        aria-label={isFocused ? `Open ${book.title}` : `Focus ${book.title}`}
      >
        <span className={styles.coverPlaceholder}>{book.title}</span>
        {!currentImageState.failed ? (
          <img
            key={imageUrl}
            src={imageUrl}
            alt={`${book.title} cover`}
            loading="eager"
            decoding="async"
            draggable={false}
            className={currentImageState.loaded ? undefined : styles.coverImageLoading}
            onLoad={() => setImageState({ ...currentImageState, loaded: true })}
            onError={onImageError}
          />
        ) : null}
      </button>
      {isFocused ? (
        <>
          <input
            ref={coverInputRef}
            className={styles.hiddenInput}
            type="file"
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            aria-label={`Choose a cover image for ${book.title}`}
            onChange={onCoverFileChange}
          />
          <button
            type="button"
            className={styles.coverUpload}
            aria-label={`Upload a custom cover for ${book.title}`}
            title="Upload a custom cover"
            disabled={coverUploading}
            onClick={() => onUpload(book.id)}
          >
            <Icon name="cover" />
          </button>
          {book.custom_cover ? (
            <button
              type="button"
              className={styles.coverReset}
              aria-label={`Reset the cover of ${book.title}`}
              title="Reset to the original cover"
              disabled={coverUploading}
              onClick={() => onReset(book.id)}
            >
              <Icon name="reset" />
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
});

export function LibraryPage() {
  const navigate = useNavigate();
  const books = useLibraryStore((state) => state.books);
  const booksLoaded = useLibraryStore((state) => state.loaded);
  const loading = useLibraryStore((state) => state.loading);
  const uploading = useLibraryStore((state) => state.uploading);
  const error = useLibraryStore((state) => state.error);
  const errorSource = useLibraryStore((state) => state.errorSource);
  const fetchBooks = useLibraryStore((state) => state.fetchBooks);
  const uploadFile = useLibraryStore((state) => state.uploadFile);
  const removeBook = useLibraryStore((state) => state.removeBook);
  const clearError = useLibraryStore((state) => state.clearError);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [streak, setStreak] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BookSummary | null>(null);
  const [coverVersions, setCoverVersions] = useState<Record<string, number>>({});
  const [coverUploadError, setCoverUploadError] = useState<string | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const focusedIndexRef = useRef(0);
  const isTouchingRef = useRef(false);
  const isScrollingRef = useRef(false);
  const ignoreNextClickRef = useRef(false);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const slotsRef = useRef<Array<HTMLDivElement | null>>([]);
  const coversRef = useRef<Array<HTMLDivElement | null>>([]);
  const scrollFrameRef = useRef<number | null>(null);
  const scrollEndTimerRef = useRef<number | null>(null);
  const bookInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const coverTargetRef = useRef<string | null>(null);
  const activeIndex = Math.min(focusedIndex, Math.max(books.length - 1, 0));

  useEffect(() => {
    void fetchBooks();
  }, [fetchBooks]);

  useEffect(() => {
    document.documentElement.classList.add('library-home');
    document.body.classList.add('library-home');
    return () => {
      document.documentElement.classList.remove('library-home');
      document.body.classList.remove('library-home');
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getProgress()
      .then((progress) => {
        if (!cancelled) setStreak(progress.streak.current);
      })
      .catch(() => {
        if (!cancelled) setStreak(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const scrollToBook = useCallback((index: number) => {
    const carousel = carouselRef.current;
    if (!carousel || isTouchingRef.current || isScrollingRef.current) return;
    const slotWidth = slotsRef.current[0]?.getBoundingClientRect().width ?? 0;
    if (slotWidth === 0) return;
    carousel.scrollTo({
      left: index * slotWidth,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  }, []);

  const updateCarouselPosition = useCallback((alignFocused = false) => {
    const carousel = carouselRef.current;
    if (!carousel) {
      scrollFrameRef.current = null;
      return;
    }
    const slotWidth = slotsRef.current[0]?.getBoundingClientRect().width ?? 0;
    if (slotWidth === 0) {
      scrollFrameRef.current = null;
      return;
    }
    if (alignFocused) {
      const index = Math.min(
        focusedIndexRef.current,
        Math.max(books.length - 1, 0),
      );
      carousel.scrollLeft = index * slotWidth;
    }
    const position = carousel.scrollLeft / slotWidth;
    const centeredIndex = Math.max(
      0,
      Math.min(Math.round(position), books.length - 1),
    );
    coversRef.current.forEach((cover, index) => {
      cover?.style.setProperty('--offset', String(index - position));
    });
    if (focusedIndexRef.current !== centeredIndex) {
      focusedIndexRef.current = centeredIndex;
      setFocusedIndex(centeredIndex);
    }
    scrollFrameRef.current = null;
  }, [books.length]);

  const scheduleCarouselUpdate = useCallback(() => {
    if (scrollFrameRef.current === null) {
      scrollFrameRef.current = window.requestAnimationFrame(() =>
        updateCarouselPosition(),
      );
    }
  }, [updateCarouselPosition]);

  const onCarouselScroll = useCallback(() => {
    isScrollingRef.current = true;
    ignoreNextClickRef.current = true;
    if (carouselRef.current && !('onscrollend' in carouselRef.current)) {
      if (scrollEndTimerRef.current !== null) window.clearTimeout(scrollEndTimerRef.current);
      scrollEndTimerRef.current = window.setTimeout(() => {
        isScrollingRef.current = false;
        ignoreNextClickRef.current = false;
        scrollEndTimerRef.current = null;
      }, 100);
    }
    scheduleCarouselUpdate();
  }, [scheduleCarouselUpdate]);

  useLayoutEffect(() => {
    const carousel = carouselRef.current;
    if (!carousel || books.length === 0) return;
    const synchronizeLayout = () => updateCarouselPosition(true);
    synchronizeLayout();
    const observer = new ResizeObserver(synchronizeLayout);
    observer.observe(carousel);
    if (stageRef.current) observer.observe(stageRef.current);
    window.addEventListener('resize', synchronizeLayout);
    window.addEventListener('orientationchange', synchronizeLayout);
    const supportsScrollEnd = 'onscrollend' in carousel;
    const onScrollEnd = () => {
      isScrollingRef.current = false;
      if (scrollEndTimerRef.current !== null) {
        window.clearTimeout(scrollEndTimerRef.current);
      }
      scrollEndTimerRef.current = window.setTimeout(() => {
        ignoreNextClickRef.current = false;
        scrollEndTimerRef.current = null;
      }, 120);
    };
    if (supportsScrollEnd) carousel.addEventListener('scrollend', onScrollEnd);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', synchronizeLayout);
      window.removeEventListener('orientationchange', synchronizeLayout);
      if (supportsScrollEnd) carousel.removeEventListener('scrollend', onScrollEnd);
      if (scrollFrameRef.current !== null) {
        window.cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
      if (scrollEndTimerRef.current !== null) {
        window.clearTimeout(scrollEndTimerRef.current);
        scrollEndTimerRef.current = null;
      }
    };
  }, [books, updateCarouselPosition]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }
      if (event.key === 'ArrowLeft' && activeIndex > 0) {
        event.preventDefault();
        scrollToBook(activeIndex - 1);
      } else if (event.key === 'ArrowRight' && activeIndex < books.length - 1) {
        event.preventDefault();
        scrollToBook(activeIndex + 1);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, books.length, scrollToBook]);

  function openUploadPicker() {
    bookInputRef.current?.click();
  }

  function onBookFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void uploadFile(file);
    event.target.value = '';
  }

  function onCoverFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const bookId = coverTargetRef.current;
    event.target.value = '';
    if (!file || !bookId) return;
    setCoverUploadError(null);
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setCoverUploadError('Choose a JPEG or PNG image for the cover.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setCoverUploadError('Cover images must be smaller than 15 MB.');
      return;
    }
    setCoverUploading(true);
    void uploadBookCover(bookId, file)
      .then(() => {
        setCoverVersions((current) => ({ ...current, [bookId]: Date.now() }));
        void fetchBooks();
      })
      .catch((uploadError: unknown) => {
        setCoverUploadError(
          uploadError instanceof Error ? uploadError.message : 'Could not update this cover.',
        );
      })
      .finally(() => setCoverUploading(false));
  }

  function onCarouselTouchStart() {
    isTouchingRef.current = true;
  }

  function onCarouselTouchEnd() {
    isTouchingRef.current = false;
  }

  function onCarouselTouchCancel() {
    isTouchingRef.current = false;
  }

  const activateBook = useCallback(
    (bookId: string, isFocused: boolean) => {
      if (
        isTouchingRef.current ||
        isScrollingRef.current ||
        ignoreNextClickRef.current
      ) {
        return;
      }
      if (isFocused) navigate(`/books/${bookId}`);
      else {
        const index = books.findIndex((book) => book.id === bookId);
        if (index >= 0) scrollToBook(index);
      }
    },
    [books, navigate, scrollToBook],
  );

  function onCarouselClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (
      isTouchingRef.current ||
      isScrollingRef.current ||
      ignoreNextClickRef.current
    ) {
      return;
    }
    let closestIndex = -1;
    let closestDistance = Number.POSITIVE_INFINITY;
    coversRef.current.forEach((cover, index) => {
      if (!cover) return;
      const bounds = cover.getBoundingClientRect();
      if (event.clientY < bounds.top || event.clientY > bounds.bottom) return;
      const distance =
        event.clientX < bounds.left
          ? bounds.left - event.clientX
          : event.clientX > bounds.right
            ? event.clientX - bounds.right
            : 0;
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    });
    if (closestIndex < 0 || closestDistance > 0) return;
    const book = books[closestIndex];
    if (book) activateBook(book.id, closestIndex === focusedIndexRef.current);
  }

  const onUploadCover = useCallback((bookId: string) => {
    coverTargetRef.current = bookId;
    coverInputRef.current?.click();
  }, []);

  const onResetCover = useCallback((bookId: string) => {
    setCoverUploadError(null);
    setCoverUploading(true);
    void resetBookCover(bookId)
      .then(() => {
        setCoverVersions((current) => ({ ...current, [bookId]: Date.now() }));
        void fetchBooks();
      })
      .catch((resetError: unknown) => {
        setCoverUploadError(
          resetError instanceof Error ? resetError.message : 'Could not reset this cover.',
        );
      })
      .finally(() => setCoverUploading(false));
  }, [fetchBooks]);

  const focusedBook = books[activeIndex];
  const progressTotal = focusedBook?.readable_page_count ?? 0;
  const completed = focusedBook?.completed_count ?? 0;
  const remaining = Math.max(0, progressTotal - completed);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.brand} to="/" aria-label="PageADay home">
          PageADay
        </Link>
        <ServerStatus />
      </header>

      {error ? (
        <div className={styles.error} role="alert">
          <span>{error}</span>
          <div className={styles.errorActions}>
            {errorSource === 'library' ? (
              <button type="button" onClick={() => void fetchBooks()}>
                Try again
              </button>
            ) : null}
            <button type="button" onClick={clearError}>
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {coverUploadError ? (
        <p className={styles.coverError} role="alert">
          {coverUploadError}
          <button type="button" onClick={() => setCoverUploadError(null)}>
            Dismiss
          </button>
        </p>
      ) : null}

      <section className={styles.shelf} aria-label="Book carousel">
        {!booksLoaded ? (
          <p className={styles.status}>
            {loading ? 'Loading your books…' : 'Your books could not be loaded.'}
          </p>
        ) : books.length === 0 ? (
          <button
            type="button"
            className={styles.emptyCover}
            onClick={openUploadPicker}
            aria-label="Upload your first book"
          >
            <span className={styles.emptyMark} aria-hidden="true">
              +
            </span>
            <span>Upload your first book</span>
          </button>
        ) : (
          <div className={styles.carouselClip}>
            <div ref={stageRef} className={styles.stage}>
              <div className={styles.coverLayer}>
                {books.map((book, index) => (
                  <CoverSlide
                    key={book.id}
                    book={book}
                    coverUrl={`/api/books/${book.id}/cover?v=${coverVersions[book.id] ?? 0}`}
                    isFocused={index === activeIndex}
                    coverUploading={coverUploading}
                    setCoverRef={(element) => {
                      coversRef.current[index] = element;
                    }}
                    coverInputRef={coverInputRef}
                    onCoverFileChange={onCoverFileChange}
                    onActivate={activateBook}
                    onUpload={onUploadCover}
                    onReset={onResetCover}
                  />
                ))}
              </div>
              <div
                ref={carouselRef}
                className={styles.track}
                onScroll={onCarouselScroll}
                onTouchStart={onCarouselTouchStart}
                onTouchEnd={onCarouselTouchEnd}
                onTouchCancel={onCarouselTouchCancel}
                onClick={onCarouselClick}
                role="region"
                aria-label="Swipe to browse books"
              >
                {books.map((book, index) => (
                  <div
                    key={book.id}
                    ref={(element) => {
                      slotsRef.current[index] = element;
                    }}
                    className={styles.slot}
                    aria-hidden="true"
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {focusedBook ? (
          <div className={styles.dots} aria-hidden="true">
            {books.map((book, index) => (
              <span key={book.id} data-active={index === activeIndex} />
            ))}
          </div>
        ) : null}

        {focusedBook ? (
          <div className={styles.bookDetails}>
            <div className={styles.progressLabels}>
              <span>
                {completed} / {progressTotal}
              </span>
              <span>{remaining} remaining</span>
            </div>
            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-label={`${completed} of ${progressTotal} readable pages complete`}
              aria-valuemin={0}
              aria-valuemax={progressTotal}
              aria-valuenow={completed}
            >
              <span
                style={{
                  width: `${progressTotal ? Math.min(100, (completed / progressTotal) * 100) : 0}%`,
                }}
              />
            </div>
            <div className={styles.titleRow}>
              <h1>{focusedBook.title}</h1>
              <button
                type="button"
                className={styles.moreButton}
                aria-label={`More options for ${focusedBook.title}`}
                onClick={() => setPendingDelete(focusedBook)}
              >
                <Icon name="more" />
              </button>
            </div>
            <p className={styles.author}>{focusedBook.author || ' '}</p>
          </div>
        ) : null}
      </section>

      <nav className={styles.bottomBar} aria-label="Main navigation">
        <span
          className={styles.navItem}
          role="status"
          aria-label={`Current streak: ${streak ?? 'unavailable'}`}
        >
          <Icon name="flame" />
          <span>{streak ?? '–'}</span>
        </span>
        <button
          type="button"
          className={styles.uploadButton}
          onClick={openUploadPicker}
          aria-label={uploading ? 'Uploading book' : 'Upload a PDF book'}
          disabled={uploading}
        >
          <Icon name="upload" />
        </button>
        <Link className={styles.navItem} to="/settings" aria-label="Settings">
          <Icon name="settings" />
        </Link>
      </nav>

      <input
        ref={bookInputRef}
        className={styles.hiddenInput}
        type="file"
        accept="application/pdf,.pdf"
        onChange={onBookFileChange}
        aria-label="Choose a PDF book"
      />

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
          if (pendingDelete) void removeBook(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </main>
  );
}
