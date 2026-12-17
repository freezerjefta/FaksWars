import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  BattleBoardDoc,
  ClanDoc,
  FacultyFirestoreState,
  FriendlyDuelDoc,
  UserProfilePublic,
} from '../../shared/types.ts';
import {
  BATTLE_ACTIVE_DURATION_MS,
  BATTLE_END_GRACE_MS,
  BATTLE_MIN_START_REMAINING_MS,
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_CREST_CONFIG,
  DEFAULT_GAME_STATS,
  FRIENDLY_DUEL_INVITE_TTL_MS,
  FRIENDLY_DUEL_MAX_PENDING_SENT,
  getCanonicalPairId,
} from '../../shared/noviSadData.ts';
import { createApiApp, type AuthVerifier } from '../app.ts';
import { InMemoryServerStore } from './inMemoryStore.ts';

describe('Friendly 1v1 duels', () => {
  let store: InMemoryServerStore;
  let fakeNow = 1_750_000_000_000;
  let server: http.Server;
  let baseUrl = '';

  const authVerifier: AuthVerifier = {
    async verifyIdToken(token: string) {
      const m = token.match(/^token_([a-zA-Z0-9_-]+)$/);
      if (m) {
        return { uid: m[1], email: `${m[1]}@uns.ac.rs`, admin: false };
      }
      throw new Error('Invalid token');
    },
  };

  async function api(routePath: string, opts: { token?: string; body?: unknown } = {}) {
    const res = await fetch(`${baseUrl}${routePath}`, {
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

  function makeUser(uid: string, clanId: string, facultyId = 'ftn'): UserProfilePublic {
    return {
      uid,
      username: `user_${uid}`,
      usernameLower: `user_${uid}`,
      facultyId,
      departmentId: clanId.replace(/_y\d$/, ''),
      studyYear: 2,
      clanId,
      semesterLockedUntil: '2027-02-15T23:59:59Z',
      level: 3,
      xp: 310,
      streakDays: 4,
      lastActiveDate: '2026-12-16',
      avatarConfig: DEFAULT_AVATAR_CONFIG,
      gameStats: structuredClone(DEFAULT_GAME_STATS),
      achievements: ['first_blood'],
    };
  }

  function seedAcceptedFriends(uidA: string, uidB: string) {
    const pairId = getCanonicalPairId(uidA, uidB);
    const sorted = [uidA, uidB].sort();
    store.friendships.set(pairId, {
      id: pairId,
      requesterId: uidA,
      addresseeId: uidB,
      participants: sorted,
      status: 'accepted',
    });
  }

  function solveMojBrojExpr(nums: number[], target: number): string {
    type Item = { val: number; expr: string };
    let bestDiff = Infinity;
    let bestExpr = String(nums[0] ?? 1);

    const search = (items: Item[]) => {
      for (const it of items) {
        const diff = Math.abs(target - it.val);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestExpr = it.expr;
        }
        if (bestDiff === 0) return;
      }
      if (items.length <= 1) return;

      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i];
          const b = items[j];
          const rest = items.filter((_, idx) => idx !== i && idx !== j);
          const candidates: Item[] = [
            { val: a.val + b.val, expr: `(${a.expr}+${b.expr})` },
            { val: a.val * b.val, expr: `(${a.expr}*${b.expr})` },
          ];
          if (a.val >= b.val) {
            candidates.push({ val: a.val - b.val, expr: `(${a.expr}-${b.expr})` });
          } else {
            candidates.push({ val: b.val - a.val, expr: `(${b.expr}-${a.expr})` });
          }
          if (b.val !== 0 && a.val % b.val === 0) {
            candidates.push({ val: a.val / b.val, expr: `(${a.expr}/${b.expr})` });
          }
          if (a.val !== 0 && b.val % a.val === 0) {
            candidates.push({ val: b.val / a.val, expr: `(${b.expr}/${a.expr})` });
          }

          for (const c of candidates) {
            if (!Number.isSafeInteger(c.val)) continue;
            search([...rest, c]);
            if (bestDiff === 0) return;
          }
        }
      }
    };

    search(nums.map((n) => ({ val: n, expr: String(n) })));
    return bestExpr;
  }

  async function playBoardToSession(
    token: string,
    duelId: string,
    board: BattleBoardDoc,
    opts: { winMax?: boolean; advanceMs?: number } = {},
  ): Promise<string> {
    const gameType = board.gameType;
    if (gameType === 'slagalica') {
      const st = await api('/api/game/slagalica/start', {
        token,
        body: { duelId, boardNumber: board.boardNumber },
      });
      expect(st.status).toBe(200);
      const sessionId = String(st.data.sessionId);
      const sess = store.sessions.get(sessionId)!;
      fakeNow += opts.advanceMs ?? 1500;
      const word = opts.winMax === false ? '' : (sess.bestWord ?? '');
      const sub = await api('/api/game/slagalica/submit', {
        token,
        body: { sessionId, word },
      });
      expect(sub.status).toBe(200);
      return sessionId;
    }

    if (gameType === 'moj_broj') {
      const st = await api('/api/game/moj-broj/start', {
        token,
        body: { duelId, boardNumber: board.boardNumber },
      });
      expect(st.status).toBe(200);
      const sessionId = String(st.data.sessionId);
      const nums = st.data.numbers as number[];
      const tgt = Number(st.data.target);
      fakeNow += opts.advanceMs ?? 1500;
      const expr = opts.winMax === false ? '0' : solveMojBrojExpr(nums, tgt);
      const sub = await api('/api/game/moj-broj/submit', {
        token,
        body: { sessionId, expression: expr },
      });
      expect(sub.status).toBe(200);
      return sessionId;
    }

    if (gameType === 'spojnice') {
      const st = await api('/api/game/spojnice/start', {
        token,
        body: { duelId, boardNumber: board.boardNumber },
      });
      expect(st.status).toBe(200);
      const sessionId = String(st.data.sessionId);
      if (opts.winMax !== false) {
        const sess = store.sessions.get(sessionId)!;
        const activeSet = store.spojniceContent.get(sess.setId!)!;
        for (const p of activeSet.pairs) {
          await api('/api/game/spojnice/step', {
            token,
            body: { sessionId, leftText: p.left, rightText: p.right },
          });
        }
      }
      fakeNow += opts.advanceMs ?? 1500;
      const fin = await api('/api/game/spojnice/finish', {
        token,
        body: { sessionId },
      });
      expect(fin.status).toBe(200);
      return sessionId;
    }

    if (gameType === 'skocko') {
      const st = await api('/api/game/skocko/start', {
        token,
        body: { duelId, boardNumber: board.boardNumber },
      });
      expect(st.status).toBe(200);
      const sessionId = String(st.data.sessionId);
      const sess = store.sessions.get(sessionId)!;
      fakeNow += opts.advanceMs ?? 1500;
      if (opts.winMax === false) {
        const fin = await api('/api/game/skocko/finish', { token, body: { sessionId } });
        expect(fin.status).toBe(200);
      } else {
        const guessRes = await api('/api/game/skocko/guess', {
          token,
          body: { sessionId, guess: sess.secret },
        });
        expect(guessRes.status).toBe(200);
      }
      return sessionId;
    }

    // asocijacije
    const st = await api('/api/game/asocijacije/start', {
      token,
      body: { duelId, boardNumber: board.boardNumber },
    });
    expect(st.status).toBe(200);
    const sessionId = String(st.data.sessionId);
    const sess = store.sessions.get(sessionId)!;
    if (opts.winMax !== false) {
      const setData = store.asocijacijeContent.get(sess.setId!)!;
      await api('/api/game/asocijacije/guess', {
        token,
        body: { sessionId, target: 'FINAL', guess: setData.finalAnswers[0] },
      });
    }
    fakeNow += opts.advanceMs ?? 1500;
    const fin = await api('/api/game/asocijacije/finish', {
      token,
      body: { sessionId },
    });
    expect(fin.status).toBe(200);
    return sessionId;
  }

  beforeAll(async () => {
    store = new InMemoryServerStore();
    const app = createApiApp({
      auth: authVerifier,
      store,
      now: () => fakeNow,
      gameRateLimitMax: 100,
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
    fakeNow += 120_000;
    store.resetAll();

    store.users.set('alice', makeUser('alice', 'ftn_siit_y2', 'ftn'));
    store.users.set('bob', makeUser('bob', 'pmf_rn_y2', 'pmf'));
    store.users.set('charlie', makeUser('charlie', 'ftn_ra_y2', 'ftn'));

    const clanA: ClanDoc = {
      id: 'ftn_siit_y2',
      facultyId: 'ftn',
      departmentId: 'ftn_siit',
      departmentName: 'SIIT',
      studyYear: 2,
      name: 'SIIT Legija',
      crestConfig: DEFAULT_CREST_CONFIG,
      points: 250,
      wins: 4,
      losses: 1,
      memberCount: 5,
      captainId: 'alice',
      isStarterRival: false,
    };
    const clanB: ClanDoc = {
      id: 'pmf_rn_y2',
      facultyId: 'pmf',
      departmentId: 'pmf_rn',
      departmentName: 'RN',
      studyYear: 2,
      name: 'PMF Kod',
      crestConfig: DEFAULT_CREST_CONFIG,
      points: 180,
      wins: 2,
      losses: 2,
      memberCount: 5,
      captainId: 'bob',
      isStarterRival: false,
    };
    store.clans.set(clanA.id, clanA);
    store.clans.set(clanB.id, clanB);

    const facFtn: FacultyFirestoreState = {
      id: 'ftn',
      name: 'FTN',
      shortName: 'FTN',
      latitude: 45,
      longitude: 19,
      address: 'Trg Dositeja Obradovića 6',
      topClanId: clanA.id,
      topClanName: clanA.name,
      currentCrownUntil: '',
      totalPoints: 250,
    };
    const facPmf: FacultyFirestoreState = {
      id: 'pmf',
      name: 'PMF',
      shortName: 'PMF',
      latitude: 45,
      longitude: 19,
      address: 'Trg Dositeja Obradovića 3',
      topClanId: clanB.id,
      topClanName: clanB.name,
      currentCrownUntil: '',
      totalPoints: 180,
    };
    store.faculties.set('ftn', facFtn);
    store.faculties.set('pmf', facPmf);
  });

  it('rejects duel invites between non-friends or pending friendships', async () => {
    const noFriendRes = await api('/api/duel/create', {
      token: 'token_alice',
      body: { targetUid: 'bob' },
    });
    expect(noFriendRes.status).toBe(403);

    // Pending friendship is still not enough
    const pairId = getCanonicalPairId('alice', 'bob');
    store.friendships.set(pairId, {
      id: pairId,
      requesterId: 'alice',
      addresseeId: 'bob',
      participants: ['alice', 'bob'],
      status: 'pending',
    });

    const pendingFriendRes = await api('/api/duel/create', {
      token: 'token_alice',
      body: { targetUid: 'bob' },
    });
    expect(pendingFriendRes.status).toBe(403);

    // Self-challenge blocked
    const selfRes = await api('/api/duel/create', {
      token: 'token_alice',
      body: { targetUid: 'alice' },
    });
    expect(selfRes.status).toBe(400);
  });

  it('expires pending invites after 24h and enforces duplicate & max-5 pending limits', async () => {
    seedAcceptedFriends('alice', 'bob');

    // Create invite alice -> bob
    const created = await api('/api/duel/create', {
      token: 'token_alice',
      body: { targetUid: 'bob' },
    });
    expect(created.status).toBe(200);
    const duel1 = created.data.duel as FriendlyDuelDoc;
    expect(duel1.status).toBe('pending');
    expect(duel1.inviteExpiresAtMs - duel1.createdAtMs).toBe(FRIENDLY_DUEL_INVITE_TTL_MS);

    // Duplicate invite in either direction rejected with 409
    const dupSame = await api('/api/duel/create', {
      token: 'token_alice',
      body: { targetUid: 'bob' },
    });
    expect(dupSame.status).toBe(409);

    const dupReverse = await api('/api/duel/create', {
      token: 'token_bob',
      body: { targetUid: 'alice' },
    });
    expect(dupReverse.status).toBe(409);

    // Challenger cannot accept own invite, defender cannot cancel
    const wrongAccept = await api('/api/duel/accept', {
      token: 'token_alice',
      body: { duelId: duel1.id },
    });
    expect(wrongAccept.status).toBe(403);
    const wrongCancel = await api('/api/duel/cancel', {
      token: 'token_bob',
      body: { duelId: duel1.id },
    });
    expect(wrongCancel.status).toBe(403);

    // Advance clock past 24h -> accepting expires it lazily, and a new invite becomes allowed
    fakeNow += FRIENDLY_DUEL_INVITE_TTL_MS + 1000;
    const lateAccept = await api('/api/duel/accept', {
      token: 'token_bob',
      body: { duelId: duel1.id },
    });
    expect(lateAccept.status).toBe(400);
    expect(store.duels.get(duel1.id)?.status).toBe('expired');

    // Enforce max 5 pending sent invites per player
    for (let i = 1; i <= FRIENDLY_DUEL_MAX_PENDING_SENT; i++) {
      const friendUid = `f_${i}`;
      store.users.set(friendUid, makeUser(friendUid, 'ftn_siit_y2', 'ftn'));
      seedAcceptedFriends('alice', friendUid);
      const r = await api('/api/duel/create', {
        token: 'token_alice',
        body: { targetUid: friendUid },
      });
      expect(r.status).toBe(200);
    }

    store.users.set('f_extra', makeUser('f_extra', 'ftn_siit_y2', 'ftn'));
    seedAcceptedFriends('alice', 'f_extra');
    const sixth = await api('/api/duel/create', {
      token: 'token_alice',
      body: { targetUid: 'f_extra' },
    });
    expect(sixth.status).toBe(429);
  });

  it('starts 30m match on accept, hides partial board results, lets both play all 5 boards, updates ONLY duel_records with zero XP/stats/clan/faculty side effects', async () => {
    seedAcceptedFriends('alice', 'bob');

    const created = await api('/api/duel/create', {
      token: 'token_alice',
      body: { targetUid: 'bob' },
    });
    expect(created.status).toBe(200);
    const duel = created.data.duel as FriendlyDuelDoc;
    const initialBoards = created.data.boards as BattleBoardDoc[];
    expect(initialBoards).toHaveLength(5);

    const accepted = await api('/api/duel/accept', {
      token: 'token_bob',
      body: { duelId: duel.id },
    });
    expect(accepted.status).toBe(200);
    const activeDuel = accepted.data.duel as FriendlyDuelDoc;
    expect(activeDuel.status).toBe('active');
    expect(activeDuel.endsAtMs! - Date.parse(activeDuel.startedAt!)).toBe(
      BATTLE_ACTIVE_DURATION_MS,
    );

    // Reject start request passing both battleId and duelId
    const ambiguousStart = await api('/api/game/slagalica/start', {
      token: 'token_alice',
      body: { battleId: 'b1', duelId: duel.id, boardNumber: 1 },
    });
    expect(ambiguousStart.status).toBe(400);

    // Play boards 1..5: Alice plays cleanly first on board 1 and score stays hidden until Bob plays
    const aliceSess1 = await playBoardToSession('token_alice', duel.id, initialBoards[0], {
      winMax: true,
    });
    const submit1A = await api('/api/duel/submit-board', {
      token: 'token_alice',
      body: { duelId: duel.id, boardNumber: 1, sessionId: aliceSess1 },
    });
    expect(submit1A.status).toBe(200);
    const hiddenBoard1 = submit1A.data.board as BattleBoardDoc;
    expect(hiddenBoard1.status).toBe('challenger_done');
    expect(hiddenBoard1.challengerPoints).toBe(0);
    expect(hiddenBoard1.defenderPoints).toBe(0);
    expect(store.duelPrivateScores.get(duel.id)?.get(1)?.challengerPoints).toBeGreaterThan(0);

    // Alice cannot replay board 1
    const board1Slug =
      initialBoards[0].gameType === 'moj_broj' ? 'moj-broj' : initialBoards[0].gameType;
    const replayBoard1 = await api(`/api/game/${board1Slug}/start`, {
      token: 'token_alice',
      body: { duelId: duel.id, boardNumber: 1 },
    });
    expect(replayBoard1.status).toBe(403);

    // Bob plays board 1 (0 points) -> reveals both scores and marks Alice winner of board 1
    const bobSess1 = await playBoardToSession('token_bob', duel.id, initialBoards[0], {
      winMax: false,
    });
    // Also test that /api/battle/submit-board handles duelId cleanly
    const submit1B = await api('/api/battle/submit-board', {
      token: 'token_bob',
      body: { duelId: duel.id, boardNumber: 1, sessionId: bobSess1 },
    });
    expect(submit1B.status).toBe(200);
    const revealed1 = submit1B.data.board as BattleBoardDoc;
    expect(revealed1.status).toBe('resolved');
    expect(revealed1.winnerSide).toBe('challenger');
    expect(revealed1.challengerPoints).toBeGreaterThan(0);
    expect(revealed1.defenderPoints).toBe(0);

    // Boards 2 & 3 -> Alice wins both (3-0 lead), duel MUST stay active so all 5 boards can be played!
    for (const boardIdx of [1, 2]) {
      const b = initialBoards[boardIdx];
      const aSid = await playBoardToSession('token_alice', duel.id, b, { winMax: true });
      await api('/api/duel/submit-board', {
        token: 'token_alice',
        body: { duelId: duel.id, boardNumber: b.boardNumber, sessionId: aSid },
      });
      const bSid = await playBoardToSession('token_bob', duel.id, b, { winMax: false });
      const resB = await api('/api/duel/submit-board', {
        token: 'token_bob',
        body: { duelId: duel.id, boardNumber: b.boardNumber, sessionId: bSid },
      });
      expect(resB.status).toBe(200);
      expect((resB.data.duel as FriendlyDuelDoc).status).toBe('active');
    }

    // Boards 4 & 5 -> Bob wins board 4, Alice wins board 5 -> completes on board 5 resolution!
    const b4 = initialBoards[3];
    const aSid4 = await playBoardToSession('token_alice', duel.id, b4, { winMax: false });
    await api('/api/duel/submit-board', {
      token: 'token_alice',
      body: { duelId: duel.id, boardNumber: 4, sessionId: aSid4 },
    });
    const bSid4 = await playBoardToSession('token_bob', duel.id, b4, { winMax: true });
    const resB4 = await api('/api/duel/submit-board', {
      token: 'token_bob',
      body: { duelId: duel.id, boardNumber: 4, sessionId: bSid4 },
    });
    expect(resB4.status).toBe(200);
    expect((resB4.data.duel as FriendlyDuelDoc).status).toBe('active');

    const b5 = initialBoards[4];
    const aSid5 = await playBoardToSession('token_alice', duel.id, b5, { winMax: true });
    await api('/api/duel/submit-board', {
      token: 'token_alice',
      body: { duelId: duel.id, boardNumber: 5, sessionId: aSid5 },
    });
    const bSid5 = await playBoardToSession('token_bob', duel.id, b5, { winMax: false });
    const resB5 = await api('/api/duel/submit-board', {
      token: 'token_bob',
      body: { duelId: duel.id, boardNumber: 5, sessionId: bSid5 },
    });
    expect(resB5.status).toBe(200);
    const finishedDuel = resB5.data.duel as FriendlyDuelDoc;
    expect(finishedDuel.status).toBe('completed');
    expect(finishedDuel.winnerSide).toBe('challenger');
    expect(finishedDuel.winnerUid).toBe('alice');
    expect(finishedDuel.challengerScore).toBe(4);
    expect(finishedDuel.defenderScore).toBe(1);

    // ZERO side effects on users, clans, faculties, and clan_battles
    const aliceAfter = store.users.get('alice')!;
    const bobAfter = store.users.get('bob')!;
    expect(aliceAfter.xp).toBe(310);
    expect(aliceAfter.level).toBe(3);
    expect(aliceAfter.streakDays).toBe(4);
    expect(aliceAfter.achievements).toEqual(['first_blood']);
    expect(aliceAfter.gameStats).toEqual(DEFAULT_GAME_STATS);

    expect(bobAfter.xp).toBe(310);
    expect(bobAfter.level).toBe(3);
    expect(bobAfter.gameStats).toEqual(DEFAULT_GAME_STATS);

    expect(store.clans.get('ftn_siit_y2')?.points).toBe(250);
    expect(store.clans.get('ftn_siit_y2')?.wins).toBe(4);
    expect(store.clans.get('pmf_rn_y2')?.points).toBe(180);
    expect(store.clans.get('pmf_rn_y2')?.losses).toBe(2);
    expect(store.faculties.get('ftn')?.totalPoints).toBe(250);
    expect(store.faculties.get('pmf')?.totalPoints).toBe(180);
    expect(store.battles.size).toBe(0);

    // ONLY duel_records updated accurately
    const pairId = getCanonicalPairId('alice', 'bob');
    const rec = store.duelRecords.get(pairId)!;
    expect(rec).toBeDefined();
    expect(rec.uidA).toBe('alice');
    expect(rec.uidB).toBe('bob');
    expect(rec.winsA).toBe(1);
    expect(rec.winsB).toBe(0);
    expect(rec.draws).toBe(0);
    expect(rec.totalDuels).toBe(1);
  });

  it('enforces 20s start cutoff and finalizes lazily after 30m + 5s grace awarding unplayed boards 0 points', async () => {
    seedAcceptedFriends('alice', 'bob');
    const created = await api('/api/duel/create', {
      token: 'token_alice',
      body: { targetUid: 'bob' },
    });
    const duel = created.data.duel as FriendlyDuelDoc;
    const boards = created.data.boards as BattleBoardDoc[];

    const acc = await api('/api/duel/accept', {
      token: 'token_bob',
      body: { duelId: duel.id },
    });
    const active = acc.data.duel as FriendlyDuelDoc;

    // Bob plays board 1 only
    const bobSid = await playBoardToSession('token_bob', duel.id, boards[0], { winMax: true });
    await api('/api/duel/submit-board', {
      token: 'token_bob',
      body: { duelId: duel.id, boardNumber: 1, sessionId: bobSid },
    });

    // Advance clock to 15s before endsAt (< 20s minimum remaining) -> starting new game blocked
    fakeNow = active.endsAtMs! - (BATTLE_MIN_START_REMAINING_MS - 5000);
    const blockedStart = await api('/api/game/moj-broj/start', {
      token: 'token_alice',
      body: { duelId: duel.id, boardNumber: 2 },
    });
    expect(blockedStart.status).toBe(400);

    // Advance past endsAt + grace -> finalize resolves unplayed side as 0 and crowns Bob
    fakeNow = active.endsAtMs! + BATTLE_END_GRACE_MS + 100;
    const fin = await api('/api/duel/finalize', {
      token: 'token_alice',
      body: { duelId: duel.id },
    });
    expect(fin.status).toBe(200);
    expect(fin.data.finalized).toBe(true);
    const finalizedDuel = fin.data.duel as FriendlyDuelDoc;
    expect(finalizedDuel.status).toBe('completed');
    expect(finalizedDuel.winnerUid).toBe('bob');
    expect(finalizedDuel.defenderScore).toBe(1);
    expect(finalizedDuel.challengerScore).toBe(0);

    const rec = store.duelRecords.get(getCanonicalPairId('alice', 'bob'))!;
    expect(rec.winsA).toBe(0); // alice
    expect(rec.winsB).toBe(1); // bob
    expect(rec.totalDuels).toBe(1);
  });

  it('keeps friendly_duels, private_scores, and duel_records secured in firestore.rules and indexed in firestore.indexes.json', () => {
    const root = path.resolve(process.cwd());
    const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
    const indexes = JSON.parse(
      fs.readFileSync(path.join(root, 'firestore.indexes.json'), 'utf8'),
    ) as {
      indexes: Array<{
        collectionGroup: string;
        fields: Array<{ fieldPath: string; order?: string; arrayConfig?: string }>;
      }>;
    };

    expect(rules).toContain('match /friendly_duels/{duelId}');
    expect(rules).toContain('request.auth.uid in existing().participantUids');
    expect(rules).toContain('match /friendly_duels/{duelId}/private_scores/{boardNumber}');
    expect(rules).toContain('match /duel_records/{pairId}');

    const duelIdx = indexes.indexes.find((idx) => idx.collectionGroup === 'friendly_duels');
    expect(duelIdx).toBeDefined();
    expect(duelIdx!.fields).toEqual([
      { fieldPath: 'participantUids', arrayConfig: 'CONTAINS' },
      { fieldPath: 'createdAtMs', order: 'DESCENDING' },
    ]);
  });
});
