import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Account } from '../src/components/account';

const profile = {
  id: 'user',
  email: 'person@example.test',
  displayName: 'Person',
  avatarUrl: null,
  timezone: 'UTC',
  locale: 'en-US',
  version: 3,
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
describe('Account and profile', () => {
  it('offers Google sign-in when the API rejects a missing session', async () => {
    const fetch = vi.fn().mockResolvedValue(json({}, 401));
    vi.stubGlobal('fetch', fetch);
    render(<Account />);
    expect(
      await screen.findByRole('button', { name: 'Continue with Google' }),
    ).toBeEnabled();
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:3001/api/v1/users/me',
      expect.objectContaining({ credentials: 'include', cache: 'no-store' }),
    );
  });
  it('recovers from an unavailable API', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new Error())
        .mockResolvedValueOnce(json({}, 401)),
    );
    render(<Account />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('button', { name: 'Continue with Google' }),
    ).toBeVisible();
  });
  it('saves only editable fields with fresh CSRF and version headers', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json(profile))
      .mockResolvedValueOnce(json({ csrfToken: 'csrf' }))
      .mockResolvedValueOnce(
        json({ ...profile, displayName: 'Edited', version: 4 }),
      );
    vi.stubGlobal('fetch', fetch);
    render(<Account />);
    const name = await screen.findByLabelText('Display name');
    fireEvent.change(name, { target: { value: 'Edited' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('Profile saved.')).toBeVisible();
    const [url, options] = fetch.mock.calls[2] as [string, RequestInit];
    expect(url).toMatch(/users\/me$/);
    expect(options.headers).toEqual({
      'Content-Type': 'application/json',
      'X-CSRF-Token': 'csrf',
      'X-Resource-Version': '3',
    });
    expect(JSON.parse(options.body as string)).toEqual({
      displayName: 'Edited',
      avatarUrl: null,
      timezone: 'UTC',
      locale: 'en-US',
    });
  });
  it('does not silently overwrite a concurrent profile edit', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(json(profile))
        .mockResolvedValueOnce(json({ csrfToken: 'csrf' }))
        .mockResolvedValueOnce(json({}, 409)),
    );
    render(<Account />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Save profile' }),
    );
    expect(await screen.findByText(/changed in another session/)).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Reload profile' }),
    ).toBeEnabled();
  });
  it.each([
    ['Sign out', '/auth/logout'],
    ['Sign out everywhere', '/auth/logout-all'],
  ])('supports %s', async (label, route) => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json(profile))
      .mockResolvedValueOnce(json({ csrfToken: 'csrf' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    render(<Account />);
    fireEvent.click(await screen.findByRole('button', { name: label }));
    expect(
      await screen.findByRole('button', { name: 'Continue with Google' }),
    ).toBeVisible();
    expect(fetch.mock.calls[2]?.[0]).toBe(
      `http://localhost:3001/api/v1${route}`,
    );
  });
  it('returns to sign-in if the session expires before saving', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(json(profile))
        .mockResolvedValueOnce(json({}, 401)),
    );
    render(<Account />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Save profile' }),
    );
    await waitFor(() =>
      expect(screen.getByText(/Your session ended/)).toBeVisible(),
    );
    expect(
      screen.getByRole('button', { name: 'Continue with Google' }),
    ).toBeVisible();
  });
  it('clears the profile if the session expires after CSRF verification', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(json(profile))
        .mockResolvedValueOnce(json({ csrfToken: 'csrf' }))
        .mockResolvedValueOnce(json({}, 401)),
    );
    render(<Account />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Save profile' }),
    );
    expect(
      await screen.findByRole('button', { name: 'Continue with Google' }),
    ).toBeVisible();
    expect(screen.queryByText(profile.email)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Display name')).not.toBeInTheDocument();
  });
});
