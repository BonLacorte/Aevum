'use client';
let controller = new AbortController();
export const privacySignal = () => controller.signal;
export function clearPersonalState(broadcast = true) {
  controller.abort();
  controller = new AbortController();
  window.dispatchEvent(new Event('aevum-session-cleared'));
  if (broadcast && typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('aevum-session');
    channel.postMessage('signed-out');
    channel.close();
  }
}
