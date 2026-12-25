import { MessageSquare, Send, Users } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { AppLayout } from '../components/AppLayout';
import { EmptyState } from '../components/EmptyState';
import { INITIAL_CHAT_MESSAGES } from '../data/mockData';

export function FanChatPage() {
  const [messages, setMessages] = useState(INITIAL_CHAT_MESSAGES);
  const [text, setText] = useState('');

  function handleSend(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    setMessages((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        user: 'You',
        text: trimmed,
        time: 'Just now',
        self: true,
      },
    ]);
    setText('');
  }

  return (
    <AppLayout>
      <div className="flex h-[calc(100vh-8rem)] min-h-[480px] flex-col rounded-2xl border border-slate-800 bg-[#0b1224]">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h1 className="text-base font-bold text-white">Fan Chat — IND vs AUS</h1>
            <p className="text-[11px] text-slate-400">Live match community room</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400">
            <Users className="h-3.5 w-3.5" />
            1,248 online
          </span>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" />}
              title="No messages yet"
              description="Start cheering for your team!"
            />
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex ${m.self ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-xs ${
                    m.self
                      ? 'bg-yellow-400 font-medium text-slate-950'
                      : 'border border-slate-800 bg-[#050811] text-slate-200'
                  }`}
                >
                  <div className="mb-0.5 flex items-center justify-between gap-4 text-[10px]">
                    <span className={`font-bold ${m.self ? 'text-slate-900' : 'text-emerald-400'}`}>
                      {m.user}
                    </span>
                    <span className={m.self ? 'text-slate-800' : 'text-slate-500'}>{m.time}</span>
                  </div>
                  <p className="break-words leading-relaxed">{m.text}</p>
                </div>
              </div>
            ))
          )}
        </div>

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
            aria-label="Send message"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </div>
    </AppLayout>
  );
}
