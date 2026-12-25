import axios from 'axios';
import { Award, CheckCircle2, Clock, Trophy } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import { EmptyState } from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useLiveMatch } from '../hooks/useLiveMatch';

interface PredictionRow {
  id: string;
  targetOver: number;
  bucket: '0-5' | '6-10' | '11+';
  actualRuns: number | null;
  points: number;
  createdAt: string;
}

interface LeaderboardRow {
  rank: number;
  userId: string;
  name: string;
  points: number;
  scoredPredictions: number;
}

const BUCKETS = [
  { id: '0-5' as const, label: '0–5 runs', hint: 'Tight bowling over' },
  { id: '6-10' as const, label: '6–10 runs', hint: 'Balanced over' },
  { id: '11+' as const, label: '11+ runs', hint: 'Big hitting over' },
];

export function PredictionsPage() {
  const { user } = useAuth();
  const live = useLiveMatch('demo');
  const [selected, setSelected] = useState<'0-5' | '6-10' | '11+'>('6-10');
  const [predictions, setPredictions] = useState<PredictionRow[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const legalBalls = live.scorecard.legalBalls;
  const hasBallInCurrentOver = live.balls.some(
    (evt) => evt.ball.overNumber === Math.floor(legalBalls / 6) + 1,
  );
  const targetOver =
    legalBalls === 0 && !hasBallInCurrentOver
      ? 1
      : Math.floor(legalBalls / 6) + (hasBallInCurrentOver || legalBalls % 6 > 0 ? 2 : 1);
  const ballsLeftInCurrentOver = Math.max(0, 6 - (legalBalls % 6));

  const alreadyPredicted = predictions.some((p) => p.targetOver === targetOver);

  const loadData = useCallback(async () => {
    try {
      const [predRes, lbRes] = await Promise.all([
        api.get<{ predictions: PredictionRow[] }>('/matches/demo/predictions'),
        api.get<{ leaderboard: LeaderboardRow[] }>('/matches/demo/leaderboard'),
      ]);
      setPredictions(predRes.data.predictions ?? []);
      setLeaderboard(lbRes.data.leaderboard ?? []);
    } catch {
      // Ignore transient load errors
    }
  }, []);

  useEffect(() => {
    loadData();
    const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
    const socket = io(socketUrl, { transports: ['websocket', 'polling'] });
    socket.emit('match:join', { matchId: 'demo', since: 0 });
    socket.on('leaderboard:update', (payload: { matchId: string; leaderboard: LeaderboardRow[] }) => {
      if (payload.matchId === 'demo') {
        setLeaderboard(payload.leaderboard);
        loadData();
      }
    });
    return () => {
      socket.disconnect();
    };
  }, [loadData]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSuccessMsg('');
    setErrorMsg('');

    try {
      const { data } = await api.post<{ prediction: PredictionRow }>(
        '/matches/demo/predictions',
        { targetOver, bucket: selected },
      );
      setPredictions((prev) => [data.prediction, ...prev]);
      setSuccessMsg(`Locked "${selected} runs" for Over ${targetOver}!`);
      await loadData();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setErrorMsg(err.response?.data?.error || 'Could not submit prediction.');
      } else {
        setErrorMsg('Network error submitting prediction.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const myRanking = leaderboard.find((r) => r.userId === user?.id);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-3">
          {/* Next Over Prediction Card */}
          <section className="rounded-2xl border border-slate-800 bg-[#0b1224] p-5 xl:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-yellow-400">
                  IND vs AUS • Inn {live.inningsNumber}
                </p>
                <h1 className="mt-1 text-xl font-black text-white">
                  Predict Over {targetOver}
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-yellow-400/40 bg-yellow-400/10 px-3 py-1 text-[11px] font-bold text-yellow-300">
                  <Clock className="h-3 w-3" />
                  Locks in {ballsLeftInCurrentOver} legal ball{ballsLeftInCurrentOver === 1 ? '' : 's'}
                </span>
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-400">
                  Correct = 10 pts
                </span>
              </div>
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
                        setSuccessMsg('');
                        setErrorMsg('');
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

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-xs text-rose-200"
                >
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-4 py-3 text-xs font-semibold text-emerald-200"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  {successMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || alreadyPredicted}
                className="w-full rounded-xl bg-yellow-400 py-3 text-sm font-bold text-slate-950 transition hover:bg-yellow-300 disabled:opacity-50"
              >
                {alreadyPredicted
                  ? `Already Predicted for Over ${targetOver}`
                  : submitting
                    ? 'Locking...'
                    : `Lock Prediction for Over ${targetOver}`}
              </button>
            </form>
          </section>

          {/* Leaderboard */}
          <section className="rounded-2xl border border-slate-800 bg-[#0b1224] p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-yellow-400" />
                <h2 className="text-base font-bold text-white">Leaderboard</h2>
              </div>
              {myRanking && (
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
                  Your Rank: #{myRanking.rank}
                </span>
              )}
            </div>

            {leaderboard.length === 0 ? (
              <EmptyState
                icon={<Trophy className="h-5 w-5" />}
                title="No rankings yet"
                description="Lock a prediction to appear on the live match leaderboard!"
              />
            ) : (
              <ol className="space-y-2.5">
                {leaderboard.map((player) => (
                  <li
                    key={player.userId}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs ${
                      player.userId === user?.id
                        ? 'border-emerald-500/40 bg-emerald-950/30'
                        : 'border-slate-800/80 bg-[#050811]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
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
                          {player.scoredPredictions} scored
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-black text-emerald-400">
                      {player.points} pts
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* Previous Predictions */}
        <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0b1224] p-5">
          <div className="mb-3 flex items-center gap-2">
            <Award className="h-4 w-4 text-emerald-400" />
            <h2 className="text-base font-bold text-white">Your Previous Predictions</h2>
          </div>

          {predictions.length === 0 ? (
            <EmptyState
              icon={<Award className="h-5 w-5" />}
              title="No predictions yet"
              description="Pick a run bucket for the next over above to start earning points."
            />
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Over</th>
                  <th className="px-3 py-2">Your Pick</th>
                  <th className="px-3 py-2">Actual Runs</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="py-2 pl-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {predictions.map((row) => {
                  const status =
                    row.actualRuns === null
                      ? 'Pending'
                      : row.points === 10
                        ? 'Won'
                        : 'Missed';
                  return (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-3 font-semibold text-white">
                        Over {row.targetOver}
                      </td>
                      <td className="px-3 py-2.5 text-yellow-300">{row.bucket} runs</td>
                      <td className="px-3 py-2.5 text-slate-300">
                        {row.actualRuns === null ? 'Pending' : `${row.actualRuns} runs`}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            status === 'Won'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : status === 'Pending'
                                ? 'bg-slate-700 text-slate-300'
                                : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3 text-right font-bold text-emerald-400">
                        {status === 'Pending' ? '—' : `+${row.points}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </AppLayout>
  );
}
