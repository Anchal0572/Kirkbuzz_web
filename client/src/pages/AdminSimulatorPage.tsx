import axios from 'axios';
import { Play, ShieldAlert, Square, Zap } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../api/client';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../context/AuthContext';

interface SimStatus {
  matchId: string;
  running: boolean;
  intervalMs: number;
  matchStatus: string | null;
  currentInnings: number | null;
  lastSequenceNumber: number;
}

interface LiveBallEvent {
  seq: number;
  ball: {
    overNumber: number;
    ballNumber: number;
    runs: number;
    extras: number;
    wicket: boolean;
    eventType: string;
    commentary: string;
  };
  scorecard: {
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
  };
}

export function AdminSimulatorPage() {
  const { user } = useAuth();
  const [status, setStatus] = useState<SimStatus | null>(null);
  const [latest, setLatest] = useState<LiveBallEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadStatus = useCallback(async () => {
    try {
      const { data } = await api.get<SimStatus>('/matches/demo/simulator/status');
      setStatus(data);
    } catch {
      setError('Could not load simulator status.');
    }
  }, []);

  useEffect(() => {
    loadStatus();

    const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
    const socket = io(socketUrl, { transports: ['websocket', 'polling'] });
    socket.on('ball:new', (evt: LiveBallEvent & { matchId: string }) => {
      if (evt.matchId !== 'demo') return;
      setLatest(evt);
      setStatus((prev) =>
        prev ? { ...prev, lastSequenceNumber: evt.seq, running: true } : prev,
      );
    });
    return () => {
      socket.disconnect();
    };
  }, [loadStatus]);

  async function runAction(action: 'start' | 'stop' | 'simulate') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const url =
        action === 'simulate'
          ? '/matches/demo/simulate'
          : `/matches/demo/simulator/${action}`;
      await api.post(url);
      setMessage(
        action === 'start'
          ? 'Simulator started.'
          : action === 'stop'
            ? 'Simulator stopped.'
            : 'Next ball bowled!',
      );
      await loadStatus();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.error || 'Action failed.');
      } else {
        setError('Network error.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppLayout>
      <div className="space-y-5">
        <section className="rounded-2xl border border-slate-800 bg-[#0b1224] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-yellow-400">
                Admin Control Panel
              </p>
              <h1 className="mt-1 text-xl font-black text-white">Demo Match Simulator</h1>
            </div>
            <span
              className={`rounded-full border px-3 py-1 text-xs font-bold uppercase ${
                status?.running
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                  : 'border-slate-700 bg-slate-800 text-slate-300'
              }`}
            >
              {status?.running ? 'Running' : 'Stopped'}
            </span>
          </div>

          {user?.role !== 'ADMIN' && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-yellow-400/40 bg-yellow-400/10 p-3 text-xs text-yellow-200">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Admin role required for start/stop/simulate controls (current role: {user?.role ?? 'GUEST'}).
            </div>
          )}

          {error && (
            <div role="alert" className="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/60 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}
          {message && (
            <div role="status" className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-950/60 p-3 text-xs text-emerald-200">
              {message}
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction('start')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              Start Loop
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction('stop')}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-2.5 text-xs font-bold text-rose-200 hover:bg-rose-950 disabled:opacity-50"
            >
              <Square className="h-4 w-4" />
              Stop Loop
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction('simulate')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-50"
            >
              <Zap className="h-4 w-4" />
              Bowl Next Ball
            </button>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-[#0b1224] p-4">
            <p className="text-xs text-slate-400">Latest Sequence</p>
            <p className="mt-1 text-2xl font-black text-white">#{status?.lastSequenceNumber ?? 0}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0b1224] p-4">
            <p className="text-xs text-slate-400">Live Score</p>
            <p className="mt-1 text-2xl font-black text-emerald-400">
              {latest ? `${latest.scorecard.runs}/${latest.scorecard.wickets}` : 'Waiting...'}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0b1224] p-4">
            <p className="text-xs text-slate-400">Overs / CRR</p>
            <p className="mt-1 text-2xl font-black text-yellow-400">
              {latest ? `${latest.scorecard.overs} (${latest.scorecard.runRate})` : '—'}
            </p>
          </div>
        </section>

        {latest && (
          <section className="rounded-2xl border border-slate-800 bg-[#0b1224] p-4 text-xs">
            <p className="font-bold text-yellow-400">
              Seq #{latest.seq} • Over {latest.ball.overNumber}.{latest.ball.ballNumber} • {latest.ball.eventType}
            </p>
            <p className="mt-1 text-slate-200">{latest.ball.commentary}</p>
          </section>
        )}
      </div>
    </AppLayout>
  );
}
