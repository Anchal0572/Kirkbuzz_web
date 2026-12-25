import { CalendarClock, Flame, History } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { EmptyState } from '../components/EmptyState';
import { MatchCard } from '../components/MatchCard';
import { MATCHES } from '../data/mockData';

export function DashboardPage() {
  const active = MATCHES.filter((m) => m.status === 'live');
  const upcoming = MATCHES.filter((m) => m.status === 'upcoming');
  const recent = MATCHES.filter((m) => m.status === 'recent');

  return (
    <AppLayout>
      <div className="space-y-8">
        {/* Welcome Banner */}
        <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-r from-[#0d1833] via-[#0b1224] to-[#071a18] p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-yellow-400">
                Match Day Hub
              </p>
              <h1 className="mt-1 text-2xl font-black text-white">Welcome back, Cricket Fan!</h1>
              <p className="mt-1 text-xs text-slate-300">
                {active.length} live matches in progress • {upcoming.length} upcoming fixtures
              </p>
            </div>
            <Link
              to="/predictions"
              className="rounded-xl bg-yellow-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-yellow-300"
            >
              Predict Next Over
            </Link>
          </div>
        </section>

        {/* Active Matches */}
        <section>
          <div className="mb-3 flex items-center gap-2">
            <Flame className="h-4 w-4 text-emerald-400" />
            <h2 className="text-base font-bold text-white">Active Matches</h2>
          </div>
          {active.length === 0 ? (
            <EmptyState
              icon={<Flame className="h-5 w-5" />}
              title="No active matches"
              description="Live matches will appear here as soon as the toss completes."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {active.map((m) => (
                <MatchCard key={m.id} match={m} />
              ))}
            </div>
          )}
        </section>

        {/* Upcoming Matches */}
        <section>
          <div className="mb-3 flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-yellow-400" />
            <h2 className="text-base font-bold text-white">Upcoming Matches</h2>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {upcoming.map((m) => (
              <MatchCard key={m.id} match={m} />
            ))}
          </div>
        </section>

        {/* Recent Matches */}
        <section>
          <div className="mb-3 flex items-center gap-2">
            <History className="h-4 w-4 text-slate-400" />
            <h2 className="text-base font-bold text-white">Recent Matches</h2>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {recent.map((m) => (
              <MatchCard key={m.id} match={m} />
            ))}
          </div>
        </section>
      </div>
    </AppLayout>
  );
}
