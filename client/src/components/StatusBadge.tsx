interface StatusBadgeProps {
  status: 'live' | 'upcoming' | 'recent';
}

export function StatusBadge({ status }: StatusBadgeProps) {
  if (status === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
        Live
      </span>
    );
  }
  if (status === 'upcoming') {
    return (
      <span className="inline-flex items-center rounded-full border border-yellow-400/40 bg-yellow-400/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-yellow-300">
        Upcoming
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
      Finished
    </span>
  );
}
