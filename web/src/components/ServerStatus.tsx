import { useEffect, useState } from 'react';
import { ApiError, getHealth } from '../api/client';
import styles from './ServerStatus.module.css';

type Status = 'checking' | 'connected' | 'disconnected';

export function ServerStatus() {
  const [status, setStatus] = useState<Status>('checking');
  const [detail, setDetail] = useState('Checking the API…');

  useEffect(() => {
    let cancelled = false;

    async function check() {
      try {
        const health = await getHealth();
        if (cancelled) {
          return;
        }
        if (health.status === 'ok') {
          setStatus('connected');
          setDetail('Server connected');
        } else {
          setStatus('disconnected');
          setDetail(`Unexpected status: ${health.status}`);
        }
      } catch (error) {
        if (cancelled) {
          return;
        }
        setStatus('disconnected');
        if (error instanceof ApiError) {
          setDetail(`Server returned ${error.status}`);
        } else {
          setDetail('Cannot reach the API. Is the backend running?');
        }
      }
    }

    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <p className={styles.banner} data-status={status} role="status">
      <span className={styles.dot} aria-hidden="true" />
      <span>{detail}</span>
    </p>
  );
}
