import { useEffect, useState } from 'react';
import { fetchHealth, HealthResponse } from './api/client';
import { useSocketStatus } from './hooks/useSocketStatus';

export function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { connected, socketId } = useSocketStatus();

  useEffect(() => {
    let active = true;

    fetchHealth()
      .then((data) => {
        if (active) setHealth(data);
      })
      .catch(() => {
        if (active) setError('Unable to reach backend /api/health');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-xs font-black text-slate-950">
              KB
            </span>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">Krikbuzz Live</h1>
              <p className="text-[11px] text-slate-400">AI Powered Real-Time Cricket Match Centre</p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
              connected
                ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                : 'border-amber-500/40 bg-amber-950/60 text-amber-300'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-amber-400'}`}
            />
            {connected ? 'Socket Connected' : 'Connecting...'}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="text-sm font-semibold text-white">Backend Health Status</h2>
          <p className="mt-1 text-xs text-slate-400">
            Foundation check via Axios (<code className="text-emerald-300">GET /api/health</code>)
          </p>

          {loading && <p className="mt-3 text-xs text-slate-400">Checking backend health...</p>}

          {error && (
            <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/60 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {health && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                <p className="text-[11px] text-slate-400">API Status</p>
                <p className="text-base font-bold uppercase text-emerald-400">{health.status}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                <p className="text-[11px] text-slate-400">Service</p>
                <p className="text-sm font-semibold text-white">{health.service}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                <p className="text-[11px] text-slate-400">Socket.IO ID</p>
                <p className="truncate font-mono text-xs text-slate-200">{socketId ?? '—'}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                <p className="text-[11px] text-slate-400">Environment</p>
                <p className="text-sm font-semibold text-white">{health.environment}</p>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-5 text-center">
          <p className="text-xs text-slate-400">
            Foundation ready. Business features (matches, auth, predictions, chat, AI) will be added
            in upcoming phases.
          </p>
        </section>
      </main>
    </div>
  );
}

export default App;
