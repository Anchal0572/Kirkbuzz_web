import { Award, Flame, Shield, Trophy, User } from 'lucide-react';
import { AppLayout } from '../components/AppLayout';

export function ProfilePage() {
  return (
    <AppLayout>
      <div className="space-y-6">
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-[#0b1224] p-6">
          <div className="flex items-center gap-4">
            <span className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-slate-950">
              <User className="h-8 w-8" />
            </span>
            <div>
              <h1 className="text-xl font-black text-white">Anchal Keshri</h1>
              <p className="text-xs text-slate-400">fan@krikbuzz.live</p>
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-yellow-400/40 bg-yellow-400/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-yellow-300">
                <Shield className="h-3 w-3" />
                Fan Account
              </span>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-[#0b1224] p-5">
            <Trophy className="mb-2 h-5 w-5 text-yellow-400" />
            <p className="text-xs text-slate-400">Leaderboard Rank</p>
            <p className="mt-1 text-2xl font-black text-white">#4</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0b1224] p-5">
            <Award className="mb-2 h-5 w-5 text-emerald-400" />
            <p className="text-xs text-slate-400">Total Points</p>
            <p className="mt-1 text-2xl font-black text-emerald-400">114</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0b1224] p-5">
            <Flame className="mb-2 h-5 w-5 text-orange-400" />
            <p className="text-xs text-slate-400">Accuracy</p>
            <p className="mt-1 text-2xl font-black text-white">65%</p>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
