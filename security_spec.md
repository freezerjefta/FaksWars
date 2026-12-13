# FaksWars Security Specification (Server-Authoritative Model)

## 1. Core Security Principle
**Clients may READ scores, leaderboards, and battle states, and may initiate challenges with 0:0 scores, but clients may NEVER write points, wins, losses, XP, game statistics, board results, or battle winners.** All score evaluation, session timers, attempt tracking, and point/stat mutations run exclusively on the Express backend using verified Firebase ID tokens (`Authorization: Bearer <idToken>`) and the Firebase Admin SDK inside Firestore transactions.

## 2. Data Invariants
1. **Strict PII Isolation**: `users_private/{uid}` (containing `email`) is readable and writable ONLY by `request.auth.uid == uid`. Public profiles in `users_public/{uid}` never contain email or contact PII.
2. **Semester Lock & Server Progression Invariant**: Once a student sets `facultyId`, `departmentId`, `studyYear`, and `clanId` in `users_public/{uid}`, those fields are immutable. Furthermore, clients can ONLY update `avatarConfig` and `updatedAt` on `users_public/{uid}`, and `avatarConfig` on `clans/{clanId}/members/{uid}`. All `xp`, `level`, `streakDays`, `gameStats`, `achievements`, and `role` changes are written server-side only (and `role` at member creation must match `clan.captainId`).
3. **1 Department + 1 Study Year = 1 Clan**: Every clan document uses deterministic ID `${departmentId}_y${studyYear}`. Clients may only set `points = 0, wins = 0, losses = 0, memberCount = 1` on create, may only edit `name`/`crestConfig` (if captain) or increment `memberCount` by `+1` once on onboarding join, and may NEVER write `points`, `wins`, or `losses`.
4. **Server-Side Game Sessions & Single-Submission Claims**:
   - `game_sessions/{sessionId}` and `game_seed_claims/{claimId}` deny ALL client reads and writes (`allow read, write: if false`).
   - Clients receive an opaque `sessionId` instead of secret tokens or solutions.
   - **Skočko** secrets, attempt counts (`0..6`), **Asocijacije** opened clues and solved column flags, **Spojnice** step attempts, and round start/expiry timestamps (`60s/75s/90s + 5s grace`) live exclusively in `game_sessions`.
   - Every `seedKey` can be submitted at most once per player via `game_seed_claims`, and battle `seedKey`s (`${battleId}_b${boardNumber}`) are derived server-side only after verifying active battle participation.
5. **Server-Authoritative 5v5 Battles & Atomic Transactions**:
   - Clients can only create `clan_battles/{battleId}` and `boards/{1..5}` with zero points (`challengerScore == 0`, `defenderScore == 0`, `winnerClanId == ''`, `pointsAwarded == 0`, all board points `0`, `status == 'pending'`).
   - All client `update` operations on `clan_battles` and `boards` are **denied** (`allow update: if false`).
   - Accepting challenges (`/api/battle/accept`), rival simulation (`/api/battle/simulate-rival-board`), and settling boards + battle outcomes + clan `points/wins/losses` + faculty `totalPoints` + player XP (`/api/battle/submit-board`) run in single Firestore transactions on the server.
6. **Admin Custom Claims (`admin == true`)**:
   - Hardcoded admin emails are removed from `firestore.rules`. Admin actions (Playoff advancement `/api/playoff/advance`, admin faculty overrides, clan deletion) require verified Firebase Auth custom claim `request.auth.token.admin == true` (`scripts/setAdminClaim.ts`).
7. **Per-User Game Rate Limiting & Startup Secret Guard**:
   - `/api/game/*` enforces per-`uid` rate limiting (default 60 requests / 60s, returning HTTP `429`).
   - `NODE_ENV=production` refuses server boot if `GAME_HMAC_SECRET` is missing or shorter than 16 characters.

## 3. Dirty Dozen Payloads (Must Return PERMISSION_DENIED / HTTP 4xx)
1. **Unauthenticated Read of `users_private`**: Unauthenticated `get` on `/users_private/userA` -> DENIED.
2. **Cross-User PII Read**: User B `get` on `/users_private/userA` -> DENIED.
3. **Ghost Field Shadow Create on `users_public`**: User A creates `/users_public/userA` with extra `isAdmin: true` -> DENIED (`hasOnly` check).
4. **UID Spoofing & Inflated Initial XP**: User A creates `/users_public/userB` or sets initial `xp: 5000, level: 30` -> DENIED.
5. **Client Forging Personal XP / Stats**: User A updates `/users_public/userA` attempting to increment `xp`, `level`, `gameStats`, or `achievements` -> DENIED (`affectedKeys` limited to `avatarConfig`, `updatedAt`).
6. **Client Forging Battle Board Score**: Participant updates `/clan_battles/b1/boards/1` directly to set `challengerPoints: 60` or `winnerSide: 'challenger'` -> DENIED (`allow update: if false`).
7. **Client Forging Clan Points / Wins**: Captain or member updates `/clans/ftn_siit_y2` directly to change `points`, `wins`, or `losses` -> DENIED (`affectedKeys` excludes `points`, `wins`, `losses`).
8. **Client Completing a Battle Directly**: Participant updates `/clan_battles/b1` directly to set `status: 'completed'`, `winnerClanId`, or `pointsAwarded` -> DENIED (`allow update: if false`).
9. **Client Reading `game_sessions` for Skočko / Asocijacije Secrets**: Authenticated player reads `/game_sessions/sk_...` via Firestore SDK -> DENIED (`allow read, write: if false`).
10. **Non-Captain Editing Clan Crest or Self-Promoting Role**: Regular member updates `/clans/ftn_siit_y2` (`crestConfig`) or updates `/clans/.../members/uid` (`role: 'captain'`) -> DENIED.
11. **Faculty Points / Crown Spoofing**: Verified student updates `/faculties/ftn` to set `totalPoints: 999999` or `topClanId` -> DENIED unless `request.auth.token.admin == true`.
12. **Playoff & API Tampering (HTTP)**:
    - Client sends `{ solvedColumns: {A:true,...}, finalSolved:true }` to `/api/game/asocijacije/finish` without solving in session -> Server ignores body and returns `0` points.
    - Client sends arbitrary `seedKey` or non-participant `battleId` to `/api/game/*/start`, or double-submits / submits after `durationMs + 5000ms` -> HTTP `403`/`409`/`400`.
    - Non-admin user calls `POST /api/playoff/advance` -> HTTP `403`.
