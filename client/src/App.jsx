import { useCallback, useEffect, useMemo, useState } from 'react';
import { AskMatchPanel } from './components/AskMatchPanel.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { BallFeed } from './components/BallFeed.jsx';
import { ChatPanel } from './components/ChatPanel.jsx';
import { DebugPage } from './components/DebugPage.jsx';
import { Leaderboard } from './components/Leaderboard.jsx';
import { OfflineBanner } from './components/OfflineBanner.jsx';
import { PredictionPanel } from './components/PredictionPanel.jsx';
import { PushButton } from './components/PushButton.jsx';
import { Scoreboard } from './components/Scoreboard.jsx';
import { useMatchSocket } from './hooks/useMatchSocket.js';
import { computeScorecard } from './utils/scorecard.js';
import { computeWinProbability } from './utils/winPredictor.js';

const AUTH_STORAGE_KEY = 'krikbuzz_auth';
const LAST_SCORECARD_KEY = 'krikbuzz_last_scorecard';

function loadStoredAuth() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [auth, setAuth] = useState(loadStoredAuth);
  const [authVerified, setAuthVerified] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [match, setMatch] = useState(null);
  const [loadedSummary, setLoadedSummary] = useState(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [isDebugView, setIsDebugView] = useState(
    () => window.location.pathname === '/debug'
  );

  useEffect(() => {
    const onPopState = () => setIsDebugView(window.location.pathname === '/debug');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigateTo(path) {
    window.history.pushState({}, '', path);
    setIsDebugView(path === '/debug');
  }

  const {
    balls,
    status,
    isDisconnected,
    catchingUp,
    missedCount,
    liveLeaderboard,
    liveChatMessages,
    inningsSummary,
    reconnectCount,
  } = useMatchSocket('demo', 0);

  const loadMatchInfo = useCallback(async () => {
    setInitialLoading(true);
    setFetchError('');
    try {
      const res = await fetch('/api/matches');
      if (!res.ok) throw new Error('Failed to load match info');
      const data = await res.json();
      const demoMatch =
        data.matches?.find((m) => m.matchId === 'demo') || data.matches?.[0];
      setMatch(demoMatch || null);
    } catch {
      setFetchError('Could not load match data. Check your connection.');
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMatchInfo();
    fetch('/api/matches/demo/summary')
      .then((res) => (res.ok ? res.json() : { summaries: [] }))
      .then((data) => {
        if (Array.isArray(data.summaries) && data.summaries.length > 0) {
          setLoadedSummary(data.summaries[data.summaries.length - 1]);
        }
      })
      .catch(() => {});
  }, [loadMatchInfo, reconnectCount]);

  // Clear stale/expired tokens automatically on load (e.g. after server restart).
  useEffect(() => {
    if (!auth?.token) {
      setAuthVerified(false);
      return;
    }
    let cancelled = false;
    setAuthVerified(false);
    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${auth.token}` },
    })
      .then((res) => {
        if (cancelled) return;
        if (res.status === 401) {
          setAuth(null);
          localStorage.removeItem(AUTH_STORAGE_KEY);
          setAuthVerified(false);
        } else if (res.ok) {
          setAuthVerified(true);
        }
      })
      .catch(() => {
        if (!cancelled) setAuthVerified(false);
      });
    return () => {
      cancelled = true;
    };
  }, [auth?.token]);

  const handleAuthExpired = useCallback(() => {
    setAuth(null);
    localStorage.removeItem(AUTH_STORAGE_KEY);
    setAuthModalOpen(true);
  }, []);

  const scorecard = useMemo(() => {
    if (balls.length > 0) return computeScorecard(balls);
    if (match?.scorecard) return match.scorecard;
    try {
      const cached = localStorage.getItem(LAST_SCORECARD_KEY);
      if (cached) return JSON.parse(cached);
    } catch {
      // ignore storage errors
    }
    return computeScorecard([]);
  }, [balls, match]);

  useEffect(() => {
    if (balls.length > 0 || match?.scorecard) {
      try {
        localStorage.setItem(LAST_SCORECARD_KEY, JSON.stringify(scorecard));
      } catch {
        // ignore storage errors
      }
    }
  }, [scorecard, balls.length, match]);

  const winProbability = useMemo(() => {
    if (balls.length > 0) return computeWinProbability(balls);
    return match?.winProbability || computeWinProbability([]);
  }, [balls, match]);

  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;

  function handleAuthSuccess(data) {
    setAuth(data);
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(data));
  }

  function handleLogout() {
    setAuth(null);
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-xs font-black text-slate-950">
              KB
            </span>
            <h1 className="text-base font-bold tracking-tight text-white truncate">
              Krikbuzz Live
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PushButton />
            <button
              type="button"
              onClick={() => navigateTo(isDebugView ? '/' : '/debug')}
              aria-label={isDebugView ? 'Back to live match' : 'Open debug page'}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
            >
              {isDebugView ? 'Live' : 'Debug'}
            </button>
            <span
              className={`hidden sm:inline-block h-2 w-2 rounded-full ${
                status === 'open' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              title={`WebSocket: ${status}`}
            />
            {auth?.user ? (
              <div className="flex items-center gap-2">
                <span className="max-w-[100px] truncate text-xs font-medium text-slate-300">
                  {auth.user.name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Log out"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  Logout
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                aria-label="Open login or sign up dialog"
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {isDebugView ? (
        <DebugPage onBack={() => navigateTo('/')} />
      ) : (
        <main className="mx-auto max-w-2xl space-y-3 px-3 py-4">
          <OfflineBanner
            isDisconnected={isDisconnected}
            catchingUp={catchingUp}
            missedCount={missedCount}
          />

          <Scoreboard
            match={match}
            scorecard={scorecard}
            winProbability={winProbability}
            loading={initialLoading && balls.length === 0}
            lastBall={lastBall}
            recentBalls={balls}
          />

        {(inningsSummary || loadedSummary) && (
          <section
            aria-label="Innings Highlights"
            className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-4"
          >
            <h2 className="text-sm font-semibold text-emerald-300 mb-2">
              Innings {(inningsSummary || loadedSummary).innings} Highlights
            </h2>
            <ul className="list-disc pl-4 space-y-1 text-xs text-slate-200">
              {(inningsSummary || loadedSummary).highlights.map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ul>
          </section>
        )}

          <AskMatchPanel
            auth={auth}
            onRequireAuth={() => setAuthModalOpen(true)}
            onAuthExpired={handleAuthExpired}
          />

          <PredictionPanel
            balls={balls}
            scorecard={scorecard}
            auth={auth}
            authVerified={authVerified}
            onRequireAuth={() => setAuthModalOpen(true)}
            onAuthExpired={handleAuthExpired}
          />

          <Leaderboard
            liveLeaderboard={liveLeaderboard}
            reconnectCount={reconnectCount}
          />

          <ChatPanel
            liveChatMessages={liveChatMessages}
            auth={auth}
            onRequireAuth={() => setAuthModalOpen(true)}
            onAuthExpired={handleAuthExpired}
            reconnectCount={reconnectCount}
          />

          <BallFeed
            balls={balls}
            loading={initialLoading && balls.length === 0 && !fetchError}
            error={fetchError}
            onRetry={loadMatchInfo}
          />
        </main>
      )}

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}
