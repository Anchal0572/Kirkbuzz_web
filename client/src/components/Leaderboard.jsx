import { useEffect, useState } from 'react';

export function Leaderboard({ liveLeaderboard, reconnectCount = 0 }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/matches/demo/leaderboard')
      .then((res) => (res.ok ? res.json() : { leaderboard: [] }))
      .then((data) => {
        if (!cancelled && Array.isArray(data.leaderboard)) {
          setRows(data.leaderboard);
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

  useEffect(() => {
    if (Array.isArray(liveLeaderboard)) {
      setRows(liveLeaderboard);
      setLoading(false);
    }
  }, [liveLeaderboard]);

  return (
    <section
      aria-label="Prediction Leaderboard"
      className="rounded-xl border border-slate-800 bg-slate-900/80 p-4"
    >
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-100">Leaderboard</h2>
        <span className="text-[11px] text-slate-400">Live scoring</span>
      </div>

      {loading && (
        <div className="space-y-2">
          <div className="h-8 rounded bg-slate-800/70 animate-pulse" />
          <div className="h-8 rounded bg-slate-800/70 animate-pulse" />
        </div>
      )}

      {!loading && rows.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-400">
          No predictions yet. Be the first on the board!
        </p>
      )}

      {!loading && rows.length > 0 && (
        <ol className="space-y-1.5" aria-live="polite">
          {rows.slice(0, 10).map((entry, idx) => (
            <li
              key={entry.userId}
              className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-5 text-center font-bold text-slate-400">
                  #{idx + 1}
                </span>
                <span className="truncate font-medium text-slate-200">
                  {entry.name}
                </span>
              </div>
              <div className="shrink-0 flex items-center gap-2">
                <span className="text-[11px] text-slate-400">
                  {entry.scoredCount} overs
                </span>
                <span className="font-bold text-emerald-400">
                  {entry.points} pts
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
