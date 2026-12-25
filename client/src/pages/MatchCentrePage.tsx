import { Activity, Bot, MapPin, MessageSquare, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { StatusBadge } from '../components/StatusBadge';
import { BATTING_STATS, BOWLING_STATS, COMMENTARY_FEED, MATCHES } from '../data/mockData';

type MatchTab = 'commentary' | 'scorecard' | 'info';

function outcomeClass(outcome: string): string {
  if (outcome === 'W') return 'bg-rose-600 text-white border-rose-400';
  if (outcome === '6') return 'bg-emerald-500 text-slate-950 border-emerald-300';
  if (outcome === '4') return 'bg-yellow-400 text-slate-950 border-yellow-200';
  if (outcome === 'WD') return 'bg-amber-500/80 text-slate-950 border-amber-300';
  return 'bg-slate-800 text-slate-200 border-slate-700';
}

export function MatchCentrePage() {
  const { id } = useParams();
  const [tab, setTab] = useState<MatchTab>('commentary');
  const match = MATCHES.find((m) => m.id === id) || MATCHES[0];

  return (
    <AppLayout>
      <div className="space-y-5">
        {/* Live Score Header Card */}
        <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#0e1a36] to-[#070b17] p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-400">{match.series}</p>
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                <MapPin className="h-3.5 w-3.5 text-yellow-400" />
                {match.venue}
              </p>
            </div>
            <StatusBadge status={match.status} />
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#050811]/70 p-4">
              <div className="flex items-center gap-3">
                <span
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full text-sm font-black text-white"
                  style={{ backgroundColor: match.teamA.color }}
                >
                  {match.teamA.code}
                </span>
                <div>
                  <p className="text-sm font-bold text-white">{match.teamA.name}</p>
                  <p className="text-xs text-slate-400">Overs: {match.teamA.overs}</p>
                </div>
              </div>
              <p className="text-2xl font-black text-white">{match.teamA.score}</p>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#050811]/70 p-4">
              <div className="flex items-center gap-3">
                <span
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full text-sm font-black text-white"
                  style={{ backgroundColor: match.teamB.color }}
                >
                  {match.teamB.code}
                </span>
                <div>
                  <p className="text-sm font-bold text-slate-200">{match.teamB.name}</p>
                  <p className="text-xs text-slate-400">Overs: {match.teamB.overs}</p>
                </div>
              </div>
              <p className="text-2xl font-black text-slate-200">{match.teamB.score}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
                CRR: <strong className="text-emerald-400">{match.crr || '—'}</strong>
              </span>
              {match.rrr && (
                <span className="text-slate-300">
                  RRR: <strong className="text-yellow-400">{match.rrr}</strong>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/predictions"
                className="inline-flex items-center gap-1 rounded-lg bg-yellow-400 px-3 py-1.5 font-bold text-slate-950 hover:bg-yellow-300"
              >
                <Trophy className="h-3.5 w-3.5" />
                Predict
              </Link>
              <Link
                to="/chat"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-semibold text-slate-200 hover:border-slate-500"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Chat
              </Link>
              <Link
                to="/assistant"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                <Bot className="h-3.5 w-3.5" />
                Ask AI
              </Link>
            </div>
          </div>
        </section>

        {/* Match Tabs */}
        <div
          role="tablist"
          aria-label="Match centre tabs"
          className="inline-flex rounded-xl border border-slate-800 bg-[#0b1224] p-1"
        >
          {(['commentary', 'scorecard', 'info'] as MatchTab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-4 py-2 text-xs font-bold capitalize transition ${
                tab === t
                  ? 'bg-yellow-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {tab === 'commentary' && (
          <section className="rounded-2xl border border-slate-800 bg-[#0b1224] p-4">
            <h2 className="mb-3 text-sm font-bold text-white">Ball-by-Ball Commentary</h2>
            <ul className="space-y-3">
              {COMMENTARY_FEED.map((ball) => (
                <li
                  key={ball.id}
                  className="flex items-start gap-3 rounded-xl border border-slate-800/80 bg-[#050811] p-3"
                >
                  <div className="flex shrink-0 flex-col items-center gap-1">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-black ${outcomeClass(
                        ball.outcome,
                      )}`}
                    >
                      {ball.outcome}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{ball.over}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-yellow-400">
                      {ball.bowler} to {ball.batter}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-200">{ball.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {tab === 'scorecard' && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0b1224] p-4">
              <h2 className="mb-3 text-sm font-bold text-white">Batting</h2>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-2">Batter</th>
                    <th className="px-2 py-2 text-right">R</th>
                    <th className="px-2 py-2 text-right">B</th>
                    <th className="px-2 py-2 text-right">4s</th>
                    <th className="px-2 py-2 text-right">6s</th>
                    <th className="py-2 pl-2 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {BATTING_STATS.map((b) => (
                    <tr key={b.name}>
                      <td className="py-2.5 pr-2 font-semibold text-white">{b.name}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-emerald-400">{b.runs}</td>
                      <td className="px-2 py-2.5 text-right text-slate-300">{b.balls}</td>
                      <td className="px-2 py-2.5 text-right text-slate-300">{b.fours}</td>
                      <td className="px-2 py-2.5 text-right text-yellow-400">{b.sixes}</td>
                      <td className="py-2.5 pl-2 text-right text-slate-300">{b.sr}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0b1224] p-4">
              <h2 className="mb-3 text-sm font-bold text-white">Bowling</h2>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-2">Bowler</th>
                    <th className="px-2 py-2 text-right">O</th>
                    <th className="px-2 py-2 text-right">R</th>
                    <th className="px-2 py-2 text-right">W</th>
                    <th className="py-2 pl-2 text-right">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {BOWLING_STATS.map((b) => (
                    <tr key={b.name}>
                      <td className="py-2.5 pr-2 font-semibold text-white">{b.name}</td>
                      <td className="px-2 py-2.5 text-right text-slate-300">{b.overs}</td>
                      <td className="px-2 py-2.5 text-right text-slate-300">{b.runs}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-rose-400">{b.wickets}</td>
                      <td className="py-2.5 pl-2 text-right text-yellow-400">{b.econ}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {tab === 'info' && (
          <section className="rounded-2xl border border-slate-800 bg-[#0b1224] p-5 text-xs text-slate-300">
            <h2 className="mb-3 text-sm font-bold text-white">Match Information</h2>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Match</dt>
                <dd className="font-semibold text-white">{match.title}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Format</dt>
                <dd className="font-semibold text-white">{match.format}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Series</dt>
                <dd className="font-semibold text-white">{match.series}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Venue</dt>
                <dd className="font-semibold text-white">{match.venue}</dd>
              </div>
            </dl>
          </section>
        )}
      </div>
    </AppLayout>
  );
}
