import axios from 'axios';
import { AlertCircle, Flag, Loader2, MessageSquare, Send, Trash2, Users } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { io, Socket } from 'socket.io-client';
import { api, TOKEN_STORAGE_KEY } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import { EmptyState } from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';

interface ChatMessageItem {
  id: string;
  userId: string;
  matchId: string;
  message: string;
  moderationStatus: 'APPROVED' | 'FLAGGED' | 'BLOCKED';
  createdAt: string;
  user: { id: string; name: string };
}

const MATCH_ID = 'demo';
const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function FanChatPage() {
  const { user, isAuthenticated } = useAuth();
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState<boolean>(false);
  const [text, setText] = useState('');
  const [connected, setConnected] = useState<boolean>(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    api
      .get<{ messages: ChatMessageItem[]; onlineCount: number }>(`/matches/${MATCH_ID}/chat`)
      .then((res) => {
        if (!active) return;
        setMessages(res.data.messages ?? []);
        setOnlineCount(res.data.onlineCount ?? 0);
      })
      .catch(() => {
        if (active) setLoadError('Could not load chat messages. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    const socket: Socket = io(socketUrl, {
      transports: ['websocket', 'polling'],
      auth: token ? { token } : undefined,
      reconnection: true,
      reconnectionDelay: 1000,
    });

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('match:join', { matchId: MATCH_ID, since: 0 });
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('match:online', (payload: { matchId?: string; count?: number }) => {
      if (payload.matchId === MATCH_ID && typeof payload.count === 'number') {
        setOnlineCount(payload.count);
      }
    });

    socket.on('chat:message', (payload: { matchId?: string; message?: ChatMessageItem }) => {
      if (payload.matchId !== MATCH_ID || !payload.message) return;
      const incoming = payload.message;
      setMessages((prev) => {
        if (prev.some((m) => m.id === incoming.id)) return prev;
        return [...prev, incoming];
      });
    });

    socket.on(
      'chat:moderated',
      (payload: { matchId?: string; messageId?: string; moderationStatus?: string }) => {
        if (payload.matchId !== MATCH_ID || !payload.messageId) return;
        if (payload.moderationStatus !== 'APPROVED') {
          setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
        }
      },
    );

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSendError(null);
    setSending(true);
    try {
      const res = await api.post<{ message: ChatMessageItem }>(`/matches/${MATCH_ID}/chat`, {
        text: trimmed,
      });
      const created = res.data.message;
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      setText('');
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const status = err.response?.status;
        const msg = (err.response?.data as { error?: string } | undefined)?.error;
        if (status === 422) {
          setSendError(msg || 'Message blocked by chat moderation.');
        } else if (status === 429) {
          setSendError(msg || 'Slow down! Maximum 10 messages per 10 seconds.');
        } else if (status === 401) {
          setSendError('Please sign in to send chat messages.');
        } else {
          setSendError(msg || 'Failed to send message.');
        }
      } else {
        setSendError('Failed to send message.');
      }
    } finally {
      setSending(false);
    }
  }

  async function handleModerate(messageId: string, moderationStatus: 'FLAGGED' | 'BLOCKED') {
    try {
      await api.patch(`/matches/${MATCH_ID}/chat/${messageId}/moderate`, {
        moderationStatus,
      });
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch {
      setSendError('Could not update moderation status.');
    }
  }

  return (
    <AppLayout>
      <div className="flex h-[calc(100vh-8rem)] min-h-[480px] flex-col rounded-2xl border border-slate-800 bg-[#0b1224]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3.5">
          <div>
            <h1 className="text-base font-bold text-white">Fan Chat — IND vs AUS</h1>
            <p className="text-[11px] text-slate-400">
              {connected ? 'Live match community room' : 'Reconnecting to live room...'}
            </p>
          </div>
          <span
            aria-live="polite"
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400"
          >
            <Users className="h-3.5 w-3.5" />
            {onlineCount} online
          </span>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {loading ? (
            <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              Loading chat messages...
            </div>
          ) : loadError ? (
            <div className="flex h-full items-center justify-center text-xs text-rose-400">
              {loadError}
            </div>
          ) : messages.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" />}
              title="No messages yet"
              description="Start cheering for your team!"
            />
          ) : (
            messages.map((m) => {
              const isSelf = Boolean(user && m.userId === user.id);
              return (
                <div key={m.id} className={`flex ${isSelf ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs ${
                      isSelf
                        ? 'bg-yellow-400 font-medium text-slate-950'
                        : 'border border-slate-800 bg-[#050811] text-slate-200'
                    }`}
                  >
                    <div className="mb-0.5 flex items-center justify-between gap-4 text-[10px]">
                      <span
                        className={`font-bold ${isSelf ? 'text-slate-900' : 'text-emerald-400'}`}
                      >
                        {isSelf ? 'You' : m.user?.name || 'Fan'}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className={isSelf ? 'text-slate-800' : 'text-slate-500'}>
                          {formatTime(m.createdAt)}
                        </span>
                        {user?.role === 'ADMIN' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleModerate(m.id, 'FLAGGED')}
                              aria-label="Flag message"
                              title="Flag message"
                              className="text-amber-500 transition hover:text-amber-400"
                            >
                              <Flag className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleModerate(m.id, 'BLOCKED')}
                              aria-label="Remove message"
                              title="Remove message"
                              className="text-rose-500 transition hover:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <p className="break-words leading-relaxed">{m.message}</p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {sendError && (
          <div
            role="alert"
            className="mx-3 mb-2 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{sendError}</span>
          </div>
        )}

        {isAuthenticated ? (
          <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-slate-800 p-3">
            <input
              id="fan-chat-input"
              name="message"
              type="text"
              maxLength={300}
              aria-label="Chat message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type your message (max 300 chars)..."
              className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050811] px-4 py-2.5 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Send message"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'Sending...' : 'Send'}
            </button>
          </form>
        ) : (
          <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
            <span>Sign in to join the live match conversation.</span>
            <Link
              to="/login"
              className="rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Sign in
            </Link>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
