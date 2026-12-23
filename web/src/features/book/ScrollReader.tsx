import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { groupSentencesIntoCards } from './scrollCards';
import styles from './ScrollReader.module.css';

type ScrollReaderProps = {
  bookTitle: string;
  pageNumber: number;
  text: string;
  saving: boolean;
  onBack: () => void;
  onDone: () => void;
};

export function ScrollReader({
  bookTitle,
  pageNumber,
  text,
  saving,
  onBack,
  onDone,
}: ScrollReaderProps) {
  const cards = useMemo(() => groupSentencesIntoCards(text), [text]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const moveToCard = useCallback((index: number) => {
    const container = scrollRef.current;
    if (!container) return;
    const nextIndex = Math.max(0, Math.min(cards.length - 1, index));
    container.scrollTo({
      top: nextIndex * container.clientHeight,
      behavior: 'instant',
    });
    setActiveIndex(nextIndex);
  }, [cards.length]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.code === 'Space') {
        if (event.code === 'Space' && target instanceof HTMLButtonElement) return;
        event.preventDefault();
        moveToCard(activeIndex + (event.key === 'ArrowUp' ? -1 : 1));
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, moveToCard]);

  function updateActiveCard() {
    const container = scrollRef.current;
    if (!container || container.clientHeight === 0) return;
    const index = Math.round(container.scrollTop / container.clientHeight);
    setActiveIndex(Math.max(0, Math.min(cards.length - 1, index)));
  }

  return (
    <section className={styles.reader} aria-label={`Scroll reader for ${bookTitle}`}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{bookTitle}</p>
          <h1>Page {pageNumber}</h1>
        </div>
        <p className={styles.progress} aria-live="polite">
          {activeIndex + 1} / {cards.length}
        </p>
      </header>
      <div
        ref={scrollRef}
        className={styles.cardScroller}
        onScroll={updateActiveCard}
        aria-label="Reading cards"
        tabIndex={0}
      >
        {cards.map((card, index) => (
          <article
            className={styles.card}
            data-active={index === activeIndex}
            aria-label={`Card ${index + 1} of ${cards.length}`}
            key={`${pageNumber}-${index}`}
          >
            <div className={styles.cardText}>
              {card.split('\n\n').map((paragraph, paragraphIndex) => (
                <p key={`${pageNumber}-${index}-${paragraphIndex}`}>{paragraph}</p>
              ))}
            </div>
            {index === cards.length - 1 ? (
              <div className={styles.actions}>
                <Button variant="ghost" onClick={onBack}>
                  Back to path
                </Button>
                <Button onClick={onDone} disabled={saving}>
                  {saving ? 'Saving…' : 'Done reading'}
                </Button>
              </div>
            ) : (
              <span className={styles.swipeHint} aria-hidden="true">
                Scroll or swipe to continue ↓
              </span>
            )}
          </article>
        ))}
      </div>
      <p className={styles.keyboardHint}>Use ↑ ↓ or Space to move between cards.</p>
    </section>
  );
}
