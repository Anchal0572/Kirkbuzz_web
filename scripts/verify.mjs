import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WebSocket = require('../server/node_modules/ws');

const BASE_URL = (process.argv[2] || process.env.BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const WS_BASE = BASE_URL.replace(/^http/, 'ws');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

const results = [];

function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  const tag = passed ? 'PASS' : 'FAIL';
  console.log(`[${tag}] ${name}${detail ? ` — ${detail}` : ''}`);
}

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

function openWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const balls = [];
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') balls.push(msg);
      } catch {
        // ignore
      }
    });
    ws.once('open', () => resolve({ ws, balls }));
    ws.once('error', reject);
  });
}

function hasNoGapNoDup(seqs, startSeq = 1) {
  if (seqs.length === 0) return true;
  for (let i = 0; i < seqs.length; i += 1) {
    if (seqs[i] !== startSeq + i) return false;
  }
  return true;
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log(`\n=== Krikbuzz Live Judge Verification: ${BASE_URL} ===\n`);

  // 1. Health
  try {
    const r = await api('/api/health');
    record('GET /api/health', r.status === 200 && r.data?.status === 'ok', `status=${r.status}`);
  } catch (e) {
    record('GET /api/health', false, e.message);
  }

  // 2. Signup and login give a token
  const nonce = crypto.randomBytes(4).toString('hex');
  const fanEmail = `judge-fan-${nonce}@test.com`;
  const fanPassword = 'JudgePassword123!';
  let fanToken = '';

  try {
    const signup = await api('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Judge Fan', email: fanEmail, password: fanPassword },
    });
    const login = await api('/api/auth/login', {
      method: 'POST',
      body: { email: fanEmail, password: fanPassword },
    });
    fanToken = login.data?.token || '';
    const ok =
      signup.status === 201 &&
      Boolean(signup.data?.token) &&
      login.status === 200 &&
      Boolean(fanToken);
    record('Signup & login give token', ok, `signup=${signup.status}, login=${login.status}`);
  } catch (e) {
    record('Signup & login give token', false, e.message);
  }

  // 3. No token -> 401
  try {
    const r = await api('/api/matches/demo/simulate', { method: 'POST' });
    record('No token simulate -> 401', r.status === 401, `status=${r.status}`);
  } catch (e) {
    record('No token simulate -> 401', false, e.message);
  }

  // 4. Fan simulate -> 403
  try {
    const r = await api('/api/matches/demo/simulate', { method: 'POST', token: fanToken });
    record('Fan simulate -> 403', r.status === 403, `status=${r.status}`);
  } catch (e) {
    record('Fan simulate -> 403', false, e.message);
  }

  // 5. Admin simulate -> 200
  let adminToken = '';
  try {
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
      record('Admin simulate -> 200', false, 'Set ADMIN_EMAIL and ADMIN_PASSWORD env vars');
    } else {
      const login = await api('/api/auth/login', {
        method: 'POST',
        body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
      });
      adminToken = login.data?.token || '';
      const sim = await api('/api/matches/demo/simulate', {
        method: 'POST',
        token: adminToken,
        body: {},
      });
      record(
        'Admin simulate -> 200',
        login.status === 200 && sim.status === 200 && Boolean(sim.data?.ball?.seq),
        `login=${login.status}, sim=${sim.status}, seq=${sim.data?.ball?.seq ?? 'none'}`
      );
    }
  } catch (e) {
    record('Admin simulate -> 200', false, e.message);
  }

  // 6. New demo ball within 3 sec (watch 30 sec)
  try {
    const startRes = await api('/api/matches/demo/balls?since=0');
    const initialSeq = startRes.data?.balls?.at(-1)?.seq || 0;
    const deadline = Date.now() + 30_000;
    let firstNewAt = null;
    let latestSeq = initialSeq;

    while (Date.now() < deadline) {
      await sleep(500);
      const cur = await api(`/api/matches/demo/balls?since=${initialSeq}`);
      if (cur.data?.balls?.length > 0) {
        firstNewAt = Date.now();
        latestSeq = cur.data.balls.at(-1).seq;
        break;
      }
    }

    const elapsedSec = firstNewAt ? ((firstNewAt - (deadline - 30_000)) / 1000).toFixed(2) : '>30';
    record(
      'New demo ball within 3 sec (watch 30s)',
      Boolean(firstNewAt && Number(elapsedSec) <= 3.5),
      `initialSeq=${initialSeq}, newSeq=${latestSeq}, arrivedIn=${elapsedSec}s`
    );
  } catch (e) {
    record('New demo ball within 3 sec (watch 30s)', false, e.message);
  }

  // Ensure at least 55 balls exist for since=50 check if admin token available
  try {
    let allRes = await api('/api/matches/demo/balls?since=0');
    let currentCount = allRes.data?.balls?.length || 0;
    if (currentCount < 55 && adminToken) {
      for (let i = currentCount; i < 55; i += 1) {
        await api('/api/matches/demo/simulate', {
          method: 'POST',
          token: adminToken,
          body: {},
        });
      }
      allRes = await api('/api/matches/demo/balls?since=0');
    }

    const allSeqs = (allRes.data?.balls || []).map((b) => b.seq);
    const since0Ok = allSeqs.length > 0 && hasNoGapNoDup(allSeqs, 1);

    const after50Res = await api('/api/matches/demo/balls?since=50');
    const after50Seqs = (after50Res.data?.balls || []).map((b) => b.seq);
    const since50Ok =
      allSeqs.length >= 50
        ? after50Seqs.length === allSeqs.length - 50 && hasNoGapNoDup(after50Seqs, 51)
        : after50Seqs.length === 0;

    record(
      'since=0 & since=50 no gap/duplicate',
      since0Ok && since50Ok,
      `totalBalls=${allSeqs.length}, since50Count=${after50Seqs.length}`
    );
  } catch (e) {
    record('since=0 & since=50 no gap/duplicate', false, e.message);
  }

  // 7. Two WS clients same order + reconnect replay
  try {
    const startRes = await api('/api/matches/demo/balls?since=0');
    const baseSeq = startRes.data?.balls?.at(-1)?.seq || 0;

    const c1 = await openWs(`${WS_BASE}/ws?matchId=demo&since=${baseSeq}`);
    const c2 = await openWs(`${WS_BASE}/ws?matchId=demo&since=${baseSeq}`);

    if (adminToken) {
      await api('/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: {} });
      await api('/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: {} });
    } else {
      await sleep(3200);
    }
    await sleep(300);

    const s1 = c1.balls.map((b) => b.seq);
    const s2 = c2.balls.map((b) => b.seq);
    const sameOrder = s1.length > 0 && JSON.stringify(s1) === JSON.stringify(s2);
    record('Two WS clients same order', sameOrder, `c1=[${s1.join(',')}], c2=[${s2.join(',')}]`);

    const lastSeen = s1.at(-1) || baseSeq;
    c1.ws.close();
    if (adminToken) {
      await api('/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: {} });
    } else {
      await sleep(3000);
    }
    const c1Re = await openWs(`${WS_BASE}/ws?matchId=demo&since=${lastSeen}`);
    await sleep(300);
    const reSeqs = c1Re.balls.map((b) => b.seq);
    const replayOk = reSeqs.length > 0 && reSeqs.every((s) => s > lastSeen) && hasNoGapNoDup(reSeqs, lastSeen + 1);
    record('WS reconnect replay', replayOk, `lastSeen=${lastSeen}, replayed=[${reSeqs.join(',')}]`);

    c1Re.ws.close();
    c2.ws.close();
  } catch (e) {
    record('Two WS clients same order', false, e.message);
    record('WS reconnect replay', false, e.message);
  }

  // 8. 50 WS clients receive live ball under 1 sec
  try {
    const startRes = await api('/api/matches/demo/balls?since=0');
    const baseSeq = startRes.data?.balls?.at(-1)?.seq || 0;
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => openWs(`${WS_BASE}/ws?matchId=demo&since=${baseSeq}`))
    );

    const t0 = Date.now();
    if (adminToken) {
      await api('/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: {} });
    }

    const deadline = t0 + (adminToken ? 1000 : 4000);
    while (Date.now() < deadline) {
      if (clients.every((c) => c.balls.length >= 1)) break;
      await sleep(10);
    }
    const elapsedMs = Date.now() - t0;
    const gotAll = clients.filter((c) => c.balls.length >= 1).length;
    for (const c of clients) c.ws.close();

    record('50 WS clients under 1 sec', gotAll === 50 && elapsedMs < 1000, `received=${gotAll}/50, elapsed=${elapsedMs}ms`);
  } catch (e) {
    record('50 WS clients under 1 sec', false, e.message);
  }

  // 9. Predictions: bad bucket 400, duplicate 409, locked over 403
  try {
    const bad = await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 1, over: 19, bucket: '99+' },
    });
    record('Bad bucket -> 400', bad.status === 400, `status=${bad.status}`);

    // Locked over 403 (innings 1, over 1 is guaranteed started)
    const locked = await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '0-5' },
    });
    record('Locked over -> 403', locked.status === 403, `status=${locked.status}`);

    // Duplicate prediction -> 409 (use innings 99? no, find next open over >= 1)
    const ballsRes = await api('/api/matches/demo/balls?since=0');
    const last = ballsRes.data?.balls?.at(-1);
    const nextInnings = last ? (last.over >= 20 ? last.innings + 1 : last.innings) : 1;
    const nextOver = last ? (last.over >= 20 ? 1 : last.over + 1) : 1;

    const first = await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: nextInnings, over: nextOver, bucket: '6-10' },
    });
    const dup = await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: nextInnings, over: nextOver, bucket: '11+' },
    });
    record(
      'Duplicate prediction -> 409',
      first.status === 201 && dup.status === 409,
      `first=${first.status}, dup=${dup.status} (Inn ${nextInnings} Ov ${nextOver})`
    );
  } catch (e) {
    record('Prediction checks', false, e.message);
  }

  // 10. Chat: abuse 422, 6th message 429
  try {
    const abuse = await api('/api/matches/demo/chat', {
      method: 'POST',
      token: fanToken,
      body: { text: 'f*u*c*k this' },
    });
    record('Chat abuse -> 422', abuse.status === 422, `status=${abuse.status}`);

    // Already used 1 request of the 5/10s window above; send 4 more, then 6th must be 429
    let sixthStatus = 0;
    for (let i = 2; i <= 6; i += 1) {
      const r = await api('/api/matches/demo/chat', {
        method: 'POST',
        token: fanToken,
        body: { text: `Judge msg ${i}` },
      });
      if (i === 6) sixthStatus = r.status;
    }
    record('Chat 6th message -> 429', sixthStatus === 429, `6thStatus=${sixthStatus}`);
  } catch (e) {
    record('Chat checks', false, e.message);
  }

  // 11. Ask: last over matches DB balls; unknown data -> "Data me nahi hai"
  try {
    const ballsRes = await api('/api/matches/demo/balls?since=0');
    const balls = ballsRes.data?.balls || [];
    const lastInn = balls.at(-1)?.innings || 1;
    const innBalls = balls.filter((b) => b.innings === lastInn);
    const maxOver = Math.max(...innBalls.map((b) => b.over));
    const maxOverLegal = innBalls.filter((b) => b.over === maxOver && b.isLegal).length;
    const candidateOver = maxOverLegal >= 6 ? maxOver : maxOver > 1 ? maxOver - 1 : 1;
    const expectedRuns = innBalls
      .filter((b) => b.over === candidateOver)
      .reduce((s, b) => s + (Number(b.runs) || 0), 0);

    const askLast = await api('/api/matches/demo/ask', {
      method: 'POST',
      token: fanToken,
      body: { question: 'last over me kitne run bane?' },
    });
    const lastOverOk =
      askLast.status === 200 &&
      (askLast.data?.answer || '').includes(String(expectedRuns));
    record(
      'Ask last over matches DB',
      lastOverOk,
      `expected=${expectedRuns}, answer="${askLast.data?.answer}"`
    );

    const askUnknown = await api('/api/matches/demo/ask', {
      method: 'POST',
      token: fanToken,
      body: { question: 'Sachin Tendulkar strike rate kya hai?' },
    });
    record(
      'Ask unknown -> "Data me nahi hai"',
      askUnknown.status === 200 &&
        String(askUnknown.data?.answer || '').includes('Data me nahi hai'),
      `answer="${askUnknown.data?.answer}"`
    );
  } catch (e) {
    record('Ask checks', false, e.message);
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log(`\nSummary: ${passedCount}/${results.length} PASS\n`);
  process.exit(passedCount === results.length ? 0 : 1);
}

main();
