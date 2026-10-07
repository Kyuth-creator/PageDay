import { useEffect, useState } from 'react';
import { getProgress } from '../api/client';
import type { StreakUpdatedEvent } from '../types';
import styles from './StreakBadge.module.css';

export function StreakBadge() {
  const [current, setCurrent] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [popping, setPopping] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let animationTimer: ReturnType<typeof setTimeout> | undefined;

    function onStreakIncreased(event: Event) {
      const detail = (event as CustomEvent<StreakUpdatedEvent>).detail;
      setCurrent(detail.current);
      setError(false);
      setPopping(false);
      requestAnimationFrame(() => setPopping(true));
      if (animationTimer !== undefined) clearTimeout(animationTimer);
      animationTimer = setTimeout(() => setPopping(false), 280);
    }

    window.addEventListener('pageaday:streak-increased', onStreakIncreased);

    async function loadStreak() {
      try {
        const progress = await getProgress();
        if (cancelled) return;
        setCurrent(progress.streak.current);
        setError(false);
      } catch {
        if (!cancelled) setError(true);
      }
    }

    void loadStreak();
    return () => {
      cancelled = true;
      window.removeEventListener('pageaday:streak-increased', onStreakIncreased);
      if (animationTimer !== undefined) clearTimeout(animationTimer);
    };
  }, []);

  if (error) {
    return (
      <span className={styles.badge} role="status">
        Streak unavailable
      </span>
    );
  }

  return (
    <span
      className={styles.badge}
      data-popping={popping}
      role="status"
      aria-label={`Current streak: ${current ?? 'loading'}`}
    >
      <span className={styles.flame} aria-hidden="true">
        🔥
      </span>
      <span>{current ?? '…'}</span>
    </span>
  );
}
