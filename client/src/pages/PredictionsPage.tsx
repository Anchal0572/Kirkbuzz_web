import { Award, CheckCircle2, Trophy } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { AppLayout } from '../components/AppLayout';
import { LEADERBOARD, PREDICTION_HISTORY } from '../data/mockData';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs', hint: 'Tight bowling over' },
  { id: '6-10', label: '6–10 runs', hint: 'Balanced over' },
  { id: '11+', label: '11+ runs', hint: 'Big hitting over' },
];

export function PredictionsPage() {
  const [selected, setSelected] = useState('11+');
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-3">
          {/* Next Over Prediction Card */}
          <section className="rounded-2xl border border-slate-800 bg-[#0b1224] p-5 xl:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-yellow-400">
                  IND vs AUS • Live
                </p>
                <h1 className="mt-1 text-xl font-black text-white">Predict Over 19</h1>
              </div>
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-400">
                Exact = 10 pts • Close = 3 pts
              </span>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {BUCKETS.map((b) => {
                  const active = selected === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSelected(b.id);
                        setSubmitted(false);
                      }}
                      className={`rounded-xl border p-4 text-left transition ${
                        active
                          ? 'border-yellow-400 bg-yellow-400/15 text-white'
                          : 'border-slate-800 bg-[#050811] text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <p className="text-base font-black text-yellow-400">{b.label}</p>
                      <p className="mt-1 text-xs text-slate-400">{b.hint}</p>
                    </button>
                  );
                })}
              </div>

              {submitted && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-4 py-3 text-xs font-semibold text-emerald-200"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Preview locked: &quot;{selected} runs&quot; for Over 19 (backend sync in next phase).
                </div>
              )}

              <button
                type="submit"
                className="w-full rounded-xl bg-yellow-400 py-3 text-sm font-bold text-slate-950 transition hover:bg-yellow-300"
              >
                Lock Prediction for Over 19
              </button>
            </form>
          </section>

          {/* Leaderboard */}
          <section className="rounded-2xl border border-slate-800 bg-[#0b1224] p-5">
            <div className="mb-4 flex items-center gap-2">
              <Trophy className="h-4 w-4 text-yellow-400" />
              <h2 className="text-base font-bold text-white">Leaderboard</h2>
            </div>

            <ol className="space-y-2.5">
              {LEADERBOARD.map((player) => (
                <li
                  key={player.rank}
                  className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-[#050811] px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                        player.rank === 1
                          ? 'bg-yellow-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {player.rank}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-white">{player.name}</p>
                      <p className="text-[10px] text-slate-400">
                        {player.accuracy} acc • {player.streak} streak
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-black text-emerald-400">{player.points} pts</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* Prediction History */}
        <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0b1224] p-5">
          <div className="mb-3 flex items-center gap-2">
            <Award className="h-4 w-4 text-emerald-400" />
            <h2 className="text-base font-bold text-white">Prediction History</h2>
          </div>

          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-3">Match</th>
                <th className="px-3 py-2">Over</th>
                <th className="px-3 py-2">Your Pick</th>
                <th className="px-3 py-2">Actual</th>
                <th className="px-3 py-2">Status</th>
                <th className="py-2 pl-3 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {PREDICTION_HISTORY.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 pr-3 font-semibold text-white">{row.match}</td>
                  <td className="px-3 py-2.5 text-slate-300">{row.over}</td>
                  <td className="px-3 py-2.5 text-yellow-300">{row.pick}</td>
                  <td className="px-3 py-2.5 text-slate-300">{row.actual}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        row.status === 'Won'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : row.status === 'Close'
                            ? 'bg-yellow-400/20 text-yellow-300'
                            : row.status === 'Pending'
                              ? 'bg-slate-700 text-slate-300'
                              : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="py-2.5 pl-3 text-right font-bold text-emerald-400">
                    {row.status === 'Pending' ? '—' : `+${row.points}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </AppLayout>
  );
}
