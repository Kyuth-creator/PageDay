import { useEffect, useState, type FormEvent } from 'react';
import { getDevice, switchLibrary } from '../../api/client';
import { Button } from '../../components/Button';
import styles from './SettingsPage.module.css';

export function DeviceSection() {
  const [code, setCode] = useState('');
  const [entry, setEntry] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getDevice()
      .then((device) => {
        if (!cancelled) setCode(device.code);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Could not load your code.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await switchLibrary(entry);
      // A full reload drops the cached books from the previous library.
      window.location.assign('/');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not use that code.');
      setSaving(false);
    }
  }

  return (
    <section className={styles.deviceSection} aria-labelledby="device-title">
      <h2 id="device-title">Your library code</h2>
      <p>
        Your books and progress belong to this code. Write it down, or enter it on another
        device to share them.
      </p>
      <p className={styles.deviceCode}>{code || '…'}</p>
      <form className={styles.deviceForm} onSubmit={(event) => void onSubmit(event)}>
        <input
          value={entry}
          onChange={(event) => setEntry(event.target.value)}
          placeholder="XXXX-XXXX-XXXX"
          aria-label="Enter a library code"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
        />
        <Button type="submit" disabled={saving || !entry.trim()}>
          {saving ? 'Switching…' : 'Use code'}
        </Button>
      </form>
      <p>Using another code switches this device to that library.</p>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
