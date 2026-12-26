import axios from 'axios';
import { AlertCircle, Bot, Loader2, Mic, MicOff, Send, Sparkles } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { AppLayout } from '../components/AppLayout';

interface AIMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'computed' | 'gemini' | 'refusal';
  error?: boolean;
}

const MATCH_ID = 'demo';

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'How many runs are required?',
  'What is the current run rate?',
  'How many wickets have fallen?',
  'Who scored the most sixes?',
  'How many runs did the team score in the last over?',
];

export function AIAssistantPage() {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Namaste! I am your Krikbuzz AI Assistant. Every statistic I share is computed directly from the live match database.',
      source: 'computed',
    },
  ]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  async function sendPrompt(q: string) {
    const trimmed = q.trim();
    if (!trimmed || loading) return;

    setErrorMsg(null);
    setQuestion('');
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: trimmed },
    ]);
    setLoading(true);

    try {
      const res = await api.post<{
        answer: string;
        source?: 'computed' | 'gemini' | 'refusal';
      }>(`/matches/${MATCH_ID}/ask`, { question: trimmed });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: res.data.answer,
          source: res.data.source,
        },
      ]);
    } catch (err) {
      let friendly = 'Could not reach the Match Assistant right now. Please try again.';
      if (axios.isAxiosError(err)) {
        const msg = (err.response?.data as { error?: string } | undefined)?.error;
        if (msg) friendly = msg;
      }
      setErrorMsg(friendly);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-err-${Date.now() + 1}`,
          role: 'assistant',
          text: friendly,
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleVoiceAsk() {
    type SpeechRec = {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
    };
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRec;
      webkitSpeechRecognition?: new () => SpeechRec;
    };
    const SpeechAPI = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechAPI) {
      setErrorMsg('Voice input is not supported in this browser. Please type your question.');
      return;
    }

    setErrorMsg(null);
    const recognition = new SpeechAPI();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuestion(transcript);
        void sendPrompt(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setErrorMsg('Could not capture voice input. Please try again.');
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendPrompt(question);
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
              <p className="text-[11px] text-slate-400">
                Powered by Gemini AI • Fact-verified stats from DB
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-yellow-400/40 bg-yellow-400/10 px-2.5 py-1 text-[11px] font-semibold text-yellow-300">
            <Sparkles className="h-3 w-3" />
            Grounded
          </span>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-yellow-400 font-semibold text-slate-950'
                    : m.error
                      ? 'border border-rose-500/40 bg-rose-500/10 text-rose-300'
                      : 'border border-slate-800 bg-[#050811] text-slate-200'
                }`}
              >
                <p>{m.text}</p>
                {m.role === 'assistant' && m.source && !m.error && (
                  <p className="mt-1 text-[10px] font-medium text-emerald-400/80">
                    {m.source === 'gemini'
                      ? 'Verified by DB • Phrased by Gemini'
                      : m.source === 'refusal'
                        ? 'Data unavailable in current match'
                        : 'Computed directly from DB'}
                  </p>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-800 bg-[#050811] px-4 py-2.5 text-xs text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                Checking live match stats...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {listening && (
          <div
            role="status"
            className="mx-4 mb-2 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300"
          >
            <Mic className="h-3.5 w-3.5 animate-pulse shrink-0" />
            <span>Listening... speak your cricket question now.</span>
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="mx-4 mb-2 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="border-t border-slate-800 px-4 pt-3">
          <p className="mb-2 text-[11px] font-medium text-slate-400">Suggested questions:</p>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                disabled={loading}
                onClick={() => void sendPrompt(s)}
                className="rounded-full border border-slate-700 bg-[#050811] px-3 py-1 text-[11px] text-slate-300 transition hover:border-yellow-400/60 hover:text-yellow-300 disabled:opacity-50"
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
            maxLength={300}
            aria-label="Ask AI about the match"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about score, run rate, player stats..."
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050811] px-4 py-2.5 text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="button"
            disabled={loading}
            onClick={handleVoiceAsk}
            aria-label="Ask using voice"
            title="Ask using voice"
            className={`inline-flex shrink-0 items-center justify-center rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
              listening
                ? 'border-rose-400 bg-rose-500/20 text-rose-300'
                : 'border-slate-700 bg-[#050811] text-slate-300 hover:border-emerald-400/60 hover:text-emerald-300'
            }`}
          >
            {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          </button>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            aria-label="Send question"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-yellow-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-yellow-300 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {loading ? 'Asking...' : 'Ask'}
          </button>
        </form>
      </div>
    </AppLayout>
  );
}
