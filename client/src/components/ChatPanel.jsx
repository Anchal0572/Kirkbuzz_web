import { useEffect, useMemo, useState } from 'react';

export function ChatPanel({
  liveChatMessages,
  auth,
  onRequireAuth,
  onAuthExpired,
  reconnectCount = 0,
}) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/matches/demo/chat')
      .then((res) => (res.ok ? res.json() : { messages: [] }))
      .then((data) => {
        if (!cancelled && Array.isArray(data.messages)) {
          setHistory(data.messages);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reconnectCount]);

  const messages = useMemo(() => {
    const byId = new Map();
    for (const m of history) byId.set(m.id, m);
    for (const m of liveChatMessages) byId.set(m.id, m);
    return Array.from(byId.values());
  }, [history, liveChatMessages]);

  async function handleSend(e) {
    e.preventDefault();
    if (!auth?.token) {
      onRequireAuth();
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) {
      setError('Please enter a message before sending.');
      return;
    }
    if (trimmed.length > 300) {
      setError('Message cannot exceed 300 characters.');
      return;
    }

    setError('');
    setSending(true);

    try {
      const res = await fetch('/api/matches/demo/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify({ text: trimmed }),
      });

      const data = await res.json();
      if (res.status === 401) {
        onAuthExpired?.();
        return;
      }
      if (!res.ok) {
        if (res.status === 422) {
          setError(data.error || 'Message blocked by moderation (422).');
        } else if (res.status === 429) {
          setError(
            data.error || 'Slow down! Rate limit: 5 messages per 10 seconds (429).'
          );
        } else {
          setError(data.error || 'Failed to send message.');
        }
        return;
      }

      setText('');
    } catch {
      setError('Network error sending message.');
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-label="Fan Chat"
      className="rounded-xl border border-slate-800 bg-slate-900/80 p-4"
    >
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-100">Fan Chat</h2>
        <span className="text-[11px] text-slate-400">Live • Max 300 chars</span>
      </div>

      {loading && (
        <div className="space-y-2 mb-3">
          <div className="h-8 rounded bg-slate-800/70 animate-pulse" />
          <div className="h-8 rounded bg-slate-800/70 animate-pulse" />
        </div>
      )}

      {!loading && messages.length === 0 && (
        <p className="mb-3 rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-400">
          No messages yet
        </p>
      )}

      {!loading && messages.length > 0 && (
        <ul
          className="mb-3 max-h-56 overflow-y-auto space-y-2 pr-1"
          aria-live="polite"
        >
          {messages.map((m) => (
            <li
              key={m.id}
              className="rounded-lg border border-slate-800/80 bg-slate-950/70 px-3 py-2 text-xs"
            >
              <span className="font-semibold text-emerald-400">
                {m.userName || 'Fan'}:{' '}
              </span>
              <span className="text-slate-200 break-words">{m.text}</span>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <div
          role="alert"
          className="mb-2.5 rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {!auth?.token ? (
        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 flex items-center justify-between gap-2">
          <p className="text-xs text-slate-300">Sign in to join fan chat.</p>
          <button
            type="button"
            onClick={onRequireAuth}
            aria-label="Sign in to chat"
            className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Sign In
          </button>
        </div>
      ) : (
        <form onSubmit={handleSend} className="space-y-2">
          <label
            htmlFor="chat-input"
            className="block text-[11px] font-medium text-slate-400"
          >
            Chat Message ({text.length}/300)
          </label>
          <div className="flex items-center gap-2">
            <input
              id="chat-input"
              type="text"
              maxLength={300}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Cheer for your team..."
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={sending}
              aria-label="Send chat message"
              className="shrink-0 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {sending ? '...' : 'Send'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
