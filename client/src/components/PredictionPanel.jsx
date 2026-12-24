import { useEffect, useState } from 'react';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs' },
  { id: '6-10', label: '6–10 runs' },
  { id: '11+', label: '11+ runs' },
];

function getNextOpenOver(balls, scorecard) {
  const currentInnings = scorecard?.innings || 1;
  const inningsBalls = balls.filter((b) => b.innings === currentInnings);
  if (inningsBalls.length === 0) {
    return { innings: currentInnings, over: 1 };
  }
  const maxStartedOver = inningsBalls.reduce(
    (max, b) => (b.over > max ? b.over : max),
    1
  );
  if (maxStartedOver < 20) {
    return { innings: currentInnings, over: maxStartedOver + 1 };
  }
  return { innings: currentInnings + 1, over: 1 };
}

export function PredictionPanel({
  balls,
  scorecard,
  auth,
  authVerified = true,
  onRequireAuth,
  onAuthExpired,
}) {
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [myPredictions, setMyPredictions] = useState([]);

  const target = getNextOpenOver(balls, scorecard);

  useEffect(() => {
    if (!auth?.token || !authVerified) {
      if (!auth?.token) setMyPredictions([]);
      return;
    }

    let cancelled = false;
    fetch('/api/matches/demo/predictions/me', {
      headers: { Authorization: `Bearer ${auth.token}` },
    })
      .then((res) => {
        if (res.status === 401) {
          onAuthExpired?.();
          return { predictions: [] };
        }
        return res.ok ? res.json() : { predictions: [] };
      })
      .then((data) => {
        if (!cancelled && Array.isArray(data.predictions)) {
          setMyPredictions(data.predictions);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [auth?.token, authVerified, balls.length]);

  const alreadyPredicted = myPredictions.some(
    (p) => p.innings === target.innings && p.over === target.over
  );

  async function handleSubmit(e) {
    e.preventDefault();
    if (!auth?.token) {
      onRequireAuth();
      return;
    }

    setError('');
    setSuccessMsg('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/matches/demo/predictions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify({
          innings: target.innings,
          over: target.over,
          bucket: selectedBucket,
        }),
      });

      const data = await res.json();
      if (res.status === 401) {
        onAuthExpired?.();
        return;
      }
      if (!res.ok) {
        setError(data.error || 'Could not submit prediction');
        return;
      }

      setMyPredictions((prev) => [data.prediction, ...prev]);
      setSuccessMsg(
        `Locked in "${selectedBucket}" for Inn ${target.innings}, Over ${target.over}!`
      );
    } catch {
      setError('Network error submitting prediction.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-label="Over Predictions"
      className="rounded-xl border border-slate-800 bg-slate-900/80 p-4"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-semibold text-slate-100">
          Predict Next Over
        </h2>
        <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
          Inn {target.innings} • Over {target.over}
        </span>
      </div>

      {!auth?.token ? (
        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 flex items-center justify-between gap-2">
          <p className="text-xs text-slate-300">
            Sign in to predict runs for Over {target.over} & win points.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            aria-label="Sign in to make predictions"
            className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Sign In
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div
            role="group"
            aria-label="Select run bucket"
            className="grid grid-cols-3 gap-2"
          >
            {BUCKETS.map((b) => {
              const active = selectedBucket === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBucket(b.id)}
                  aria-label={`Predict ${b.label}`}
                  aria-pressed={active}
                  className={`rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                    active
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {b.label}
                </button>
              );
            })}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
            >
              {error}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-3 py-2 text-xs text-emerald-200"
            >
              {successMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || alreadyPredicted}
            aria-label={`Submit prediction for Innings ${target.innings} Over ${target.over}`}
            className="w-full rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {alreadyPredicted
              ? `Predicted for Over ${target.over}`
              : submitting
                ? 'Submitting...'
                : `Lock Prediction (Over ${target.over})`}
          </button>
        </form>
      )}

      {myPredictions.length > 0 && (
        <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-1.5">
          <p className="text-[11px] font-medium text-slate-400">
            Your Recent Predictions
          </p>
          <ul className="space-y-1">
            {myPredictions.slice(0, 3).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between text-xs text-slate-300"
              >
                <span>
                  Inn {p.innings}, Over {p.over}:{' '}
                  <strong className="text-white">{p.bucket}</strong>
                </span>
                <span
                  className={`font-semibold ${
                    p.status === 'scored' ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {p.status === 'scored' ? `+${p.points} pts` : 'Pending'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
