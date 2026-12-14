import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  BattleBoardDoc,
  BattleLineupSlot,
  ClanBattleDoc,
  ClanDoc,
  UserProfilePublic,
} from '../../shared/types.ts';
import {
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_CREST_CONFIG,
  DEFAULT_GAME_STATS,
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

  it('server /api/battle/create enforces faculty match, 48h cooldown between same clans, and 3/day rival limit', async () => {
    const lineupP1: BattleLineupSlot[] = [1, 2, 3, 4, 5].map((n) => ({
      boardNumber: n,
      uid: 'player1',
      username: 'player1',
    }));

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
      body: { defenderClanId: 'pmf_info_y2', challengerLineup: lineupP1 },
    });
    expect(crossFaculty.status).toBe(400);

    // Real PvP challenge creates UUID battle & 5 unique game boards
    const createdPvp = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_ra_y2', challengerLineup: lineupP1 },
    });
    expect(createdPvp.status).toBe(200);
    const pvpBattle = createdPvp.data.battle as ClanBattleDoc;
    const pvpBoards = createdPvp.data.boards as BattleBoardDoc[];
    expect(pvpBattle.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(pvpBoards).toHaveLength(5);
    expect(new Set(pvpBoards.map((b) => b.gameType)).size).toBe(5);

    // Same clan pair within 48h -> 429 cooldown
    fakeNow += 24 * 3600 * 1000;
    const withinCooldown = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_ra_y2', challengerLineup: lineupP1 },
    });
    expect(withinCooldown.status).toBe(429);

    // Even reverse direction (defender challenging challenger) within 48h -> 429
    const lineupP2: BattleLineupSlot[] = [1, 2, 3, 4, 5].map((n) => ({
      boardNumber: n,
      uid: 'player2',
      username: 'player2',
    }));
    const reverseWithinCooldown = await api('/api/battle/create', {
      token: 'token_p2',
      body: { defenderClanId: 'ftn_siit_y2', challengerLineup: lineupP2 },
    });
    expect(reverseWithinCooldown.status).toBe(429);

    // After 48h passes -> new battle succeeds
    fakeNow += 25 * 3600 * 1000;
    const afterCooldown = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_ra_y2', challengerLineup: lineupP1 },
    });
    expect(afterCooldown.status).toBe(200);

    // Starter rival daily limit: max 3 per Belgrade day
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
        body: { defenderClanId: 'ftn_rival_bot', challengerLineup: lineupP1 },
      });
      expect(r.status).toBe(200);
      expect((r.data.boards as BattleBoardDoc[]).every((b) => b.status === 'defender_done')).toBe(true);
    }

    const fourthRivalSameDay = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_rival_bot', challengerLineup: lineupP1 },
    });
    expect(fourthRivalSameDay.status).toBe(429);

    // Next Belgrade calendar day allows rival battles again
    fakeNow += 24 * 3600 * 1000;
    const nextDayRival = await api('/api/battle/create', {
      token: 'token_p1',
      body: { defenderClanId: 'ftn_rival_bot', challengerLineup: lineupP1 },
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
      expiresAt: new Date(fakeNow + 86_400_000).toISOString(),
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
    expect(store.clans.get('ftn_siit_y2')!.points).toBe(130);
    expect(store.clans.get('ftn_siit_y2')!.wins).toBe(1);
    expect(store.clans.get('ftn_ra_y2')!.points).toBe(85);
    expect(store.clans.get('ftn_ra_y2')!.losses).toBe(1);
    expect(store.faculties.get('ftn')!.totalPoints).toBe(30);

    // Re-submitting the same session is rejected
    const replay = await api('/api/battle/submit-board', {
      token: 'token_p1',
      body: { battleId, boardNumber: 1, sessionId: sid },
    });
    expect(replay.status).toBe(409);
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
});
