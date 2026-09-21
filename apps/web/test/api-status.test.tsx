import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiStatus } from '../src/components/api-status';

describe('API connectivity', () => {
  it('shows loading while the request is pending', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    render(<ApiStatus />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Checking your connection',
    );
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('reports a verified health response', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ status: 'ok', service: 'aevum-api' })),
      );
    vi.stubGlobal('fetch', fetch);
    render(<ApiStatus />);
    expect(await screen.findByText('API is reachable')).toBeVisible();
    expect(fetch).toHaveBeenCalledWith(
      'http://127.0.0.1:3001/api/v1/health',
      expect.objectContaining({
        cache: 'no-store',
        signal: expect.any(AbortSignal),
      }),
    );
    expect(
      screen.getByText(/Database readiness is checked separately/),
    ).toBeVisible();
  });

  it('can recover from a network failure through retry', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError('Network error'))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ status: 'ok', service: 'aevum-api' })),
        ),
    );
    render(<ApiStatus />);
    expect(await screen.findByText('API is unavailable')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('API is reachable')).toBeVisible();
  });

  it.each([
    new Response('unavailable', { status: 503 }),
    new Response(JSON.stringify({ status: 'ok', service: 'another-api' })),
    new Response('not JSON'),
    new Response('null'),
  ])(
    'does not report reachability for an invalid response',
    async (response) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
      render(<ApiStatus />);
      expect(await screen.findByText('API is unavailable')).toBeVisible();
    },
  );

  it('aborts a pending request when the component is removed', () => {
    const fetch = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetch);
    const { unmount } = render(<ApiStatus />);
    const signal = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1]
      .signal;
    unmount();
    expect(signal?.aborted).toBe(true);
  });

  it('turns a hung request into an unavailable state after the timeout', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          (_url: string, options: RequestInit) =>
            new Promise((_resolve, reject) => {
              options.signal?.addEventListener('abort', () =>
                reject(new DOMException('Aborted', 'AbortError')),
              );
            }),
        ),
      );
      render(<ApiStatus />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(screen.getByText('API is unavailable')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });
});
