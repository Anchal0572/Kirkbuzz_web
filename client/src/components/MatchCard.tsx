import { ArrowRight, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MatchSummary } from '../data/mockData';
import { StatusBadge } from './StatusBadge';

interface MatchCardProps {
  match: MatchSummary;
}

export function MatchCard({ match }: MatchCardProps) {
  return (
    <Link
      to={`/match/${match.id}`}
      className="group block rounded-2xl border border-slate-800/90 bg-[#0b1224] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-yellow-400/50 hover:shadow-lg hover:shadow-emerald-950/30"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-slate-400">{match.series}</span>
        <StatusBadge status={match.status} />
      </div>

      <div className="mt-4 space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-black text-white shadow-inner"
              style={{ backgroundColor: match.teamA.color }}
            >
              {match.teamA.code}
            </span>
            <span className="text-sm font-semibold text-white">{match.teamA.name}</span>
          </div>
          <div className="text-right">
            <span className="text-sm font-bold text-white">{match.teamA.score}</span>
            {match.teamA.overs !== '—' && (
              <span className="ml-1.5 text-xs text-slate-400">({match.teamA.overs})</span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-black text-white shadow-inner"
              style={{ backgroundColor: match.teamB.color }}
            >
              {match.teamB.code}
            </span>
            <span className="text-sm font-semibold text-slate-200">{match.teamB.name}</span>
          </div>
          <div className="text-right">
            <span className="text-sm font-bold text-slate-200">{match.teamB.score}</span>
            {match.teamB.overs !== '—' && match.teamB.overs !== '0.0' && (
              <span className="ml-1.5 text-xs text-slate-400">({match.teamB.overs})</span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
        <span className="flex min-w-0 items-center gap-1 text-slate-400">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-yellow-400" />
          <span className="truncate">{match.result || match.startTime || match.venue}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-yellow-400 transition group-hover:translate-x-0.5">
          Centre
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </Link>
  );
}
