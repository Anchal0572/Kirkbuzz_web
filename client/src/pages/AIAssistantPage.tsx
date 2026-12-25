import { Bot, Send, Sparkles } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { AppLayout } from '../components/AppLayout';
import { AI_SUGGESTIONS } from '../data/mockData';

interface AIMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export function AIAssistantPage() {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<AIMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Namaste! I am your Krikbuzz AI Assistant. Ask anything about live score, run rate, top scorer, or the last over.',
    },
  ]);

  function sendPrompt(q: string) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: trimmed },
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: 'UI preview mode: Live fact-verified Gemini responses will connect here in the AI backend phase.',
      },
    ]);
    setQuestion('');
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    sendPrompt(question);
  }

  return (
    <AppLayout>
      <div className="flex h-[calc(100vh-8rem)] min-h-[480px] flex-col rounded-2xl border border-slate-800 bg-[#0b1224]">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <Bot className="h-4 w-4" />
            </span>
            <div>
              <h1 className="text-base font-bold text-white">AI Match Assistant</h1>
              <p className="text-[11px] text-slate-400">Powered by Gemini AI • Fact-verified stats</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-yellow-400/40 bg-yellow-400/10 px-2.5 py-1 text-[11px] font-semibold text-yellow-300">
            <Sparkles className="h-3 w-3" />
            Gemini
          </span>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-yellow-400 font-semibold text-slate-950'
                    : 'border border-slate-800 bg-[#050811] text-slate-200'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-800 px-4 pt-3">
          <p className="mb-2 text-[11px] font-medium text-slate-400">Suggested questions:</p>
          <div className="flex flex-wrap gap-1.5">
            {AI_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => sendPrompt(s)}
                className="rounded-full border border-slate-700 bg-[#050811] px-3 py-1 text-[11px] text-slate-300 transition hover:border-yellow-400/60 hover:text-yellow-300"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2 p-3">
          <input
            id="ai-assistant-input"
            name="question"
            type="text"
            aria-label="Ask AI about the match"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about score, run rate, player stats..."
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050811] px-4 py-2.5 text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            aria-label="Send question"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-yellow-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-yellow-300"
          >
            <Send className="h-3.5 w-3.5" />
            Ask
          </button>
        </form>
      </div>
    </AppLayout>
  );
}
