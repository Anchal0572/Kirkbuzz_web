import { ArrowRight, Bot, MessageSquare, Radio, ShieldCheck, Trophy, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MatchCard } from '../components/MatchCard';
import { Navbar } from '../components/Navbar';
import { MATCHES } from '../data/mockData';

const FEATURES = [
  {
    icon: Radio,
    title: 'Ball-by-Ball Live Feed',
    desc: 'Sub-second score updates, strike rotation, overs, and match momentum graphs.',
  },
  {
    icon: Trophy,
    title: 'Over Predictions & Board',
    desc: 'Predict the next over run bucket and climb the live global fan leaderboard.',
  },
  {
    icon: Bot,
    title: 'Fact-Verified AI Assistant',
    desc: 'Ask stats, run rates, or last over summaries powered by Gemini AI.',
  },
  {
    icon: MessageSquare,
    title: 'Moderated Fan Chat',
    desc: 'Celebrate every boundary with live fans in a safe, rate-limited community room.',
  },
  {
    icon: ShieldCheck,
    title: 'Secure JWT Auth',
    desc: 'Role-protected controls with encrypted credentials and clean session handling.',
  },
  {
    icon: Zap,
    title: 'Mobile-First Sports UI',
    desc: 'Crisp dark navy dashboard designed for blazing speed on every screen size.',
  },
];

export function LandingPage() {
  const liveMatches = MATCHES.filter((m) => m.status === 'live');

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100">
      <Navbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/80">
        <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[700px] -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="mx-auto max-w-7xl px-4 py-16 text-center sm:py-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            Real-Time AI Cricket Match Centre
          </span>

          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-black tracking-tight text-white sm:text-6xl">
            Every Ball. Every Stat.{' '}
            <span className="bg-gradient-to-r from-yellow-300 to-yellow-500 bg-clip-text text-transparent">
              Live With AI.
            </span>
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Experience international cricket with instant ball-by-ball commentary, over predictions,
            live fan chat, and Gemini-powered match intelligence — all in one sleek dashboard.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-yellow-400 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-yellow-950/30 transition hover:bg-yellow-300"
            >
              Open Live Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/signup"
              className="rounded-xl border border-slate-700 bg-slate-900/70 px-6 py-3 text-sm font-semibold text-white transition hover:border-emerald-500/50 hover:bg-slate-800"
            >
              Create Free Account
            </Link>
            <Link
              to="/login"
              className="rounded-xl px-5 py-3 text-sm font-semibold text-slate-300 transition hover:text-yellow-400"
            >
              Login
            </Link>
          </div>
        </div>
      </section>

      {/* Live Matches Section */}
      <section className="mx-auto max-w-7xl px-4 py-14">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Happening Now
            </p>
            <h2 className="mt-1 text-2xl font-bold text-white">Live Matches</h2>
          </div>
          <Link
            to="/dashboard"
            className="text-xs font-semibold text-yellow-400 transition hover:underline"
          >
            View all matches →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {liveMatches.map((match) => (
            <MatchCard key={match.id} match={match} />
          ))}
        </div>
      </section>

      {/* Features Section */}
      <section className="border-t border-slate-800/80 bg-[#070b17] py-16">
        <div className="mx-auto max-w-7xl px-4">
          <div className="mb-10 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-yellow-400">
              Built For Cricket Fans
            </p>
            <h2 className="mt-1 text-2xl font-bold text-white sm:text-3xl">
              Everything You Need on Match Day
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-2xl border border-slate-800/90 bg-[#0b1224] p-5 transition hover:border-emerald-500/40"
              >
                <div className="mb-3 inline-flex rounded-xl bg-emerald-500/15 p-2.5 text-emerald-400">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-white">{title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} Krikbuzz Live — AI Powered Real-Time Cricket Match Centre
      </footer>
    </div>
  );
}
