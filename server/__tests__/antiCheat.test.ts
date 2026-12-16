import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  BattleBoardDoc,
  ClanBattleDoc,
  ClanDoc,
  UserProfilePublic,
} from '../../shared/types.ts';
import {
  BATTLE_ACTIVE_DURATION_MS,
  BATTLE_END_GRACE_MS,
  BATTLE_LINEUP_DURATION_MS,
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_CREST_CONFIG,
  DEFAULT_GAME_STATS,
  MAX_BOARDS_PER_PLAYER,
} from '../../shared/noviSadData.ts';
import { createApiApp, type AuthVerifier } from '../app.ts';
import { createFirestoreContentProvider } from '../contentCache.ts';
import { HttpError } from '../httpError.ts';
import { ASOCIJACIJE_SETS, SPOJNICE_SETS } from '../serbianData.ts';
import { InMemoryServerStore } from './inMemoryStore.ts';

describe('Anti-cheat HTTP API enforcement', () => {
  let store: InMemoryServerStore;
  let fakeNow = 1_700_000_000_000;
  let server: http.Server;
  let baseUrl = '';

  const authVerifier: AuthVerifier = {
    async verifyIdToken(token: string) {
      if (token === 'token_p1') return { uid: 'player1', email: 'p1@uns.ac.rs', admin: false };
      if (token === 'token_p2') return { uid: 'player2', email: 'p2@uns.ac.rs', admin: false };
      if (token === 'token_admin') return { uid: 'admin1', email: 'admin@uns.ac.rs', admin: true };
      const multiMatch = token.match(/^token_([cd][1-5])$/);
      if (multiMatch) {
        const uid = multiMatch[1];
        return { uid, email: `${uid}@uns.ac.rs`, admin: false };
      }
      throw new Error('Invalid token');
    },
  };

  async function api(path: string, opts: { token?: string; body?: unknown } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : '{}',
    });
    const data = (await res.json()) as Record<string, unknown>;
    return { status: res.status, data };
  }

  function makeUser(uid: string, clanId: string): UserProfilePublic {
    return {
      uid,
      username: uid,
      usernameLower: uid,
      facultyId: 'ftn',
      departmentId: clanId.replace(/_y\d$/, ''),
      studyYear: 2,
      clanId,
      semesterLockedUntil: '2027-01-01T00:00:00Z',
      level: 1,
      xp: 0,
      streakDays: 1,
      lastActiveDate: '2026-12-13',
      avatarConfig: DEFAULT_AVATAR_CONFIG,
      gameStats: structuredClone(DEFAULT_GAME_STATS),
      achievements: [],
    };
  }

  beforeAll(async () => {
    store = new InMemoryServerStore();
    const app = createApiApp({
      auth: authVerifier,
      store,
      now: () => fakeNow,
      gameRateLimitMax: 20,
      gameRateLimitWindowMs: 60_000,
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  });

  beforeEach(() => {
    fakeNow += 120_000; // reset sliding rate-limit window cleanly per test
    store.resetAll();

    store.users.set('player1', makeUser('player1', 'ftn_siit_y2'));
    store.users.set('player2', makeUser('player2', 'ftn_ra_y2'));
    store.clans.set('ftn_siit_y2', {
      id: 'ftn_siit_y2',
      facultyId: 'ftn',
      departmentId: 'ftn_siit',
      departmentName: 'SIIT',
      studyYear: 2,
      name: 'SIIT Legija',
      crestConfig: DEFAULT_CREST_CONFIG,
      points: 100,
      wins: 0,
      losses: 0,
      memberCount: 5,
      captainId: 'player1',
      isStarterRival: false,
    });
    store.clanMembers.set(
      'ftn_siit_y2',
      new Map([['player1', { uid: 'player1', username: 'player1', role: 'captain' }]]),
    );
    store.clans.set('ftn_ra_y2', {
      id: 'ftn_ra_y2',
      facultyId: 'ftn',
      departmentId: 'ftn_ra',
      departmentName: 'RA',
      studyYear: 2,
      name: 'RA Tim',
      crestConfig: DEFAULT_CREST_CONFIG,
      points: 100,
      wins: 0,
      losses: 0,
      memberCount: 5,
      captainId: 'player2',
      isStarterRival: false,
    });
    store.clanMembers.set(
      'ftn_ra_y2',
      new Map([['player2', { uid: 'player2', username: 'player2', role: 'captain' }]]),
    );
    store.faculties.set('ftn', {
      id: 'ftn',
      name: 'FTN',
      shortName: 'FTN',
      latitude: 45,
      longitude: 19,
      address: 'Trg Dositeja Obradovića 6',
      topClanId: '',
      topClanName: '',
      currentCrownUntil: '',
      totalPoints: 0,
    });
  });

  it('requires authentication for all game endpoints', async () => {
    const res = await api('/api/game/slagalica/start', { body: {} });
    expect(res.status).toBe(401);
  });

  it('Skočko: issues opaque sessionId, hides secret, ignores client attemptNumber, and stops at 6 guesses', async () => {
    const start = await api('/api/game/skocko/start', { token: 'token_p1' });
    expect(start.status).toBe(200);
    expect(start.data.sessionToken).toBeUndefined();
    expect(start.data.secret).toBeUndefined();
    expect(start.data.solution).toBeUndefined();
    const sessionId = String(start.data.sessionId);
    expect(sessionId.startsWith('sk_')).toBe(true);

    const stored = store.sessions.get(sessionId)!;
    const secret = stored.secret!;
    const wrongSymbol = secret[0] === 'skocko' ? 'tref' : 'skocko';
    const badGuess = [wrongSymbol, wrongSymbol, wrongSymbol, wrongSymbol];

    // Send 6 wrong guesses (even if client lies about attemptNumber: 1)
    for (let i = 1; i <= 5; i++) {
      const g = await api('/api/game/skocko/guess', {
        token: 'token_p1',
        body: { sessionId, attemptNumber: 1, guess: badGuess },
      });
      expect(g.status).toBe(200);
      expect(g.data.attemptNumber).toBe(i);
      expect(g.data.finished).toBe(false);
      expect(g.data.solution).toBeUndefined();
    }

    const sixth = await api('/api/game/skocko/guess', {
      token: 'token_p1',
      body: { sessionId, attemptNumber: 1, guess: badGuess },
    });
    expect(sixth.status).toBe(200);
    expect(sixth.data.attemptNumber).toBe(6);
    expect(sixth.data.finished).toBe(true);
    expect(sixth.data.points).toBe(0);
    expect(sixth.data.solution).toEqual(secret);

    // 7th guess after finish is rejected
    const seventh = await api('/api/game/skocko/guess', {
      token: 'token_p1',
      body: { sessionId, guess: secret },
    });
    expect(seventh.status).toBe(409);
  });

  it('Asocijacije: /finish ignores spoofed client payload and enforces max 3 wrong guesses per target', async () => {
    const start = await api('/api/game/asocijacije/start', { token: 'token_p1' });
    expect(start.status).toBe(200);
    expect(start.data.maxWrongAttempts).toBe(3);
    const sessionId = String(start.data.sessionId);
    expect(start.data.fullSolution).toBeUndefined();

    // Cheat attempt: send spoofed solvedColumns and finalSolved directly to /finish
    const spoofedFinish = await api('/api/game/asocijacije/finish', {
      token: 'token_p1',
      body: {
        sessionId,
        solvedColumns: { A: true, B: true, V: true, G: true },
        openedCounts: { A: 0, B: 0, V: 0, G: 0 },
        finalSolved: true,
      },
    });
    expect(spoofedFinish.status).toBe(200);
    expect(spoofedFinish.data.points).toBe(0);

    // Legitimate play + 3-wrong-guess limit per column and FINAL
    const start2 = await api('/api/game/asocijacije/start', { token: 'token_p1' });
    const s2 = String(start2.data.sessionId);
    const setId = store.sessions.get(s2)!.setId!;
    const set = ASOCIJACIJE_SETS.find((s) => s.id === setId)!;

    // Miss column B 3 times -> locks only column B
    for (let i = 1; i <= 3; i++) {
      const badB = await api('/api/game/asocijacije/guess', {
        token: 'token_p1',
        body: { sessionId: s2, target: 'B', guess: `potpuno_pogresno_${i}` },
      });
      expect(badB.status).toBe(200);
      expect(badB.data.correct).toBe(false);
      expect(badB.data.remainingAttempts).toBe(3 - i);
      expect(badB.data.locked).toBe(i === 3);
    }

    // 4th attempt on locked column B is rejected even with the real answer!
    const fourthB = await api('/api/game/asocijacije/guess', {
      token: 'token_p1',
      body: { sessionId: s2, target: 'B', guess: set.columns.B.answers[0] },
    });
    expect(fourthB.status).toBe(400);

    // Miss FINAL 3 times -> locks FINAL
    for (let i = 1; i <= 3; i++) {
      const badFinal = await api('/api/game/asocijacije/guess', {
        token: 'token_p1',
        body: { sessionId: s2, target: 'FINAL', guess: `pogresno_final_${i}` },
      });
      expect(badFinal.status).toBe(200);
      expect(badFinal.data.remainingAttempts).toBe(3 - i);
      expect(badFinal.data.locked).toBe(i === 3);
    }
    const fourthFinal = await api('/api/game/asocijacije/guess', {
      token: 'token_p1',
      body: { sessionId: s2, target: 'FINAL', guess: set.finalAnswers[0] },
    });
    expect(fourthFinal.status).toBe(400);

    // Column A is still open and solvable
    const clueRes = await api('/api/game/asocijacije/clue', {
      token: 'token_p1',
      body: { sessionId: s2, col: 'A', rowIdx: 0 },
    });
    expect(clueRes.status).toBe(200);
    expect(clueRes.data.clue).toBe(set.columns.A.clues[0]);

    const guessRes = await api('/api/game/asocijacije/guess', {
      token: 'token_p1',
      body: { sessionId: s2, target: 'A', guess: set.columns.A.answers[0] },
    });
    expect(guessRes.status).toBe(200);
    expect(guessRes.data.correct).toBe(true);
    expect(guessRes.data.remainingAttempts).toBe(3);

    const realFinish = await api('/api/game/asocijacije/finish', {
      token: 'token_p1',
      body: { sessionId: s2 },
    });
    expect(realFinish.status).toBe(200);
    // Column A with 1 opened clue = 5 + (4 - 1) = 8 points
    expect(realFinish.data.points).toBe(8);
  });

  it('Spojnice: /step never leaks expectedRight, rejects duplicate left, and /finish ignores client attempts', async () => {
    const start = await api('/api/game/spojnice/start', { token: 'token_p1' });
    expect(start.status).toBe(200);
    const sessionId = String(start.data.sessionId);
    const setId = store.sessions.get(sessionId)!.setId!;
    const set = SPOJNICE_SETS.find((s) => s.id === setId)!;

    const step1 = await api('/api/game/spojnice/step', {
      token: 'token_p1',
      body: { sessionId, leftText: set.pairs[0].left, rightText: set.pairs[1].right },
    });
    expect(step1.status).toBe(200);
    expect(step1.data.correct).toBe(false);
    expect(step1.data.expectedRight).toBeUndefined();

    // Duplicate left item attempt must fail
    const dupLeft = await api('/api/game/spojnice/step', {
      token: 'token_p1',
      body: { sessionId, leftText: set.pairs[0].left, rightText: set.pairs[0].right },
    });
    expect(dupLeft.status).toBe(400);

    // Spoofing full correct attempts array at /finish yields 0 points
    const fin = await api('/api/game/spojnice/finish', {
      token: 'token_p1',
      body: {
        sessionId,
        attempts: set.pairs.map((p) => ({ leftText: p.left, rightText: p.right })),
      },
    });
    expect(fin.status).toBe(200);
    expect(fin.data.points).toBe(0);
  });

  it('rejects double-submit and late submission after durationMs + 5000ms grace', async () => {
    const start = await api('/api/game/moj-broj/start', { token: 'token_p1' });
    const sessionId = String(start.data.sessionId);
    const first = await api('/api/game/moj-broj/submit', {
      token: 'token_p1',
      body: { sessionId, expression: '100' },
    });
    expect(first.status).toBe(200);

    const second = await api('/api/game/moj-broj/submit', {
      token: 'token_p1',
      body: { sessionId, expression: '100' },
    });
    expect(second.status).toBe(409);

    // Expired round (> 60s + 5s grace)
    const startLate = await api('/api/game/slagalica/start', { token: 'token_p1' });
    const lateId = String(startLate.data.sessionId);
    fakeNow += 66_000;
    const lateSubmit = await api('/api/game/slagalica/submit', {
      token: 'token_p1',
      body: { sessionId: lateId, word: 'student' },
    });
    expect(lateSubmit.status).toBe(400);
  });

  it('server /api/clan/join creates clan & increments memberCount server-side only', async () => {
    store.clans.delete('ftn_siit_y2');
    store.clanMembers.delete('ftn_siit_y2');

    const firstJoin = await api('/api/clan/join', {
      token: 'token_p1',
      body: { customClanName: 'SIIT Gardisti' },
    });
    expect(firstJoin.status).toBe(200);
    expect((firstJoin.data.clan as ClanDoc).memberCount).toBe(1);
    expect(firstJoin.data.role).toBe('captain');

    // Second student in same department & study year joins -> memberCount becomes 2
    store.users.set('player2', makeUser('player2', 'ftn_siit_y2'));
    store.users.get('player2')!.departmentId = 'ftn_siit';

    const secondJoin = await api('/api/clan/join', { token: 'token_p2' });
    expect(secondJoin.status).toBe(200);
    expect((secondJoin.data.clan as ClanDoc).memberCount).toBe(2);
    expect(secondJoin.data.role).toBe('member');

    // Duplicate join is idempotent
    const dupJoin = await api('/api/clan/join', { token: 'token_p2' });
    expect(dupJoin.status).toBe(200);
    expect((dupJoin.data.clan as ClanDoc).memberCount).toBe(2);
  });

  it('server /api/battle/create starts in lineup without players and enforces faculty match, 48h cooldown, and 3/day rival limit', async () => {
    // Cross-faculty clan must be rejected
    store.clans.set('pmf_info_y2', {
      id: 'pmf_info_y2',
      facultyId: 'pmf',
      departmentId: 'pmf_info',
      departmentName: 'Informatika',
      studyYear: 2,
      name: 'PMF Kodovi',
      crestConfig: DEFAULT_CREST_CONFIG,
      points: 100,
      wins: 0,
      losses: 0,
      memberCount: 5,
      captainId: 'bot_pmf',
      isStarterRival: true,
    });
    const crossFaculty = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'pmf_info_y2' },
    });
    expect(crossFaculty.status).toBe(400);

    // Real PvP challenge creates UUID lineup battle & 5 unassigned game boards
    const createdPvp = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_ra_y2' },
    });
    expect(createdPvp.status).toBe(200);
    const pvpBattle = createdPvp.data.battle as ClanBattleDoc;
    const pvpBoards = createdPvp.data.boards as BattleBoardDoc[];
    expect(pvpBattle.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(pvpBattle.status).toBe('lineup');
    expect(pvpBattle.challengerLineup).toHaveLength(0);
    expect(pvpBattle.defenderLineup).toHaveLength(0);
    expect(pvpBoards).toHaveLength(5);
    expect(new Set(pvpBoards.map((b) => b.gameType)).size).toBe(5);
    expect(pvpBoards.every((b) => b.challengerUserId === '' && b.defenderUserId === '')).toBe(true);

    // Same clan pair within 48h -> 429 cooldown
    fakeNow += 24 * 3600 * 1000;
    const withinCooldown = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_ra_y2' },
    });
    expect(withinCooldown.status).toBe(429);

    // Even reverse direction (defender challenging challenger) within 48h -> 429
    const reverseWithinCooldown = await api('/api/battle/create', {
      token: 'token_p2',
      body: { defenderClanId: 'ftn_siit_y2' },
    });
    expect(reverseWithinCooldown.status).toBe(429);

    // After 48h passes -> new battle succeeds
    fakeNow += 25 * 3600 * 1000;
    const afterCooldown = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_ra_y2' },
    });
    expect(afterCooldown.status).toBe(200);

    // Starter rival daily limit: max 3 per Belgrade day (pre-fills bot defender side, challenger starts empty)
    store.clans.set('ftn_rival_bot', {
      id: 'ftn_rival_bot',
      facultyId: 'ftn',
      departmentId: 'ftn_e2',
      departmentName: 'E2',
      studyYear: 1,
      name: 'FTN Asistenti Bot',
      crestConfig: DEFAULT_CREST_CONFIG,
      points: 200,
      wins: 0,
      losses: 0,
      memberCount: 5,
      captainId: 'bot_ftn',
      isStarterRival: true,
    });

    for (let i = 1; i <= 3; i++) {
      const r = await api('/api/battle/create', {
        token: 'token_p1',
        body: { defenderClanId: 'ftn_rival_bot' },
      });
      expect(r.status).toBe(200);
      expect((r.data.battle as ClanBattleDoc).status).toBe('lineup');
      const rBoards = r.data.boards as BattleBoardDoc[];
      expect(rBoards.every((b) => b.status === 'defender_done' && b.challengerUserId === '')).toBe(
        true,
      );
    }

    const fourthRivalSameDay = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_rival_bot' },
    });
    expect(fourthRivalSameDay.status).toBe(429);

    // Next Belgrade calendar day allows rival battles again
    fakeNow += 24 * 3600 * 1000;
    const nextDayRival = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_rival_bot' },
    });
    expect(nextDayRival.status).toBe(200);
  });

  it('derives battle seedKey server-side, blocks unauthorized players, and settles battle atomically', async () => {
    const battleId = 'b_test_1';
    store.battles.set(battleId, {
      id: battleId,
      facultyId: 'ftn',
      challengerClanId: 'ftn_siit_y2',
      defenderClanId: 'ftn_ra_y2',
      challengerClanName: 'SIIT Legija',
      defenderClanName: 'RA Tim',
      challengerSubtitle: 'SIIT',
      defenderSubtitle: 'RA',
      challengerYear: 2,
      defenderYear: 2,
      challengerCaptainId: 'player1',
      defenderCaptainId: 'player2',
      participantUids: ['player1', 'player2'],
      challengerLineup: [{ boardNumber: 1, uid: 'player1', username: 'player1' }],
      defenderLineup: [{ boardNumber: 1, uid: 'player2', username: 'player2' }],
      status: 'active',
      challengerScore: 2,
      defenderScore: 0,
      winnerClanId: '',
      pointsAwarded: 0,
      isPlayoff: false,
      isRivalSimulation: false,
      lineupExpiresAt: new Date(fakeNow).toISOString(),
      startedAt: new Date(fakeNow).toISOString(),
      endsAt: new Date(fakeNow + BATTLE_ACTIVE_DURATION_MS).toISOString(),
      expiresAt: new Date(fakeNow + BATTLE_ACTIVE_DURATION_MS).toISOString(),
    });
    const bMap = new Map<number, BattleBoardDoc>();
    bMap.set(1, {
      boardNumber: 1,
      gameType: 'slagalica',
      gameSeed: { seedKey: `${battleId}_b1` },
      challengerUserId: 'player1',
      challengerUsername: 'player1',
      defenderUserId: 'player2',
      defenderUsername: 'player2',
      challengerPoints: 0,
      challengerTimeMs: 0,
      defenderPoints: 2,
      defenderTimeMs: 40000,
      winnerSide: 'pending',
      status: 'defender_done',
    });
    bMap.set(2, {
      boardNumber: 2,
      gameType: 'moj_broj',
      gameSeed: { seedKey: `${battleId}_b2` },
      challengerUserId: 'player1',
      challengerUsername: 'player1',
      defenderUserId: 'player2',
      defenderUsername: 'player2',
      challengerPoints: 30,
      challengerTimeMs: 10000,
      defenderPoints: 0,
      defenderTimeMs: 20000,
      winnerSide: 'challenger',
      status: 'resolved',
    });
    bMap.set(3, {
      boardNumber: 3,
      gameType: 'spojnice',
      gameSeed: { seedKey: `${battleId}_b3` },
      challengerUserId: 'player1',
      challengerUsername: 'player1',
      defenderUserId: 'player2',
      defenderUsername: 'player2',
      challengerPoints: 32,
      challengerTimeMs: 10000,
      defenderPoints: 0,
      defenderTimeMs: 20000,
      winnerSide: 'challenger',
      status: 'resolved',
    });
    store.boards.set(battleId, bMap);

    // Wrong game type for board 1 rejected
    const wrongType = await api('/api/game/moj-broj/start', {
      token: 'token_p1',
      body: { battleId, boardNumber: 1 },
    });
    expect(wrongType.status).toBe(400);

    // Player 2 cannot play on board 1 again since defender_done
    const alreadyPlayed = await api('/api/game/slagalica/start', {
      token: 'token_p2',
      body: { battleId, boardNumber: 1 },
    });
    expect(alreadyPlayed.status).toBe(403);

    // Player 1 starts board 1 even if attempting to pass custom seedKey
    const p1Start = await api('/api/game/slagalica/start', {
      token: 'token_p1',
      body: { battleId, boardNumber: 1, seedKey: 'custom_cheat_seed' },
    });
    expect(p1Start.status).toBe(200);
    const sid = String(p1Start.data.sessionId);
    const session = store.sessions.get(sid)!;
    expect(session.seedKey).toBe(`${battleId}_b1`);

    const sub = await api('/api/game/slagalica/submit', {
      token: 'token_p1',
      body: { sessionId: sid, word: session.bestWord },
    });
    expect(sub.status).toBe(200);

    // Client tries to spoof points: 999 -> server ignores and settles from session!
    const settle = await api('/api/battle/submit-board', {
      token: 'token_p1',
      body: { battleId, boardNumber: 1, sessionId: sid, points: 999 },
    });
    expect(settle.status).toBe(200);
    expect((settle.data.battle as ClanBattleDoc).status).toBe('completed');
    expect((settle.data.battle as ClanBattleDoc).winnerClanId).toBe('ftn_siit_y2');
    expect(store.clans.get('ftn_siit_y2')!.points).toBe(220); // 100 + 120 (year 2 vs year 2)
    expect(store.clans.get('ftn_siit_y2')!.wins).toBe(1);
    expect(store.clans.get('ftn_ra_y2')!.points).toBe(85);
    expect(store.clans.get('ftn_ra_y2')!.losses).toBe(1);
    expect(store.faculties.get('ftn')!.totalPoints).toBe(105); // +120 - 15 net

    // Re-submitting the same session is rejected
    const replay = await api('/api/battle/submit-board', {
      token: 'token_p1',
      body: { battleId, boardNumber: 1, sessionId: sid },
    });
    expect(replay.status).toBe(409);
  });

  describe('Lineup claim/unclaim, 30m window, finalize & unplayed boards', () => {
    function seedTenMembers() {
      for (let i = 1; i <= 5; i++) {
        const cid = `c${i}`;
        store.users.set(cid, makeUser(cid, 'ftn_siit_y2'));
        store.clanMembers.get('ftn_siit_y2')!.set(cid, {
          uid: cid,
          username: cid,
          role: i === 1 ? 'captain' : 'member',
        });

        const did = `d${i}`;
        store.users.set(did, makeUser(did, 'ftn_ra_y2'));
        store.clanMembers.get('ftn_ra_y2')!.set(did, {
          uid: did,
          username: did,
          role: i === 1 ? 'captain' : 'member',
        });
      }
    }

    it('blocks claiming enemy clan board or more than MAX_BOARDS_PER_PLAYER, and supports unclaim during lineup', async () => {
      expect(MAX_BOARDS_PER_PLAYER).toBe(1);
      seedTenMembers();

      // Third clan on FTN cannot claim boards of ftn_siit_y2 vs ftn_ra_y2
      store.clans.set('ftn_e2_y2', {
        id: 'ftn_e2_y2',
        facultyId: 'ftn',
        departmentId: 'ftn_e2',
        departmentName: 'E2',
        studyYear: 2,
        name: 'E2 Tim',
        crestConfig: DEFAULT_CREST_CONFIG,
        points: 100,
        wins: 0,
        losses: 0,
        memberCount: 5,
        captainId: 'player1',
        isStarterRival: false,
      });
      store.users.set('outsider', makeUser('outsider', 'ftn_e2_y2'));
      store.clanMembers.set(
        'ftn_e2_y2',
        new Map([['outsider', { uid: 'outsider', username: 'outsider', role: 'captain' }]]),
      );

      // Starter rival battle for ftn_siit_y2
      store.clans.set('ftn_rival_bot', {
        id: 'ftn_rival_bot',
        facultyId: 'ftn',
        departmentId: 'ftn_e2',
        departmentName: 'E2',
        studyYear: 1,
        name: 'FTN Bot',
        crestConfig: DEFAULT_CREST_CONFIG,
        points: 100,
        wins: 0,
        losses: 0,
        memberCount: 5,
        captainId: 'bot',
        isStarterRival: true,
      });

      const createdBot = await api('/api/battle/create', {
        token: 'token_p1',
        body: { defenderClanId: 'ftn_rival_bot' },
      });
      const botBattleId = (createdBot.data.battle as ClanBattleDoc).id;

      // Enemy clan player (player2 belongs to ftn_ra_y2) cannot claim board in SIIT vs Bot
      const enemyClaim = await api('/api/battle/claim-board', {
        token: 'token_p2',
        body: { battleId: botBattleId, boardNumber: 1 },
      });
      expect(enemyClaim.status).toBe(403);

      // PvP battle SIIT vs RA
      const created = await api('/api/battle/create', {
        token: 'token_c1',
        body: { defenderClanId: 'ftn_ra_y2' },
      });
      const battleId = (created.data.battle as ClanBattleDoc).id;

      // c1 claims board 1
      const c1Claim1 = await api('/api/battle/claim-board', {
        token: 'token_c1',
        body: { battleId, boardNumber: 1 },
      });
      expect(c1Claim1.status).toBe(200);

      // c1 cannot claim board 2 while holding board 1 (MAX_BOARDS_PER_PLAYER = 1)
      const c1Claim2 = await api('/api/battle/claim-board', {
        token: 'token_c1',
        body: { battleId, boardNumber: 2 },
      });
      expect(c1Claim2.status).toBe(409);

      // c2 cannot unclaim c1's board 1
      const c2Unclaim1 = await api('/api/battle/unclaim-board', {
        token: 'token_c2',
        body: { battleId, boardNumber: 1 },
      });
      expect(c2Unclaim1.status).toBe(403);

      // c1 unclaims board 1, then successfully claims board 2
      const c1Unclaim1 = await api('/api/battle/unclaim-board', {
        token: 'token_c1',
        body: { battleId, boardNumber: 1 },
      });
      expect(c1Unclaim1.status).toBe(200);

      const c1Reclaim2 = await api('/api/battle/claim-board', {
        token: 'token_c1',
        body: { battleId, boardNumber: 2 },
      });
      expect(c1Reclaim2.status).toBe(200);
    });

    it('transitions to active with 30m window ONLY when all 10 slots are filled (and after 5 challenger slots vs starter bot)', async () => {
      seedTenMembers();

      const created = await api('/api/battle/create', {
        token: 'token_c1',
        body: { defenderClanId: 'ftn_ra_y2' },
      });
      const battleId = (created.data.battle as ClanBattleDoc).id;

      // Claim 9 of 10 slots
      for (let i = 1; i <= 5; i++) {
        const res = await api('/api/battle/claim-board', {
          token: `token_c${i}`,
          body: { battleId, boardNumber: i },
        });
        expect(res.status).toBe(200);
        expect((res.data.battle as ClanBattleDoc).status).toBe('lineup');
      }
      for (let i = 1; i <= 4; i++) {
        const res = await api('/api/battle/claim-board', {
          token: `token_d${i}`,
          body: { battleId, boardNumber: i },
        });
        expect(res.status).toBe(200);
        expect((res.data.battle as ClanBattleDoc).status).toBe('lineup');
      }

      // Cannot start game while still in lineup
      const prematureStart = await api('/api/game/slagalica/start', {
        token: 'token_c1',
        body: { battleId, boardNumber: 1 },
      });
      expect(prematureStart.status).toBe(400);

      // 10th slot fills the battle -> immediately active with 30m endsAt!
      const tenth = await api('/api/battle/claim-board', {
        token: 'token_d5',
        body: { battleId, boardNumber: 5 },
      });
      expect(tenth.status).toBe(200);
      const activeBattle = tenth.data.battle as ClanBattleDoc;
      expect(activeBattle.status).toBe('active');
      expect(new Date(activeBattle.startedAt!).getTime()).toBe(fakeNow);
      expect(new Date(activeBattle.endsAt!).getTime()).toBe(fakeNow + BATTLE_ACTIVE_DURATION_MS);

      // Starter rival bot: pre-filled 5 defender slots, starts on 5th challenger claim
      store.clans.set('ftn_rival_bot', {
        id: 'ftn_rival_bot',
        facultyId: 'ftn',
        departmentId: 'ftn_e2',
        departmentName: 'E2',
        studyYear: 1,
        name: 'FTN Bot',
        crestConfig: DEFAULT_CREST_CONFIG,
        points: 100,
        wins: 0,
        losses: 0,
        memberCount: 5,
        captainId: 'bot',
        isStarterRival: true,
      });
      const botCreated = await api('/api/battle/create', {
        token: 'token_c1',
        body: { defenderClanId: 'ftn_rival_bot' },
      });
      const botBattleId = (botCreated.data.battle as ClanBattleDoc).id;

      for (let i = 1; i <= 4; i++) {
        const r = await api('/api/battle/claim-board', {
          token: `token_c${i}`,
          body: { battleId: botBattleId, boardNumber: i },
        });
        expect((r.data.battle as ClanBattleDoc).status).toBe('lineup');
      }
      const fifth = await api('/api/battle/claim-board', {
        token: 'token_c5',
        body: { battleId: botBattleId, boardNumber: 5 },
      });
      expect((fifth.data.battle as ClanBattleDoc).status).toBe('active');
    });

    it('rejects starting or submitting after 30 minutes and idempotently finalizes only after expiry', async () => {
      seedTenMembers();

      const created = await api('/api/battle/create', {
        token: 'token_c1',
        body: { defenderClanId: 'ftn_ra_y2' },
      });
      const createdBattle = created.data.battle as ClanBattleDoc;
      const createdBoards = created.data.boards as BattleBoardDoc[];
      const battleId = createdBattle.id;
      for (let i = 1; i <= 5; i++) {
        await api('/api/battle/claim-board', {
          token: `token_c${i}`,
          body: { battleId, boardNumber: i },
        });
        await api('/api/battle/claim-board', {
          token: `token_d${i}`,
          body: { battleId, boardNumber: i },
        });
      }

      const slagalicaBoard = createdBoards.find((b) => b.gameType === 'slagalica')!;
      const mojBrojBoard = createdBoards.find((b) => b.gameType === 'moj_broj')!;
      const spojniceBoard = createdBoards.find((b) => b.gameType === 'spojnice')!;

      // Finalize before 30m expires does nothing
      const earlyFinalize = await api('/api/battle/finalize', {
        token: 'token_c1',
        body: { battleId },
      });
      expect(earlyFinalize.status).toBe(200);
      expect(earlyFinalize.data.finalized).toBe(false);
      expect(store.clans.get('ftn_siit_y2')!.points).toBe(100);
      expect(store.clans.get('ftn_ra_y2')!.points).toBe(100);

      // Slagalica owner plays their board cleanly BEFORE expiry; unplayed sides stay 0
      const slagalicaToken = `token_c${slagalicaBoard.boardNumber}`;
      const startB1 = await api('/api/game/slagalica/start', {
        token: slagalicaToken,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber },
      });
      expect(startB1.status).toBe(200);
      const s1 = String(startB1.data.sessionId);
      const bestWord = store.sessions.get(s1)!.bestWord!;
      await api('/api/game/slagalica/submit', {
        token: slagalicaToken,
        body: { sessionId: s1, word: bestWord },
      });
      const settleB1 = await api('/api/battle/submit-board', {
        token: slagalicaToken,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber, sessionId: s1 },
      });
      expect(settleB1.status).toBe(200);

      // Moj broj owner starts their board 25 seconds before 30m deadline -> durationSec capped to 25
      const mojBrojToken = `token_c${mojBrojBoard.boardNumber}`;
      fakeNow += BATTLE_ACTIVE_DURATION_MS - 25_000;
      const startB2 = await api('/api/game/moj-broj/start', {
        token: mojBrojToken,
        body: { battleId, boardNumber: mojBrojBoard.boardNumber },
      });
      expect(startB2.status).toBe(200);
      expect(startB2.data.durationSec).toBe(25);
      const s2 = String(startB2.data.sessionId);

      // Advance 31 seconds -> endsAt + 6s (past endsAt + 5s grace)
      fakeNow += 31_000;

      // Submitting in-progress session after endsAt + 5s grace is rejected
      const lateSubmit = await api('/api/game/moj-broj/submit', {
        token: mojBrojToken,
        body: { sessionId: s2, expression: '100' },
      });
      expect(lateSubmit.status).toBe(400);

      // Starting another board after 30m is rejected (and auto-finalizes battle!)
      const lateStart = await api('/api/game/spojnice/start', {
        token: `token_c${spojniceBoard.boardNumber}`,
        body: { battleId, boardNumber: spojniceBoard.boardNumber },
      });
      expect(lateStart.status).toBe(400);

      // Calling finalize after auto-finalization is idempotent and does NOT double-award points!
      const secondFinalize = await api('/api/battle/finalize', {
        token: 'token_c1',
        body: { battleId },
      });
      expect(secondFinalize.status).toBe(200);
      expect(secondFinalize.data.finalized).toBe(false);

      // Verify Slagalica board won by challenger (defender unplayed = 0 pts), other 4 unplayed on both sides = draw
      const finalBattle = secondFinalize.data.battle as ClanBattleDoc;
      const finalBoards = secondFinalize.data.boards as BattleBoardDoc[];
      expect(finalBattle.status).toBe('completed');
      expect(finalBattle.challengerScore).toBe(1);
      expect(finalBattle.defenderScore).toBe(0);
      for (const b of finalBoards) {
        if (b.boardNumber === slagalicaBoard.boardNumber) {
          expect(b.winnerSide).toBe('challenger');
          expect(b.defenderPoints).toBe(0);
        } else {
          expect(b.winnerSide).toBe('draw');
          expect(b.challengerPoints).toBe(0);
          expect(b.defenderPoints).toBe(0);
        }
      }

      // Points awarded exactly once: SIIT 100 + 120 = 220, RA 100 - 15 = 85
      expect(store.clans.get('ftn_siit_y2')!.points).toBe(220);
      expect(store.clans.get('ftn_siit_y2')!.wins).toBe(1);
      expect(store.clans.get('ftn_ra_y2')!.points).toBe(85);
      expect(store.clans.get('ftn_ra_y2')!.losses).toBe(1);
    });

    it('marks completely unplayed expired battle as expired with 0 points awarded', async () => {
      seedTenMembers();

      const created = await api('/api/battle/create', {
        token: 'token_c1',
        body: { defenderClanId: 'ftn_ra_y2' },
      });
      const battleId = (created.data.battle as ClanBattleDoc).id;
      for (let i = 1; i <= 5; i++) {
        await api('/api/battle/claim-board', {
          token: `token_c${i}`,
          body: { battleId, boardNumber: i },
        });
        await api('/api/battle/claim-board', {
          token: `token_d${i}`,
          body: { battleId, boardNumber: i },
        });
      }

      fakeNow += BATTLE_ACTIVE_DURATION_MS + BATTLE_END_GRACE_MS;
      const fin = await api('/api/battle/finalize', {
        token: 'token_c1',
        body: { battleId },
      });
      expect(fin.status).toBe(200);
      expect(fin.data.finalized).toBe(true);
      const b = fin.data.battle as ClanBattleDoc;
      expect(b.status).toBe('expired');
      expect(b.winnerClanId).toBe('');
      expect(b.pointsAwarded).toBe(0);
      expect(store.clans.get('ftn_siit_y2')!.points).toBe(100);
      expect(store.clans.get('ftn_ra_y2')!.points).toBe(100);
    });

    it('cancels lineup battle after 2 hours with 0 points awarded', async () => {
      const created = await api('/api/battle/create', {
        token: 'token_p1',
        body: { defenderClanId: 'ftn_ra_y2' },
      });
      const battleId = (created.data.battle as ClanBattleDoc).id;

      // Before 2h -> finalize does nothing
      const before2h = await api('/api/battle/finalize', {
        token: 'token_p1',
        body: { battleId },
      });
      expect(before2h.data.finalized).toBe(false);

      // Advance past 2 hours
      fakeNow += BATTLE_LINEUP_DURATION_MS + 1_000;
      const after2h = await api('/api/battle/finalize', {
        token: 'token_p1',
        body: { battleId },
      });
      expect(after2h.status).toBe(200);
      expect(after2h.data.finalized).toBe(true);
      const cancelled = after2h.data.battle as ClanBattleDoc;
      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.pointsAwarded).toBe(0);
      expect(store.clans.get('ftn_siit_y2')!.points).toBe(100);
      expect(store.clans.get('ftn_ra_y2')!.points).toBe(100);
      expect(store.faculties.get('ftn')!.totalPoints).toBe(0);
    });

    it('caps battle round durationSec to remaining battleEndsAt and rejects start under 20 seconds', async () => {
      seedTenMembers();

      const created = await api('/api/battle/create', {
        token: 'token_c1',
        body: { defenderClanId: 'ftn_ra_y2' },
      });
      const createdBattle = created.data.battle as ClanBattleDoc;
      const createdBoards = created.data.boards as BattleBoardDoc[];
      const battleId = createdBattle.id;
      for (let i = 1; i <= 5; i++) {
        await api('/api/battle/claim-board', {
          token: `token_c${i}`,
          body: { battleId, boardNumber: i },
        });
        await api('/api/battle/claim-board', {
          token: `token_d${i}`,
          body: { battleId, boardNumber: i },
        });
      }

      const asocijacijeBoard = createdBoards.find((b) => b.gameType === 'asocijacije')!;
      const skockoBoard = createdBoards.find((b) => b.gameType === 'skocko')!;
      const slagalicaBoard = createdBoards.find((b) => b.gameType === 'slagalica')!;

      // Move to 45 seconds before battleEndsAt: 90s/75s games must cap to 45s
      fakeNow += BATTLE_ACTIVE_DURATION_MS - 45_000;

      const asocStart = await api('/api/game/asocijacije/start', {
        token: `token_c${asocijacijeBoard.boardNumber}`,
        body: { battleId, boardNumber: asocijacijeBoard.boardNumber },
      });
      expect(asocStart.status).toBe(200);
      expect(asocStart.data.durationSec).toBe(45);
      expect(store.sessions.get(String(asocStart.data.sessionId))!.durationMs).toBe(45_000);

      const skockoStart = await api('/api/game/skocko/start', {
        token: `token_c${skockoBoard.boardNumber}`,
        body: { battleId, boardNumber: skockoBoard.boardNumber },
      });
      expect(skockoStart.status).toBe(200);
      expect(skockoStart.data.durationSec).toBe(45);
      expect(store.sessions.get(String(skockoStart.data.sessionId))!.durationMs).toBe(45_000);

      // Move to 19 seconds remaining (< 20 seconds): start must be blocked with exact Serbian message
      fakeNow += 26_000;
      const blockedStart = await api('/api/game/slagalica/start', {
        token: `token_c${slagalicaBoard.boardNumber}`,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber },
      });
      expect(blockedStart.status).toBe(400);
      expect(blockedStart.data.error).toBe('Bitka se završava za manje od 20 sekundi');
    });

    it('accepts game submit and submit-board within battleEndsAt + 5s grace and finalizes only at >= endsAt + 5s', async () => {
      seedTenMembers();

      const created = await api('/api/battle/create', {
        token: 'token_c1',
        body: { defenderClanId: 'ftn_ra_y2' },
      });
      const createdBattle = created.data.battle as ClanBattleDoc;
      const createdBoards = created.data.boards as BattleBoardDoc[];
      const battleId = createdBattle.id;
      for (let i = 1; i <= 5; i++) {
        await api('/api/battle/claim-board', {
          token: `token_c${i}`,
          body: { battleId, boardNumber: i },
        });
        await api('/api/battle/claim-board', {
          token: `token_d${i}`,
          body: { battleId, boardNumber: i },
        });
      }

      const slagalicaBoard = createdBoards.find((b) => b.gameType === 'slagalica')!;
      const mojBrojBoard = createdBoards.find((b) => b.gameType === 'moj_broj')!;
      const slagalicaToken = `token_c${slagalicaBoard.boardNumber}`;
      const mojBrojToken = `token_c${mojBrojBoard.boardNumber}`;

      // Start both rounds 25 seconds before battleEndsAt (durationSec = 25)
      fakeNow += BATTLE_ACTIVE_DURATION_MS - 25_000;

      const s1Start = await api('/api/game/slagalica/start', {
        token: slagalicaToken,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber },
      });
      expect(s1Start.status).toBe(200);
      const s1 = String(s1Start.data.sessionId);
      const s1BestWord = store.sessions.get(s1)!.bestWord!;

      const s2Start = await api('/api/game/moj-broj/start', {
        token: mojBrojToken,
        body: { battleId, boardNumber: mojBrojBoard.boardNumber },
      });
      expect(s2Start.status).toBe(200);
      const s2 = String(s2Start.data.sessionId);

      // Advance to endsAt + 3s (inside 5s battle-end grace window)
      fakeNow += 28_000;

      // finalize before endsAt + 5s must NOT close the battle when boards remain unplayed
      const graceFinalize = await api('/api/battle/finalize', {
        token: 'token_c1',
        body: { battleId },
      });
      expect(graceFinalize.status).toBe(200);
      expect(graceFinalize.data.finalized).toBe(false);
      expect((graceFinalize.data.battle as ClanBattleDoc).status).toBe('active');

      // Game submit and /api/battle/submit-board for session started before battle end succeed at endsAt + 3s
      const graceSubmit = await api('/api/game/slagalica/submit', {
        token: slagalicaToken,
        body: { sessionId: s1, word: s1BestWord },
      });
      expect(graceSubmit.status).toBe(200);

      const graceSettle = await api('/api/battle/submit-board', {
        token: slagalicaToken,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber, sessionId: s1 },
      });
      expect(graceSettle.status).toBe(200);
      expect((graceSettle.data.board as BattleBoardDoc).status).toBe('challenger_done');

      // Advance 2 more seconds to exact endsAt + 5s (now >= endsAt + 5s)
      fakeNow += 2_000;

      // In-progress session can no longer submit at now >= endsAt + 5s
      const postGraceSubmit = await api('/api/game/moj-broj/submit', {
        token: mojBrojToken,
        body: { sessionId: s2, expression: '100' },
      });
      expect(postGraceSubmit.status).toBe(400);

      // finalize at now >= endsAt + 5s closes the battle and settles unplayed slots
      const finalRes = await api('/api/battle/finalize', {
        token: 'token_c1',
        body: { battleId },
      });
      expect(finalRes.status).toBe(200);
      expect(finalRes.data.finalized).toBe(true);
      const finalBattle = finalRes.data.battle as ClanBattleDoc;
      expect(finalBattle.status).toBe('completed');
      expect(finalBattle.challengerScore).toBe(1);
      expect(finalBattle.defenderScore).toBe(0);
    });

    it('hides PvP board points/times before resolved and reveals them on resolve or finalize', async () => {
      seedTenMembers();

      const created = await api('/api/battle/create', {
        token: 'token_c1',
        body: { defenderClanId: 'ftn_ra_y2' },
      });
      const createdBattle = created.data.battle as ClanBattleDoc;
      const createdBoards = created.data.boards as BattleBoardDoc[];
      const battleId = createdBattle.id;

      for (let i = 1; i <= 5; i++) {
        await api('/api/battle/claim-board', {
          token: `token_c${i}`,
          body: { battleId, boardNumber: i },
        });
        await api('/api/battle/claim-board', {
          token: `token_d${i}`,
          body: { battleId, boardNumber: i },
        });
      }

      const slagalicaBoard = createdBoards.find((b) => b.gameType === 'slagalica')!;
      const mojBrojBoard = createdBoards.find((b) => b.gameType === 'moj_broj')!;

      const cSlagUserId = `c${slagalicaBoard.boardNumber}`;
      const dSlagUserId = `d${slagalicaBoard.boardNumber}`;
      const cMbUserId = `c${mojBrojBoard.boardNumber}`;

      // Board A (Slagalica): Challenger submits first -> public board & XP/stats remain hidden/unawarded!
      const cSlagStart = await api('/api/game/slagalica/start', {
        token: `token_${cSlagUserId}`,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber },
      });
      const cSlagSid = String(cSlagStart.data.sessionId);
      const bestWord = store.sessions.get(cSlagSid)!.bestWord!;
      await api('/api/game/slagalica/submit', {
        token: `token_${cSlagUserId}`,
        body: { sessionId: cSlagSid, word: bestWord },
      });
      const cSlagSettle = await api('/api/battle/submit-board', {
        token: `token_${cSlagUserId}`,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber, sessionId: cSlagSid },
      });
      expect(cSlagSettle.status).toBe(200);
      const hiddenBoard = store.boards.get(battleId)!.get(slagalicaBoard.boardNumber)!;
      expect(hiddenBoard.status).toBe('challenger_done');
      expect(hiddenBoard.challengerPoints).toBe(0);
      expect(hiddenBoard.challengerTimeMs).toBe(0);
      expect(hiddenBoard.defenderPoints).toBe(0);
      expect(hiddenBoard.defenderTimeMs).toBe(0);
      const privSlag = store.privateScores.get(battleId)!.get(slagalicaBoard.boardNumber)!;
      expect(privSlag.challengerPoints).toBeGreaterThan(0);

      // XP and gameStats MUST NOT be awarded while board is still unresolved!
      expect(store.users.get(cSlagUserId)!.xp).toBe(0);
      expect(store.users.get(cSlagUserId)!.gameStats.slagalica.played).toBe(0);
      expect(store.users.get(cSlagUserId)!.gameStats.slagalica.bestScore).toBe(0);

      // Defender submits Board A -> status becomes 'resolved', scores revealed, AND BOTH players receive XP/gameStats!
      const dSlagStart = await api('/api/game/slagalica/start', {
        token: `token_${dSlagUserId}`,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber },
      });
      const dSlagSid = String(dSlagStart.data.sessionId);
      await api('/api/game/slagalica/submit', {
        token: `token_${dSlagUserId}`,
        body: { sessionId: dSlagSid, word: bestWord },
      });
      const dSlagSettle = await api('/api/battle/submit-board', {
        token: `token_${dSlagUserId}`,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber, sessionId: dSlagSid },
      });
      expect(dSlagSettle.status).toBe(200);
      const revealedBoard = store.boards.get(battleId)!.get(slagalicaBoard.boardNumber)!;
      expect(revealedBoard.status).toBe('resolved');
      expect(revealedBoard.challengerPoints).toBe(privSlag.challengerPoints);
      expect(revealedBoard.defenderPoints).toBeGreaterThan(0);

      expect(store.users.get(cSlagUserId)!.xp).toBe(25 + revealedBoard.challengerPoints);
      expect(store.users.get(cSlagUserId)!.gameStats.slagalica.played).toBe(1);
      expect(store.users.get(cSlagUserId)!.gameStats.slagalica.bestScore).toBe(
        revealedBoard.challengerPoints,
      );
      expect(store.users.get(dSlagUserId)!.xp).toBe(25 + revealedBoard.defenderPoints);
      expect(store.users.get(dSlagUserId)!.gameStats.slagalica.played).toBe(1);
      expect(store.users.get(dSlagUserId)!.gameStats.slagalica.bestScore).toBe(
        revealedBoard.defenderPoints,
      );

      // Board B (Moj broj): only Challenger plays before finalize -> still hidden & 0 XP until finalize
      const cMbStart = await api('/api/game/moj-broj/start', {
        token: `token_${cMbUserId}`,
        body: { battleId, boardNumber: mojBrojBoard.boardNumber },
      });
      const cMbSid = String(cMbStart.data.sessionId);
      const mbTarget = store.sessions.get(cMbSid)!.target!;
      const mbNums = store.sessions.get(cMbSid)!.numbers!;
      await api('/api/game/moj-broj/submit', {
        token: `token_${cMbUserId}`,
        body: { sessionId: cMbSid, expression: String(mbNums[0]) },
      });
      await api('/api/battle/submit-board', {
        token: `token_${cMbUserId}`,
        body: { battleId, boardNumber: mojBrojBoard.boardNumber, sessionId: cMbSid },
      });
      const hiddenMb = store.boards.get(battleId)!.get(mojBrojBoard.boardNumber)!;
      expect(hiddenMb.status).toBe('challenger_done');
      expect(hiddenMb.challengerPoints).toBe(0);
      expect(hiddenMb.challengerTimeMs).toBe(0);
      expect(store.users.get(cMbUserId)!.xp).toBe(0);
      expect(store.users.get(cMbUserId)!.gameStats.moj_broj.played).toBe(0);
      const privMb = store.privateScores.get(battleId)!.get(mojBrojBoard.boardNumber)!;
      expect(mbTarget).toBeGreaterThan(0);

      // Finalize reveals single-sided Board B onto the public board doc AND awards XP/gameStats once
      fakeNow += BATTLE_ACTIVE_DURATION_MS + BATTLE_END_GRACE_MS;
      const fin = await api('/api/battle/finalize', {
        token: 'token_c1',
        body: { battleId },
      });
      expect(fin.status).toBe(200);
      const finalizedMb = store.boards.get(battleId)!.get(mojBrojBoard.boardNumber)!;
      expect(finalizedMb.status).toBe('resolved');
      expect(finalizedMb.challengerPoints).toBe(privMb.challengerPoints);
      expect(finalizedMb.challengerTimeMs).toBe(privMb.challengerTimeMs);
      expect(store.users.get(cMbUserId)!.xp).toBe(25 + privMb.challengerPoints);
      expect(store.users.get(cMbUserId)!.gameStats.moj_broj.played).toBe(1);
      expect(store.users.get(cMbUserId)!.gameStats.moj_broj.wins).toBe(1);
      expect(store.users.get(cMbUserId)!.gameStats.moj_broj.bestScore).toBe(
        privMb.challengerPoints,
      );

      // Second finalize is idempotent and does NOT double-award XP/stats
      const finAgain = await api('/api/battle/finalize', {
        token: 'token_c1',
        body: { battleId },
      });
      expect(finAgain.data.finalized).toBe(false);
      expect(store.users.get(cMbUserId)!.xp).toBe(25 + privMb.challengerPoints);
      expect(store.users.get(cMbUserId)!.gameStats.moj_broj.played).toBe(1);
    });

    it('hides starter rival bot scores until challenger finishes the board', async () => {
      seedTenMembers();
      store.clans.set('ftn_rival_bot', {
        id: 'ftn_rival_bot',
        facultyId: 'ftn',
        departmentId: 'ftn_e2',
        departmentName: 'E2',
        studyYear: 1,
        name: 'FTN Bot',
        crestConfig: DEFAULT_CREST_CONFIG,
        points: 100,
        wins: 0,
        losses: 0,
        memberCount: 5,
        captainId: 'bot',
        isStarterRival: true,
      });

      const created = await api('/api/battle/create', {
        token: 'token_c1',
        body: { defenderClanId: 'ftn_rival_bot' },
      });
      expect(created.status).toBe(200);
      const battleId = (created.data.battle as ClanBattleDoc).id;
      const initialBoards = created.data.boards as BattleBoardDoc[];

      // Bot scores must be hidden on public board docs while privateScores holds real bot scores
      for (const b of initialBoards) {
        expect(b.status).toBe('defender_done');
        expect(b.defenderPoints).toBe(0);
        expect(b.defenderTimeMs).toBe(0);
        const priv = store.privateScores.get(battleId)!.get(b.boardNumber)!;
        expect(priv.defenderPoints).toBeGreaterThan(0);
        expect(priv.defenderTimeMs).toBeGreaterThan(0);
      }

      for (let i = 1; i <= 5; i++) {
        await api('/api/battle/claim-board', {
          token: `token_c${i}`,
          body: { battleId, boardNumber: i },
        });
      }

      const slagalicaBoard = initialBoards.find((b) => b.gameType === 'slagalica')!;
      const start = await api('/api/game/slagalica/start', {
        token: `token_c${slagalicaBoard.boardNumber}`,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber },
      });
      const sid = String(start.data.sessionId);
      const bestWord = store.sessions.get(sid)!.bestWord!;
      await api('/api/game/slagalica/submit', {
        token: `token_c${slagalicaBoard.boardNumber}`,
        body: { sessionId: sid, word: bestWord },
      });
      const settle = await api('/api/battle/submit-board', {
        token: `token_c${slagalicaBoard.boardNumber}`,
        body: { battleId, boardNumber: slagalicaBoard.boardNumber, sessionId: sid },
      });
      expect(settle.status).toBe(200);

      const resolved = store.boards.get(battleId)!.get(slagalicaBoard.boardNumber)!;
      const priv = store.privateScores.get(battleId)!.get(slagalicaBoard.boardNumber)!;
      expect(resolved.status).toBe('resolved');
      expect(resolved.challengerPoints).toBe(priv.challengerPoints);
      expect(resolved.defenderPoints).toBe(priv.defenderPoints);
      expect(resolved.defenderTimeMs).toBe(priv.defenderTimeMs);

      const botChallengerUid = `c${slagalicaBoard.boardNumber}`;
      expect(store.users.get(botChallengerUid)!.xp).toBe(25 + priv.challengerPoints);
      expect(store.users.get(botChallengerUid)!.gameStats.slagalica.played).toBe(1);
    });

    it('awards XP/gameStats to unresolved single-sided boards when battle completes early at 3:0', async () => {
      seedTenMembers();
      const battleId = 'b_early_3_0';
      store.battles.set(battleId, {
        id: battleId,
        facultyId: 'ftn',
        challengerClanId: 'ftn_siit_y2',
        defenderClanId: 'ftn_ra_y2',
        challengerClanName: 'SIIT Legija',
        defenderClanName: 'RA Tim',
        challengerSubtitle: 'SIIT',
        defenderSubtitle: 'RA',
        challengerYear: 2,
        defenderYear: 2,
        challengerCaptainId: 'c1',
        defenderCaptainId: 'd1',
        participantUids: ['c1', 'c2', 'c3', 'c4', 'c5', 'd1', 'd2', 'd3', 'd4', 'd5'],
        challengerLineup: [],
        defenderLineup: [],
        status: 'active',
        challengerScore: 2,
        defenderScore: 0,
        winnerClanId: '',
        pointsAwarded: 0,
        isPlayoff: false,
        isRivalSimulation: false,
        lineupExpiresAt: new Date(fakeNow).toISOString(),
        startedAt: new Date(fakeNow).toISOString(),
        endsAt: new Date(fakeNow + BATTLE_ACTIVE_DURATION_MS).toISOString(),
        expiresAt: new Date(fakeNow + BATTLE_ACTIVE_DURATION_MS).toISOString(),
      });
      const bMap = new Map<number, BattleBoardDoc>();
      const pMap = new Map<number, {
        boardNumber: number;
        challengerPoints: number;
        challengerTimeMs: number;
        defenderPoints: number;
        defenderTimeMs: number;
      }>();
      const types = ['slagalica', 'moj_broj', 'spojnice', 'skocko', 'asocijacije'] as const;
      for (let i = 1; i <= 5; i++) {
        bMap.set(i, {
          boardNumber: i,
          gameType: types[i - 1],
          gameSeed: { seedKey: `${battleId}_b${i}` },
          challengerUserId: `c${i}`,
          challengerUsername: `c${i}`,
          defenderUserId: `d${i}`,
          defenderUsername: `d${i}`,
          challengerPoints: i <= 2 ? 20 : 0,
          challengerTimeMs: i <= 2 ? 15000 : 0,
          defenderPoints: i <= 2 ? 5 : 0,
          defenderTimeMs: i <= 2 ? 25000 : 0,
          winnerSide: i <= 2 ? 'challenger' : 'pending',
          status: i <= 2 ? 'resolved' : i === 3 ? 'defender_done' : i === 4 ? 'challenger_done' : 'pending',
        });
        pMap.set(i, {
          boardNumber: i,
          challengerPoints: i === 4 ? 18 : 0,
          challengerTimeMs: i === 4 ? 12000 : 0,
          defenderPoints: i === 3 ? 2 : 0,
          defenderTimeMs: i === 3 ? 40000 : 0,
        });
      }
      store.boards.set(battleId, bMap);
      store.privateScores.set(battleId, pMap);

      // Before Board 3 finishes, c4 has not received XP yet (Board 4 is challenger_done)
      expect(store.users.get('c4')!.xp).toBe(0);

      // c3 plays Board 3 and wins -> battle reaches 3:0 and completes early, resolving Board 4 too!
      const c3Start = await api('/api/game/spojnice/start', {
        token: 'token_c3',
        body: { battleId, boardNumber: 3 },
      });
      const sid = String(c3Start.data.sessionId);
      const s = store.sessions.get(sid)!;
      const setData = SPOJNICE_SETS.find((x) => x.id === s.setId)!;
      for (const pair of setData.pairs) {
        await api('/api/game/spojnice/step', {
          token: 'token_c3',
          body: { sessionId: sid, leftText: pair.left, rightText: pair.right },
        });
      }
      await api('/api/game/spojnice/finish', {
        token: 'token_c3',
        body: { sessionId: sid },
      });
      const settle3 = await api('/api/battle/submit-board', {
        token: 'token_c3',
        body: { battleId, boardNumber: 3, sessionId: sid },
      });
      expect(settle3.status).toBe(200);
      expect((settle3.data.battle as ClanBattleDoc).status).toBe('completed');

      // Board 4 resolved early and c4 received XP & gameStats in the same settlement!
      expect(store.boards.get(battleId)!.get(4)!.status).toBe('resolved');
      expect(store.users.get('c4')!.xp).toBe(25 + 18);
      expect(store.users.get('c4')!.gameStats.skocko.played).toBe(1);
      expect(store.users.get('c4')!.gameStats.skocko.wins).toBe(1);
    });
  });

  it('validates crestConfig in /api/clan/join and falls back to DEFAULT_CREST_CONFIG on invalid values', async () => {
    store.users.set('player1', makeUser('player1', 'ftn_eet_y1'));
    store.users.get('player1')!.studyYear = 1;
    store.users.set('player2', makeUser('player2', 'ftn_psi_y1'));
    store.users.get('player2')!.studyYear = 1;

    // Invalid crestConfig (bad shield, non-hex color, extra keys) -> DEFAULT_CREST_CONFIG
    const invalidJoin = await api('/api/clan/join', {
      token: 'token_p1',
      body: {
        customClanName: 'EET Legija',
        customCrestConfig: {
          shield: 'invalid_shield',
          primaryColor: 'red',
          secondaryColor: '#fff',
          borderColor: '#123456',
          pattern: 'chevron',
          finish: 'metallic',
          emblem: 'crown',
          extraField: true,
        },
      },
    });
    expect(invalidJoin.status).toBe(200);
    expect((invalidJoin.data.clan as ClanDoc).crestConfig).toEqual(DEFAULT_CREST_CONFIG);

    // Valid crestConfig -> preserved accurately
    const validCrest = {
      shield: 'hexagon',
      primaryColor: '#112233',
      secondaryColor: '#AABBCC',
      borderColor: '#FFFFFF',
      pattern: 'lightning',
      finish: 'carbon',
      emblem: 'atom',
    } as const;
    const validJoin = await api('/api/clan/join', {
      token: 'token_p2',
      body: {
        customClanName: 'PSI Legija',
        customCrestConfig: validCrest,
      },
    });
    expect(validJoin.status).toBe(200);
    expect((validJoin.data.clan as ClanDoc).crestConfig).toEqual(validCrest);
  });

  it('applies 48h query filter in createBattle and orderBy createdAtMs desc with composite index', async () => {
    // Seed an old battle > 48h ago between the same pair: should NOT trigger 48h cooldown
    store.battles.set('old_battle_49h', {
      id: 'old_battle_49h',
      facultyId: 'ftn',
      challengerClanId: 'ftn_siit_y2',
      defenderClanId: 'ftn_ra_y2',
      challengerClanName: 'SIIT Legija',
      defenderClanName: 'RA Tim',
      challengerSubtitle: 'SIIT',
      defenderSubtitle: 'RA',
      challengerYear: 2,
      defenderYear: 2,
      challengerCaptainId: 'player1',
      defenderCaptainId: 'player2',
      participantUids: ['player1', 'player2'],
      challengerLineup: [],
      defenderLineup: [],
      status: 'completed',
      challengerScore: 3,
      defenderScore: 2,
      winnerClanId: 'ftn_siit_y2',
      pointsAwarded: 120,
      isPlayoff: false,
      isRivalSimulation: false,
      lineupExpiresAt: new Date(fakeNow - 49 * 3600 * 1000).toISOString(),
      expiresAt: new Date(fakeNow - 49 * 3600 * 1000).toISOString(),
      createdAtMs: fakeNow - 49 * 3600 * 1000,
    });

    const allowed = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_ra_y2' },
    });
    expect(allowed.status).toBe(200);

    // Static verification of server query filter, client orderBy, and firestore.indexes.json
    const storeSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/store.ts'), 'utf8');
    expect(storeSrc).toContain(".where('createdAtMs', '>=', cooldownCutoff)");

    const fsSvcSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
      'utf8',
    );
    const orderByMatches = fsSvcSrc.match(/orderBy\('createdAtMs',\s*'desc'\)/g) ?? [];
    expect(orderByMatches.length).toBeGreaterThanOrEqual(2);

    const indexesRaw = fs.readFileSync(
      path.resolve(process.cwd(), 'firestore.indexes.json'),
      'utf8',
    );
    const indexesJson = JSON.parse(indexesRaw) as {
      indexes: Array<{
        collectionGroup: string;
        fields: Array<{ fieldPath: string; order: string }>;
      }>;
    };
    const battleIdx = indexesJson.indexes.find((i) => i.collectionGroup === 'clan_battles');
    expect(battleIdx).toBeDefined();
    expect(battleIdx!.fields).toEqual([
      { fieldPath: 'facultyId', order: 'ASCENDING' },
      { fieldPath: 'createdAtMs', order: 'DESCENDING' },
    ]);
  });

  it('exposes sanitized /api/health and hides internal details on 500 errors', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as Record<string, unknown>;
    expect(Object.keys(healthJson)).toEqual(['ok']);
    expect(healthJson.ok).toBe(true);

    // Trigger an internal 500 HttpError from store
    const failingStore = new InMemoryServerStore();
    failingStore.createBattle = async () => {
      throw new HttpError(500, 'SECRET_INTERNAL_STACK_LEAK');
    };
    const errApp = createApiApp({
      auth: authVerifier,
      store: failingStore,
      now: () => fakeNow,
    });
    const errServer = await new Promise<http.Server>((resolve) => {
      const s = errApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const addr = errServer.address() as { port: number };
      const r = await fetch(`http://127.0.0.1:${addr.port}/api/battle/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token_p1',
        },
        body: JSON.stringify({ defenderClanId: 'ftn_ra_y2' }),
      });
      expect(r.status).toBe(500);
      const body = (await r.json()) as { error?: string };
      expect(body.error).toBe('Došlo je do greške na serveru. Pokušaj ponovo.');
      expect(JSON.stringify(body)).not.toContain('SECRET_INTERNAL_STACK_LEAK');
    } finally {
      await new Promise<void>((resolve) => errServer.close(() => resolve()));
    }
  });

  it('restricts playoff advance to admin claim and rate-limits /api/game/* per uid', async () => {
    const nonAdmin = await api('/api/playoff/advance', { token: 'token_p1' });
    expect(nonAdmin.status).toBe(403);

    const asAdmin = await api('/api/playoff/advance', { token: 'token_admin' });
    expect(asAdmin.status).toBe(200);

    // Hit rate limit of 20 requests for player2
    for (let i = 0; i < 20; i++) {
      const r = await api('/api/game/moj-broj/start', { token: 'token_p2' });
      expect(r.status).toBe(200);
    }
    const limited = await api('/api/game/moj-broj/start', { token: 'token_p2' });
    expect(limited.status).toBe(429);

    // player1 has independent bucket
    const p1Ok = await api('/api/game/moj-broj/start', { token: 'token_p1' });
    expect(p1Ok.status).toBe(200);
  });

  it('enforces hardened firestore.rules constraints for Phase 1 security posture', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

    // game_content completely blocked to clients
    expect(rules).toMatch(/match \/game_content\/\{setId\}\s*\{\s*allow read, write: if false;\s*\}/);

    // battles & boards cannot be created/updated/deleted by clients
    expect(rules).toMatch(/match \/clan_battles\/\{battleId\}[\s\S]*allow create, update, delete: if false;/);
    expect(rules).toMatch(/match \/clan_battles\/\{battleId\}\/boards\/\{boardNumber\}[\s\S]*allow create, update, delete: if false;/);

    // clans create blocked & no memberCount in client update affectedKeys
    expect(rules).toMatch(/match \/clans\/\{clanId\}[\s\S]*allow create: if false;/);
    expect(rules).toContain("affectedKeys().hasOnly(['name', 'crestConfig', 'updatedAt'])");
    expect(rules).not.toContain('memberCount == existing().memberCount + 1');

    // faculties create restricted to isAdmin()
    expect(rules).toMatch(/match \/faculties\/\{facultyId\}[\s\S]*allow create: if isAdmin\(\)/);

    // users_public create rejects initial XP/level/achievements/fake gameStats
    expect(rules).toContain('incoming().level == 1');
    expect(rules).toContain('incoming().xp == 0');
    expect(rules).toContain('incoming().achievements.size() == 0');
    expect(rules).toContain('isInitialGameStats(incoming().gameStats)');

    // usernames enforces max 1 username per user via atomic users_public link
    expect(rules).toContain('!exists(/databases/$(database)/documents/users_public/$(request.auth.uid))');
    expect(rules).toContain('existsAfter(/databases/$(database)/documents/users_public/$(request.auth.uid))');
    expect(rules).toContain('getAfter(/databases/$(database)/documents/users_public/$(request.auth.uid)).data.usernameLower == usernameLower');

    // private_scores completely blocked to clients
    expect(rules).toMatch(
      /match \/clan_battles\/\{battleId\}\/private_scores\/\{boardNumber\}\s*\{\s*allow read, write: if false;\s*\}/,
    );

    // avatarConfig validation on users_public and clans/{id}/members
    expect(rules).toContain('cfg.badges.size() <= 10');
    expect(rules).toContain('cfg.customDataUrl.size() < 60000');
    expect(rules).toContain("cfg.customDataUrl.matches('^data:image/.*')");
    expect(rules).toContain('isValidAvatarConfig(data.avatarConfig)');
    expect(rules).toMatch(/function isValidUserPublic[\s\S]*isValidAvatarConfig\(data\.avatarConfig\)/);
    expect(rules).toMatch(/function isValidClanMember[\s\S]*isValidAvatarConfig\(data\.avatarConfig\)/);

    // crestConfig validation on clans update
    expect(rules).toMatch(/function isValidCrestConfig[\s\S]*crest\.shield in \[/);
    expect(rules).toContain("crest.primaryColor.matches('^#[0-9A-Fa-f]{6}$')");
    expect(rules).toContain("crest.secondaryColor.matches('^#[0-9A-Fa-f]{6}$')");
    expect(rules).toContain("crest.borderColor.matches('^#[0-9A-Fa-f]{6}$')");
    expect(rules).toMatch(/function isValidClan[\s\S]*isValidCrestConfig\(data\.crestConfig\)/);
  });

  it('throws 503 in production when game_content has no active sets instead of using TEST_FIXTURES', async () => {
    const emptyDb = {
      collection() {
        return {
          where() {
            return {
              async get() {
                return { docs: [] };
              },
            };
          },
        };
      },
    } as unknown as import('firebase-admin/firestore').Firestore;

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const provider = createFirestoreContentProvider(emptyDb);
      await expect(provider.getActiveContent(1_700_000_000_000)).rejects.toMatchObject({
        status: 503,
        message: 'Sadržaj igre trenutno nije dostupan',
      });

      // Verify HTTP route propagates 503 status and exact message
      const prodStore = new InMemoryServerStore();
      prodStore.getActiveContent = (ts) => provider.getActiveContent(ts);
      const prodApp = createApiApp({
        auth: authVerifier,
        store: prodStore,
        now: () => fakeNow,
      });
      const prodServer = await new Promise<http.Server>((resolve) => {
        const s = prodApp.listen(0, '127.0.0.1', () => resolve(s));
      });
      try {
        const addr = prodServer.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        const r = await fetch(`http://127.0.0.1:${port}/api/game/spojnice/start`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer token_p1',
          },
          body: '{}',
        });
        expect(r.status).toBe(503);
        const body = (await r.json()) as { error?: string };
        expect(body.error).toBe('Sadržaj igre trenutno nije dostupan');
      } finally {
        await new Promise<void>((resolve) => prodServer.close(() => resolve()));
      }

      // Non-production keeps test fixtures fallback
      process.env.NODE_ENV = 'test';
      const devProvider = createFirestoreContentProvider(emptyDb);
      const devContent = await devProvider.getActiveContent(1_700_000_000_000);
      expect(devContent.spojniceSets.length).toBeGreaterThan(0);
      expect(devContent.asocijacijeSets.length).toBeGreaterThan(0);
      expect(new HttpError(503, 'test').status).toBe(503);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('reconciles users_public members missing from clans/{id}/members via /api/clan/sync-members', async () => {
    const clanId = 'ftn_aui_y1';
    store.clans.set(clanId, {
      id: clanId,
      facultyId: 'ftn',
      departmentId: 'ftn_aui',
      departmentName: 'Animacija u inženjerstvu',
      studyYear: 1,
      name: 'AUI Legija',
      crestConfig: {
        shield: 'classic',
        primaryColor: '#9E2A2B',
        secondaryColor: '#D99B26',
        borderColor: '#2A1D12',
        pattern: 'solid',
        finish: 'matte',
        emblem: 'code',
      },
      points: 0,
      wins: 0,
      losses: 0,
      memberCount: 1,
      captainId: 'u_aui_1',
      isStarterRival: false,
    });
    store.clanMembers.set(
      clanId,
      new Map([['u_aui_1', { uid: 'u_aui_1', username: 'aui_kapiten', role: 'captain' }]]),
    );
    store.users.set('u_aui_1', {
      uid: 'u_aui_1',
      username: 'aui_kapiten',
      usernameLower: 'aui_kapiten',
      facultyId: 'ftn',
      departmentId: 'ftn_aui',
      studyYear: 1,
      clanId,
      semesterLockedUntil: '2027-02-15T23:59:59Z',
      level: 2,
      xp: 120,
      streakDays: 1,
      lastActiveDate: '2026-12-16',
      avatarConfig: { avatarId: 'bot', frameId: 'iron', bgId: 'obsidian', badges: [] },
      gameStats: DEFAULT_GAME_STATS,
      achievements: [],
    });
    // Simulate second player who completed onboarding batch write, while /api/clan/join failed
    store.users.set('u_aui_2', {
      uid: 'u_aui_2',
      username: 'aui_clan2',
      usernameLower: 'aui_clan2',
      facultyId: 'ftn',
      departmentId: 'ftn_aui',
      studyYear: 1,
      clanId,
      semesterLockedUntil: '2027-02-15T23:59:59Z',
      level: 1,
      xp: 0,
      streakDays: 0,
      lastActiveDate: '2026-12-16',
      avatarConfig: { avatarId: 'bot', frameId: 'iron', bgId: 'obsidian', badges: [] },
      gameStats: DEFAULT_GAME_STATS,
      achievements: [],
    });

    const syncRes = await api('/api/clan/sync-members', {
      token: 'token_p1',
      body: { clanId },
    });
    expect(syncRes.status).toBe(200);
    const body = syncRes.data as {
      clan: { memberCount: number };
      members: Array<{ uid: string; username: string; role: string }>;
    };
    expect(body.clan.memberCount).toBe(2);
    expect(body.members.map((m) => m.uid).sort()).toEqual(['u_aui_1', 'u_aui_2']);
  });
});
