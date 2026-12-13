import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  BattleBoardDoc,
  ClanBattleDoc,
  ClanDoc,
  FacultyFirestoreState,
  MiniGameType,
  PlayoffTournamentDoc,
  UserProfilePublic,
} from '../../shared/types.ts';
import { DEFAULT_AVATAR_CONFIG, DEFAULT_CREST_CONFIG, DEFAULT_GAME_STATS } from '../../shared/noviSadData.ts';
import { createApiApp, type AuthVerifier } from '../app.ts';
import { computeDeterministicRivalScore } from '../gameEngine.ts';
import { ASOCIJACIJE_SETS, SPOJNICE_SETS } from '../serbianData.ts';
import {
  HttpError,
  type GameSessionDoc,
  type SeedClaimDoc,
  type ServerStore,
} from '../store.ts';

class InMemoryServerStore implements ServerStore {
  sessions = new Map<string, GameSessionDoc>();
  claims = new Map<string, SeedClaimDoc>();
  users = new Map<string, UserProfilePublic>();
  clans = new Map<string, ClanDoc>();
  faculties = new Map<string, FacultyFirestoreState>();
  battles = new Map<string, ClanBattleDoc>();
  boards = new Map<string, Map<number, BattleBoardDoc>>();
  playoff: PlayoffTournamentDoc | null = null;

  async getBattleStartEligibility(
    battleId: string,
    boardNumber: number,
    gameType: MiniGameType,
    uid: string,
    nowMs: number,
  ) {
    const battle = this.battles.get(battleId);
    if (!battle) throw new HttpError(404, 'Bitka nije pronađena.');
    const board = this.boards.get(battleId)?.get(boardNumber);
    if (!board) throw new HttpError(404, 'Tabla bitke nije pronađena.');
    const user = this.users.get(uid);
    if (!user) throw new HttpError(403, 'Profil studenta nije pronađen.');
    if (battle.status !== 'active') throw new HttpError(400, 'Bitka trenutno nije aktivna.');
    if (new Date(battle.expiresAt).getTime() <= nowMs) {
      throw new HttpError(400, 'Vreme za ovu bitku je isteklo.');
    }
    if (board.gameType !== gameType) {
      throw new HttpError(400, 'Tip mini-igre ne odgovara izabranoj tabli.');
    }

    const isChallenger =
      board.challengerUserId === uid &&
      user.clanId === battle.challengerClanId &&
      (board.status === 'pending' || board.status === 'defender_done');
    const isDefender =
      board.defenderUserId === uid &&
      user.clanId === battle.defenderClanId &&
      (board.status === 'pending' || board.status === 'challenger_done');

    if (!isChallenger && !isDefender) {
      throw new HttpError(403, 'Nisi dodeljen ovoj tabli ili je tvoja strana već odigrala.');
    }
    return { seedKey: `${battleId}_b${boardNumber}` };
  }

  async startSession(session: GameSessionDoc, claim: SeedClaimDoc | null, nowMs: number) {
    if (!claim) {
      this.sessions.set(session.sessionId, structuredClone(session));
      return session;
    }
    const existingClaim = this.claims.get(claim.id);
    if (existingClaim) {
      const existingSession = this.sessions.get(existingClaim.sessionId);
      if (existingClaim.submitted || existingSession?.finished || nowMs > existingClaim.expiresAt) {
        throw new HttpError(409, 'Ova runda je već odigrana ili je isteklo vreme.');
      }
      if (existingSession) {
        return structuredClone(existingSession);
      }
    }
    this.claims.set(claim.id, structuredClone(claim));
    this.sessions.set(session.sessionId, structuredClone(session));
    return session;
  }

  async mutateSession<T>(
    sessionId: string,
    uid: string,
    opts: {
      requireOpen: boolean;
      checkExpiry: boolean;
      markClaimSubmitted?: boolean;
      settlePractice?: boolean;
    },
    nowMs: number,
    mutator: (session: GameSessionDoc) => {
      patch?: Partial<GameSessionDoc>;
      result: T;
      awardPoints?: number;
      awardWon?: boolean;
    },
  ): Promise<T> {
    const session = this.sessions.get(sessionId);
    if (!session) throw new HttpError(404, 'Sesija igre nije pronađena.');
    if (session.uid !== uid) throw new HttpError(403, 'Nemaš pristup ovoj sesiji igre.');
    if (opts.requireOpen && session.finished) {
      throw new HttpError(409, 'Ova partija je već završena.');
    }
    if (opts.checkExpiry && nowMs > session.expiresAt) {
      throw new HttpError(400, 'Vreme za ovu rundu je isteklo.');
    }

    const claimKey = `${uid}__${session.seedKey}`;
    const claim = opts.markClaimSubmitted ? this.claims.get(claimKey) : undefined;
    if (claim?.submitted) {
      throw new HttpError(409, 'Rezultat za ovu rundu je već predat.');
    }

    const out = mutator(structuredClone(session));
    const isFinishing = out.patch?.finished === true;
    Object.assign(session, out.patch ?? {});

    if (
      isFinishing &&
      opts.settlePractice &&
      session.mode === 'practice' &&
      !session.practiceSettled &&
      typeof out.awardPoints === 'number'
    ) {
      session.practiceSettled = true;
      const user = this.users.get(uid);
      if (user) {
        user.xp += 15 + out.awardPoints;
        user.level = Math.max(1, Math.floor(user.xp / 150) + 1);
        const st = user.gameStats[session.gameType];
        st.played += 1;
        if (out.awardWon ?? out.awardPoints > 0) st.wins += 1;
        else st.losses += 1;
        st.bestScore = Math.max(st.bestScore, out.awardPoints);
      }
    }

    if (isFinishing && claim) {
      claim.submitted = true;
    }

    return out.result;
  }

  async simulateRivalBoards(battleId: string, callerUid: string) {
    const battle = this.battles.get(battleId);
    if (!battle) throw new HttpError(404, 'Bitka nije pronađena.');
    if (!battle.isRivalSimulation) throw new HttpError(400, 'Ova bitka nije simulacija rivala.');
    if (!battle.participantUids.includes(callerUid)) {
      throw new HttpError(403, 'Nemaš dozvolu.');
    }
    const defClan = this.clans.get(battle.defenderClanId);
    if (!defClan || !defClan.isStarterRival) {
      throw new HttpError(400, 'Samo starter rivali mogu biti simulirani.');
    }
    const battleBoards = this.boards.get(battleId)!;
    const updatedBoards: number[] = [];
    for (const [n, b] of battleBoards) {
      if (b.status !== 'pending') continue;
      const sim = computeDeterministicRivalScore(battleId, n, b.gameType, defClan.studyYear);
      b.defenderPoints = sim.points;
      b.defenderTimeMs = sim.timeMs;
      b.status = 'defender_done';
      updatedBoards.push(n);
    }
    return { updatedBoards };
  }

  async acceptBattle(battleId: string, callerUid: string, defenderLineup: ClanBattleDoc['defenderLineup']) {
    const battle = this.battles.get(battleId);
    const caller = this.users.get(callerUid);
    if (!battle) throw new HttpError(404, 'Bitka nije pronađena.');
    if (!caller || caller.clanId !== battle.defenderClanId) {
      throw new HttpError(403, 'Samo član branilačkog klana može prihvatiti izazov.');
    }
    if (battle.status !== 'pending_accept') {
      throw new HttpError(400, 'Izazov je već prihvaćen ili završen.');
    }
    battle.defenderLineup = defenderLineup;
    battle.status = 'active';
    const battleBoards = this.boards.get(battleId)!;
    for (let i = 0; i < 5; i++) {
      const b = battleBoards.get(i + 1)!;
      b.defenderUserId = defenderLineup[i].uid;
      b.defenderUsername = defenderLineup[i].username;
    }
  }

  async settleBattleBoard(battleId: string, boardNumber: number, sessionId: string, callerUid: string, nowMs: number) {
    const session = this.sessions.get(sessionId);
    const battle = this.battles.get(battleId);
    const board = this.boards.get(battleId)?.get(boardNumber);
    const user = this.users.get(callerUid);

    if (!session) throw new HttpError(404, 'Sesija igre nije pronađena.');
    if (!battle) throw new HttpError(404, 'Bitka nije pronađena.');
    if (!board) throw new HttpError(404, 'Tabla bitke nije pronađena.');
    if (!user) throw new HttpError(403, 'Profil nije pronađen.');
    if (session.uid !== callerUid) throw new HttpError(403, 'Sesija ne pripada igraču.');
    if (!session.finished) throw new HttpError(400, 'Igra nije završena.');
    if (session.battleSettled) throw new HttpError(409, 'Već upisano na tablu.');
    if (session.mode !== 'battle' || session.battleId !== battleId || session.boardNumber !== boardNumber) {
      throw new HttpError(400, 'Sesija ne pripada ovoj tabli.');
    }
    if (battle.status !== 'active') throw new HttpError(400, 'Bitka nije aktivna.');
    if (new Date(battle.expiresAt).getTime() <= nowMs) throw new HttpError(400, 'Rok bitke je istekao.');
    if (board.status === 'resolved') throw new HttpError(409, 'Ova tabla je već rešena.');

    const side =
      board.challengerUserId === callerUid && user.clanId === battle.challengerClanId
        ? 'challenger'
        : board.defenderUserId === callerUid && user.clanId === battle.defenderClanId
          ? 'defender'
          : null;
    if (!side) throw new HttpError(403, 'Nisi učesnik ove table.');
    if (
      (side === 'challenger' && board.status === 'challenger_done') ||
      (side === 'defender' && board.status === 'defender_done')
    ) {
      throw new HttpError(409, 'Strana je već odigrala.');
    }

    if (side === 'challenger') {
      board.challengerPoints = session.finalPoints;
      board.challengerTimeMs = session.finalTimeMs;
    } else {
      board.defenderPoints = session.finalPoints;
      board.defenderTimeMs = session.finalTimeMs;
    }

    const bothDone =
      (side === 'challenger' && (board.status === 'defender_done' || battle.isRivalSimulation)) ||
      (side === 'defender' && board.status === 'challenger_done');
    board.status = bothDone ? 'resolved' : side === 'challenger' ? 'challenger_done' : 'defender_done';

    if (bothDone) {
      if (board.challengerPoints > board.defenderPoints) board.winnerSide = 'challenger';
      else if (board.defenderPoints > board.challengerPoints) board.winnerSide = 'defender';
      else board.winnerSide = board.challengerTimeMs <= board.defenderTimeMs ? 'challenger' : 'defender';
    }

    let cScore = 0;
    let dScore = 0;
    for (const b of this.boards.get(battleId)!.values()) {
      if (b.winnerSide === 'challenger') cScore++;
      if (b.winnerSide === 'defender') dScore++;
    }
    battle.challengerScore = cScore;
    battle.defenderScore = dScore;
    if (cScore >= 3 || dScore >= 3) {
      battle.status = 'completed';
      const cWon = cScore >= 3;
      battle.winnerClanId = cWon ? battle.challengerClanId : battle.defenderClanId;
      battle.pointsAwarded = 30;
      const winClan = this.clans.get(battle.winnerClanId);
      const loseClan = this.clans.get(cWon ? battle.defenderClanId : battle.challengerClanId);
      if (winClan) {
        winClan.points += 30;
        winClan.wins += 1;
      }
      if (loseClan) {
        loseClan.points = Math.max(0, loseClan.points - 15);
        loseClan.losses += 1;
      }
      const fac = this.faculties.get(battle.facultyId);
      if (fac) {
        fac.totalPoints += 30;
      }
    }

    session.battleSettled = true;
    user.xp += 25 + session.finalPoints;

    return {
      battle: structuredClone(battle),
      board: structuredClone(board),
      wonBoard: bothDone ? board.winnerSide === side : undefined,
      points: session.finalPoints,
      timeMs: session.finalTimeMs,
    };
  }

  async ensurePlayoffTournament(): Promise<PlayoffTournamentDoc> {
    if (!this.playoff) {
      this.playoff = {
        id: 'faks_rat_current',
        weekLabel: 'Subotnji Faks Rat',
        status: 'quarterfinals',
        championClanId: '',
        championClanName: '',
        championFacultyId: '',
        matches: [],
      };
    }
    return this.playoff;
  }

  async advancePlayoff(): Promise<PlayoffTournamentDoc> {
    const t = await this.ensurePlayoffTournament();
    t.status = 'semifinals';
    return t;
  }
}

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
    store.sessions.clear();
    store.claims.clear();
    store.users.clear();
    store.clans.clear();
    store.faculties.clear();
    store.battles.clear();
    store.boards.clear();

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

  it('Asocijacije: /finish ignores spoofed client payload and grades strictly from server session', async () => {
    const start = await api('/api/game/asocijacije/start', { token: 'token_p1' });
    expect(start.status).toBe(200);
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

    // Legitimate play: open 1 clue and guess column A
    const start2 = await api('/api/game/asocijacije/start', { token: 'token_p1' });
    const s2 = String(start2.data.sessionId);
    const setId = store.sessions.get(s2)!.setId!;
    const set = ASOCIJACIJE_SETS.find((s) => s.id === setId)!;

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
});
