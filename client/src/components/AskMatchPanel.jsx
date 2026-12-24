import { useState } from 'react';

const QUICK_QUESTIONS = [
  'last over me kitne run bane?',
  'top scorer kaun hai?',
  'current run rate kya hai?',
];

export function AskMatchPanel({ auth, onRequireAuth, onAuthExpired }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);

  function handleVoiceAsk() {
    const SpeechRec =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRec) {
      setError('Voice input is not supported in this browser. Please type your question.');
      return;
    }

    setError('');
    const recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => {
      setListening(false);
      setError('Could not capture voice. Please try typing your question.');
    };
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) setQuestion(transcript);
    };

    try {
      recognition.start();
    } catch {
      setListening(false);
      setError('Voice input failed to start.');
    }
  }

  async function handleAsk(e) {
    e.preventDefault();
    if (!auth?.token) {
      onRequireAuth();
      return;
    }

    const q = question.trim();
    if (!q) return;

    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/matches/demo/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify({ question: q }),
      });

      const data = await res.json();
      if (res.status === 401) {
        onAuthExpired?.();
        return;
      }
      if (!res.ok) {
        setError(data.error || 'Could not get answer.');
        return;
      }
      setAnswer(data.answer);
    } catch {
      setError('Network error asking match AI.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      aria-label="Ask The Match AI"
      className="rounded-xl border border-slate-800 bg-slate-900/80 p-4"
    >
      <div className="flex items-center justify-between mb-2.5">
        <h2 className="text-sm font-semibold text-slate-100">
          Ask The Match (AI)
        </h2>
        <span className="text-[11px] text-emerald-400">Fact-verified</span>
      </div>

      {!auth?.token ? (
        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 flex items-center justify-between gap-2">
          <p className="text-xs text-slate-300">
            Sign in to ask live match stats & over questions.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            aria-label="Sign in to ask the match"
            className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Sign In
          </button>
        </div>
      ) : (
        <form onSubmit={handleAsk} className="space-y-2">
          <label
            htmlFor="ask-input"
            className="block text-[11px] font-medium text-slate-400"
          >
            Ask anything (e.g. &quot;last over me kitne run bane?&quot;)
          </label>
          <div className="flex items-center gap-2">
            <input
              id="ask-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="last over me kitne run bane?"
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={handleVoiceAsk}
              aria-label={listening ? 'Listening for voice question' : 'Ask with voice'}
              aria-pressed={listening}
              className={`shrink-0 rounded-lg border px-2.5 py-2 text-xs font-semibold ${
                listening
                  ? 'border-rose-400 bg-rose-500/20 text-rose-200 animate-pulse'
                  : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-500/60'
              }`}
            >
              {listening ? 'Mic...' : 'Mic'}
            </button>
            <button
              type="submit"
              disabled={loading}
              aria-label="Ask AI about the match"
              className="shrink-0 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {loading ? '...' : 'Ask'}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Quick match questions">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setQuestion(q)}
                className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500/60 hover:text-emerald-200"
              >
                {q}
              </button>
            ))}
          </div>
        </form>
      )}

      {error && (
        <div
          role="alert"
          className="mt-2.5 rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {answer && (
        <div
          aria-live="polite"
          className="mt-2.5 rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-100"
        >
          {answer}
        </div>
      )}
    </section>
  );
}
