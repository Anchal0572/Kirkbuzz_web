import { useEffect, useRef, useState } from 'react';

const INITIAL_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 15000;

function buildWsUrl(matchId, since) {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.host;
  return `${protocol}//${host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
}

/**
 * Connects to `/ws?matchId=<id>&since=<seq>`, remembers lastSeq across reconnects,
 * reconnects with exponential backoff, deduplicates balls by seq, and tracks
 * offline/catch-up state ("You missed N balls - Catching up...").
 */
export function useMatchSocket(matchId = 'demo', initialSince = 0) {
  const [balls, setBalls] = useState([]);
  const [status, setStatus] = useState('connecting');
  const [lastSeq, setLastSeq] = useState(initialSince);
  const [catchingUp, setCatchingUp] = useState(false);
  const [missedCount, setMissedCount] = useState(0);
  const [wsError, setWsError] = useState(null);
  const [liveLeaderboard, setLiveLeaderboard] = useState(null);
  const [liveChatMessages, setLiveChatMessages] = useState([]);
  const [inningsSummary, setInningsSummary] = useState(null);
  const [reconnectCount, setReconnectCount] = useState(0);

  const lastSeqRef = useRef(initialSince);
  const seenSeqsRef = useRef(new Set());
  const backoffRef = useRef(INITIAL_BACKOFF_MS);
  const wasDisconnectedRef = useRef(false);
  const catchupWindowRef = useRef(false);
  const catchupTimerRef = useRef(null);

  useEffect(() => {
    let isUnmounted = false;
    let ws = null;
    let reconnectTimer = null;

    lastSeqRef.current = initialSince;
    seenSeqsRef.current = new Set();
    backoffRef.current = INITIAL_BACKOFF_MS;
    wasDisconnectedRef.current = false;
    catchupWindowRef.current = false;
    setBalls([]);
    setLastSeq(initialSince);
    setCatchingUp(false);
    setMissedCount(0);
    setWsError(null);

    function startCatchupBanner() {
      if (catchupTimerRef.current) clearTimeout(catchupTimerRef.current);
      catchupWindowRef.current = true;
      setCatchingUp(true);
      setMissedCount(0);
      catchupTimerRef.current = setTimeout(() => {
        if (!isUnmounted) {
          catchupWindowRef.current = false;
          setCatchingUp(false);
        }
      }, 4000);
    }

    function connect() {
      if (isUnmounted) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        wasDisconnectedRef.current = true;
        setStatus('offline');
        return;
      }

      setStatus(wasDisconnectedRef.current ? 'reconnecting' : 'connecting');

      const url = buildWsUrl(matchId, lastSeqRef.current);
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (isUnmounted) return;
        backoffRef.current = INITIAL_BACKOFF_MS;
        setWsError(null);
        setStatus('open');

        if (wasDisconnectedRef.current) {
          wasDisconnectedRef.current = false;
          setReconnectCount((prev) => prev + 1);
          startCatchupBanner();
        }
      };

      ws.onmessage = (event) => {
        if (isUnmounted) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg?.type === 'leaderboard' && Array.isArray(msg.leaderboard)) {
            setLiveLeaderboard(msg.leaderboard);
            return;
          }
          if (msg?.type === 'chat' && msg.id) {
            setLiveChatMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
            );
            return;
          }
          if (msg?.type === 'commentary' && typeof msg.seq === 'number') {
            setBalls((prev) =>
              prev.map((b) =>
                b.seq === msg.seq
                  ? { ...b, commentaryStyles: msg.commentaryStyles }
                  : b
              )
            );
            return;
          }
          if (msg?.type === 'innings_summary' && Array.isArray(msg.highlights)) {
            setInningsSummary({ innings: msg.innings, highlights: msg.highlights });
            return;
          }
          if (msg?.type !== 'ball' || typeof msg.seq !== 'number') return;

          if (seenSeqsRef.current.has(msg.seq) || msg.seq <= lastSeqRef.current) {
            return;
          }

          seenSeqsRef.current.add(msg.seq);
          lastSeqRef.current = msg.seq;
          setLastSeq(msg.seq);

          if (catchupWindowRef.current) {
            setMissedCount((prev) => prev + 1);
          }

          setBalls((prev) => {
            if (prev.length === 0 || msg.seq > prev[prev.length - 1].seq) {
              return [...prev, msg];
            }
            // Only insert at position if an out-of-order ball ever arrives.
            const next = [...prev];
            let idx = next.length - 1;
            while (idx >= 0 && next[idx].seq > msg.seq) idx -= 1;
            next.splice(idx + 1, 0, msg);
            return next;
          });
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (isUnmounted) return;
        wasDisconnectedRef.current = true;

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          setStatus('offline');
          return;
        }

        setStatus('reconnecting');
        const delay = backoffRef.current;
        backoffRef.current = Math.min(backoffRef.current * 2, MAX_BACKOFF_MS);
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        if (isUnmounted) return;
        setWsError('Live connection interrupted');
        ws?.close();
      };
    }

    function handleOffline() {
      if (isUnmounted) return;
      wasDisconnectedRef.current = true;
      setStatus('offline');
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    }

    function handleOnline() {
      if (isUnmounted) return;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      backoffRef.current = INITIAL_BACKOFF_MS;
      connect();
    }

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    connect();

    return () => {
      isUnmounted = true;
      setStatus('closed');
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (catchupTimerRef.current) clearTimeout(catchupTimerRef.current);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [matchId, initialSince]);

  const isDisconnected = status === 'offline' || status === 'reconnecting';

  return {
    balls,
    status,
    lastSeq,
    isDisconnected,
    catchingUp,
    missedCount,
    wsError,
    liveLeaderboard,
    liveChatMessages,
    inningsSummary,
    reconnectCount,
  };
}
