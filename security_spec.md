# FaksWars Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict PII Isolation**: `users_private/{uid}` (containing `email`) is readable and writable ONLY by `request.auth.uid == uid`. Public profiles in `users_public/{uid}` never contain email or contact PII.
2. **Semester Lock Invariant**: Once a student sets `facultyId`, `departmentId`, `studyYear`, and `clanId` in `users_public/{uid}`, those four identity fields are immutable in Firestore updates so students cannot infiltrate rival clans or throw matches.
3. **1 Department + 1 Study Year = 1 Clan**: Every clan document uses deterministic ID `${departmentId}_y${studyYear}`, and `isValidClan()` enforces `id == departmentId + '_y' + string(studyYear)`.
4. **Captain-Only Crest & Name Control**: Only the clan's `captainId` may modify `name` or `crestConfig` on `clans/{clanId}`.
5. **Same-Faculty Battle Invariant & Terminal State Locking**: `clan_battles/{battleId}` allows updates only from battle participants or captains while `status != 'completed' && status != 'expired'`. Once `status == 'completed'`, the battle document is permanently locked.
6. **Participant-Only Friendships**: `friendships/{friendshipId}` documents can only be read, created, updated, or deleted by users listed in `participants` (`requesterId` or `addresseeId`).

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read of `users_private`**: Unauthenticated `get` on `/users_private/userA` -> DENIED.
2. **Cross-User PII Read**: User B `get` on `/users_private/userA` -> DENIED.
3. **Ghost Field Shadow Create on `users_public`**: User A creates `/users_public/userA` with extra `isAdmin: true` -> DENIED (`hasOnly` check).
4. **UID Spoofing on `users_public`**: User A creates `/users_public/userB` with `uid: 'userB'` -> DENIED.
5. **Bypassing Semester Lock**: User A updates `/users_public/userA` attempting to change `facultyId`, `departmentId`, `studyYear`, or `clanId` -> DENIED.
6. **Self-Assigning Arbitrary Points on `clans`**: Member updates `/clans/ftn_siit_y2` directly to change `points` from `100` to `9999` without a valid battle transition -> DENIED unless captain/participant battle settlement or blocked by immutable fields.
7. **Non-Captain Editing Clan Crest**: Regular clan member updates `crestConfig` or `name` on `/clans/ftn_siit_y2` -> DENIED.
8. **Invalid Clan ID Poisoning**: Creating `/clans/malicious_id` where `id != departmentId + '_y' + string(studyYear)` -> DENIED.
9. **Spoofing Friend Request**: User C creates `/friendships/userA_userB` where `requesterId != 'userC'` -> DENIED.
10. **Reading Someone Else's Friendships**: User C lists `/friendships` without `request.auth.uid in resource.data.participants` -> DENIED.
11. **Mutating Completed Battle**: Captain tries to alter `winnerClanId` or `challengerScore` on `/clan_battles/b1` when `resource.data.status == 'completed'` -> DENIED.
12. **Unverified Email Write**: Authenticated user with `email_verified == false` attempts to write to `users_public` -> DENIED.
