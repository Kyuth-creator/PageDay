import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { ArrowLeftIcon, CheckIcon, LockIcon, StreakIcon } from '../../components/Icons';
import { StreakBadge } from '../../components/StreakBadge';
import {
  ApiError,
  completeBookPage,
  getBookChapters,
  getBookPages,
  getPageQuiz,
  getProgress,
  listBooks,
} from '../../api/client';
import type {
  BookProgress,
  BookSummary,
  ChapterProgress,
  PageCompletionResult,
  PageQuiz,
  PageRecord,
} from '../../types';
import { ScrollReader } from './ScrollReader';
import { useIdleVisibility } from './useIdleVisibility';
import styles from './BookPage.module.css';

type StepState = 'completed' | 'current' | 'locked';
const HEADING_PARAGRAPH = /^(?:chapter\s+(?:\d+|[ivxlcdm]+|[a-z]+)\b|(?:prologue|epilogue|interlude|appendix|dedication)\b|(?:part|book)\s+(?:\d+|[ivxlcdm]+|[a-z]+)\b|(?:\d+|[ivxlcdm]+)[.)]?$)/i;
const PARAGRAPH_ENDING = /[.!?]["'”’»)\]}]*$/u;
type QuizState =
  | 'idle'
  | 'loading'
  | 'question'
  | 'results'
  | 'rate-limit'
  | 'error'
  | 'completion-error';

function isHeadingParagraph(paragraph: string): boolean {
  return HEADING_PARAGRAPH.test(paragraph.trim()) ||
    (paragraph.trim().length <= 80 && !PARAGRAPH_ENDING.test(paragraph.trim()));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function BookTopBar({ isPath }: { isPath: boolean }) {
  const { ref, visible } = useIdleVisibility<HTMLDivElement>(!isPath);

  return (
    <div
      ref={ref}
      className={styles.topBar}
      data-visible={visible}
    >
      <Link
        className={`${styles.backLink} ${isPath ? styles.pathBackLink : ''}`}
        to="/"
      >
        {isPath ? <ArrowLeftIcon className={styles.backIcon} /> : null}
        Your books
      </Link>
      <StreakBadge className={isPath ? styles.pathStreakBadge : undefined} />
    </div>
  );
}

export function BookPage() {
  const { bookId = '' } = useParams();
  const [book, setBook] = useState<BookSummary | null>(null);
  const [pages, setPages] = useState<PageRecord[]>([]);
  const [chapters, setChapters] = useState<ChapterProgress[]>([]);
  const [chapterLoadError, setChapterLoadError] = useState<string | null>(null);
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const [chapterScrollTarget, setChapterScrollTarget] = useState<{
    pageNumber: number;
    highlight: boolean;
  } | null>(null);
  const [chapterHighlightPage, setChapterHighlightPage] = useState<number | null>(null);
  const [currentPageInView, setCurrentPageInView] = useState(true);
  const [progress, setProgress] = useState<BookProgress>({
    completed_pages: [],
    current_page: 1,
  });
  const [quizMode, setQuizMode] = useState(true);
  const [readingView, setReadingView] = useState<'page' | 'scroll'>('page');
  const [selectedPage, setSelectedPage] = useState<PageRecord | null>(null);
  const [rereading, setRereading] = useState(false);
  const [quiz, setQuiz] = useState<PageQuiz | null>(null);
  const [quizState, setQuizState] = useState<QuizState>('idle');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answerIndex, setAnswerIndex] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [savingCompletion, setSavingCompletion] = useState(false);
  const [passed, setPassed] = useState(false);
  const [quizSkipped, setQuizSkipped] = useState(false);
  const [completionResult, setCompletionResult] = useState<PageCompletionResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const stepRefs = useRef<Record<number, HTMLLIElement | null>>({});

  useEffect(() => {
    let cancelled = false;

    async function loadBook() {
      setLoading(true);
      setError(null);
      setBook(null);
      setPages([]);
      setChapters([]);
      setChapterLoadError(null);
      setChaptersOpen(false);
      setChapterScrollTarget(null);
      setChapterHighlightPage(null);
      setProgress({ completed_pages: [], current_page: 1 });
      setQuizMode(true);
      setReadingView('page');
      setSelectedPage(null);
      setRereading(false);
      setQuiz(null);
      setQuizState('idle');
      setCompletionResult(null);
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
        setQuizMode(savedProgress.settings.quiz_mode ?? true);
        setReadingView(savedProgress.settings.reading_view ?? 'page');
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

  useEffect(() => {
    let cancelled = false;
    void getBookChapters(bookId)
      .then((loadedChapters) => {
        if (!cancelled) setChapters(loadedChapters);
      })
      .catch((chapterError: unknown) => {
        if (!cancelled) setChapterLoadError(errorMessage(chapterError));
      });
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  useEffect(() => {
    if (chaptersOpen || chapterScrollTarget === null) return;
    let debounceTimer: number | undefined;
    let fallbackTimer: number | undefined;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const supportsScrollEnd = 'onscrollend' in document;
    const clearScrollWait = () => {
      if (debounceTimer !== undefined) window.clearTimeout(debounceTimer);
      if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
      document.removeEventListener('scrollend', finishScroll);
      window.removeEventListener('scroll', onScroll);
    };
    const finishScroll = () => {
      clearScrollWait();
      if (
        chapterScrollTarget.highlight &&
        !prefersReducedMotion
      ) {
        setChapterHighlightPage(chapterScrollTarget.pageNumber);
      }
      setChapterScrollTarget(null);
    };
    const onScroll = () => {
      if (supportsScrollEnd) return;
      if (debounceTimer !== undefined) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(finishScroll, 100);
    };

    const frame = window.requestAnimationFrame(() => {
      const targetStep = stepRefs.current[chapterScrollTarget.pageNumber];
      if (!targetStep) {
        setChapterScrollTarget(null);
        return;
      }
      const rect = targetStep.getBoundingClientRect();
      const scrollNeeded =
        Math.abs(window.innerHeight / 2 - (rect.top + rect.height / 2)) > 1;
      targetStep.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
      if (!chapterScrollTarget.highlight || !scrollNeeded || prefersReducedMotion) {
        finishScroll();
        return;
      }
      if (supportsScrollEnd) {
        document.addEventListener('scrollend', finishScroll, { once: true });
      } else {
        window.addEventListener('scroll', onScroll, { passive: true });
        debounceTimer = window.setTimeout(finishScroll, 100);
      }
      fallbackTimer = window.setTimeout(finishScroll, 2000);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      clearScrollWait();
    };
  }, [chapterScrollTarget, chaptersOpen]);

  useEffect(() => {
    if (chapterHighlightPage === null) return;
    const timeout = window.setTimeout(() => setChapterHighlightPage(null), 600);
    return () => window.clearTimeout(timeout);
  }, [chapterHighlightPage]);

  const completedPages = useMemo(
    () => new Set(progress.completed_pages),
    [progress.completed_pages],
  );
  const currentPage = pages.find((page) => !completedPages.has(page.page_number))?.page_number;
  useEffect(() => {
    if (chaptersOpen || selectedPage || currentPage === undefined) return;
    const currentStep = stepRefs.current[currentPage];
    if (!currentStep) return;
    const observer = new IntersectionObserver(([entry]) => {
      setCurrentPageInView(entry.isIntersecting);
    });
    observer.observe(currentStep);
    return () => observer.disconnect();
  }, [chaptersOpen, currentPage, pages.length, selectedPage]);

  const chapterMarkers = useMemo(() => {
    const markers = new Map<number, string[]>();
    chapters.forEach((chapter) => {
      const firstPage = pages.find((page) => page.page_number >= chapter.start_page);
      if (!firstPage) return;
      const titles = markers.get(firstPage.page_number) ?? [];
      titles.push(chapter.title);
      markers.set(firstPage.page_number, titles);
    });
    return markers;
  }, [chapters, pages]);
  const currentChapterIndex = chapters.findIndex((chapter, index) => {
    const nextChapter = chapters[index + 1];
    return (
      currentPage !== undefined &&
      chapter.start_page <= currentPage &&
      (nextChapter === undefined || currentPage < nextChapter.start_page)
    );
  });
  const activeQuestion = quiz?.questions[questionIndex];
  const passedQuiz = quizSkipped || (passed && score >= 2);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }

      if (quizState === 'question' && !event.altKey && !event.ctrlKey && !event.metaKey) {
        if (/^[1-4]$/.test(event.key) && answerIndex === null) {
          event.preventDefault();
          document
            .querySelector<HTMLButtonElement>(`[aria-keyshortcuts="${event.key}"]`)
            ?.click();
        } else if (event.key === 'Enter' && answerIndex !== null) {
          if (
            (target instanceof HTMLButtonElement && !target.disabled) ||
            (target instanceof HTMLElement && target.tagName === 'A')
          ) {
            return;
          }
          event.preventDefault();
          document.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Enter"]')?.click();
        }
      } else if (quizState === 'results' && passedQuiz && event.key === 'Enter') {
        if (
          (target instanceof HTMLButtonElement && !target.disabled) ||
          (target instanceof HTMLElement && target.tagName === 'A')
        ) {
          return;
        }
        event.preventDefault();
        document.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Enter"]')?.click();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answerIndex, passedQuiz, quizState]);

  async function requestQuiz() {
    if (!selectedPage) return;
    setQuizState('loading');
    setError(null);
    setPassed(false);
    setQuizSkipped(false);
    try {
      const pageQuiz = await getPageQuiz(bookId, selectedPage.page_number);
      setQuiz(pageQuiz);
      setQuestionIndex(0);
      setAnswerIndex(null);
      setScore(0);
      setQuizState('question');
    } catch (quizError) {
      setError(errorMessage(quizError));
      setQuizState(
        quizError instanceof ApiError && [429, 503].includes(quizError.status)
          ? 'rate-limit'
          : 'error',
      );
    }
  }

  async function saveCompletion(finalScore: number, withoutQuiz = false) {
    if (!selectedPage) return;
    setSavingCompletion(true);
    setError(null);
    setQuizSkipped(withoutQuiz);
    try {
      const result = await completeBookPage(bookId, selectedPage.page_number, finalScore);
      setProgress(result.book_progress);
      setCompletionResult(result);
      if (result.streak_increased) {
        window.dispatchEvent(
          new CustomEvent('pageaday:streak-increased', {
            detail: {
              current: result.streak.current,
              previous: result.previous_streak,
            },
          }),
        );
      }
      setPassed(true);
      setQuizSkipped(withoutQuiz);
      setQuizState('results');
    } catch (completionError) {
      setError(errorMessage(completionError));
      setQuizState('completion-error');
    } finally {
      setSavingCompletion(false);
    }
  }

  function chooseAnswer(choiceIndex: number) {
    if (!quiz || answerIndex !== null) return;
    setAnswerIndex(choiceIndex);
    if (choiceIndex === quiz.questions[questionIndex].correct_index) {
      setScore((current) => current + 1);
    }
  }

  function advanceQuiz() {
    if (!quiz || answerIndex === null) return;
    if (questionIndex < quiz.questions.length - 1) {
      setQuestionIndex((current) => current + 1);
      setAnswerIndex(null);
      return;
    }
    const finalScore = score;
    if (finalScore >= 2) {
      void saveCompletion(finalScore);
    } else {
      setPassed(false);
      setQuizState('results');
    }
  }

  function retryQuiz() {
    setQuestionIndex(0);
    setAnswerIndex(null);
    setScore(0);
    setPassed(false);
    setQuizSkipped(false);
    setError(null);
    setQuizState('question');
  }

  function openReader(page: PageRecord, isRereading = completedPages.has(page.page_number)) {
    setSelectedPage(page);
    setRereading(isRereading);
    setQuiz(null);
    setQuizState('idle');
    setError(null);
    setCompletionResult(null);
  }

  function returnToPath() {
    setSelectedPage(null);
    setRereading(false);
    setQuiz(null);
    setQuizState('idle');
    setError(null);
  }

  function selectChapter(chapter: ChapterProgress) {
    const chapterPage = pages.find((page) => page.page_number >= chapter.start_page);
    if (!chapterPage) return;
    setChapterScrollTarget({ pageNumber: chapterPage.page_number, highlight: true });
    setChaptersOpen(false);
  }

  function scrollToCurrentPage() {
    if (currentPage === undefined) return;
    setChapterScrollTarget({ pageNumber: currentPage, highlight: false });
  }

  function finishReading() {
    if (quizMode) {
      void requestQuiz();
    } else {
      void saveCompletion(3, true);
    }
  }

  function continueAfterQuiz() {
    if (!selectedPage) return;
    if (rereading) {
      setChapterScrollTarget(
        currentPage === undefined
          ? null
          : { pageNumber: currentPage, highlight: false },
      );
      returnToPath();
      return;
    }
    const currentIndex = pages.findIndex((page) => page.page_number === selectedPage.page_number);
    const nextPage = pages[currentIndex + 1];
    if (nextPage) {
      openReader(nextPage);
    } else {
      returnToPath();
    }
  }

  const answerIsCorrect =
    activeQuestion !== undefined && answerIndex === activeQuestion.correct_index;

  return (
    <main
      className={`${styles.page} ${selectedPage ? `${styles.readerPage} reader-screen` : ''} ${!selectedPage ? styles.pathPage : ''}`}
      data-reading-view={selectedPage ? readingView : undefined}
    >
      <BookTopBar
        key={selectedPage ? `reader-${selectedPage.page_number}` : 'path'}
        isPath={!selectedPage}
      />

      {loading ? <p className={styles.notice}>Loading your reading path…</p> : null}
      {error && !book ? (
        <section className={styles.quizPanel} role="alert">
          <h1>We couldn’t open this book.</h1>
          <p>{error}</p>
          <Button onClick={() => window.location.reload()}>Try again</Button>
        </section>
      ) : null}
      {!loading && !error && book && !selectedPage ? (
        <>
          {chaptersOpen ? (
            <section className={styles.chaptersScreen} aria-labelledby="chapters-title">
              <header className={styles.chaptersHeader}>
                <p className={styles.eyebrow}>BOOK INDEX</p>
                <h1 id="chapters-title">Chapters</h1>
              </header>
              <button
                type="button"
                className={styles.chapterBack}
                onClick={() => setChaptersOpen(false)}
              >
                <ArrowLeftIcon className={styles.backIcon} />
                Back to path
              </button>
              <ol className={styles.chapterList} aria-label="Book chapters">
                {chapters.map((chapter, index) => (
                  <li key={`${chapter.start_page}-${index}`}>
                    <button
                      type="button"
                      className={styles.chapterRow}
                      data-current={index === currentChapterIndex}
                      aria-current={index === currentChapterIndex ? 'true' : undefined}
                      aria-label={`${chapter.title}, page ${chapter.start_page}, ${chapter.completed_pages} of ${chapter.total_pages} pages complete${index === currentChapterIndex ? ', current chapter' : ''}`}
                      onClick={() => selectChapter(chapter)}
                    >
                      <span className={styles.chapterTitle}>{chapter.title}</span>
                      <span className={styles.chapterPage}>Page {chapter.start_page}</span>
                      <span className={styles.chapterProgress}>
                        {chapter.completed_pages} / {chapter.total_pages}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ) : (
            <>
              <header className={`${styles.header} ${styles.pathHeader}`}>
                <p className={styles.eyebrow}>YOUR READING PATH</p>
                <h1>{book.title}</h1>
                <p>
                  {completedPages.size} of {pages.length} readable pages complete
                </p>
              </header>

              {chapters.length > 0 ? (
                <div className={styles.chapterToolbar}>
                  <button
                    type="button"
                    className={styles.viewChapters}
                    onClick={() => setChaptersOpen(true)}
                  >
                    View Chapters
                  </button>
                </div>
              ) : chapterLoadError ? (
                <p className={styles.chapterNotice} role="alert">
                  Chapters could not be loaded: {chapterLoadError}
                </p>
              ) : null}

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
                    const pageChapterTitles = chapterMarkers.get(page.page_number) ?? [];
                    return (
                      <Fragment key={page.page_number}>
                        {pageChapterTitles.map((title, chapterIndex) => (
                          <li
                            className={[
                              styles.chapterDivider,
                              chapterHighlightPage === page.page_number
                                ? styles.chapterDividerHighlight
                                : '',
                            ].join(' ')}
                            key={`${page.page_number}-chapter-${chapterIndex}`}
                          >
                            <span>{title}</span>
                          </li>
                        ))}
                        <li
                          ref={(element) => {
                            stepRefs.current[page.page_number] = element;
                          }}
                          className={styles.step}
                          data-side={index % 2 === 0 ? 'left' : 'right'}
                          data-state={state}
                        >
                          <button
                            className={styles.node}
                            type="button"
                            disabled={state === 'locked'}
                            aria-label={
                              state === 'completed'
                                ? `Page ${page.page_number}, completed, reread`
                                : `Page ${page.page_number}, ${state}`
                            }
                            aria-current={state === 'current' ? 'step' : undefined}
                            onClick={() => {
                              if (state !== 'locked') {
                                openReader(page, state === 'completed');
                              }
                            }}
                          >
                            <span className={styles.windowBar}>
                              <span className={styles.windowCircles} aria-hidden="true">
                                <span />
                                <span />
                              </span>
                              <span className={styles.fileName}>
                                page-{String(page.page_number).padStart(3, '0')}.pdf
                              </span>
                              {state === 'completed' ? (
                                <CheckIcon className={styles.stateIcon} />
                              ) : state === 'locked' ? (
                                <LockIcon className={styles.stateIcon} />
                              ) : (
                                <span className={styles.stateIconSpacer} aria-hidden="true" />
                              )}
                            </span>
                            <span className={styles.cardBody}>
                              <span className={styles.pageName}>
                                Page {page.page_number}
                                {state === 'current' ? (
                                  <span className={styles.caret} aria-hidden="true" />
                                ) : null}
                              </span>
                              <span className={styles.statusLine}>
                                {state === 'completed'
                                  ? 'REREAD'
                                  : state === 'current'
                                    ? 'CURRENT'
                                    : 'LOCKED'}
                              </span>
                              {state === 'current' ? (
                                <span className={styles.startAction}>START</span>
                              ) : null}
                            </span>
                          </button>
                        </li>
                      </Fragment>
                    );
                  })}
                </ol>
              )}
              {currentPage !== undefined && !currentPageInView ? (
                <button
                  type="button"
                  className={styles.backToCurrent}
                  onClick={scrollToCurrentPage}
                >
                  Back to current page
                </button>
              ) : null}
            </>
          )}
        </>
      ) : null}

      {!loading && book && selectedPage ? (
        <>
          {quizState === 'idle' && readingView === 'page' ? (
            <section className={styles.reader} aria-label="Page text">
              <p className={styles.readerLabel}>
                {book.title} <span aria-hidden="true">·</span> Page {selectedPage.page_number}
              </p>
              <article className={styles.readingText}>
                {selectedPage.text.split(/\n\n/).map((paragraph, index, paragraphs) => {
                  const isHeading = isHeadingParagraph(paragraph);
                  const followsHeading = index > 0 && isHeadingParagraph(paragraphs[index - 1]);
                  return (
                    <p
                      className={
                        isHeading
                          ? styles.headingParagraph
                          : followsHeading
                            ? styles.paragraphAfterHeading
                            : undefined
                      }
                      key={`${selectedPage.page_number}-${index}`}
                    >
                      {paragraph}
                    </p>
                  );
                })}
              </article>
              <div className={styles.readerActions}>
                <Button className={styles.readerSecondary} variant="ghost" onClick={returnToPath}>
                  Back to path
                </Button>
                <Button
                  className={styles.readerPrimary}
                  onClick={finishReading}
                  disabled={savingCompletion}
                >
                  {savingCompletion ? 'Saving…' : 'Done reading'}
                </Button>
              </div>
            </section>
          ) : null}

          {quizState === 'idle' && readingView === 'scroll' ? (
            <ScrollReader
              bookTitle={book.title}
              pageNumber={selectedPage.page_number}
              text={selectedPage.text}
              saving={savingCompletion}
              onBack={returnToPath}
              onDone={finishReading}
            />
          ) : null}

          {quizState === 'loading' ? (
            <section className={styles.quizPanel} aria-live="polite">
              <div className={styles.spinner} aria-hidden="true" />
              <h1>Making your page quiz…</h1>
              <p>Finding three questions from what you just read.</p>
            </section>
          ) : null}

          {quizState === 'question' && activeQuestion ? (
            <section className={styles.quizPanel} aria-labelledby="question-title">
              <p className={styles.eyebrow}>
                PAGE {selectedPage.page_number} <span aria-hidden="true">·</span> QUESTION{' '}
                {questionIndex + 1}/3
              </p>
              <div
                className={styles.quizProgress}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={3}
                aria-valuenow={questionIndex + 1}
                aria-label={`Question ${questionIndex + 1} of 3`}
              >
                <span style={{ width: `${((questionIndex + 1) / 3) * 100}%` }} />
              </div>
              <p className={styles.keyboardHint}>
                Press 1–4 to choose an answer, then Enter to continue.
              </p>
              <h1 id="question-title">{activeQuestion.question}</h1>
              <div className={styles.choices}>
                {activeQuestion.choices.map((choice, index) => {
                  const isSelected = answerIndex === index;
                  const isCorrectChoice = index === activeQuestion.correct_index;
                  const resultState =
                    answerIndex === null
                      ? 'idle'
                      : isSelected
                        ? isCorrectChoice
                          ? 'correct'
                          : 'incorrect'
                        : isCorrectChoice
                          ? 'revealed'
                          : 'idle';
                  return (
                    <button
                      className={styles.choice}
                      data-result={resultState}
                      type="button"
                      key={`${questionIndex}-${index}`}
                      aria-keyshortcuts={String(index + 1)}
                      disabled={answerIndex !== null}
                      onClick={() => chooseAnswer(index)}
                    >
                      <span className={styles.choiceLetter}>{String.fromCharCode(65 + index)}</span>
                      <span>{choice}</span>
                    </button>
                  );
                })}
              </div>
              {answerIndex !== null ? (
                <div
                  className={styles.feedback}
                  data-result={answerIsCorrect ? 'correct' : 'incorrect'}
                  role="status"
                >
                  <h2>{answerIsCorrect ? 'That’s right!' : 'Not quite!'}</h2>
                  <p>{activeQuestion.explanation}</p>
                </div>
              ) : null}
              <div className={styles.quizActions}>
                <Button variant="ghost" onClick={() => setQuizState('idle')}>
                  Back to reading
                </Button>
                {answerIndex !== null ? (
                  <Button onClick={advanceQuiz} disabled={savingCompletion} aria-keyshortcuts="Enter">
                    {savingCompletion
                      ? 'Saving…'
                      : questionIndex === 2
                        ? 'See results'
                        : 'Next question'}
                  </Button>
                ) : null}
              </div>
            </section>
          ) : null}

          {quizState === 'results' ? (
            <section className={styles.quizPanel} aria-live="polite">
              <p className={styles.eyebrow}>PAGE {selectedPage.page_number} QUIZ</p>
              <div className={passedQuiz ? styles.resultBadge : styles.resultBadgeFail}>
                {passedQuiz ? '★' : '↻'}
              </div>
              <h1>
                {quizSkipped
                  ? 'Page complete!'
                  : passedQuiz
                    ? 'Page mastered!'
                    : 'Almost there!'}
              </h1>
              <p className={styles.resultScore}>
                {quizSkipped
                  ? rereading
                    ? 'You can return to your reading path.'
                    : 'Quiz mode is off — next page unlocked!'
                  : `You got ${score} out of 3${passedQuiz ? (rereading ? '' : ' — next page unlocked!') : ''}`}
              </p>
              {passedQuiz ? (
                <>
                  {completionResult?.streak_increased ? (
                    <div className={styles.streakCelebration} data-streak-mode={completionResult.streak_mode}>
                      <span className={styles.celebrationFlame} aria-hidden="true">
                        <StreakIcon />
                      </span>
                      <span
                        className={styles.numberRoll}
                        aria-label={`Streak ${completionResult.streak.current}`}
                      >
                        <span className={styles.numberTrack}>
                          <span>{completionResult.previous_streak}</span>
                          <span>{completionResult.streak.current}</span>
                        </span>
                      </span>
                      <p>
                        Streak: {completionResult.streak.current}{' '}
                        {completionResult.streak_mode === 'testing' ? 'pages' : 'days'}!
                      </p>
                    </div>
                  ) : null}
                  <Button onClick={continueAfterQuiz} aria-keyshortcuts="Enter">
                    {rereading ||
                    pages.findIndex((page) => page.page_number === selectedPage.page_number) <
                    pages.length - 1
                      ? 'Continue'
                      : 'Finish book'}
                  </Button>
                </>
              ) : (
                <div className={styles.quizActions}>
                  <Button variant="ghost" onClick={() => setQuizState('idle')}>
                    Re-read
                  </Button>
                  <Button onClick={retryQuiz}>Retry</Button>
                </div>
              )}
            </section>
          ) : null}

          {quizState === 'rate-limit' || quizState === 'error' ? (
            <section className={styles.quizPanel} role="alert">
              <div className={styles.resultBadgeFail}>☁</div>
              <h1>
                {quizState === 'rate-limit'
                  ? 'Gemini needs a little breather.'
                  : 'We couldn’t make your quiz.'}
              </h1>
              <p>{error ?? 'The AI is busy right now, try again in a minute'}</p>
              <div className={styles.quizActions}>
                <Button variant="ghost" onClick={() => setQuizState('idle')}>
                  Back to reading
                </Button>
                <Button onClick={() => void requestQuiz()}>Try again</Button>
              </div>
            </section>
          ) : null}

          {quizState === 'completion-error' ? (
            <section className={styles.quizPanel} role="alert">
              <h1>
                {quizSkipped
                  ? 'Your page is read, but progress didn’t save.'
                  : 'Your score is ready, but progress didn’t save.'}
              </h1>
              <p>{error}</p>
              <div className={styles.quizActions}>
                <Button variant="ghost" onClick={() => setQuizState(quizSkipped ? 'idle' : 'question')}>
                  {quizSkipped ? 'Back to reading' : 'Review answers'}
                </Button>
                <Button
                  onClick={() => void saveCompletion(quizSkipped ? 3 : score, quizSkipped)}
                  disabled={savingCompletion}
                >
                  {savingCompletion ? 'Saving…' : 'Try saving again'}
                </Button>
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
