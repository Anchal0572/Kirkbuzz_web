import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { api, TOKEN_STORAGE_KEY } from '../api/client';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'disconnected';

export interface LiveBallRecord {
  id: string;
  matchId: string;
  inningsId: string;
  sequenceNumber: number;
  overNumber: number;
  ballNumber: number;
  runs: number;
  extras: number;
  wicket: boolean;
  eventType: string;
  commentary: string;
  createdAt: string;
}

export interface LiveScorecard {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
}

export interface LiveBallEvent {
  type: 'ball';
  matchId: string;
  seq: number;
  inningsNumber: number;
  score: number;
  wickets: number;
  overs: string;
  runRate: number;
  ball: LiveBallRecord;
  scorecard: LiveScorecard;
}

const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;

export function useLiveMatch(matchId = 'demo') {
  const [balls, setBalls] = useState<LiveBallEvent[]>([]);
  const [aiCommentaries, setAiCommentaries] = useState<Record<string, string>>({});
  const [scorecard, setScorecard] = useState<LiveScorecard>(() => {
    try {
      const cached = localStorage.getItem(`krikbuzz_last_scorecard_${matchId}`);
      if (cached) return JSON.parse(cached) as LiveScorecard;
    } catch {
      // Ignore corrupt cache
    }
    return {
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
    };
  });
  const [inningsNumber, setInningsNumber] = useState(1);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSeq, setLastSeq] = useState(0);

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    lastSeqRef.current = 0;
    seenSeqsRef.current = new Set();
    setBalls([]);
    setAiCommentaries({});
    setLastSeq(0);
    setLoading(true);
    setError(null);
    setConnectionState('connecting');

    // Hydrate previously stored AI commentary so late joiners see it immediately.
    api
      .get<{ commentaries: Array<{ ballId: string; commentary: string }> }>(
        `/matches/${matchId}/commentary`,
      )
      .then((res) => {
        const map: Record<string, string> = {};
        for (const item of res.data.commentaries ?? []) {
          map[item.ballId] = item.commentary;
        }
        setAiCommentaries((prev) => ({ ...map, ...prev }));
      })
      .catch(() => {
        // Non-fatal: fallback commentary is already attached to every ball.
      });

    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    const socket: Socket = io(socketUrl, {
      transports: ['websocket', 'polling'],
      auth: token ? { token } : undefined,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    socket.on('connect', () => {
      setError(null);
      setConnectionState('live');
      // Always request missed deliveries starting after lastSeqRef.current
      socket.emit('match:join', { matchId, since: lastSeqRef.current });
    });

    socket.on('match:ready', () => {
      setLoading(false);
    });

    socket.on('match:error', (payload: { error?: string }) => {
      setLoading(false);
      setError(payload?.error || 'Live feed error');
    });

    socket.on(
      'commentary:ai',
      (payload: { matchId?: string; ballId?: string; commentary?: string }) => {
        if (payload.matchId !== matchId || !payload.ballId || !payload.commentary) return;
        setAiCommentaries((prev) => ({
          ...prev,
          [payload.ballId!]: payload.commentary!,
        }));
      },
    );

    socket.on('ball:new', (evt: LiveBallEvent) => {
      if (evt.matchId !== matchId) return;
      // Duplicate-event protection by strictly increasing sequence number
      if (seenSeqsRef.current.has(evt.seq) || evt.seq <= lastSeqRef.current) {
        return;
      }

      seenSeqsRef.current.add(evt.seq);
      lastSeqRef.current = evt.seq;
      setLastSeq(evt.seq);
      setInningsNumber(evt.inningsNumber);
      setScorecard(evt.scorecard);
      try {
        localStorage.setItem(
          `krikbuzz_last_scorecard_${matchId}`,
          JSON.stringify(evt.scorecard),
        );
      } catch {
        // Ignore storage quota errors
      }
      setLoading(false);

      setBalls((prev) => {
        if (prev.length === 0 || evt.seq > prev[prev.length - 1].seq) {
          return [...prev, evt];
        }
        const next = [...prev];
        let idx = next.length - 1;
        while (idx >= 0 && next[idx].seq > evt.seq) idx -= 1;
        next.splice(idx + 1, 0, evt);
        return next;
      });
    });

    socket.on('disconnect', () => {
      setConnectionState('reconnecting');
    });

    socket.on('connect_error', () => {
      setConnectionState('reconnecting');
      setError('Connection interrupted — attempting to reconnect...');
    });

    return () => {
      setConnectionState('disconnected');
      socket.disconnect();
    };
  }, [matchId]);

  return {
    balls,
    aiCommentaries,
    scorecard,
    inningsNumber,
    connectionState,
    loading,
    error,
    lastSeq,
  };
}
