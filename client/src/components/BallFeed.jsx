import { useState } from 'react';

const STYLES = [
  { id: 'hinglishFunny', label: 'Hinglish' },
  { id: 'englishPro', label: 'Pro' },
  { id: 'short', label: 'Short' },
];

function getOutcomeBadge(ball) {
  if (ball.isWicket) {
    return { label: 'W', cls: 'bg-rose-600 text-white border-rose-400' };
  }
  if (!ball.isLegal) {
    return {
      label: ball.extraType === 'noball' ? 'NB' : 'WD',
      cls: 'bg-amber-600/80 text-amber-50 border-amber-400',
    };
  }
  if (ball.runs === 6) {
    return { label: '6', cls: 'bg-emerald-500 text-slate-950 border-emerald-300' };
  }
  if (ball.runs === 4) {
    return { label: '4', cls: 'bg-sky-500 text-slate-950 border-sky-300' };
  }
  return {
    label: String(ball.runs),
    cls: 'bg-slate-800 text-slate-200 border-slate-700',
  };
}

export function BallFeed({ balls, loading, error, onRetry }) {
  const [style, setStyle] = useState('hinglishFunny');
  const newestFirst = [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <section
      aria-label="Ball by Ball Commentary"
      className="rounded-xl border border-slate-800 bg-slate-900/80 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Ball-by-Ball Commentary
          </h2>
          <span className="text-xs text-slate-400">({balls.length})</span>
        </div>

        <div
          role="group"
          aria-label="Commentary style"
          className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5"
        >
          {STYLES.map((s) => {
            const active = style === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStyle(s.id)}
                aria-pressed={active}
                aria-label={`Switch commentary to ${s.label}`}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading && (
        <div className="space-y-2.5" aria-busy="true">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-14 rounded-lg bg-slate-800/70 animate-pulse"
            />
          ))}
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200 flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              aria-label="Retry loading balls"
              className="shrink-0 rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-500"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {!loading && !error && newestFirst.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
          Waiting for the first delivery...
        </div>
      )}

      {!loading && !error && newestFirst.length > 0 && (
        <ul className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
          {newestFirst.map((ball) => {
            const badge = getOutcomeBadge(ball);
            const overLabel = `${Math.max(0, ball.over - 1)}.${ball.ballInOver}`;
            const line =
              ball.commentaryStyles?.[style] || ball.commentary;

            return (
              <li
                key={`${ball.matchId}-${ball.seq}`}
                className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-3 flex items-start gap-3"
              >
                <div className="shrink-0 flex flex-col items-center gap-1">
                  <span
                    className={`h-7 w-7 rounded-full border text-xs font-bold flex items-center justify-center ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {overLabel}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-200 leading-relaxed break-words">
                    {line}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Inn {ball.innings} • Seq #{ball.seq}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
