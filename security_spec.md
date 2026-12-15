# FaksWars Security Specification (Server-Authoritative Model)

## 1. Core Security Principle
**Clients may READ scores, leaderboards, battles, and public catalog states, while ALL writes to battles, boards, clans membership/memberCount, stats, XP, and achievements execute exclusively on the Express backend using verified Firebase ID tokens (`Authorization: Bearer <idToken>`) and the Firebase Admin SDK inside Firestore transactions.**

## 2. Data Invariants
1. **Strict PII Isolation**: `users_private/{uid}` (containing `email`) is readable and writable only by `request.auth.uid == uid` (`email_verified == true`). Public profiles in `users_public/{uid}` never contain email or contact PII.
2. **Semester Lock & Initial-Zero Onboarding Invariant**:
   - Creating `users_public/{uid}` strictly requires `xp == 0`, `level == 1`, `streakDays == 0`, `achievements == []`, and all 5 mini-game stats `{ wins: 0, losses: 0, bestScore: 0, played: 0 }`.
   - `facultyId`, `departmentId`, `studyYear`, `clanId`, `username`, and `usernameLower` are immutable after create. Clients can only update `avatarConfig` and `updatedAt`. All XP, level, streak, stats, and achievement updates run server-side only.
3. **1 Department + 1 Study Year = 1 Clan (Server-Side Join & Count)**:
   - Clients cannot create `clans` or `members` directly and cannot modify `memberCount` in `firestore.rules`.
   - `POST /api/clan/join` atomically creates the clan (making the founder captain) or joins an existing clan and increments `memberCount` inside a Firestore transaction.
   - Only verified captains may update clan `name` and `crestConfig`.
   - `faculties/{facultyId}` `create` and `update` are restricted exclusively to `isAdmin()`.
4. **Canonical Friendships & Single-Username-Per-User Invariant**:
   - `usernames/{usernameLower}` requires `usernameLower == incoming.username.lower()`, regex validation, denies `update`/`delete` (`if false`), and requires `!exists(users_public/$(request.auth.uid))` plus atomic `getAfter(users_public/$(request.auth.uid)).data.usernameLower == usernameLower` so one account can never claim more than one username.
   - `friendships/{friendshipId}` requires canonical sorted `participants` and `friendshipId == minUid + '_' + maxUid`, plus verified existence of both `users_public` docs.
5. **Secret-Keyed Seeds & Externalized Game Content**:
   - All game PRNG seeds (Slagalica, Moj broj, Spojnice, Skočko, Asocijacije, battle board assignments) and `computeDeterministicRivalScore` derive seeds from `HMAC-SHA256(getGameHmacSecret(), input)`. Without `GAME_HMAC_SECRET`, puzzle states and rival scores cannot be reproduced.
   - `game_content/{setId}` denies all client reads/writes (`allow read, write: if false`). Sets live in Firestore and are loaded into an in-memory server cache (5-minute TTL). When `NODE_ENV=production` and Firestore has no active sets, the server refuses to fall back to `TEST_FIXTURES` and returns HTTP `503` (`Sadržaj igre trenutno nije dostupan`).
   - Asocijacije enforces a server-side limit of **3 incorrect guesses per column (`A`, `B`, `V`, `G`) and 3 for `FINAL`**, locking exhausted targets.
6. **Server-Authoritative 5v5 Battles & Playoff**:
   - Clients are completely barred from `create`, `update`, and `delete` on `clan_battles/{battleId}` and `clan_battles/{battleId}/boards/{boardNumber}`, as well as all writes on `playoff_tournaments/{tournamentId}`.
   - `POST /api/battle/create` generates `battleId` (`crypto.randomUUID()`), validates same-faculty verified clan membership, enforces a **48-hour cooldown** between the same pair of clans and a **daily limit of 3 battles vs starter rivals** (Belgrade calendar day), creates 5 unassigned boards in `lineup` status (2h lineup window), and writes battle + boards in one transaction.
   - Board claiming (`POST /api/battle/claim-board`, enforcing `MAX_BOARDS_PER_PLAYER = 1`), unclaiming (`POST /api/battle/unclaim-board`), board settlement (`POST /api/battle/submit-board`), and idempotent finalization (`POST /api/battle/finalize`) execute in Firestore transactions. Once all 10 slots (or 5 challenger slots vs starter bot) are claimed, the battle transitions to `active` for 30 minutes (`endsAt`).
   - Advancing Saturday Playoff rounds (`POST /api/playoff/advance`) requires `request.auth.token.admin == true`.

## 3. Dirty Dozen Payloads (Must Return PERMISSION_DENIED / HTTP 4xx)
1. **Unauthenticated / Cross-User Read of `users_private`**: User B reads `/users_private/userA` -> DENIED.
2. **Forged Initial `gameStats` or `achievements` on Profile Create**: User A creates `/users_public/userA` with `bestScore: 999`, `wins: 5`, `xp: 500`, or `achievements: ['Hacker']` -> DENIED.
3. **Mutating XP/Level/Clan on `users_public` Update**: User A updates own `xp`, `level`, `streakDays`, `gameStats`, or `clanId` -> DENIED (`affectedKeys().hasOnly(['avatarConfig', 'updatedAt'])`).
4. **Username Spoofing / Hijacking**: User A creates `/usernames/marko` with `username: 'Janko'` or updates existing `/usernames/marko` -> DENIED.
5. **Canonical Friendship Forgery**: User A creates `/friendships/random_id`, includes self twice, or targets non-existent `addresseeId` -> DENIED.
6. **Client `memberCount` or Clan Creation Tampering**: User updates `/clans/ftn_siit_y2` to change `memberCount`, `points`, or `wins`, or creates a rogue clan directly -> DENIED.
7. **Direct Client Creation of `clan_battles` or `boards`**: Authenticated student runs `setDoc` on `/clan_battles/fake` or `/clan_battles/b1/boards/1` -> DENIED (`allow create, update, delete: if false`).
8. **Bypassing 48h Pair Cooldown or 3/Day Rival Limit**: Calling `POST /api/battle/create` against the same clan within 48h or 4th starter-rival battle same Belgrade day -> HTTP `429`.
9. **Asocijacije Brute-Force Guessing**: Submitting a 4th guess on an already 3-missed column or `FINAL` -> HTTP `400` (`locked`).
10. **Client Reading `game_content`, `game_sessions`, or `game_seed_claims`**: Any client SDK read on `/game_content/*`, `/game_sessions/*`, or `/game_seed_claims/*` -> DENIED (`allow read, write: if false`).
11. **Non-Admin Faculty Creation or Playoff Advance**: Non-admin student creates `/faculties/fake` -> DENIED; calls `POST /api/playoff/advance` -> HTTP `403`.
12. **Seed Reproduction Without `GAME_HMAC_SECRET`**: Computing puzzles or rival score with wrong/empty secret produces mismatched boards/scores.
