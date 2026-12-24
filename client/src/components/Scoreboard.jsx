export function Scoreboard({
  match,
  scorecard,
  winProbability,
  loading,
  lastBall,
  recentBalls = [],
}) {
  if (loading) {
    return (
      <section
        aria-label="Live Scoreboard"
        className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 animate-pulse"
      >
        <div className="h-4 w-32 rounded bg-slate-800 mb-3" />
        <div className="h-8 w-28 rounded bg-slate-800 mb-2" />
        <div className="h-4 w-44 rounded bg-slate-800" />
      </section>
    );
  }

  const battingTeam =
    scorecard.innings % 2 === 1
      ? match?.teamA || 'IND'
      : match?.teamB || 'AUS';

  return (
    <section
      aria-label="Live Scoreboard"
      className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-200 truncate">
            {match?.title || 'IND vs AUS - Live T20'}
          </h2>
          <p className="text-xs text-slate-400 truncate">
            {match?.venue || 'Wankhede Stadium, Mumbai'}
          </p>
        </div>
        <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
          LIVE
        </span>
      </div>

      {/* Screen readers announce wickets only, not every single ball */}
      <div role="status" aria-live="assertive" aria-atomic="true" className="sr-only">
        {lastBall?.isWicket
          ? `Wicket! ${lastBall.batsman} is out off ${lastBall.bowler}. Score ${scorecard.runs} for ${scorecard.wickets}.`
          : ''}
      </div>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            {battingTeam} (Inn {scorecard.innings})
          </span>
          <span className="text-3xl font-bold tracking-tight text-white">
            {scorecard.runs}/{scorecard.wickets}
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span>
            Overs: <strong className="text-white">{scorecard.overs}</strong>
          </span>
          <span>
            CRR:{' '}
            <strong className="text-emerald-300">
              {Number(scorecard.runRate).toFixed(2)}
            </strong>
          </span>
        </div>
      </div>

      {winProbability && (
        <div className="mt-3 pt-2.5 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
            <span>
              {battingTeam} {winProbability.battingTeamPct}%
            </span>
            <span className="uppercase tracking-wider text-slate-500">
              Win {winProbability.label}
            </span>
            <span>
              {scorecard.innings % 2 === 1
                ? match?.teamB || 'AUS'
                : match?.teamA || 'IND'}{' '}
              {winProbability.bowlingTeamPct}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${winProbability.battingTeamPct}%` }}
            />
          </div>
        </div>
      )}

      {recentBalls.length > 0 && (
        <div
          aria-label="Recent deliveries"
          className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center gap-1.5 overflow-x-auto"
        >
          <span className="shrink-0 text-[11px] text-slate-500 mr-1">Last 6:</span>
          {recentBalls.slice(-6).map((b) => {
            const label = b.isWicket
              ? 'W'
              : !b.isLegal
                ? b.extraType === 'noball'
                  ? 'NB'
                  : 'WD'
                : String(b.runs);
            const cls = b.isWicket
              ? 'bg-rose-600 text-white'
              : !b.isLegal
                ? 'bg-amber-600/80 text-amber-50'
                : b.runs === 6
                  ? 'bg-emerald-500 text-slate-950'
                  : b.runs === 4
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 text-slate-200';
            return (
              <span
                key={`${b.matchId}-${b.seq}`}
                className={`shrink-0 h-6 min-w-6 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${cls}`}
              >
                {label}
              </span>
            );
          })}
        </div>
      )}

      {lastBall && (
        <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span className="truncate">
            Batter: <strong className="text-slate-200">{lastBall.batsman}</strong>
          </span>
          <span className="truncate">
            Bowler: <strong className="text-slate-200">{lastBall.bowler}</strong>
          </span>
        </div>
      )}
    </section>
  );
}
