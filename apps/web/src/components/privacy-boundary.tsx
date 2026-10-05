'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { clearPersonalState } from '../lib/privacy-state';
export function PrivacyBoundary({ children }: { children: ReactNode }) {
  const [cleared, setCleared] = useState(false);
  useEffect(() => {
    const clear = () => setCleared(true);
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) {
        clearPersonalState(false);
        window.location.replace('/account');
      }
    };
    const channel =
      typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel('aevum-session');
    if (channel)
      channel.onmessage = (e) => {
        if (e.data === 'signed-out') clearPersonalState(false);
      };
    window.addEventListener('aevum-session-cleared', clear);
    window.addEventListener('pageshow', restore);
    return () => {
      channel?.close();
      window.removeEventListener('aevum-session-cleared', clear);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  return cleared ? (
    <main className="status-card">
      <h1>You are signed out</h1>
      <p>Personal information has been cleared from this view.</p>
      <a href="/account">Continue to account</a>
    </main>
  ) : (
    children
  );
}
