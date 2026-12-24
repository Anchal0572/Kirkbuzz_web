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
