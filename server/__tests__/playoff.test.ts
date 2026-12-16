import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  ClanDoc,
  PlayoffTournamentDoc,
  UserProfilePublic,
} from '../../shared/types.ts';
import {
  BATTLE_ACTIVE_DURATION_MS,
  BATTLE_END_GRACE_MS,
  belgradeLocalToUtcMs,
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_CREST_CONFIG,
  DEFAULT_GAME_STATS,
  getBelgradeWallClockParts,
  getWeeklyPlayoffSchedule,
  PLAYOFF_PRIZES,
} from '../../shared/noviSadData.ts';
import { createApiApp, type AuthVerifier } from '../app.ts';
import { buildInitialPlayoffTournament, selectPlayoffParticipants } from '../playoffLogic.ts';
import { InMemoryServerStore } from './inMemoryStore.ts';

function makeClan(params: {
  id: string;
  facultyId: string;
  points: number;
  memberCount?: number;
  name?: string;
  captainId?: string;
  isStarterRival?: boolean;
}): ClanDoc {
  return {
    id: params.id,
    facultyId: params.facultyId,
    departmentId: `${params.facultyId}_dept`,
    departmentName: `${params.facultyId.toUpperCase()} Smer`,
    studyYear: 2,
    name: params.name ?? `Klan ${params.id}`,
    crestConfig: DEFAULT_CREST_CONFIG,
    points: params.points,
    wins: 3,
    losses: 1,
    memberCount: params.memberCount ?? 5,
    captainId: params.captainId ?? `${params.id}_u1`,
    isStarterRival: params.isStarterRival ?? false,
  };
}

function makeUser(uid: string, facultyId: string, clanId: string): UserProfilePublic {
  return {
    uid,
    username: uid,
    usernameLower: uid.toLowerCase(),
    facultyId,
    departmentId: `${facultyId}_dept`,
    studyYear: 2,
    clanId,
    semesterLockedUntil: '2027-02-15T23:59:59Z',
    level: 1,
    xp: 0,
    streakDays: 1,
    lastActiveDate: '2026-12-18',
    avatarConfig: DEFAULT_AVATAR_CONFIG,
    gameStats: structuredClone(DEFAULT_GAME_STATS),
    achievements: [],
  };
}

function seedClanWithMembers(
  store: InMemoryServerStore,
  clan: ClanDoc,
  memberCountInStore = 5,
): string[] {
  const uids: string[] = [];
  const membersMap = new Map<string, { uid: string; username: string; role: 'captain' | 'member' }>();
  for (let i = 1; i <= memberCountInStore; i++) {
    const uid = `${clan.id}_u${i}`;
    uids.push(uid);
    store.users.set(uid, makeUser(uid, clan.facultyId, clan.id));
    membersMap.set(uid, {
      uid,
      username: uid,
      role: i === 1 ? 'captain' : 'member',
    });
  }
  store.clans.set(clan.id, {
    ...clan,
    captainId: uids[0] ?? clan.captainId,
  });
  store.clanMembers.set(clan.id, membersMap);
  return uids;
}

describe('Weekly Playoff Tournament (Real Battles, Lazy Sync, Prizes & Rules)', () => {
  let store: InMemoryServerStore;
  // Friday 2026-12-18 20:05 Europe/Belgrade (after Friday 20:00 lock)
  let fakeNow = belgradeLocalToUtcMs(2026, 12, 18, 20, 5);
  let server: http.Server;
  let baseUrl = '';

  const authVerifier: AuthVerifier = {
    async verifyIdToken(token: string) {
      if (!token.startsWith('token_')) throw new Error('Invalid token');
      const uid = token.slice('token_'.length);
      return {
        uid,
        email: `${uid}@student.uns.ac.rs`,
        admin: uid === 'admin',
      };
    },
  };

  async function api(
    routePath: string,
    opts: { method?: 'GET' | 'POST'; token?: string; body?: unknown } = {},
  ) {
    const method = opts.method ?? 'POST';
    const res = await fetch(`${baseUrl}${routePath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      ...(method === 'POST'
        ? { body: opts.body !== undefined ? JSON.stringify(opts.body) : '{}' }
        : {}),
    });
    const data = (await res.json()) as Record<string, unknown>;
    return { status: res.status, data };
  }

  beforeAll(async () => {
    store = new InMemoryServerStore();
    const app = createApiApp({
      auth: authVerifier,
      store,
      now: () => fakeNow,
      gameRateLimitMax: 200,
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
    store.resetAll();
    fakeNow = belgradeLocalToUtcMs(2026, 12, 18, 20, 5);
  });

  it('computes Europe/Belgrade weekly schedule accurately in winter (CET) and summer (CEST)', () => {
    // Winter: Friday 2026-12-18 20:00 Belgrade (CET = UTC+1 -> 19:00 UTC)
    const winterMs = belgradeLocalToUtcMs(2026, 12, 18, 12, 0);
    const winterSched = getWeeklyPlayoffSchedule(winterMs);
    expect(winterSched.weekId).toBe('2026-W51');
    const lockParts = getBelgradeWallClockParts(winterSched.lockAtMs);
    expect(lockParts).toMatchObject({ year: 2026, month: 12, day: 18, hour: 20, minute: 0 });
    expect(winterSched.lockAtMs).toBe(Date.UTC(2026, 11, 18, 19, 0, 0));
    expect(getBelgradeWallClockParts(winterSched.qfAtMs)).toMatchObject({
      year: 2026,
      month: 12,
      day: 19,
      hour: 18,
      minute: 0,
    });
    expect(getBelgradeWallClockParts(winterSched.sfAtMs)).toMatchObject({
      year: 2026,
      month: 12,
      day: 19,
      hour: 19,
      minute: 0,
    });
    expect(getBelgradeWallClockParts(winterSched.finalAtMs)).toMatchObject({
      year: 2026,
      month: 12,
      day: 19,
      hour: 20,
      minute: 0,
    });

    // Summer: Friday 2026-07-10 20:00 Belgrade (CEST = UTC+2 -> 18:00 UTC)
    const summerMs = belgradeLocalToUtcMs(2026, 7, 10, 15, 0);
    const summerSched = getWeeklyPlayoffSchedule(summerMs);
    expect(summerSched.lockAtMs).toBe(Date.UTC(2026, 6, 10, 18, 0, 0));
    expect(getBelgradeWallClockParts(summerSched.qfAtMs)).toMatchObject({
      year: 2026,
      month: 7,
      day: 11,
      hour: 18,
      minute: 0,
    });
  });

  it('selects top eligible clan (>= 5 members) per faculty, excludes starter rivals, and handles < 2 eligible clans', () => {
    const clans: ClanDoc[] = [
      // FTN #1 has only 4 members -> must be skipped in favor of FTN #2 (5 members)
      makeClan({ id: 'ftn_small', facultyId: 'ftn', points: 999, memberCount: 4 }),
      makeClan({ id: 'ftn_valid', facultyId: 'ftn', points: 500, memberCount: 5 }),
      makeClan({ id: 'ftn_third', facultyId: 'ftn', points: 450, memberCount: 8 }),
      // PMF starter rival ignored
      makeClan({ id: 'pmf_bot', facultyId: 'pmf', points: 900, memberCount: 10, isStarterRival: true }),
      makeClan({ id: 'pmf_valid', facultyId: 'pmf', points: 620, memberCount: 6 }),
    ];

    const seeds = selectPlayoffParticipants(clans);
    expect(seeds.map((s) => ({ seed: s.seed, clanId: s.clanId, points: s.points }))).toEqual([
      { seed: 1, clanId: 'pmf_valid', points: 620 },
      { seed: 2, clanId: 'ftn_valid', points: 500 },
    ]);

    // Only 1 eligible clan -> tournament is not held
    const sched = getWeeklyPlayoffSchedule(fakeNow);
    const notHeld = buildInitialPlayoffTournament(sched, [
      makeClan({ id: 'ftn_only', facultyId: 'ftn', points: 500, memberCount: 5 }),
      makeClan({ id: 'pmf_small', facultyId: 'pmf', points: 600, memberCount: 4 }),
    ]);
    expect(notHeld.status).toBe('not_held');
    expect(notHeld.matches).toHaveLength(0);
  });

  it('builds exact brackets with 1-8, 2-7, 3-6, 4-5 pairings and SF pairing for 2, 5, 8, and 10 clans (#9 and #10 excluded)', () => {
    const sched = getWeeklyPlayoffSchedule(fakeNow);
    const facIds = ['ftn', 'pmf', 'mfns', 'pfns', 'efns', 'ffns', 'pf', 'tfns', 'auns', 'fsfv'];

    // 2 clans
    const t2 = buildInitialPlayoffTournament(
      sched,
      facIds.slice(0, 2).map((fac, i) =>
        makeClan({ id: `c_${i + 1}`, facultyId: fac, points: 1000 - i * 50, memberCount: 5 }),
      ),
    );
    expect(t2.participants).toHaveLength(2);
    expect(t2.status).toBe('finals');
    const fin2 = t2.matches.find((m) => m.matchId === 'final_1')!;
    expect(fin2.clanAId).toBe('c_1');
    expect(fin2.clanBId).toBe('c_2');
    expect(fin2.bye).toBeFalsy();

    // 5 clans -> QF2 (#4 vs #5) real match; QF1 (#1), QF3 (#2), QF4 (#3) automatic byes
    const t5 = buildInitialPlayoffTournament(
      sched,
      facIds.slice(0, 5).map((fac, i) =>
        makeClan({ id: `c_${i + 1}`, facultyId: fac, points: 1000 - i * 50, memberCount: 5 }),
      ),
    );
    expect(t5.participants).toHaveLength(5);
    const qf1_5 = t5.matches.find((m) => m.matchId === 'qf_1')!;
    const qf2_5 = t5.matches.find((m) => m.matchId === 'qf_2')!;
    const qf3_5 = t5.matches.find((m) => m.matchId === 'qf_3')!;
    const qf4_5 = t5.matches.find((m) => m.matchId === 'qf_4')!;
    const sf1_5 = t5.matches.find((m) => m.matchId === 'sf_1')!;
    const sf2_5 = t5.matches.find((m) => m.matchId === 'sf_2')!;
    expect(qf1_5).toMatchObject({ bye: true, winnerClanId: 'c_1', status: 'completed' });
    expect(qf2_5).toMatchObject({ clanAId: 'c_4', clanBId: 'c_5', status: 'scheduled' });
    expect(qf2_5.bye).toBeFalsy();
    expect(qf3_5).toMatchObject({ bye: true, winnerClanId: 'c_2', status: 'completed' });
    expect(qf4_5).toMatchObject({ bye: true, winnerClanId: 'c_3', status: 'completed' });
    expect(sf1_5.clanAId).toBe('c_1'); // winner(1-8)
    expect(sf1_5.clanBId).toBe(''); // waiting winner(4-5)
    expect(sf2_5).toMatchObject({ clanAId: 'c_2', clanBId: 'c_3' }); // winner(2-7) vs winner(3-6)

    // 8 clans
    const t8 = buildInitialPlayoffTournament(
      sched,
      facIds.slice(0, 8).map((fac, i) =>
        makeClan({ id: `c_${i + 1}`, facultyId: fac, points: 1000 - i * 50, memberCount: 5 }),
      ),
    );
    expect(t8.participants).toHaveLength(8);
    expect(t8.matches.find((m) => m.matchId === 'qf_1')).toMatchObject({ clanAId: 'c_1', clanBId: 'c_8' });
    expect(t8.matches.find((m) => m.matchId === 'qf_2')).toMatchObject({ clanAId: 'c_4', clanBId: 'c_5' });
    expect(t8.matches.find((m) => m.matchId === 'qf_3')).toMatchObject({ clanAId: 'c_2', clanBId: 'c_7' });
    expect(t8.matches.find((m) => m.matchId === 'qf_4')).toMatchObject({ clanAId: 'c_3', clanBId: 'c_6' });

    // 10 clans -> #9 and #10 do not enter
    const t10 = buildInitialPlayoffTournament(
      sched,
      facIds.map((fac, i) =>
        makeClan({ id: `c_${i + 1}`, facultyId: fac, points: 1000 - i * 50, memberCount: 5 }),
      ),
    );
    expect(t10.participants).toHaveLength(8);
    const serialized = JSON.stringify(t10);
    expect(serialized).not.toContain('"c_9"');
    expect(serialized).not.toContain('"c_10"');
  });

  it('creates tournament and battles lazily and idempotently under concurrent requests', async () => {
    const facIds = ['ftn', 'pmf', 'mfns', 'pfns', 'efns', 'ffns', 'pf', 'tfns'];
    facIds.forEach((fac, idx) => {
      seedClanWithMembers(
        store,
        makeClan({ id: `c_${idx + 1}`, facultyId: fac, points: 800 - idx * 40, memberCount: 5 }),
      );
    });

    const responses = await Promise.all([
      api('/api/playoff/current', { method: 'GET' }),
      api('/api/playoff/current', { method: 'POST' }),
      api('/api/playoff/current', { method: 'GET' }),
      api('/api/playoff/current', { method: 'POST' }),
      api('/api/playoff/current', { method: 'GET' }),
      api('/api/playoff/current', { method: 'POST' }),
    ]);

    for (const r of responses) {
      expect(r.status).toBe(200);
    }
    const tournaments = responses.map((r) => r.data.tournament as PlayoffTournamentDoc);
    expect(tournaments.every((t) => t.id === '2026-W51')).toBe(true);
    expect(store.playoffs.size).toBe(1);
    expect(store.battles.size).toBe(4); // exactly 4 QF battles

    const battleIds = new Set(tournaments[0].matches.filter((m) => m.battleId).map((m) => m.battleId));
    expect(battleIds.size).toBe(4);
    for (const t of tournaments) {
      expect(t.matches.filter((m) => m.status === 'lineup')).toHaveLength(4);
    }
  });

  it('keeps cross-faculty playoff battle in lineup even with all 10 boards claimed until exact scheduled start time', async () => {
    const c1 = seedClanWithMembers(
      store,
      makeClan({ id: 'ftn_siit_y2', facultyId: 'ftn', points: 700, memberCount: 5 }),
    );
    const c2 = seedClanWithMembers(
      store,
      makeClan({ id: 'pmf_inf_y2', facultyId: 'pmf', points: 600, memberCount: 5 }),
    );

    // 2 clans go straight to Final at Saturday 20:00
    const init = await api('/api/playoff/current', { method: 'GET' });
    const tournament = init.data.tournament as PlayoffTournamentDoc;
    const finalMatch = tournament.matches.find((m) => m.matchId === 'final_1')!;
    expect(finalMatch.status).toBe('lineup');
    expect(finalMatch.battleId).toBeTruthy();
    const battleId = finalMatch.battleId!;

    // Claim all 10 boards (cross-faculty)
    for (let b = 1; b <= 5; b++) {
      const rA = await api('/api/battle/claim-board', {
        token: `token_${c1[b - 1]}`,
        body: { battleId, boardNumber: b },
      });
      expect(rA.status).toBe(200);
      const rB = await api('/api/battle/claim-board', {
        token: `token_${c2[b - 1]}`,
        body: { battleId, boardNumber: b },
      });
      expect(rB.status).toBe(200);
    }

    // Before Saturday 20:00, battle must STILL be in lineup (never start early)
    const beforeStart = store.battles.get(battleId)!;
    expect(beforeStart.isPlayoff).toBe(true);
    expect(beforeStart.status).toBe('lineup');

    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 19, 59);
    await api('/api/playoff/current', { method: 'GET' });
    expect(store.battles.get(battleId)!.status).toBe('lineup');

    // Game start must fail while battle is still in lineup
    const earlyBoards = Array.from(store.boards.get(battleId)!.values());
    const earlyMbBoard = earlyBoards.find((b) => b.gameType === 'moj_broj')!;
    const tooEarlyPlay = await api('/api/game/moj-broj/start', {
      token: `token_${c1[earlyMbBoard.boardNumber - 1]}`,
      body: { mode: 'battle', battleId, boardNumber: earlyMbBoard.boardNumber },
    });
    expect(tooEarlyPlay.status).toBe(400);

    // At Saturday 20:00 exact start time, lazy sync transitions battle to active for 30 min
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 20, 0);
    const activeRes = await api('/api/playoff/current', { method: 'GET' });
    expect(activeRes.status).toBe(200);
    const activeBattle = store.battles.get(battleId)!;
    expect(activeBattle.status).toBe('active');
    expect(activeBattle.startedAt).toBe(new Date(fakeNow).toISOString());
    expect(activeBattle.endsAt).toBe(new Date(fakeNow + BATTLE_ACTIVE_DURATION_MS).toISOString());
  });

  it('forfeits missing side cleanly, or advances higher seed when neither side fills 5 boards by round start', async () => {
    const c1 = seedClanWithMembers(
      store,
      makeClan({ id: 'clan_1', facultyId: 'ftn', points: 900, memberCount: 5 }),
    );
    seedClanWithMembers(
      store,
      makeClan({ id: 'clan_2', facultyId: 'pmf', points: 800, memberCount: 5 }),
    );
    seedClanWithMembers(
      store,
      makeClan({ id: 'clan_3', facultyId: 'mfns', points: 700, memberCount: 5 }),
    );
    const c4 = seedClanWithMembers(
      store,
      makeClan({ id: 'clan_4', facultyId: 'pfns', points: 600, memberCount: 5 }),
    );

    const t0 = (await api('/api/playoff/current')).data.tournament as PlayoffTournamentDoc;
    // 4 clans: SF1 is #1 vs #4 (clan_1 vs clan_4), SF2 is #2 vs #3 (clan_2 vs clan_3)
    const sf1 = t0.matches.find((m) => m.matchId === 'sf_1')!;
    const sf2 = t0.matches.find((m) => m.matchId === 'sf_2')!;
    expect(sf1.clanAId).toBe('clan_1');
    expect(sf1.clanBId).toBe('clan_4');
    expect(sf2.clanAId).toBe('clan_2');
    expect(sf2.clanBId).toBe('clan_3');

    // In SF1, only clan_4 fills all 5 boards; higher seed clan_1 fills only 2 boards
    for (let b = 1; b <= 2; b++) {
      await api('/api/battle/claim-board', {
        token: `token_${c1[b - 1]}`,
        body: { battleId: sf1.battleId, boardNumber: b },
      });
    }
    for (let b = 1; b <= 5; b++) {
      await api('/api/battle/claim-board', {
        token: `token_${c4[b - 1]}`,
        body: { battleId: sf1.battleId, boardNumber: b },
      });
    }
    // In SF2, NEITHER clan fills 5 boards

    // Advance clock to Saturday 19:00 (SF scheduled start)
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 19, 0);
    const res = await api('/api/playoff/current', { method: 'GET' });
    const t1 = res.data.tournament as PlayoffTournamentDoc;

    const sf1After = t1.matches.find((m) => m.matchId === 'sf_1')!;
    const sf2After = t1.matches.find((m) => m.matchId === 'sf_2')!;
    const finAfter = t1.matches.find((m) => m.matchId === 'final_1')!;

    expect(sf1After.status).toBe('completed');
    expect(sf1After.forfeit).toBe(true);
    expect(sf1After.forfeitReason).toBeTruthy();
    expect(sf1After.winnerClanId).toBe('clan_4'); // complete lineup beats incomplete higher seed!

    expect(sf2After.status).toBe('completed');
    expect(sf2After.forfeit).toBe(true);
    expect(sf2After.forfeitReason).toBeTruthy();
    expect(sf2After.winnerClanId).toBe('clan_2'); // higher seed #2 beats #3 when neither filled 5 boards!

    // Final is immediately created in lineup between clan_4 and clan_2
    expect(finAfter.clanAId).toBe('clan_4');
    expect(finAfter.clanBId).toBe('clan_2');
    expect(finAfter.status).toBe('lineup');
    expect(finAfter.battleId).toBeTruthy();
  });

  it('resolves tied battle in favor of higher-seeded clan', async () => {
    const c1 = seedClanWithMembers(
      store,
      makeClan({ id: 'seed_top', facultyId: 'ftn', points: 950, memberCount: 5 }),
    );
    const c2 = seedClanWithMembers(
      store,
      makeClan({ id: 'seed_low', facultyId: 'pmf', points: 500, memberCount: 5 }),
    );

    const t0 = (await api('/api/playoff/current')).data.tournament as PlayoffTournamentDoc;
    const fin = t0.matches.find((m) => m.matchId === 'final_1')!;
    const battleId = fin.battleId!;

    for (let b = 1; b <= 5; b++) {
      await api('/api/battle/claim-board', {
        token: `token_${c1[b - 1]}`,
        body: { battleId, boardNumber: b },
      });
      await api('/api/battle/claim-board', {
        token: `token_${c2[b - 1]}`,
        body: { battleId, boardNumber: b },
      });
    }

    // Start Final at Saturday 20:00, play nothing so it's 0:0 draw after 30 min + 5s grace
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 20, 0);
    await api('/api/playoff/current');
    expect(store.battles.get(battleId)!.status).toBe('active');

    fakeNow += BATTLE_ACTIVE_DURATION_MS + BATTLE_END_GRACE_MS + 1000;
    const endRes = await api('/api/playoff/current');
    const tEnd = endRes.data.tournament as PlayoffTournamentDoc;
    const finEnd = tEnd.matches.find((m) => m.matchId === 'final_1')!;

    expect(tEnd.status).toBe('completed');
    expect(finEnd.winnerClanId).toBe('seed_top');
    expect(finEnd.tiebreakHigherSeed).toBe(true);
    expect(tEnd.championClanId).toBe('seed_top');
    expect(store.battles.get(battleId)!.tiebreakReason).toBeTruthy();
  });

  it('plays real games, advances winner across rounds, and awards prizes & faculty crown strictly once', async () => {
    const c1 = seedClanWithMembers(
      store,
      makeClan({ id: 'c1_ftn', facultyId: 'ftn', points: 900, memberCount: 5, name: 'FTN Asovi' }),
    );
    const c2 = seedClanWithMembers(
      store,
      makeClan({ id: 'c2_pmf', facultyId: 'pmf', points: 800, memberCount: 5, name: 'PMF Kvant' }),
    );
    const c3 = seedClanWithMembers(
      store,
      makeClan({ id: 'c3_mfns', facultyId: 'mfns', points: 700, memberCount: 5, name: 'Medicina Elite' }),
    );
    const c4 = seedClanWithMembers(
      store,
      makeClan({ id: 'c4_pfns', facultyId: 'pfns', points: 600, memberCount: 5, name: 'Pravni Orlovi' }),
    );

    const t0 = (await api('/api/playoff/current')).data.tournament as PlayoffTournamentDoc;
    const sf1 = t0.matches.find((m) => m.matchId === 'sf_1')!; // c1 vs c4
    const sf2 = t0.matches.find((m) => m.matchId === 'sf_2')!; // c2 vs c3

    // Fill both SF lineups before Saturday 19:00
    for (let b = 1; b <= 5; b++) {
      await api('/api/battle/claim-board', {
        token: `token_${c1[b - 1]}`,
        body: { battleId: sf1.battleId, boardNumber: b },
      });
      await api('/api/battle/claim-board', {
        token: `token_${c4[b - 1]}`,
        body: { battleId: sf1.battleId, boardNumber: b },
      });
      await api('/api/battle/claim-board', {
        token: `token_${c2[b - 1]}`,
        body: { battleId: sf2.battleId, boardNumber: b },
      });
      await api('/api/battle/claim-board', {
        token: `token_${c3[b - 1]}`,
        body: { battleId: sf2.battleId, boardNumber: b },
      });
    }

    // Start SF at Saturday 19:00
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 19, 0);
    await api('/api/playoff/current');

    // In SF1, c4 plays its Moj broj board and scores points while c1 submits nothing -> c4 beats #1!
    const sf1Boards = Array.from(store.boards.get(sf1.battleId!)!.values());
    const sf1MbBoard = sf1Boards.find((b) => b.gameType === 'moj_broj')!;
    const sf1Player = c4[sf1MbBoard.boardNumber - 1];
    const mbStart = await api('/api/game/moj-broj/start', {
      token: `token_${sf1Player}`,
      body: { mode: 'battle', battleId: sf1.battleId, boardNumber: sf1MbBoard.boardNumber },
    });
    expect(mbStart.status).toBe(200);
    const numbers = mbStart.data.numbers as number[];
    const mbSubmit = await api('/api/game/moj-broj/submit', {
      token: `token_${sf1Player}`,
      body: { sessionId: mbStart.data.sessionId, expression: `${numbers[0]} + ${numbers[1]}` },
    });
    expect(mbSubmit.status).toBe(200);
    const boardSettle = await api('/api/battle/submit-board', {
      token: `token_${sf1Player}`,
      body: {
        battleId: sf1.battleId,
        boardNumber: sf1MbBoard.boardNumber,
        sessionId: mbStart.data.sessionId,
      },
    });
    expect(boardSettle.status).toBe(200);

    // Finish SF 30m + 5s -> SF1 won by c4, SF2 won by c2 (higher seed tiebreak)
    fakeNow += BATTLE_ACTIVE_DURATION_MS + BATTLE_END_GRACE_MS + 1000;
    const postSf = (await api('/api/playoff/current')).data.tournament as PlayoffTournamentDoc;
    expect(postSf.status).toBe('finals');
    const finalMatch = postSf.matches.find((m) => m.matchId === 'final_1')!;
    expect(finalMatch.clanAId).toBe('c4_pfns');
    expect(finalMatch.clanBId).toBe('c2_pmf');
    expect(finalMatch.status).toBe('lineup');

    // Fill Final boards before 20:00
    for (let b = 1; b <= 5; b++) {
      await api('/api/battle/claim-board', {
        token: `token_${c4[b - 1]}`,
        body: { battleId: finalMatch.battleId, boardNumber: b },
      });
      await api('/api/battle/claim-board', {
        token: `token_${c2[b - 1]}`,
        body: { battleId: finalMatch.battleId, boardNumber: b },
      });
    }

    // Start Final at 20:00, c4 plays its Moj broj board & wins
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 20, 0);
    await api('/api/playoff/current');

    const finBoards = Array.from(store.boards.get(finalMatch.battleId!)!.values());
    const finMbBoard = finBoards.find((b) => b.gameType === 'moj_broj')!;
    const finPlayer = c4[finMbBoard.boardNumber - 1];
    const finStart = await api('/api/game/moj-broj/start', {
      token: `token_${finPlayer}`,
      body: { mode: 'battle', battleId: finalMatch.battleId, boardNumber: finMbBoard.boardNumber },
    });
    expect(finStart.status).toBe(200);
    const finNumbers = finStart.data.numbers as number[];
    const finSubmit = await api('/api/game/moj-broj/submit', {
      token: `token_${finPlayer}`,
      body: {
        sessionId: finStart.data.sessionId,
        expression: `${finNumbers[0]} + ${finNumbers[1]}`,
      },
    });
    expect(finSubmit.status).toBe(200);
    const finSettle = await api('/api/battle/submit-board', {
      token: `token_${finPlayer}`,
      body: {
        battleId: finalMatch.battleId,
        boardNumber: finMbBoard.boardNumber,
        sessionId: finStart.data.sessionId,
      },
    });
    expect(finSettle.status).toBe(200);

    // End Final -> champion = c4_pfns (+100), runner-up = c2_pmf (+40), SF losers = c1_ftn (+15), c3_mfns (+15)
    fakeNow += BATTLE_ACTIVE_DURATION_MS + BATTLE_END_GRACE_MS + 1000;
    const completedRes = await api('/api/playoff/current');
    const completed = completedRes.data.tournament as PlayoffTournamentDoc;

    expect(completed.status).toBe('completed');
    expect(completed.championClanId).toBe('c4_pfns');
    expect(completed.runnerUpClanId).toBe('c2_pmf');
    expect(completed.prizesAwarded).toBe(true);

    expect(store.clans.get('c4_pfns')!.points).toBe(600 + PLAYOFF_PRIZES.winner);
    expect(store.clans.get('c2_pmf')!.points).toBe(800 + PLAYOFF_PRIZES.runnerUp);
    expect(store.clans.get('c1_ftn')!.points).toBe(900 + PLAYOFF_PRIZES.semifinalist);
    expect(store.clans.get('c3_mfns')!.points).toBe(700 + PLAYOFF_PRIZES.semifinalist);

    // Faculty crown set to next Friday 20:00
    const pfnsFac = store.faculties.get('pfns')!;
    expect(pfnsFac.topClanId).toBe('c4_pfns');
    expect(pfnsFac.topClanName).toBe('Pravni Orlovi');
    expect(pfnsFac.currentCrownUntil).toBe(completed.nextLockAt);

    // Repeated syncs never double-award prizes
    for (let i = 0; i < 4; i++) {
      await api('/api/playoff/current', { method: i % 2 === 0 ? 'GET' : 'POST' });
    }
    expect(store.clans.get('c4_pfns')!.points).toBe(600 + PLAYOFF_PRIZES.winner);
    expect(store.clans.get('c2_pmf')!.points).toBe(800 + PLAYOFF_PRIZES.runnerUp);
    expect(store.clans.get('c1_ftn')!.points).toBe(900 + PLAYOFF_PRIZES.semifinalist);
    expect(store.clans.get('c3_mfns')!.points).toBe(700 + PLAYOFF_PRIZES.semifinalist);
  });

  it('enforces client read-only access on playoff_tournaments in firestore.rules', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    expect(rules).toMatch(
      /match \/playoff_tournaments\/\{tournamentId\}[\s\S]*allow get: if isValidId\(tournamentId\);[\s\S]*allow list: if true;[\s\S]*allow write: if false;/,
    );
  });
});
