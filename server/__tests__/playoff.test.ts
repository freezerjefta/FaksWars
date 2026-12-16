import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import * as esbuild from 'esbuild';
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
  PLAYOFF_MIN_LINEUP_MS,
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
      api('/api/playoff/current', { method: 'POST', token: 'token_admin' }),
      api('/api/playoff/current', { method: 'POST', token: 'token_admin' }),
      api('/api/playoff/current', { method: 'POST', token: 'token_admin' }),
      api('/api/playoff/current', { method: 'POST', token: 'token_admin' }),
      api('/api/playoff/current', { method: 'GET' }),
      api('/api/playoff/current', { method: 'GET' }),
    ]);

    for (const r of responses) {
      expect(r.status).toBe(200);
    }
    const tournaments = responses.slice(0, 4).map((r) => r.data.tournament as PlayoffTournamentDoc);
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
    const init = await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });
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
    await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });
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
    const activeRes = await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });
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

    const t0 = (await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` }))
      .data.tournament as PlayoffTournamentDoc;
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
    const res = await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });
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

    const t0 = (await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` }))
      .data.tournament as PlayoffTournamentDoc;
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
    await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });
    expect(store.battles.get(battleId)!.status).toBe('active');

    fakeNow += BATTLE_ACTIVE_DURATION_MS + BATTLE_END_GRACE_MS + 1000;
    const endRes = await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });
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

    const t0 = (await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` }))
      .data.tournament as PlayoffTournamentDoc;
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
    await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });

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
    const postSf = (await api('/api/playoff/current', { method: 'POST', token: `token_${c4[0]}` }))
      .data.tournament as PlayoffTournamentDoc;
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
    await api('/api/playoff/current', { method: 'POST', token: `token_${c4[0]}` });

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
    const completedRes = await api('/api/playoff/current', { method: 'POST', token: `token_${c4[0]}` });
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
      await api('/api/playoff/current',
        i % 2 === 0 ? { method: 'GET' } : { method: 'POST', token: `token_${c4[0]}` },
      );
    }
    expect(store.clans.get('c4_pfns')!.points).toBe(600 + PLAYOFF_PRIZES.winner);
    expect(store.clans.get('c2_pmf')!.points).toBe(800 + PLAYOFF_PRIZES.runnerUp);
    expect(store.clans.get('c1_ftn')!.points).toBe(900 + PLAYOFF_PRIZES.semifinalist);
    expect(store.clans.get('c3_mfns')!.points).toBe(700 + PLAYOFF_PRIZES.semifinalist);
  });

  it('keeps GET /api/playoff/current read-only & unauthenticated while requiring auth + rate limit on POST /api/playoff/current', async () => {
    const c1 = seedClanWithMembers(
      store,
      makeClan({ id: 'ro_ftn', facultyId: 'ftn', points: 900, memberCount: 5 }),
    );
    seedClanWithMembers(
      store,
      makeClan({ id: 'ro_pmf', facultyId: 'pmf', points: 800, memberCount: 5 }),
    );

    // GET without token reads empty/upcoming shell and does NOT create tournament or battles
    const getBefore = await api('/api/playoff/current', { method: 'GET' });
    expect(getBefore.status).toBe(200);
    expect((getBefore.data.tournament as PlayoffTournamentDoc).status).toBe('upcoming');
    expect(store.playoffs.size).toBe(0);
    expect(store.battles.size).toBe(0);

    // POST without token is rejected with 401
    const postUnauth = await api('/api/playoff/current', { method: 'POST' });
    expect(postUnauth.status).toBe(401);
    expect(store.playoffs.size).toBe(0);

    // POST with auth creates the tournament
    const postAuth = await api('/api/playoff/current', {
      method: 'POST',
      token: `token_${c1[0]}`,
    });
    expect(postAuth.status).toBe(200);
    expect((postAuth.data.tournament as PlayoffTournamentDoc).status).toBe('finals');
    expect(store.battles.size).toBe(1);

    // Even past Saturday 20:00, unauthenticated GET only reads DB without triggering forfeit/sync
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 20, 5);
    const getAfterDeadline = await api('/api/playoff/current', { method: 'GET' });
    expect(getAfterDeadline.status).toBe(200);
    expect((getAfterDeadline.data.tournament as PlayoffTournamentDoc).status).toBe('finals');
    const fin = (getAfterDeadline.data.tournament as PlayoffTournamentDoc).matches.find(
      (m) => m.matchId === 'final_1',
    )!;
    expect(fin.status).toBe('lineup');

    // Dedicated rate-limit check on POST /api/playoff/current (30/min)
    const rlApp = createApiApp({ auth: authVerifier, store, now: () => fakeNow });
    const rlServer = http.createServer(rlApp);
    await new Promise<void>((resolve) => rlServer.listen(0, '127.0.0.1', resolve));
    const rlPort = (rlServer.address() as { port: number }).port;
    try {
      let lastStatus = 200;
      for (let i = 0; i < 31; i++) {
        const res = await fetch(`http://127.0.0.1:${rlPort}/api/playoff/current`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer token_rate_tester',
          },
          body: '{}',
        });
        lastStatus = res.status;
      }
      expect(lastStatus).toBe(429);
    } finally {
      await new Promise<void>((resolve, reject) => rlServer.close((e) => (e ? reject(e) : resolve())));
    }
  });

  it('triggers syncCurrentPlayoff from claim/unclaim/start/submit/finalize on playoff battles and creates next round battle immediately', async () => {
    const c1 = seedClanWithMembers(
      store,
      makeClan({ id: 'sync_c1', facultyId: 'ftn', points: 900, memberCount: 5 }),
    );
    const c2 = seedClanWithMembers(
      store,
      makeClan({ id: 'sync_c2', facultyId: 'pmf', points: 800, memberCount: 5 }),
    );
    const c3 = seedClanWithMembers(
      store,
      makeClan({ id: 'sync_c3', facultyId: 'mfns', points: 700, memberCount: 5 }),
    );
    const c4 = seedClanWithMembers(
      store,
      makeClan({ id: 'sync_c4', facultyId: 'pfns', points: 600, memberCount: 5 }),
    );

    const t0 = (await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` }))
      .data.tournament as PlayoffTournamentDoc;
    const sf1 = t0.matches.find((m) => m.matchId === 'sf_1')!; // c1 vs c4
    const sf2 = t0.matches.find((m) => m.matchId === 'sf_2')!; // c2 vs c3

    // Claim & unclaim on sf_1 work before 19:00 and reclaim
    await api('/api/battle/claim-board', {
      token: `token_${c1[0]}`,
      body: { battleId: sf1.battleId, boardNumber: 1 },
    });
    const uncl = await api('/api/battle/unclaim-board', {
      token: `token_${c1[0]}`,
      body: { battleId: sf1.battleId, boardNumber: 1 },
    });
    expect(uncl.status).toBe(200);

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

    // Advance to 19:00 WITHOUT calling /api/playoff/current; start game on sf_1 (getBattleStartEligibility)
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 19, 0);
    const sf1Boards = Array.from(store.boards.get(sf1.battleId!)!.values());
    const sf1MbBoard = sf1Boards.find((b) => b.gameType === 'moj_broj')!;
    const sf1Start = await api('/api/game/moj-broj/start', {
      token: `token_${c1[sf1MbBoard.boardNumber - 1]}`,
      body: { mode: 'battle', battleId: sf1.battleId, boardNumber: sf1MbBoard.boardNumber },
    });
    expect(sf1Start.status).toBe(200);
    expect(store.battles.get(sf1.battleId!)!.status).toBe('active');

    // Submit c1's winning score on sf_1 Moj Broj
    const sf1Nums = sf1Start.data.numbers as number[];
    await api('/api/game/moj-broj/submit', {
      token: `token_${c1[sf1MbBoard.boardNumber - 1]}`,
      body: { sessionId: sf1Start.data.sessionId, expression: `${sf1Nums[0]} + ${sf1Nums[1]}` },
    });
    await api('/api/battle/submit-board', {
      token: `token_${c1[sf1MbBoard.boardNumber - 1]}`,
      body: {
        battleId: sf1.battleId,
        boardNumber: sf1MbBoard.boardNumber,
        sessionId: sf1Start.data.sessionId,
      },
    });

    // Activate sf_2 via claim-board check past 19:00 (returns 400 because lineup closed, after syncing sf_2 to active)
    const lateClaim = await api('/api/battle/claim-board', {
      token: `token_${c2[0]}`,
      body: { battleId: sf2.battleId, boardNumber: 1 },
    });
    expect(lateClaim.status).toBe(400);
    expect(store.battles.get(sf2.battleId!)!.status).toBe('active');

    // Advance past 30m + 5s grace and finalize sf_1 ONLY via /api/battle/finalize (no /api/playoff/current!)
    fakeNow += BATTLE_ACTIVE_DURATION_MS + BATTLE_END_GRACE_MS + 1000;
    const finSf1 = await api('/api/battle/finalize', {
      token: `token_${c1[0]}`,
      body: { battleId: sf1.battleId },
    });
    expect(finSf1.status).toBe(200);
    expect(finSf1.data.finalized).toBe(true);
    // Final battle is created immediately when BOTH SF winners are resolved inside sync!
    // Because syncCurrentPlayoff ran on sf_1 finalize and sf_2 was also past endsAt + 5s,
    // both SFs finalized and Final was created right away!
    const tAfter = (await api('/api/playoff/current', { method: 'GET' }))
      .data.tournament as PlayoffTournamentDoc;
    expect(tAfter.status).toBe('finals');
    const finalMatch = tAfter.matches.find((m) => m.matchId === 'final_1')!;
    expect(finalMatch.clanAId).toBe('sync_c1');
    expect(finalMatch.clanBId).toBe('sync_c2');
    expect(finalMatch.status).toBe('lineup');
    expect(finalMatch.battleId).toBeTruthy();
    expect(store.battles.has(finalMatch.battleId!)).toBe(true);

    // Also verify early completion via submit-board creates next-round battle immediately:
    // Make a fresh 4-clan playoff where SF1 finishes by finalize early and SF2 finishes on 3rd board win via submit-board
    store.resetAll();
    fakeNow = belgradeLocalToUtcMs(2026, 12, 18, 20, 5);
    const d1 = seedClanWithMembers(store, makeClan({ id: 'sb_1', facultyId: 'ftn', points: 900 }));
    const d2 = seedClanWithMembers(store, makeClan({ id: 'sb_2', facultyId: 'pmf', points: 800 }));
    const d3 = seedClanWithMembers(store, makeClan({ id: 'sb_3', facultyId: 'mfns', points: 700 }));
    const d4 = seedClanWithMembers(store, makeClan({ id: 'sb_4', facultyId: 'pfns', points: 600 }));
    const tSub = (await api('/api/playoff/current', { method: 'POST', token: `token_${d1[0]}` }))
      .data.tournament as PlayoffTournamentDoc;
    const s1 = tSub.matches.find((m) => m.matchId === 'sf_1')!;
    const s2 = tSub.matches.find((m) => m.matchId === 'sf_2')!;
    for (let b = 1; b <= 5; b++) {
      await api('/api/battle/claim-board', { token: `token_${d1[b - 1]}`, body: { battleId: s1.battleId, boardNumber: b } });
      await api('/api/battle/claim-board', { token: `token_${d4[b - 1]}`, body: { battleId: s1.battleId, boardNumber: b } });
      await api('/api/battle/claim-board', { token: `token_${d2[b - 1]}`, body: { battleId: s2.battleId, boardNumber: b } });
      await api('/api/battle/claim-board', { token: `token_${d3[b - 1]}`, body: { battleId: s2.battleId, boardNumber: b } });
    }
    // Start both at 19:00 via finalize/start
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 19, 0);
    await api('/api/battle/finalize', { token: `token_${d1[0]}`, body: { battleId: s1.battleId } });
    expect(store.battles.get(s1.battleId!)!.status).toBe('active');
    expect(store.battles.get(s2.battleId!)!.status).toBe('active');

    // Play 3 MojBroj/Slagalica/Skocko/Spojnice/Asocijacije? Easier: have d2 win 3 boards by resolving 3 boards in s2
    // Wait: simulate s1 completed by forfeit check? We already can finish 3 boards of s2 via real game starts + submits!
    const s2Boards = Array.from(store.boards.get(s2.battleId!)!.values());
    for (const bd of s2Boards.slice(0, 3)) {
      const pWin = d2[bd.boardNumber - 1];
      const pLose = d3[bd.boardNumber - 1];
      const gEndpoint = bd.gameType === 'moj_broj' ? 'moj-broj' : bd.gameType;
      const winStart = await api(`/api/game/${gEndpoint}/start`, {
        token: `token_${pWin}`,
        body: { mode: 'battle', battleId: s2.battleId, boardNumber: bd.boardNumber },
      });
      const loseStart = await api(`/api/game/${gEndpoint}/start`, {
        token: `token_${pLose}`,
        body: { mode: 'battle', battleId: s2.battleId, boardNumber: bd.boardNumber },
      });
      // Give pWin points > 0 where needed or advance time cleanly; even simpler: resolve all 5 boards on s1 first via forfeit? No, resolve 1..5 with finish
      if (bd.gameType === 'moj_broj') {
        const nums = winStart.data.numbers as number[];
        await api('/api/game/moj-broj/submit', { token: `token_${pWin}`, body: { sessionId: winStart.data.sessionId, expression: `${nums[0]} + ${nums[1]}` } });
        await api('/api/game/moj-broj/submit', { token: `token_${pLose}`, body: { sessionId: loseStart.data.sessionId, expression: '1' } });
      } else if (bd.gameType === 'skocko') {
        await api('/api/game/skocko/finish', { token: `token_${pWin}`, body: { sessionId: winStart.data.sessionId } });
        await api('/api/game/skocko/finish', { token: `token_${pLose}`, body: { sessionId: loseStart.data.sessionId } });
      } else {
        const finishUrl = bd.gameType === 'slagalica' ? '/api/game/slagalica/submit' : `/api/game/${gEndpoint}/finish`;
        await api(finishUrl, { token: `token_${pWin}`, body: { sessionId: winStart.data.sessionId, ...(bd.gameType === 'slagalica' ? { word: '' } : {}) } });
        await api(finishUrl, { token: `token_${pLose}`, body: { sessionId: loseStart.data.sessionId, ...(bd.gameType === 'slagalica' ? { word: '' } : {}) } });
      }
      await api('/api/battle/submit-board', {
        token: `token_${pWin}`,
        body: { battleId: s2.battleId, boardNumber: bd.boardNumber, sessionId: winStart.data.sessionId },
      });
      await api('/api/battle/submit-board', {
        token: `token_${pLose}`,
        body: { battleId: s2.battleId, boardNumber: bd.boardNumber, sessionId: loseStart.data.sessionId },
      });
    }
    // Check that submitting the remaining boards on s2 up to 5 completes s2 without waiting 30m
    for (const bd of s2Boards.slice(3)) {
      const pWin = d2[bd.boardNumber - 1];
      const pLose = d3[bd.boardNumber - 1];
      const gEndpoint = bd.gameType === 'moj_broj' ? 'moj-broj' : bd.gameType;
      const winStart = await api(`/api/game/${gEndpoint}/start`, {
        token: `token_${pWin}`,
        body: { mode: 'battle', battleId: s2.battleId, boardNumber: bd.boardNumber },
      });
      const loseStart = await api(`/api/game/${gEndpoint}/start`, {
        token: `token_${pLose}`,
        body: { mode: 'battle', battleId: s2.battleId, boardNumber: bd.boardNumber },
      });
      if (bd.gameType === 'moj_broj') {
        const nums = winStart.data.numbers as number[];
        await api('/api/game/moj-broj/submit', { token: `token_${pWin}`, body: { sessionId: winStart.data.sessionId, expression: `${nums[0]} + ${nums[1]}` } });
        await api('/api/game/moj-broj/submit', { token: `token_${pLose}`, body: { sessionId: loseStart.data.sessionId, expression: '1' } });
      } else {
        const finishUrl = bd.gameType === 'slagalica' ? '/api/game/slagalica/submit' : `/api/game/${gEndpoint}/finish`;
        await api(finishUrl, { token: `token_${pWin}`, body: { sessionId: winStart.data.sessionId, ...(bd.gameType === 'slagalica' ? { word: '' } : {}) } });
        await api(finishUrl, { token: `token_${pLose}`, body: { sessionId: loseStart.data.sessionId, ...(bd.gameType === 'slagalica' ? { word: '' } : {}) } });
      }
      await api('/api/battle/submit-board', {
        token: `token_${pWin}`,
        body: { battleId: s2.battleId, boardNumber: bd.boardNumber, sessionId: winStart.data.sessionId },
      });
      await api('/api/battle/submit-board', {
        token: `token_${pLose}`,
        body: { battleId: s2.battleId, boardNumber: bd.boardNumber, sessionId: loseStart.data.sessionId },
      });
    }
    expect(store.battles.get(s2.battleId!)!.status).toBe('completed');
    // Now finish s1 via timeout finalize (both winners known -> final created immediately by finalize)
    fakeNow += BATTLE_ACTIVE_DURATION_MS + BATTLE_END_GRACE_MS + 1000;
    await api('/api/battle/finalize', { token: `token_${d1[0]}`, body: { battleId: s1.battleId } });
    const postSubFin = (await api('/api/playoff/current', { method: 'GET' }))
      .data.tournament as PlayoffTournamentDoc;
    const finCreated = postSubFin.matches.find((m) => m.matchId === 'final_1')!;
    expect(finCreated.status).toBe('lineup');
    expect(finCreated.battleId).toBeTruthy();
    expect(store.battles.has(finCreated.battleId!)).toBe(true);
  });

  it('grants full 30 minutes when playoff match activates late after scheduledStartAt', async () => {
    const c1 = seedClanWithMembers(
      store,
      makeClan({ id: 'late_c1', facultyId: 'ftn', points: 900 }),
    );
    const c2 = seedClanWithMembers(
      store,
      makeClan({ id: 'late_c2', facultyId: 'pmf', points: 800 }),
    );

    const t0 = (await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` }))
      .data.tournament as PlayoffTournamentDoc;
    const fin = t0.matches.find((m) => m.matchId === 'final_1')!;
    const battleId = fin.battleId!;

    for (let b = 1; b <= 5; b++) {
      await api('/api/battle/claim-board', { token: `token_${c1[b - 1]}`, body: { battleId, boardNumber: b } });
      await api('/api/battle/claim-board', { token: `token_${c2[b - 1]}`, body: { battleId, boardNumber: b } });
    }

    // Activate 25 minutes late (Saturday 20:25 instead of 20:00)
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 20, 25);
    const syncRes = await api('/api/playoff/current', {
      method: 'POST',
      token: `token_${c1[0]}`,
    });
    expect(syncRes.status).toBe(200);

    const lateBattle = store.battles.get(battleId)!;
    expect(lateBattle.status).toBe('active');
    expect(lateBattle.startedAt).toBe(new Date(fakeNow).toISOString());
    expect(lateBattle.endsAt).toBe(new Date(fakeNow + BATTLE_ACTIVE_DURATION_MS).toISOString());

    // At 20:45 (past nominal 20:30, but 10 min left of actual 20:55 end), player can start & submit
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 20, 45);
    const boards = Array.from(store.boards.get(battleId)!.values());
    const mbBoard = boards.find((b) => b.gameType === 'moj_broj')!;
    const startRes = await api('/api/game/moj-broj/start', {
      token: `token_${c1[mbBoard.boardNumber - 1]}`,
      body: { mode: 'battle', battleId, boardNumber: mbBoard.boardNumber },
    });
    expect(startRes.status).toBe(200);
    const nums = startRes.data.numbers as number[];
    const submitRes = await api('/api/game/moj-broj/submit', {
      token: `token_${c1[mbBoard.boardNumber - 1]}`,
      body: { sessionId: startRes.data.sessionId, expression: `${nums[0]} + ${nums[1]}` },
    });
    expect(submitRes.status).toBe(200);
  });

  it('shifts scheduledStartAt by +10 min when next-round match is created < 10 min before or after nominal round start', async () => {
    const c1 = seedClanWithMembers(store, makeClan({ id: 'sh_1', facultyId: 'ftn', points: 900 }));
    const c2 = seedClanWithMembers(store, makeClan({ id: 'sh_2', facultyId: 'pmf', points: 800 }));
    const c3 = seedClanWithMembers(store, makeClan({ id: 'sh_3', facultyId: 'mfns', points: 700 }));
    const c4 = seedClanWithMembers(store, makeClan({ id: 'sh_4', facultyId: 'pfns', points: 600 }));

    const t0 = (await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` }))
      .data.tournament as PlayoffTournamentDoc;
    const sf1 = t0.matches.find((m) => m.matchId === 'sf_1')!;
    const sf2 = t0.matches.find((m) => m.matchId === 'sf_2')!;

    for (let b = 1; b <= 5; b++) {
      await api('/api/battle/claim-board', { token: `token_${c1[b - 1]}`, body: { battleId: sf1.battleId, boardNumber: b } });
      await api('/api/battle/claim-board', { token: `token_${c4[b - 1]}`, body: { battleId: sf1.battleId, boardNumber: b } });
      await api('/api/battle/claim-board', { token: `token_${c2[b - 1]}`, body: { battleId: sf2.battleId, boardNumber: b } });
      await api('/api/battle/claim-board', { token: `token_${c3[b - 1]}`, body: { battleId: sf2.battleId, boardNumber: b } });
    }

    // Start SF late at 19:25 (so endsAt = 19:55)
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 19, 25);
    await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });

    // Finish SF at 19:55:06 (4 min 54 sec before Final nominal 20:00 -> < 10 min!)
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 19, 55, 6);
    const createdAtMs = fakeNow;
    const resAt1955 = await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });
    const tAt1955 = resAt1955.data.tournament as PlayoffTournamentDoc;
    const finalCreated = tAt1955.matches.find((m) => m.matchId === 'final_1')!;

    const expectedShiftedMs = createdAtMs + PLAYOFF_MIN_LINEUP_MS;
    expect(finalCreated.status).toBe('lineup');
    expect(finalCreated.scheduledStartAt).toBe(new Date(expectedShiftedMs).toISOString());
    expect(finalCreated.windowLabel).toBe('Subota 20:05');
    expect(store.battles.get(finalCreated.battleId!)!.lineupExpiresAt).toBe(
      new Date(expectedShiftedMs).toISOString(),
    );

    // At nominal Final start 20:00, match MUST NOT forfeit — clans can still claim boards!
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 20, 0);
    const resAt2000 = await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });
    const finalAt2000 = (resAt2000.data.tournament as PlayoffTournamentDoc).matches.find(
      (m) => m.matchId === 'final_1',
    )!;
    expect(finalAt2000.status).toBe('lineup');
    expect(finalAt2000.forfeit).toBeFalsy();

    // Claim only on champion side at 20:02 (within shifted lineup window)
    fakeNow = belgradeLocalToUtcMs(2026, 12, 19, 20, 2);
    const claimBeforeShifted = await api('/api/battle/claim-board', {
      token: `token_${c1[0]}`,
      body: { battleId: finalCreated.battleId, boardNumber: 1 },
    });
    expect(claimBeforeShifted.status).toBe(200);

    // Only once shifted start time (20:05:06) passes does forfeit occur
    fakeNow = expectedShiftedMs + 1000;
    const resAfterShift = await api('/api/playoff/current', { method: 'POST', token: `token_${c1[0]}` });
    const finalAfterShift = (resAfterShift.data.tournament as PlayoffTournamentDoc).matches.find(
      (m) => m.matchId === 'final_1',
    )!;
    expect(finalAfterShift.status).toBe('completed');
    expect(finalAfterShift.forfeit).toBe(true);
  });

  it('verifies api/index.mjs is freshly built from current server/vercelHandler.ts source', async () => {
    const apiBundlePath = path.resolve(process.cwd(), 'api/index.mjs');
    const existingBytes = fs.readFileSync(apiBundlePath);
    const existingHash = crypto.createHash('sha256').update(existingBytes).digest('hex');

    const built = await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'server/vercelHandler.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: apiBundlePath,
      write: false,
    });
    const builtBytes = built.outputFiles[0]?.contents;
    expect(builtBytes).toBeDefined();
    const freshHash = crypto.createHash('sha256').update(builtBytes!).digest('hex');

    expect(existingHash).toBe(freshHash);
  });

  it('enforces client read-only access on playoff_tournaments in firestore.rules', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    expect(rules).toMatch(
      /match \/playoff_tournaments\/\{tournamentId\}[\s\S]*allow get: if isValidId\(tournamentId\);[\s\S]*allow list: if true;[\s\S]*allow write: if false;/,
    );
  });
});
