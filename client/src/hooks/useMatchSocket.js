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
 * reconnects with exponential backoff, and deduplicates balls by seq.
 */
export function useMatchSocket(matchId = 'demo', initialSince = 0) {
  const [balls, setBalls] = useState([]);
  const [status, setStatus] = useState('connecting');
  const [lastSeq, setLastSeq] = useState(initialSince);

  const lastSeqRef = useRef(initialSince);
  const seenSeqsRef = useRef(new Set());
  const backoffRef = useRef(INITIAL_BACKOFF_MS);

  useEffect(() => {
    let isUnmounted = false;
    let ws = null;
    let reconnectTimer = null;

    // Reset state when switching to a different matchId
    lastSeqRef.current = initialSince;
    seenSeqsRef.current = new Set();
    backoffRef.current = INITIAL_BACKOFF_MS;
    setBalls([]);
    setLastSeq(initialSince);

    function connect() {
      if (isUnmounted) return;
      setStatus(lastSeqRef.current > initialSince ? 'reconnecting' : 'connecting');

      const url = buildWsUrl(matchId, lastSeqRef.current);
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (isUnmounted) return;
        backoffRef.current = INITIAL_BACKOFF_MS;
        setStatus('open');
      };

      ws.onmessage = (event) => {
        if (isUnmounted) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg?.type !== 'ball' || typeof msg.seq !== 'number') return;

          // Dedupe by seq
          if (seenSeqsRef.current.has(msg.seq) || msg.seq <= lastSeqRef.current) {
            return;
          }

          seenSeqsRef.current.add(msg.seq);
          lastSeqRef.current = msg.seq;
          setLastSeq(msg.seq);
          setBalls((prev) => [...prev, msg].sort((a, b) => a.seq - b.seq));
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (isUnmounted) return;
        setStatus('reconnecting');
        const delay = backoffRef.current;
        backoffRef.current = Math.min(backoffRef.current * 2, MAX_BACKOFF_MS);
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    }

    connect();

    return () => {
      isUnmounted = true;
      setStatus('closed');
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [matchId, initialSince]);

  return { balls, status, lastSeq };
}
