'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ACCOUNT_DELETE_CONFIRMATION, RESET_CONFIRMATION } from '@aevum/shared';
import { ApiError, json, mutate } from '../lib/chat-api';
import { clearPersonalState } from '../lib/privacy-state';
const base = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
export function DataPrivacy({ email }: { email: string }) {
  const [action, setAction] = useState<
    'reset-workspace' | 'delete-account' | null
  >(null);
  const [phrase, setPhrase] = useState('');
  const [verifiedEmail, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const required =
    action === 'delete-account'
      ? ACCOUNT_DELETE_CONFIRMATION
      : RESET_CONFIRMATION;
  useEffect(() => {
    if (action) {
      dialog.current?.showModal();
      cancel.current?.focus();
    } else {
      dialog.current?.close();
      trigger.current?.focus();
    }
  }, [action]);
  async function download() {
    if (!base) return;
    // Reserve the target during the user gesture. No Blob, artifact, or query token.
    const target = `aevum_export_${Date.now()}`;
    const tab = window.open('', target);
    if (!tab) {
      setNotice('Allow a download tab, then try again.');
      return;
    }
    tab.opener = null;
    setBusy(true);
    setNotice('');
    try {
      const { csrfToken } = await json<{ csrfToken: string }>('/auth/csrf');
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = `${base}/privacy/export`;
      form.target = target;
      form.enctype = 'application/x-www-form-urlencoded';
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'csrfToken';
      input.value = csrfToken;
      form.append(input);
      document.body.append(form);
      try {
        form.submit();
      } finally {
        input.value = '';
        form.remove();
      }
      setNotice(
        'Download requested—check your downloads. A complete JSONL export ends with a completion record. An interrupted file is incomplete.',
      );
    } catch (e) {
      tab.close();
      if (e instanceof ApiError && e.status === 401) clearPersonalState();
      else setNotice('Unable to start the export. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  async function erase(event: FormEvent) {
    event.preventDefault();
    if (
      !action ||
      busy ||
      phrase !== required ||
      (action === 'delete-account' && verifiedEmail !== email)
    )
      return;
    setBusy(true);
    setNotice('');
    try {
      await mutate(`/privacy/${action}`, 'POST', {
        confirmation: phrase,
        ...(action === 'delete-account' ? { email: verifiedEmail } : {}),
      });
      clearPersonalState();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) clearPersonalState();
      else
        setNotice(
          e instanceof ApiError
            ? e.message
            : 'The connection ended and the outcome is unknown. Do not repeat automatically. Sign in again to inspect your account.',
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="data-privacy" aria-labelledby="privacy-title">
      <h3 id="privacy-title">Data &amp; Privacy</h3>
      <p>
        Download your surviving data as JSONL. Export is optional and is never
        created automatically before deletion.
      </p>
      <button
        className="secondary"
        disabled={busy || !base}
        onClick={() => void download()}
      >
        Export my data
      </button>
      <p>
        Workspace reset permanently removes Chat, Journal, Memories, Goals,
        Projects, Sources and derived workspace data. Your account and profile
        remain. Every session is signed out.
      </p>
      <button
        className="danger secondary"
        disabled={busy}
        onClick={(e) => {
          trigger.current = e.currentTarget;
          setPhrase('');
          setEmail('');
          setNotice('');
          setAction('reset-workspace');
        }}
      >
        Delete all workspace data
      </button>
      <p>
        Account deletion also permanently removes your Aevum identity and
        profile. It does not delete your Google account. A later sign-in creates
        a new, empty Aevum account.
      </p>
      <button
        className="danger"
        disabled={busy}
        onClick={(e) => {
          trigger.current = e.currentTarget;
          setPhrase('');
          setEmail('');
          setNotice('');
          setAction('delete-account');
        }}
      >
        Delete my account
      </button>
      {!action && notice && <p role="status">{notice}</p>}
      <dialog
        ref={dialog}
        aria-labelledby="privacy-dialog-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else setAction(null);
        }}
      >
        <form onSubmit={(e) => void erase(e)}>
          <h3 id="privacy-dialog-title">
            {action === 'delete-account'
              ? 'Permanently delete account'
              : 'Permanently reset workspace'}
          </h3>
          <p>
            This is irreversible. There is no trash, recovery period or
            automatic backup. All sessions will be signed out.
          </p>
          <label>
            Type {required}
            <input
              autoComplete="off"
              value={phrase}
              disabled={busy}
              onChange={(e) => setPhrase(e.target.value)}
            />
          </label>
          {action === 'delete-account' && (
            <label>
              Current verified email
              <input
                type="email"
                autoComplete="off"
                value={verifiedEmail}
                disabled={busy}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          )}
          {notice && <p role="alert">{notice}</p>}
          <div className="actions">
            <button
              ref={cancel}
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setAction(null)}
            >
              Cancel
            </button>
            <button
              className="danger"
              disabled={
                busy ||
                phrase !== required ||
                (action === 'delete-account' && verifiedEmail !== email)
              }
            >
              {busy ? 'Deleting…' : 'Confirm permanent deletion'}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
