import crypto from 'node:crypto';
import {
  DEFAULT_CREST_CONFIG,
  DEFAULT_GAME_STATS,
  formatClanSubtitle,
  getBelgradeDateString,
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
} from '../../shared/noviSadData.ts';
import type {
  AsocijacijaSetData,
  BattleBoardDoc,
  BattleLineupSlot,
  ClanBattleDoc,
  ClanDoc,
  CrestConfig,
  FacultyFirestoreState,
  MiniGameType,
  PlayoffTournamentDoc,
  SpojniceSetData,
  UserProfilePublic,
} from '../../shared/types.ts';
import {
  computeDeterministicRivalScore,
  generateBattleBoardsSeed,
} from '../gameEngine.ts';
import { ASOCIJACIJE_TEST_FIXTURES, SPOJNICE_TEST_FIXTURES } from '../serbianData.ts';
import {
  type GameSessionDoc,
  HttpError,
  type SeedClaimDoc,
  type ServerStore,
} from '../store.ts';

export class InMemoryServerStore implements ServerStore {
  sessions = new Map<string, GameSessionDoc>();
  claims = new Map<string, SeedClaimDoc>();
  users = new Map<string, UserProfilePublic>();
  clans = new Map<string, ClanDoc>();
  clanMembers = new Map<
    string,
    Map<string, { uid: string; username: string; role: 'captain' | 'member' }>
  >();
  faculties = new Map<string, FacultyFirestoreState>();
  battles = new Map<string, ClanBattleDoc>();
  boards = new Map<string, Map<number, BattleBoardDoc>>();
  playoff: PlayoffTournamentDoc | null = null;

  // Game content cache backing
  spojniceContent = new Map<string, SpojniceSetData>();
  asocijacijeContent = new Map<string, AsocijacijaSetData>();
  cacheInvalidations = 0;

  constructor() {
    this.seedDefaultFixtures();
  }

  seedDefaultFixtures() {
    this.spojniceContent.clear();
    this.asocijacijeContent.clear();
    for (const s of SPOJNICE_TEST_FIXTURES) {
      this.spojniceContent.set(s.id, { ...structuredClone(s), active: true });
    }
    for (const a of ASOCIJACIJE_TEST_FIXTURES) {
      this.asocijacijeContent.set(a.id, { ...structuredClone(a), active: true });
    }
  }

  resetAll() {
    this.sessions.clear();
    this.claims.clear();
    this.users.clear();
    this.clans.clear();
    this.clanMembers.clear();
    this.faculties.clear();
    this.battles.clear();
    this.boards.clear();
    this.playoff = null;
    this.cacheInvalidations = 0;
    this.seedDefaultFixtures();
  }

  async getActiveContent(nowMs: number) {
    const spojniceSets = Array.from(this.spojniceContent.values()).filter(
      (s) => s.active !== false,
    );
    const asocijacijeSets = Array.from(this.asocijacijeContent.values()).filter(
      (a) => a.active !== false,
    );
    return {
      spojniceSets: structuredClone(spojniceSets),
      asocijacijeSets: structuredClone(asocijacijeSets),
      extraWords: [] as string[],
      loadedAt: nowMs,
    };
  }

  invalidateContentCache() {
    this.cacheInvalidations += 1;
  }

  async joinClan(params: {
    callerUid: string;
    customClanName?: string;
    customCrestConfig?: CrestConfig;
  }) {
    const user = this.users.get(params.callerUid);
    if (!user) throw new HttpError(404, 'Profil studenta nije pronađen.');
    const dept = NOVI_SAD_DEPARTMENTS.find(
      (d) => d.id === user.departmentId && d.facultyId === user.facultyId,
    );
    if (!dept) throw new HttpError(400, 'Neispravan smer ili fakultet u profilu.');
    const expectedClanId = `${dept.id}_y${user.studyYear}`;
    if (user.clanId !== expectedClanId) {
      throw new HttpError(400, 'ID klana u profilu ne odgovara smeru i godini.');
    }

    if (!this.faculties.has(user.facultyId)) {
      const meta = NOVI_SAD_FACULTIES.find((f) => f.id === user.facultyId);
      if (meta) {
        this.faculties.set(meta.id, {
          id: meta.id,
          name: meta.name,
          shortName: meta.shortName,
          latitude: meta.latitude,
          longitude: meta.longitude,
          address: meta.address,
          topClanId: '',
          topClanName: '',
          currentCrownUntil: '',
          totalPoints: 0,
        });
      }
    }

    let members = this.clanMembers.get(expectedClanId);
    if (!members) {
      members = new Map();
      this.clanMembers.set(expectedClanId, members);
    }
    const existingClan = this.clans.get(expectedClanId);
    const existingMember = members.get(params.callerUid);
    if (existingClan && existingMember) {
      return { clan: existingClan, role: existingMember.role };
    }

    if (!existingClan) {
      const cleanName =
        typeof params.customClanName === 'string' && params.customClanName.trim().length >= 3
          ? params.customClanName.trim().slice(0, 48)
          : `${dept.shortCode} Legija`;
      const newClan: ClanDoc = {
        id: expectedClanId,
        facultyId: user.facultyId,
        departmentId: dept.id,
        departmentName: dept.name,
        studyYear: user.studyYear,
        name: cleanName,
        crestConfig: params.customCrestConfig ?? DEFAULT_CREST_CONFIG,
        points: 0,
        wins: 0,
        losses: 0,
        memberCount: 1,
        captainId: params.callerUid,
        isStarterRival: false,
      };
      this.clans.set(expectedClanId, newClan);
      members.set(params.callerUid, {
        uid: params.callerUid,
        username: user.username,
        role: 'captain',
      });
      return { clan: newClan, role: 'captain' as const };
    }

    const role: 'captain' | 'member' =
      existingClan.captainId === params.callerUid ? 'captain' : 'member';
    existingClan.memberCount += 1;
    members.set(params.callerUid, {
      uid: params.callerUid,
      username: user.username,
      role,
    });
    return { clan: structuredClone(existingClan), role };
  }

  async createBattle(
    params: {
      callerUid: string;
      defenderClanId: string;
      challengerLineup: BattleLineupSlot[];
    },
    nowMs: number,
  ) {
    if (!Array.isArray(params.challengerLineup) || params.challengerLineup.length !== 5) {
      throw new HttpError(400, 'Postava izazivača mora imati tačno 5 tabli.');
    }
    const caller = this.users.get(params.callerUid);
    if (!caller) throw new HttpError(403, 'Profil studenta nije pronađen.');
    if (!caller.clanId) throw new HttpError(403, 'Moraš pripadati klanu.');
    if (caller.clanId === params.defenderClanId) {
      throw new HttpError(400, 'Ne možeš izazvati sopstveni klan.');
    }

    const challengerClan = this.clans.get(caller.clanId);
    const defenderClan = this.clans.get(params.defenderClanId);
    if (!challengerClan) throw new HttpError(404, 'Klan izazivača nije pronađen.');
    if (!defenderClan) throw new HttpError(404, 'Protivnički klan nije pronađen.');
    const members = this.clanMembers.get(challengerClan.id);
    if (!members?.has(params.callerUid)) {
      throw new HttpError(403, 'Nisi verifikovani član klana izazivača.');
    }
    if (challengerClan.facultyId !== defenderClan.facultyId) {
      throw new HttpError(400, 'Klan bitke se mogu igrati isključivo unutar istog fakulteta.');
    }

    const verifiedLineup: BattleLineupSlot[] = params.challengerLineup.map((slot, idx) => {
      const m = members.get(slot.uid);
      if (!m) {
        throw new HttpError(400, `Igrač ${slot.username || slot.uid} nije član tvog klana.`);
      }
      return { boardNumber: idx + 1, uid: m.uid, username: m.username };
    });

    const cooldownCutoff = nowMs - 48 * 3600 * 1000;
    const todayBelgrade = getBelgradeDateString(nowMs);
    let rivalToday = 0;

    for (const b of this.battles.values()) {
      if (b.facultyId !== challengerClan.facultyId) continue;
      const bMs = b.createdAtMs ?? 0;
      const samePair =
        (b.challengerClanId === challengerClan.id && b.defenderClanId === defenderClan.id) ||
        (b.challengerClanId === defenderClan.id && b.defenderClanId === challengerClan.id);

      if (!defenderClan.isStarterRival && !b.isRivalSimulation && samePair && bMs > cooldownCutoff) {
        throw new HttpError(429, 'Između ova dva klana važi pauza od 48 sati pre novog izazova.');
      }
      if (
        defenderClan.isStarterRival &&
        b.isRivalSimulation &&
        b.challengerClanId === challengerClan.id &&
        bMs > 0 &&
        getBelgradeDateString(bMs) === todayBelgrade
      ) {
        rivalToday++;
      }
    }

    if (defenderClan.isStarterRival && rivalToday >= 3) {
      throw new HttpError(
        429,
        'Dostignut je dnevni limit od 3 bitke protiv starter rivala za tvoj klan.',
      );
    }

    const battleId = crypto.randomUUID();
    const generatedBoards = generateBattleBoardsSeed(battleId);
    const isRivalSim = Boolean(defenderClan.isStarterRival);
    const defenderLineup: BattleLineupSlot[] = isRivalSim
      ? Array.from({ length: 5 }, (_, idx) => ({
          boardNumber: idx + 1,
          uid: `bot_${defenderClan.id}_${idx + 1}`,
          username: `${defenderClan.name.split(' ')[0]}_${idx + 1}`,
        }))
      : [];

    const battle: ClanBattleDoc = {
      id: battleId,
      facultyId: challengerClan.facultyId,
      challengerClanId: challengerClan.id,
      defenderClanId: defenderClan.id,
      challengerClanName: challengerClan.name,
      defenderClanName: defenderClan.name,
      challengerSubtitle: formatClanSubtitle(
        challengerClan.departmentName,
        challengerClan.studyYear,
      ),
      defenderSubtitle: formatClanSubtitle(defenderClan.departmentName, defenderClan.studyYear),
      challengerYear: challengerClan.studyYear,
      defenderYear: defenderClan.studyYear,
      challengerCaptainId: challengerClan.captainId,
      defenderCaptainId: defenderClan.captainId,
      participantUids: Array.from(
        new Set([
          params.callerUid,
          challengerClan.captainId,
          defenderClan.captainId,
          ...verifiedLineup.map((s) => s.uid),
        ]),
      ),
      challengerLineup: verifiedLineup,
      defenderLineup,
      status: isRivalSim ? 'active' : 'pending_accept',
      challengerScore: 0,
      defenderScore: 0,
      winnerClanId: '',
      pointsAwarded: 0,
      isPlayoff: false,
      isRivalSimulation: isRivalSim,
      expiresAt: new Date(nowMs + 24 * 3600 * 1000).toISOString(),
      createdAtMs: nowMs,
    };

    const boardMap = new Map<number, BattleBoardDoc>();
    const boardsList: BattleBoardDoc[] = generatedBoards.map((gb) => {
      const cSlot = verifiedLineup[gb.boardNumber - 1];
      const dSlot = defenderLineup[gb.boardNumber - 1];
      let defenderPoints = 0;
      let defenderTimeMs = 0;
      let boardStatus: BattleBoardDoc['status'] = 'pending';
      if (isRivalSim) {
        const sim = computeDeterministicRivalScore(
          battleId,
          gb.boardNumber,
          gb.gameType,
          defenderClan.studyYear,
        );
        defenderPoints = sim.points;
        defenderTimeMs = sim.timeMs;
        boardStatus = 'defender_done';
      }
      const doc: BattleBoardDoc = {
        boardNumber: gb.boardNumber,
        gameType: gb.gameType,
        gameSeed: gb.gameSeed,
        challengerUserId: cSlot.uid,
        challengerUsername: cSlot.username,
        defenderUserId: dSlot?.uid ?? `tbd_${gb.boardNumber}`,
        defenderUsername: dSlot?.username ?? 'Čeka se postava',
        challengerPoints: 0,
        challengerTimeMs: 0,
        defenderPoints,
        defenderTimeMs,
        winnerSide: 'pending',
        status: boardStatus,
      };
      boardMap.set(gb.boardNumber, doc);
      return doc;
    });

    this.battles.set(battleId, battle);
    this.boards.set(battleId, boardMap);
    return { battle: structuredClone(battle), boards: structuredClone(boardsList) };
  }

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

    const claimKey = `${uid.replace(/[^a-zA-Z0-9_-]/g, '_')}__${session.seedKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 128);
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
        const xpBonus = 15 + out.awardPoints;
        user.xp += xpBonus;
        user.level = Math.max(1, Math.floor(user.xp / 150) + 1);
        user.lastActiveDate = getBelgradeDateString(nowMs);
        const st = user.gameStats[session.gameType] ?? { ...DEFAULT_GAME_STATS[session.gameType] };
        st.played += 1;
        if (out.awardWon ?? out.awardPoints > 0) st.wins += 1;
        else st.losses += 1;
        st.bestScore = Math.max(st.bestScore, out.awardPoints);
        user.gameStats[session.gameType] = st;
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

  async acceptBattle(
    battleId: string,
    callerUid: string,
    defenderLineup: ClanBattleDoc['defenderLineup'],
  ) {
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
    battle.participantUids = Array.from(
      new Set([...battle.participantUids, callerUid, ...defenderLineup.map((s) => s.uid)]),
    );
    const battleBoards = this.boards.get(battleId)!;
    for (let i = 0; i < 5; i++) {
      const b = battleBoards.get(i + 1)!;
      b.defenderUserId = defenderLineup[i].uid;
      b.defenderUsername = defenderLineup[i].username;
    }
    return structuredClone(battle);
  }

  async settleBattleBoard(
    battleId: string,
    boardNumber: number,
    sessionId: string,
    callerUid: string,
    nowMs: number,
  ) {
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
    if (
      session.mode !== 'battle' ||
      session.battleId !== battleId ||
      session.boardNumber !== boardNumber
    ) {
      throw new HttpError(400, 'Sesija ne pripada ovoj tabli.');
    }
    if (battle.status !== 'active') throw new HttpError(400, 'Bitka nije aktivna.');
    if (new Date(battle.expiresAt).getTime() <= nowMs) {
      throw new HttpError(400, 'Rok bitke je istekao.');
    }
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
    board.status = bothDone
      ? 'resolved'
      : side === 'challenger'
        ? 'challenger_done'
        : 'defender_done';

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
