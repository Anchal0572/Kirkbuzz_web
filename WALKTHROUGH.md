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
