'use client';

import { useEffect, useState } from 'react';
import type { HealthResponse } from '@aevum/shared';

type Status = 'loading' | 'reachable' | 'unavailable';
const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

export function ApiStatus() {
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    let active = true;

    async function check() {
      try {
        if (!apiBaseUrl) throw new Error('API URL is not configured.');
        const response = await fetch(
          `${apiBaseUrl.replace(/\/$/, '')}/health`,
          {
            signal: controller.signal,
            cache: 'no-store',
          },
        );
        if (!response.ok) throw new Error('API request failed.');
        const data: Partial<HealthResponse> | null = await response.json();
        if (data?.status !== 'ok' || data?.service !== 'aevum-api')
          throw new Error('Unexpected health response.');
        if (active) setStatus('reachable');
      } catch {
        if (active) setStatus('unavailable');
      } finally {
        clearTimeout(timeout);
      }
    }

    void check();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);

  const heading = {
    loading: 'Checking your connection',
    reachable: 'API is reachable',
    unavailable: 'API is unavailable',
  }[status];
  const detail = {
    loading: 'Contacting the local Aevum API…',
    reachable: 'The web app can reach the Aevum backend.',
    unavailable:
      'Check that the API is running and the web app’s API address is configured, then try again.',
  }[status];

  return (
    <section className="status-card" aria-labelledby="connection-title">
      <div role="status" aria-live="polite">
        <div className="status-heading">
          <span className={`status-dot ${status}`} aria-hidden="true" />
          <h2 id="connection-title">{heading}</h2>
        </div>
        <p>{detail}</p>
      </div>
      <p className="note">
        This checks API reachability. Database readiness is checked separately.
      </p>
      <button
        disabled={status === 'loading'}
        onClick={() => {
          setStatus('loading');
          setAttempt((value) => value + 1);
        }}
      >
        {status === 'loading' ? 'Checking…' : 'Check again'}
      </button>
    </section>
  );
}
