import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getProgress, resetProgress, updateSettings } from '../../api/client';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DeviceSection } from './DeviceSection';
import styles from './SettingsPage.module.css';

export function SettingsPage() {
  const [quizMode, setQuizMode] = useState(true);
  const [streakMode, setStreakMode] = useState<'testing' | 'daily'>('testing');
  const [readingView, setReadingView] = useState<'page' | 'scroll'>('page');
  const [pendingReset, setPendingReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadSettings() {
      try {
        const progress = await getProgress();
        if (!cancelled) {
          setQuizMode(progress.settings.quiz_mode ?? true);
          setStreakMode(progress.settings.streak_mode ?? 'testing');
          setReadingView(progress.settings.reading_view ?? 'page');
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Could not load settings.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadSettings();
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggleQuizMode() {
    const nextMode = !quizMode;
    setSaving(true);
    setError(null);
    try {
      const settings = await updateSettings({ quiz_mode: nextMode });
      setQuizMode(settings.quiz_mode);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStreakMode() {
    const nextMode = streakMode === 'testing' ? 'daily' : 'testing';
    setSaving(true);
    setError(null);
    try {
      const settings = await updateSettings({ streak_mode: nextMode });
      setStreakMode(settings.streak_mode);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleReadingView() {
    const nextView = readingView === 'page' ? 'scroll' : 'page';
    setSaving(true);
    setError(null);
    try {
      const settings = await updateSettings({ reading_view: nextView });
      setReadingView(settings.reading_view);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmReset() {
    if (resetting) return;
    setResetting(true);
    setError(null);
    try {
      await resetProgress();
      setQuizMode(true);
      setStreakMode('testing');
      setReadingView('page');
      setPendingReset(false);
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : 'Could not reset progress.');
    } finally {
      setResetting(false);
    }
  }

  return (
    <main className={styles.page}>
      <Link className={styles.backLink} to="/">
        <span aria-hidden="true">←</span> Your books
      </Link>
      <header className={styles.header}>
        <p className={styles.eyebrow}>MAKE IT YOURS</p>
        <h1>Settings</h1>
        <p>Choose how you want to read today.</p>
      </header>

      {loading ? <p className={styles.notice}>Loading settings…</p> : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      {!loading ? (
        <>
          <div className={styles.settingsList}>
            <section className={styles.card} aria-labelledby="quiz-mode-title">
              <div className={styles.settingCopy}>
                <h2 id="quiz-mode-title">Reading quizzes</h2>
                <p>
                  {quizMode
                    ? 'Answer three questions after each page to unlock the next one.'
                    : 'Mark pages complete as soon as you finish reading.'}
                </p>
              </div>
              <Button
                className={styles.toggle}
                variant={quizMode ? 'primary' : 'ghost'}
                role="switch"
                aria-checked={quizMode}
                aria-label="Reading quizzes"
                disabled={saving || resetting}
                onClick={() => void toggleQuizMode()}
              >
                {saving ? 'Saving…' : quizMode ? 'On' : 'Off'}
              </Button>
            </section>

            <section className={styles.card} aria-labelledby="streak-mode-title">
              <div className={styles.settingCopy}>
                <h2 id="streak-mode-title">Streak mode</h2>
                <p>
                  {streakMode === 'testing'
                    ? 'Testing: every completed page adds to your streak.'
                    : 'Daily: keep your streak by completing a page each local calendar day.'}
                </p>
              </div>
              <Button
                className={styles.toggle}
                variant={streakMode === 'daily' ? 'primary' : 'ghost'}
                role="switch"
                aria-checked={streakMode === 'daily'}
                aria-label="Daily streak mode"
                disabled={saving || resetting}
                onClick={() => void toggleStreakMode()}
              >
                {saving ? 'Saving…' : streakMode === 'daily' ? 'Daily' : 'Testing'}
              </Button>
            </section>

            <section className={styles.card} aria-labelledby="reading-view-title">
              <div className={styles.settingCopy}>
                <h2 id="reading-view-title">Reading view</h2>
                <p>
                  {readingView === 'page'
                    ? 'Page: read the full page at your own pace.'
                    : 'Scroll: read bite-sized cards by swiping or scrolling.'}
                </p>
              </div>
              <Button
                className={styles.toggle}
                variant={readingView === 'scroll' ? 'primary' : 'ghost'}
                role="switch"
                aria-checked={readingView === 'scroll'}
                aria-label="Scroll reading mode"
                disabled={saving || resetting}
                onClick={() => void toggleReadingView()}
              >
                {saving ? 'Saving…' : readingView === 'scroll' ? 'Scroll' : 'Page'}
              </Button>
            </section>
          </div>

          <DeviceSection />

          <section className={styles.resetSection} aria-labelledby="reset-title">
            <div>
              <h2 id="reset-title">Start fresh</h2>
              <p>Reset streaks and reading progress. Your uploaded books will stay.</p>
            </div>
            <Button
              variant="danger"
              disabled={saving || resetting}
              onClick={() => setPendingReset(true)}
            >
              Reset progress
            </Button>
          </section>
        </>
      ) : null}

      <ConfirmDialog
        open={pendingReset}
        title="Reset all progress?"
        message="Your streaks and completed pages will be cleared. Your books and uploaded files will not be deleted."
        confirmLabel={resetting ? 'Resetting…' : 'Reset progress'}
        onCancel={() => {
          if (!resetting) setPendingReset(false);
        }}
        onConfirm={() => void confirmReset()}
      />
    </main>
  );
}
