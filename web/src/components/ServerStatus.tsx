import { useCallback, useEffect, useState } from 'react';
import { ApiError, getHealth } from '../api/client';
import styles from './ServerStatus.module.css';

type Status = 'checking' | 'connected' | 'disconnected';

export function ServerStatus() {
  const [status, setStatus] = useState<Status>('checking');
  const [detail, setDetail] = useState('Checking the API…');

  const checkServer = useCallback(async () => {
    try {
      const health = await getHealth();
      if (health.status === 'ok') {
        setStatus('connected');
        setDetail('Server connected');
      } else {
        setStatus('disconnected');
        setDetail(`Unexpected status: ${health.status}`);
      }
    } catch (error) {
      setStatus('disconnected');
      if (error instanceof ApiError) {
        setDetail(
          error.status === 0
            ? 'Cannot reach the server. Start it with npm run dev.'
            : `Server returned ${error.status}`,
        );
      } else {
        setDetail('Cannot reach the API. Is the backend running?');
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getHealth()
      .then((health) => {
        if (cancelled) return;
        if (health.status === 'ok') {
          setStatus('connected');
          setDetail('Server connected');
        } else {
          setStatus('disconnected');
          setDetail(`Unexpected status: ${health.status}`);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setStatus('disconnected');
        if (error instanceof ApiError) {
          setDetail(
            error.status === 0
              ? 'Cannot reach the server. Start it with npm run dev.'
              : `Server returned ${error.status}`,
          );
        } else {
          setDetail('Cannot reach the API. Is the backend running?');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={styles.banner} data-status={status} role="status">
      <span className={styles.dot} aria-hidden="true" />
      <span>{detail}</span>
      {status === 'disconnected' ? (
        <button
          type="button"
          className={styles.retry}
          onClick={() => {
            setStatus('checking');
            setDetail('Checking the API…');
            void checkServer();
          }}
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}
