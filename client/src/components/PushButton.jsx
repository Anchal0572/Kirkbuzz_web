import { useState } from 'react';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushButton() {
  const [status, setStatus] = useState('idle'); // idle | enabled | denied | unsupported | error

  async function handleEnablePush() {
    if (
      !('Notification' in window) ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      setStatus('unsupported');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatus('denied');
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const keyRes = await fetch('/api/push/vapid-public-key');
      const { publicKey } = await keyRes.json();

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const subRes = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub),
      });

      if (!subRes.ok) throw new Error('Subscribe failed');
      setStatus('enabled');
    } catch {
      setStatus('error');
    }
  }

  return (
    <button
      type="button"
      onClick={handleEnablePush}
      disabled={status === 'enabled'}
      aria-label="Enable wicket push notifications"
      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:border-emerald-500/40 disabled:text-emerald-300"
    >
      {status === 'enabled'
        ? 'Alerts On'
        : status === 'denied'
          ? 'Blocked'
          : status === 'unsupported'
            ? 'No Push'
            : 'Wicket Alerts'}
    </button>
  );
}
