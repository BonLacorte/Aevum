import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DataPrivacy } from '../src/components/data-privacy';
import { PrivacyBoundary } from '../src/components/privacy-boundary';
import { clearPersonalState, privacySignal } from '../src/lib/privacy-state';
const email = 'person@example.test';
const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status });
function open(account = false) {
  render(
    <PrivacyBoundary>
      <DataPrivacy email={email} />
    </PrivacyBoundary>,
  );
  fireEvent.click(
    screen.getByRole('button', {
      name: account ? 'Delete my account' : 'Delete all workspace data',
    }),
  );
}
describe('Data & Privacy', () => {
  it('requires exact reset phrase and initially focuses safe Cancel', () => {
    open();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    const confirm = screen.getByRole('button', {
      name: 'Confirm permanent deletion',
    });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Type DELETE ALL WORKSPACE DATA'), {
      target: { value: 'delete all workspace data' },
    });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Type DELETE ALL WORKSPACE DATA'), {
      target: { value: 'DELETE ALL WORKSPACE DATA' },
    });
    expect(confirm).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      screen.getByRole('button', { name: 'Delete all workspace data' }),
    ).toHaveFocus();
  });
  it('requires both exact account phrase and current email', () => {
    open(true);
    const confirm = screen.getByRole('button', {
      name: 'Confirm permanent deletion',
    });
    fireEvent.change(screen.getByLabelText('Type DELETE MY ACCOUNT'), {
      target: { value: 'DELETE MY ACCOUNT' },
    });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Current verified email'), {
      target: { value: email },
    });
    expect(confirm).toBeEnabled();
  });
  it('successful reset uses fresh header CSRF, no receipt/version and clears mounted personal state', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response({ csrfToken: 'csrf' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    open();
    fireEvent.change(screen.getByLabelText('Type DELETE ALL WORKSPACE DATA'), {
      target: { value: 'DELETE ALL WORKSPACE DATA' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm permanent deletion' }),
    );
    expect(await screen.findByText('You are signed out')).toBeVisible();
    const init = fetch.mock.calls[1]![1] as RequestInit;
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'X-CSRF-Token': 'csrf',
    });
    expect(init.body).toBe(
      JSON.stringify({ confirmation: 'DELETE ALL WORKSPACE DATA' }),
    );
    expect(screen.queryByText('Data & Privacy')).not.toBeInTheDocument();
  });
  it('network failure reports unknown outcome and never automatically replays', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response({ csrfToken: 'csrf' }))
      .mockRejectedValueOnce(new TypeError('network'));
    vi.stubGlobal('fetch', fetch);
    open();
    fireEvent.change(screen.getByLabelText('Type DELETE ALL WORKSPACE DATA'), {
      target: { value: 'DELETE ALL WORKSPACE DATA' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm permanent deletion' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'outcome is unknown',
    );
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('stale session clears state without claiming deletion succeeded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response({ detail: 'Session ended' }, 401)),
    );
    open();
    fireEvent.change(screen.getByLabelText('Type DELETE ALL WORKSPACE DATA'), {
      target: { value: 'DELETE ALL WORKSPACE DATA' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm permanent deletion' }),
    );
    expect(await screen.findByText('You are signed out')).toBeVisible();
    expect(screen.queryByText(/deletion succeeded/i)).not.toBeInTheDocument();
  });
  it('native export sends only a hidden body token and does not claim save completion', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response({ csrfToken: 'secret' })),
    );
    const tab = { opener: {}, close: vi.fn() };
    const opened = vi
      .spyOn(window, 'open')
      .mockReturnValue(tab as unknown as Window);
    const submit = vi
      .spyOn(HTMLFormElement.prototype, 'submit')
      .mockImplementation(function (this: HTMLFormElement) {
        expect(this.action).toBe('http://localhost:3001/api/v1/privacy/export');
        expect(this.method).toBe('post');
        expect([...new FormData(this).entries()]).toEqual([
          ['csrfToken', 'secret'],
        ]);
      });
    render(<DataPrivacy email={email} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export my data' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Download requested',
    );
    expect(submit).toHaveBeenCalledOnce();
    expect(document.querySelector('input[name="csrfToken"]')).toBeNull();
    submit.mockRestore();
    opened.mockRestore();
  });
  it('clearing state aborts pending personal fetches', async () => {
    render(
      <PrivacyBoundary>
        <p>Private draft</p>
      </PrivacyBoundary>,
    );
    const signal = privacySignal();
    clearPersonalState(false);
    await waitFor(() => expect(signal.aborted).toBe(true));
    expect(await screen.findByText('You are signed out')).toBeVisible();
    expect(screen.queryByText('Private draft')).not.toBeInTheDocument();
  });
});
