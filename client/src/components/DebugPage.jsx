import { useCallback, useEffect, useState } from 'react';

export function DebugPage({ onBack }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDebug = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/debug');
      if (!res.ok) throw new Error('Failed to load debug stats');
      setData(await res.json());
    } catch {
      setError('Could not load debug metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDebug();
  }, [loadDebug]);

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-3 py-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-white">System Debug</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadDebug}
            aria-label="Refresh debug metrics"
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to live match"
            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Back to Match
          </button>
        </div>
      </div>

      {loading && <p className="text-xs text-slate-400">Loading metrics...</p>}
      {error && (
        <div role="alert" className="rounded-lg bg-rose-950/60 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
            <p className="text-[11px] text-slate-400">Total Balls</p>
            <p className="text-xl font-bold text-white">{data.totalBalls}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
            <p className="text-[11px] text-slate-400">WS Clients</p>
            <p className="text-xl font-bold text-emerald-400">{data.wsClients}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
            <p className="text-[11px] text-slate-400">Seconds Since Last Ball</p>
            <p className="text-xl font-bold text-white">
              {data.secondsSinceLastBall ?? '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
            <p className="text-[11px] text-slate-400">Predictions Scored</p>
            <p className="text-xl font-bold text-white">{data.predictionsScored}</p>
          </div>
          <div className="col-span-2 rounded-xl border border-slate-800 bg-slate-900 p-3">
            <p className="text-[11px] text-slate-400 mb-1">LLM Calls</p>
            <p className="text-xs text-slate-200">
              Total: <strong>{data.llmCalls?.totalCalls ?? 0}</strong> • Gemini:{' '}
              <strong>{data.llmCalls?.geminiCalls ?? 0}</strong> • Groq:{' '}
              <strong>{data.llmCalls?.groqCalls ?? 0}</strong> • Failures:{' '}
              <strong>{data.llmCalls?.failures ?? 0}</strong>
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
