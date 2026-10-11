'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { DataPrivacy } from './data-privacy';
import { clearPersonalState, privacySignal } from '../lib/privacy-state';

interface Profile {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  timezone: string;
  locale: string;
  version: number;
}
const api = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
async function call(path: string, init: RequestInit = {}) {
  if (!api) throw new Error('API address is not configured.');
  return fetch(`${api}${path}`, {
    ...init,
    credentials: 'include',
    cache: 'no-store',
    signal: init.signal
      ? AbortSignal.any([init.signal, privacySignal()])
      : privacySignal(),
  });
}
export function Account() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [state, setState] = useState<
    'loading' | 'signed-out' | 'ready' | 'error'
  >('loading');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void call('/users/me', { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) {
          if (active) {
            setProfile(null);
            setState('signed-out');
          }
          return;
        }
        if (!response.ok) throw new Error();
        const data = (await response.json()) as Profile;
        if (active) {
          setProfile(data);
          setState('ready');
        }
      })
      .catch(() => {
        if (active) setState('error');
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);
  async function mutate(path: string, method: string, body?: object) {
    const csrfResponse = await call('/auth/csrf');
    if (csrfResponse.status === 401) {
      clearPersonalState();
      setProfile(null);
      setState('signed-out');
      throw new Error('Your session ended. Please sign in again.');
    }
    if (!csrfResponse.ok)
      throw new Error('Unable to verify your session. Please try again.');
    const { csrfToken } = (await csrfResponse.json()) as { csrfToken: string };
    const response = await call(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
        ...(profile ? { 'X-Resource-Version': String(profile.version) } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (response.status === 401) {
      clearPersonalState();
      setProfile(null);
      setState('signed-out');
      throw new Error('Your session ended. Please sign in again.');
    }
    return response;
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      const values = new FormData(event.currentTarget);
      const response = await mutate('/users/me', 'PATCH', {
        displayName: values.get('displayName') || null,
        avatarUrl: values.get('avatarUrl') || null,
        timezone: values.get('timezone'),
        locale: values.get('locale'),
      });
      if (response.status === 409) {
        setNotice(
          'Your profile changed in another session. Reload it before saving again.',
        );
        return;
      }
      if (!response.ok) {
        const problem = (await response.json()) as { detail?: string };
        throw new Error(problem.detail ?? 'Unable to save your profile.');
      }
      setProfile((await response.json()) as Profile);
      setNotice('Profile saved.');
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : 'Unable to save. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function logout(all: boolean) {
    setBusy(true);
    setNotice('');
    try {
      const response = await mutate(
        all ? '/auth/logout-all' : '/auth/logout',
        'POST',
      );
      if (!response.ok)
        throw new Error('Unable to sign out. Please try again.');
      setProfile(null);
      setState('signed-out');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to sign out.');
    } finally {
      setBusy(false);
    }
  }
  function login() {
    if (!api) return;
    const query = new URLSearchParams({
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      locale: navigator.language,
    });
    window.location.assign(`${api}/auth/google?${query}`);
  }
  return (
    <section className="status-card account" aria-labelledby="account-title">
      <h2 id="account-title">Your account</h2>
      {state === 'loading' && <p role="status">Loading your account…</p>}
      {state === 'error' && (
        <>
          <p role="alert">
            Unable to load your account. Check your connection and try again.
          </p>
          <button
            onClick={() => {
              setState('loading');
              setAttempt((a) => a + 1);
            }}
          >
            Try again
          </button>
        </>
      )}
      {state === 'signed-out' && (
        <>
          <p>Sign in to set up your personal Aevum profile.</p>
          <button onClick={login} disabled={!api}>
            Continue with Google
          </button>
        </>
      )}
      {state === 'ready' && profile && (
        <>
          <p className="account-email">{profile.email}</p>
          <form key={`${profile.id}:${profile.version}`} onSubmit={save}>
            <fieldset disabled={busy}>
              <label>
                Display name
                <input
                  name="displayName"
                  maxLength={100}
                  defaultValue={profile.displayName ?? ''}
                  autoComplete="name"
                />
              </label>
              <label>
                Avatar URL
                <input
                  name="avatarUrl"
                  type="url"
                  maxLength={2048}
                  defaultValue={profile.avatarUrl ?? ''}
                  placeholder="https://…"
                />
              </label>
              <label>
                Timezone
                <input
                  name="timezone"
                  required
                  maxLength={100}
                  defaultValue={profile.timezone}
                />
              </label>
              <button
                type="button"
                className="secondary"
                onClick={(event) => {
                  const input =
                    event.currentTarget.form?.elements.namedItem('timezone');
                  if (input instanceof HTMLInputElement)
                    input.value =
                      Intl.DateTimeFormat().resolvedOptions().timeZone;
                }}
              >
                Use browser timezone
              </button>
              <label>
                Locale
                <input
                  name="locale"
                  required
                  maxLength={100}
                  defaultValue={profile.locale}
                />
              </label>
              <div className="actions">
                <button type="submit">
                  {busy ? 'Working…' : 'Save profile'}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setState('loading');
                    setAttempt((a) => a + 1);
                  }}
                >
                  Reload profile
                </button>
              </div>
            </fieldset>
          </form>
          <div className="actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => void logout(false)}
            >
              Sign out
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => void logout(true)}
            >
              Sign out everywhere
            </button>
          </div>
          <DataPrivacy email={profile.email} />
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
