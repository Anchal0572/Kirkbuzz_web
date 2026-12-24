# Krikbuzz Live — Interview Walkthrough

## Phase 1: Realtime and Match Engine

### Kya Change Kiya Aur Kyun?
1. **Match Cycle (`cycle` field on `Ball` & `Prediction`):**
   - **Pehle kya problem thi:** 2 innings khatam hone ke baad `innings` 3, 4, 5 badhta rehta tha, aur `innings 2` target chase complete hone par bhi nahi rukti thi.
   - **Ab kya hai:** Har match cycle mein sirf 2 innings hoti hain. Innings 120 legal balls ya 10 wickets par khatam hoti hai, aur Innings 2 target (`innings1Runs + 1`) cross hone par bhi khatam ho jaati hai. Uske baad naya cycle start hota hai (`cycle + 1`, `innings = 1`, `seq` lagataar badhta rehta hai). `Prediction` unique index mein `cycle` add kiya hai: `{ userId, matchId, cycle, innings, over }`.
   - **Edge-case fix:** Agar Cycle 1 khatam ho gaya aur Cycle 2 ki pehli ball abhi nahi padi, toh `isMatchCycleComplete()` check karke prediction naye `cycle + 1` par allow hoti hai.

2. **Bounded Replay Rule (`since=0` vs `since>0`):**
   - **Kyun zaroori hai:** DB mein hazaron purani balls ho sakti hain. Har naye user ko saari purani balls bhejne se bandwidth aur memory waste hoti hai.
   - **Rule:** Saari balls DB mein safe rehti hain. Jab `since` missing ya `0` ho (REST aur WS dono mein), toh sirf **current cycle** ki pehli ball se replay hota hai. Jab `since > 0` ho, toh `seq > since` wali saari balls order mein bheji jaati hain.

3. **Performance (Current-cycle cache, indexes, single serialization, `countBalls`):**
   - `Ball` par compound indexes `{ matchId, cycle, seq }` aur `{ matchId, cycle, innings, over }` lagaye hain.
   - `matchRepository.js` mein current cycle ka in-memory cache rakha hai taaki har tick ya request par poora DB scan na ho.
   - `matchSocket.js` mein har live ball ka `JSON.stringify` sirf **ek baar per broadcast** hota hai, har client ke liye alag nahi.
   - `/api/debug` ab saari balls load karne ki jagah `countBalls('demo')` (`countDocuments`) use karta hai.

4. **Client Optimization & Reconnect Sync:**
   - `useMatchSocket.js` mein har ball aane par poora array re-sort nahi hota — normal case mein `O(1)` append hota hai, sirf out-of-order ball par sorted insert hota hai.
   - `reconnectCount` expose kiya hai taaki reconnect ke baad `App.jsx` scorecard, `Leaderboard`, aur `ChatPanel` teeno reload ho jaayein.

5. **Strike Rotation (`getCreaseState`):**
   - Striker aur non-striker track hote hain: odd running runs par swap, over complete (`ballInOver === 6`) par swap, wicket par naya batter dismissed striker ki jagah aata hai, aur wide/no-ball ka extra penalty 1 run strike rotate nahi karta.

6. **Simulate Safety (Per-match queue & 404):**
   - Timer ticks aur admin `POST /api/matches/:id/simulate` dono ek per-match promise queue (`runInMatchQueue`) se guzarte hain — concurrent calls par bhi `seq` kabhi collide nahi hota.
   - Unknown `matchId` par `/simulate` ab **`404`** return karta hai.

7. **Load Test (`scripts/loadTest.mjs`):**
   - **30,000** old balls + **50** concurrent WS clients par test run hua: **`missing=0`, `maxLatencyMs=20ms`** (target `< 1000ms`).

### 3 Interview Questions & Answers

**Q1. Agar database mein 30,000 purani balls hon, toh naya user connect karne par server slow kyun nahi hota?**  
**Ans:** Humne **bounded replay** + **compound indexes** + **current-cycle cache** use kiya hai. Jab client `since=0` se connect karta hai, server saari 30,000 balls nahi padhta — sirf current match cycle ki cached balls (`max ~240`) bhejta hai. Aur `/api/debug` `countDocuments()` query use karta hai, documents memory mein load nahi karta.

**Q2. Concurrent timer tick aur admin `/simulate` request ek saath aa jaayein toh `seq` duplicate hone se kaise bachte hain?**  
**Ans:** Do layers of safety hain: pehli, `simulator.js` mein **per-match async promise queue** (`runInMatchQueue`) jo same match ki saari calls ko strictly ek-ke-baad-ek chalata hai. Doosri, database level par `{ matchId, seq }` par **unique index** hai.

**Q3. Strike rotation mein wide/no-ball aur end-of-over ka edge case kaise handle kiya?**  
**Ans:** `getCreaseState()` har ball ke **running runs** check karta hai: legal ball par `runs`, aur wide/no-ball par `runs - 1` (kyunki penalty 1 run se strike change nahi hoti). Odd running runs par striker/non-striker swap hote hain, wicket par naya batter striker ko replace karta hai, aur 6th legal ball (`ballInOver === 6`) ke baad over end par bhi swap hota hai.

### Kya Test Nahi Kar Saka?
- Real **MongoDB Atlas** cluster ke saath 30,000 balls ka load test aur real compound index execution (kyunki is environment mein `MONGODB_URI` set nahi hai; saare tests aur `loadTest.mjs` in-memory repository path par run hue hain).
- Production **Render** multi-restart persistence test.

---

## Phase 2: Predictions, Chat, Moderation & Auth

### Kya Change Kiya Aur Kyun?
1. **Predictions (Sirf next unstarted over allowed + 404 unknown match):**
   - **Pehle kya problem thi:** User current over ke alawa koi bhi future over (jaise Over 19) predict kar sakta tha, aur unknown matchId par bhi `201` return ho raha tha.
   - **Ab kya hai:** `getNextPredictableOver(cycleBalls)` exact next unstarted over nikalta hai (innings khatam hone par agle innings ka `over: 1`, cycle khatam hone par agle cycle ke `innings: 1, over: 1`). Isse aage ya start ho chuka over → **`403`**, unknown match → **`404`**, duplicate → **`409`**. Scoring idempotent (`10 / 3 / 0`) hi hai aur leaderboard WS se live update hota hai.

2. **Moderation False-Positive Fix:**
   - **Pehle kya problem thi:** Poora text collapse karne se `"Rohit's hit!"` → `"rohitshit"`, `"Wash it away"` → `"washitaway"`, `"mash it"` → `"mashit"` ban jaata tha aur in sab mein `"shit"` match hokar innocent cricket messages block ho rahe the!
   - **Ab kya hai:** `buildCandidateTokens()` whole-word tokens banata hai aur **sirf single-character spaced/symbol runs** ko join karta hai (jaise `f u c k`, `f*u*c*k`, `b.h.o.s.d.i`). Normal words merge nahi hote, isliye cricket talk safe hai aur obfuscated abuse **`422`** par block hoti hai.

3. **Chat Unknown Match Check:**
   - `POST /api/matches/:id/chat` ab unknown `matchId` par **`404`** return karta hai (5 req / 10s rate limit `429` intact hai).

4. **Auth Hardening:**
   - Signup par **email regex validation**, **password ≥ 8 chars**, aur **name length 2–60 chars** check (`400` on invalid).
   - Login par per-IP sliding window rate limiter (`loginRateLimiter`: max `10 req / 60s` → **`429`**).
   - `validateProductionEnv()`: `NODE_ENV=production` mein bina `JWT_SECRET` ke server start hone se mana karta hai.

### 3 Interview Questions & Answers

**Q1. `"Rohit's hit!"` aur `"Wash it away"` moderation mein pehle kyun block ho rahe the, aur aapne kaise fix kiya?**  
**Ans:** Pehle hum saare spaces/symbols hata kar substring check (`includes`) kar rahe the, jisse `"hit"` aur pichhle word ka `"s"` milkar `"shit"` ban jaata tha (Scunthorpe problem). Ab hum whole-word token match karte hain aur **sirf consecutive single-letter runs** (`f u c k` → `fuck`) ko join karte hain. Isse false positives khatam ho gaye aur obfuscation ab bhi block hoti hai.

**Q2. Prediction sirf "next unstarted over" par restrict karna kyun zaroori hai?**  
**Ans:** Warna user match ke end tak saare 20 overs ek saath blindly guess kar sakta hai, aur match context (momentum, wickets) ka fairness khatam ho jaata hai. Server-side `getNextPredictableOver()` check guarantee karta hai ki client kuch bhi bheje, sirf exact agla unstarted over (`innings`, `over`) hi accept ho.

**Q3. Production mein default/hardcoded `JWT_SECRET` kyun dangerous hai?**  
**Ans:** Agar code mein fallback secret likha ho aur production mein env var bhool jaayein, toh koi bhi public repo dekh kar fake `role: "admin"` JWT sign kar sakta hai. Isliye `validateProductionEnv()` startup par hi crash karke deploy fail kar deta hai agar `JWT_SECRET` missing ho.

### Kya Test Nahi Kar Saka?
- Live **Gemini API** moderation call (is environment mein `GEMINI_API_KEY` set nahi hai; local word list + mocked Gemini fallback/timeout tests run hue hain).
- Real **MongoDB Atlas** unique index error `11000` on duplicate `(userId, matchId, cycle, innings, over)`.

---

## Phase 3: AI Hardening

### Kya Change Kiya Aur Kyun?
1. **Groq Model Upgrade (`openai/gpt-oss-120b`):**
   - Purana `llama-3.3-70b-versatile` model shut down ho gaya hai, isliye `server/src/config/env.js`, `.env.example`, `render.yaml`, aur `README.md` sab jagah default model `openai/gpt-oss-120b` set kar diya.

2. **Ask The Match — Intent-Only AI, Code Computes Every Answer:**
   - **Pehle kya problem thi:** LLM direct text answer likh sakta tha aur off-topic sawaal (weather, 2011 World Cup) par generic score return ho jaata tha.
   - **Ab kya hai:** LLM sirf `{ "intent": "...", "player": "..." | null }` map kar sakta hai (11 supported intents: `score`, `run_rate`, `required_rate`, `target`, `top_scorer`, `batter_stats`, `top_wicket_taker`, `bowler_figures`, `extras`, `wickets`, `last_over`, plus `unknown`).
   - Har number aur sentence **code** DB balls se compute karta hai (`matchFacts.js` mein `target`, `runsNeeded`, `ballsLeft`, `requiredRate`, `extras`, `topWicketTaker`, `fours`, `sixes` sab add kiye).
   - LLM down ho toh deterministic `detectIntentFallback()` wahi kaam karta hai. Weather, 2011 World Cup, unknown player, ya prompt injection par seedha **`"I don't have that data / Data me nahi hai"`** milta hai.

3. **Commentary Contradiction Guard + 429 Backoff:**
   - `validateCommentaryAgainstBall()` check karta hai ki AI line actual ball se contradict na kare (jaise 4 par `"SIX"`, non-wicket par `"OUT"`, ya wicket par `"single"` reject ho jaati hai aur instant template safe rehta hai).
   - `429` / rate-limit error aane par `backoffUntil` (`30s`) set hota hai taaki free-tier quota safe rahe. Live feed kabhi block nahi hota.

4. **Persisted Innings Summary (Late Joiners Support):**
   - Naya `InningsSummary` model + `summaryRepository.js` + `GET /api/matches/:id/summary`.
   - Har innings ki exact final ball padte hi (`justCompletedInnings`) **exactly 3 highlights** computed facts ke against verify hokar DB mein save hoti hain.
   - `App.jsx` load aur reconnect par `/api/matches/demo/summary` fetch karta hai taaki late joiners ko bhi highlights dikhein.

### 3 Interview Questions & Answers

**Q1. Ask The Match mein AI ko direct answer likhne se kyun roka?**  
**Ans:** Kyunki LLMs numbers hallucinate kar sakte hain aur prompt injection ka shikaar ho sakte hain. Hamare design mein AI sirf **intent classifier** hai (`{ intent, player }`). Actual answer **deterministic code** DB balls se compute karta hai, isliye 100% factual accuracy rehti hai aur LLM down hone par bhi feature chalta hai.

**Q2. AI commentary agar galti se 4 runs wali ball par "SIX" bol de toh kya hoga?**  
**Ans:** `validateCommentaryAgainstBall()` har AI line ko save/broadcast karne se pehle ball ke `runs` aur `isWicket` flag se match karta hai. Contradiction milte hi woh AI line discard ho jaati hai aur reliable template commentary dikhti rehti hai.

**Q3. Innings khatam hone ke baad agar koi naya user (late joiner) aaye, toh usko 3-highlight summary kaise dikhegi?**  
**Ans:** Summary sirf WebSocket par emit nahi hoti — `InningsSummary` collection mein `{ matchId, cycle, innings }` unique index ke saath save hoti hai. `App.jsx` load aur reconnect par `GET /api/matches/:id/summary` call karke late joiners ko bhi exact wahi 3 verified highlights dikhata hai.

### Kya Test Nahi Kar Saka?
- **Real Gemini & Groq API calls:** Is workspace mein `.env` file aur `GEMINI_API_KEY` / `GROQ_API_KEY` present nahi hain, isliye live API calls confirm nahi kar saka. Keys milte hi ek real call script se dono confirm kar denge.
- **Real MongoDB Atlas persistence** for `InningsSummary` (tests in-memory repository par chale hain).

---

## Phase 4: Quality, Accessibility, Contract Tests & Documentation

### Kya Change Kiya Aur Kyun?
1. **AuthModal Focus Trap + Escape (`AuthModal.jsx`):**
   - **Kyun zaroori hai:** Keyboard users `Tab` dabane par modal ke bahar background page par chale jaate the.
   - **Fix:** Modal open hone par focus pehle interactive element par jaata hai, `Tab` / `Shift+Tab` modal ke andar hi loop karta hai, `Escape` modal band karta hai, aur close hone par focus wapas trigger button par laut aata hai.

2. **Screen Reader Announcements — Sirf Wickets Par (`Scoreboard.jsx`, `ChatPanel.jsx`):**
   - **Pehle kya problem thi:** `aria-live="polite"` har single ball aur har chat message par announce kar raha tha, jo screen reader users ke liye bahut noisy hai.
   - **Fix:** Score block aur chat list se `aria-live` hata kar ek dedicated `sr-only` `role="status" aria-live="assertive"` block lagaya hai jo **sirf `lastBall?.isWicket === true`** par announce karta hai.

3. **Full API Contract Test Suite (`server/tests/contract.test.js`):**
   - Har required endpoint aur status code ek end-to-end test mein verify hota hai: `health`, `signup (201/400/409)`, `login (200/401)`, `matches`, `balls`, `summary`, `leaderboard`, `simulate (401/403/404/200)`, `predictions (401/400/404/403/201/409)`, `ask (401/400/200)`, `chat (401/404/400/422/201/429)`.

4. **Complete Documentation (`README.md` & `ARCHITECTURE.md`):**
   - `README.md`: setup, `.env.example`, demo-only fan/admin test logins, feature status table, AI usage log, live link placeholder.
   - `ARCHITECTURE.md`: Mermaid diagram, data model + indexes, reconnect replay protocol, anti-hallucination AI strategy, aur **100,000 fans par kya pehle break hoga aur kaise fix karein**.

### 3 Interview Questions & Answers

**Q1. Modal mein focus trap kyun implement karte hain?**  
**Ans:** Keyboard-only aur screen-reader users ke liye modal ek isolated context (`aria-modal="true"`) hota hai. Focus trap ensure karta hai ki `Tab`/`Shift+Tab` modal ke andar hi rahe aur background page ke hidden buttons par na jaaye.

**Q2. Har ball par `aria-live` kyun hata diya?**  
**Ans:** Har 2.5 second mein screen reader ko naya score padh kar sunana user experience ko unusable bana deta hai. High-signal event (jaise wicket fall) ko `aria-live="assertive"` se announce karna real accessibility best practice hai.

**Q3. 100,000 concurrent fans par aapka system sabse pehle kahan break hoga?**  
**Ans:** Sabse pehle **single Node.js process ke WebSocket connections** aur **in-memory state** (rate limiter, current-cycle cache, push subscriptions) break honge. Fix: multiple stateless WS nodes behind a load balancer + **Redis Pub/Sub** for fan-out, **Redis** for shared rate limits & snapshot cache, MongoDB for push subscriptions, aur CDN caching for `since=0` reconnect bursts.

### Kya Test Nahi Kar Saka?
- Real assistive technology (NVDA / VoiceOver) audio testing — DOM attributes (`role="status"`, `aria-live`, `sr-only`, `aria-modal`) verify kiye hain.
- Live **Render** deployment URL & **100,000 real concurrent sockets** load test (humne local 50-client / 30,000-ball load test chalaya hai).

---

## Phase 6: Bonus (Voice Ask, Offline PWA, DB Push Subs & Redis Pub/Sub Bus)

### Kya Change Kiya Aur Kyun?
1. **Voice Ask (`AskMatchPanel.jsx`):**
   - Web Speech API (`SpeechRecognition || webkitSpeechRecognition`, `lang: 'en-IN'`) se **Mic** button add kiya.
   - Browser support na hone par clear fallback message dikhata hai (`"Voice input is not supported in this browser. Please type your question."`).

2. **Offline PWA (`icon-192.svg`, `icon-512.svg`, `manifest.webmanifest`, `sw.js`):**
   - Crisp `KB` app icons add kiye, installable manifest update kiya (`scope`, `description`, `icons`), aur `sw.js` (`krikbuzz-shell-v2`) mein icons + app shell + last `/api/matches` scorecard caching add kiya.

3. **DB-Persisted Web Push (`PushSubscription.js`, `pushService.js`, `routes/push.js`):**
   - Push subscriptions ab MongoDB `PushSubscription` collection mein persist hoti hain (server restart par lost nahi hotin), aur expired (`404`/`410`) subscriptions auto-delete hoti hain. Fixed VAPID keys env vars (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) se read hoti hain.

4. **Optional Redis Pub/Sub Event Bus & Simulator Leader Lock (`eventBus.js`, `.env.example`, `phase6Bonus.test.js`):**
   - `REDIS_URL` optional hai — bina `REDIS_URL` ke app pehle ki tarah single-instance mode mein chalta hai.
   - `createEventBus()` adapter attach hone par `ball`, `chat`, aur `leaderboard` events multiple instances mein share hote hain (`originId === instanceId` check se duplicate local emit avoid hota hai).
   - `tryAcquireSimulatorLock()` ensure karta hai ki multiple instances mein se **sirf ek hi instance** simulator chalaye.
   - `phase6Bonus.test.js` 2-instance pub/sub + leader lock + offline mode + push subscription cleanup sab test karta hai.

### 3 Interview Questions & Answers

**Q1. Multiple server instances chalane par demo simulator duplicate balls kyun nahi banata?**  
**Ans:** `eventBus.tryAcquireSimulatorLock()` ek distributed lock (`SET NX PX` style) acquire karta hai. Sirf lock holder instance hi simulator start karta hai; baaki instances sirf pub/sub se events sun kar apne WS clients ko broadcast karte hain.

**Q2. Pub/Sub mein jab Instance A ek ball publish karta hai, toh woh khud usko do baar emit kyun nahi karta?**  
**Ans:** Har message ke saath `originId` (`instanceId`) jaata hai. Subscribe handler mein `if (originId === instanceId) return;` check se self-echo ignore ho jaata hai.

**Q3. Web Speech API sabhi browsers mein available nahi hoti — aapne kaise handle kiya?**  
**Ans:** Feature detection (`window.SpeechRecognition || window.webkitSpeechRecognition`) karke unsupported browsers par graceful error/fallback message dikhate hain taaki user typing se continue kar sake.

### Kya Test Nahi Kar Saka?
- **Real phone Web Push notification** (HTTPS deployed URL + real Android/iOS device + fixed VAPID keys required).
- **Real external Redis server** (is workspace mein Redis installed/running nahi hai; 2-instance pub/sub + leader lock test in-memory Redis-compatible broker adapter par chala hai).
