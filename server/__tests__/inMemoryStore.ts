import crypto from 'node:crypto';
import {
  BATTLE_ACTIVE_DURATION_MS,
  BATTLE_END_GRACE_MS,
  BATTLE_LINEUP_DURATION_MS,
  BATTLE_MIN_START_REMAINING_MS,
  DEFAULT_GAME_STATS,
  formatClanSubtitle,
  getBelgradeDateString,
  MAX_BOARDS_PER_PLAYER,
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
  sanitizeCrestConfig,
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
  type BoardPlayerAward,
  buildLineupsFromBoards,
  collectResolvedBoardAwards,
  computeBattleFinalSummary,
  computeNextUserProgress,
  getBattleEndsAtMs,
  getBattleLineupExpiresAtMs,
  type PrivateBoardScoreDoc,
  resolveBoardOutcome,
} from '../battleLogic.ts';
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
  privateScores = new Map<string, Map<number, PrivateBoardScoreDoc>>();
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
    this.privateScores.clear();
    this.playoff = null;
    this.cacheInvalidations = 0;
    this.seedDefaultFixtures();
  }

  private applyPlayerAwards(awards: BoardPlayerAward[], nowMs: number) {
    for (const a of awards) {
      const u = this.users.get(a.uid);
      if (!u) continue;
      const nextProg = computeNextUserProgress(
        u,
        {
          addXp: 25 + a.points,
          gameType: a.gameType,
          score: a.points,
          won: a.won,
        },
        nowMs,
      );
      Object.assign(u, nextProg);
    }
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
        crestConfig: sanitizeCrestConfig(params.customCrestConfig),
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
    },
    nowMs: number,
  ) {
    const caller = this.users.get(params.callerUid);
    if (!caller) throw new HttpError(403, 'Profil studenta nije pronađen.');
    if (!caller.clanId) throw new HttpError(403, 'Moraš pripadati klanu da bi pokrenuo bitku.');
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

    const cooldownCutoff = nowMs - 48 * 3600 * 1000;
    const todayBelgrade = getBelgradeDateString(nowMs);
    let rivalToday = 0;

    for (const b of this.battles.values()) {
      if (b.facultyId !== challengerClan.facultyId) continue;
      const bMs = b.createdAtMs ?? 0;
      if (bMs < cooldownCutoff) continue;
      if (b.status === 'cancelled') continue;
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
    const lineupExpiresAt = new Date(nowMs + BATTLE_LINEUP_DURATION_MS).toISOString();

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
        new Set([params.callerUid, challengerClan.captainId, defenderClan.captainId]),
      ),
      challengerLineup: [],
      defenderLineup,
      status: 'lineup',
      challengerScore: 0,
      defenderScore: 0,
      winnerClanId: '',
      pointsAwarded: 0,
      isPlayoff: false,
      isRivalSimulation: isRivalSim,
      lineupExpiresAt,
      expiresAt: lineupExpiresAt,
      createdAtMs: nowMs,
    };

    const boardMap = new Map<number, BattleBoardDoc>();
    const privateScoreMap = new Map<number, PrivateBoardScoreDoc>();
    const boardsList: BattleBoardDoc[] = generatedBoards.map((gb) => {
      const dSlot = defenderLineup[gb.boardNumber - 1];
      let realDefenderPoints = 0;
      let realDefenderTimeMs = 0;
      let boardStatus: BattleBoardDoc['status'] = 'pending';
      if (isRivalSim) {
        const sim = computeDeterministicRivalScore(
          battleId,
          gb.boardNumber,
          gb.gameType,
          defenderClan.studyYear,
        );
        realDefenderPoints = sim.points;
        realDefenderTimeMs = sim.timeMs;
        boardStatus = 'defender_done';
      }
      const doc: BattleBoardDoc = {
        boardNumber: gb.boardNumber,
        gameType: gb.gameType,
        gameSeed: gb.gameSeed,
        challengerUserId: '',
        challengerUsername: '',
        defenderUserId: dSlot?.uid ?? '',
        defenderUsername: dSlot?.username ?? '',
        challengerPoints: 0,
        challengerTimeMs: 0,
        defenderPoints: 0,
        defenderTimeMs: 0,
        winnerSide: 'pending',
        status: boardStatus,
      };
      boardMap.set(gb.boardNumber, doc);
      privateScoreMap.set(gb.boardNumber, {
        boardNumber: gb.boardNumber,
        challengerPoints: 0,
        challengerTimeMs: 0,
        defenderPoints: realDefenderPoints,
        defenderTimeMs: realDefenderTimeMs,
      });
      return doc;
    });

    this.battles.set(battleId, battle);
    this.boards.set(battleId, boardMap);
    this.privateScores.set(battleId, privateScoreMap);
    return { battle: structuredClone(battle), boards: structuredClone(boardsList) };
  }

  async claimBattleBoard(
    params: { battleId: string; boardNumber: number; callerUid: string },
    nowMs: number,
  ) {
    if (!Number.isInteger(params.boardNumber) || params.boardNumber < 1 || params.boardNumber > 5) {
      throw new HttpError(400, 'Neispravan broj table (1–5).');
    }
    const battle = this.battles.get(params.battleId);
    if (!battle) throw new HttpError(404, 'Bitka nije pronađena.');
    const user = this.users.get(params.callerUid);
    if (!user) throw new HttpError(403, 'Profil studenta nije pronađen.');

    if (battle.status === 'lineup' && nowMs >= getBattleLineupExpiresAtMs(battle)) {
      battle.status = 'cancelled';
      battle.winnerClanId = '';
      battle.pointsAwarded = 0;
      battle.finalizedAt = new Date(nowMs).toISOString();
      throw new HttpError(400, 'Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana.');
    }

    if (battle.status !== 'lineup') {
      throw new HttpError(400, 'Biranje tabli za ovu bitku više nije otvoreno.');
    }

    const side: 'challenger' | 'defender' | null =
      user.clanId === battle.challengerClanId
        ? 'challenger'
        : user.clanId === battle.defenderClanId
          ? 'defender'
          : null;
    if (!side) {
      throw new HttpError(403, 'Ne pripadaš nijednom klanu u ovoj bitki.');
    }
    if (battle.isRivalSimulation && side === 'defender') {
      throw new HttpError(403, 'Ne možeš zauzeti tablu bot rivala.');
    }

    const members = this.clanMembers.get(user.clanId);
    const member = members?.get(params.callerUid);
    if (!member) {
      throw new HttpError(403, 'Nisi verifikovani član ovog klana.');
    }
    const playerUsername = member.username || user.username;

    const boardMap = this.boards.get(params.battleId);
    const targetBoard = boardMap?.get(params.boardNumber);
    if (!boardMap || !targetBoard) {
      throw new HttpError(404, 'Tabla bitke nije pronađena.');
    }

    const currentSlotUid =
      side === 'challenger' ? targetBoard.challengerUserId : targetBoard.defenderUserId;
    if (currentSlotUid) {
      throw new HttpError(409, 'Ova tabla je već zauzeta na strani tvog klana.');
    }

    const boardsList = Array.from(boardMap.values()).sort((a, b) => a.boardNumber - b.boardNumber);
    const alreadyClaimedCount = boardsList.filter((b) =>
      side === 'challenger'
        ? b.challengerUserId === params.callerUid
        : b.defenderUserId === params.callerUid,
    ).length;
    if (alreadyClaimedCount >= MAX_BOARDS_PER_PLAYER) {
      throw new HttpError(
        409,
        `Jedan igrač može zauzeti najviše ${MAX_BOARDS_PER_PLAYER} tablu u bitki.`,
      );
    }

    if (side === 'challenger') {
      targetBoard.challengerUserId = params.callerUid;
      targetBoard.challengerUsername = playerUsername;
    } else {
      targetBoard.defenderUserId = params.callerUid;
      targetBoard.defenderUsername = playerUsername;
    }

    const nextBoards = Array.from(boardMap.values()).sort((a, b) => a.boardNumber - b.boardNumber);
    const lineups = buildLineupsFromBoards(
      nextBoards,
      battle.challengerCaptainId,
      battle.defenderCaptainId,
    );
    battle.challengerLineup = lineups.challengerLineup;
    battle.defenderLineup = lineups.defenderLineup;
    battle.participantUids = lineups.participantUids;

    const allFilled =
      nextBoards.length === 5 &&
      nextBoards.every((b) => Boolean(b.challengerUserId) && Boolean(b.defenderUserId));
    if (allFilled) {
      battle.status = 'active';
      battle.startedAt = new Date(nowMs).toISOString();
      battle.endsAt = new Date(nowMs + BATTLE_ACTIVE_DURATION_MS).toISOString();
      battle.expiresAt = battle.endsAt;
    }

    return { battle: structuredClone(battle), boards: structuredClone(nextBoards) };
  }

  async unclaimBattleBoard(
    params: { battleId: string; boardNumber: number; callerUid: string },
    nowMs: number,
  ) {
    if (!Number.isInteger(params.boardNumber) || params.boardNumber < 1 || params.boardNumber > 5) {
      throw new HttpError(400, 'Neispravan broj table (1–5).');
    }
    const battle = this.battles.get(params.battleId);
    if (!battle) throw new HttpError(404, 'Bitka nije pronađena.');
    const user = this.users.get(params.callerUid);
    if (!user) throw new HttpError(403, 'Profil studenta nije pronađen.');

    if (battle.status === 'lineup' && nowMs >= getBattleLineupExpiresAtMs(battle)) {
      battle.status = 'cancelled';
      battle.winnerClanId = '';
      battle.pointsAwarded = 0;
      battle.finalizedAt = new Date(nowMs).toISOString();
      throw new HttpError(400, 'Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana.');
    }

    if (battle.status !== 'lineup') {
      throw new HttpError(400, 'Odjava sa table je moguća samo tokom faze biranja.');
    }

    const side: 'challenger' | 'defender' | null =
      user.clanId === battle.challengerClanId
        ? 'challenger'
        : user.clanId === battle.defenderClanId
          ? 'defender'
          : null;
    if (!side) {
      throw new HttpError(403, 'Ne pripadaš nijednom klanu u ovoj bitki.');
    }

    const boardMap = this.boards.get(params.battleId);
    const targetBoard = boardMap?.get(params.boardNumber);
    if (!boardMap || !targetBoard) {
      throw new HttpError(404, 'Tabla bitke nije pronađena.');
    }

    const currentSlotUid =
      side === 'challenger' ? targetBoard.challengerUserId : targetBoard.defenderUserId;
    if (currentSlotUid !== params.callerUid) {
      throw new HttpError(403, 'Nisi zauzeo ovu tablu.');
    }

    if (side === 'challenger') {
      targetBoard.challengerUserId = '';
      targetBoard.challengerUsername = '';
    } else {
      targetBoard.defenderUserId = '';
      targetBoard.defenderUsername = '';
    }

    const nextBoards = Array.from(boardMap.values()).sort((a, b) => a.boardNumber - b.boardNumber);
    const lineups = buildLineupsFromBoards(
      nextBoards,
      battle.challengerCaptainId,
      battle.defenderCaptainId,
    );
    battle.challengerLineup = lineups.challengerLineup;
    battle.defenderLineup = lineups.defenderLineup;
    battle.participantUids = lineups.participantUids;

    return { battle: structuredClone(battle), boards: structuredClone(nextBoards) };
  }

  async finalizeBattle(battleId: string, nowMs: number) {
    const battle = this.battles.get(battleId);
    if (!battle) throw new HttpError(404, 'Bitka nije pronađena.');
    const boardMap = this.boards.get(battleId);
    const boardsList = boardMap
      ? Array.from(boardMap.values()).sort((a, b) => a.boardNumber - b.boardNumber)
      : [];

    if (
      battle.finalizedAt ||
      battle.status === 'completed' ||
      battle.status === 'expired' ||
      battle.status === 'cancelled'
    ) {
      return { battle: structuredClone(battle), boards: structuredClone(boardsList), finalized: false };
    }

    if (battle.status === 'lineup') {
      if (nowMs < getBattleLineupExpiresAtMs(battle)) {
        return { battle: structuredClone(battle), boards: structuredClone(boardsList), finalized: false };
      }
      battle.status = 'cancelled';
      battle.winnerClanId = '';
      battle.pointsAwarded = 0;
      battle.finalizedAt = new Date(nowMs).toISOString();
      return { battle: structuredClone(battle), boards: structuredClone(boardsList), finalized: true };
    }

    const allBoardsPlayed =
      boardsList.length === 5 && boardsList.every((b) => b.status === 'resolved');
    if (!allBoardsPlayed && nowMs < getBattleEndsAtMs(battle) + BATTLE_END_GRACE_MS) {
      return { battle: structuredClone(battle), boards: structuredClone(boardsList), finalized: false };
    }

    const cClan = this.clans.get(battle.challengerClanId) ?? null;
    const dClan = this.clans.get(battle.defenderClanId) ?? null;
    const privateScoreMap = this.privateScores.get(battleId);

    const resolvedBoards = boardsList.map((b) =>
      resolveBoardOutcome(b, battle.isRivalSimulation, privateScoreMap?.get(b.boardNumber)),
    );
    const finalizedAwards = collectResolvedBoardAwards(battle, boardsList, resolvedBoards);
    if (boardMap) {
      for (const rb of resolvedBoards) {
        boardMap.set(rb.boardNumber, rb);
      }
    }

    const summary = computeBattleFinalSummary(
      battle,
      resolvedBoards,
      cClan?.studyYear ?? battle.challengerYear,
      dClan?.studyYear ?? battle.defenderYear,
    );
    const finalizedAt = new Date(nowMs).toISOString();

    battle.challengerScore = summary.challengerScore;
    battle.defenderScore = summary.defenderScore;
    battle.challengerTotalPoints = summary.challengerTotalPoints;
    battle.defenderTotalPoints = summary.defenderTotalPoints;
    battle.challengerTotalTimeMs = summary.challengerTotalTimeMs;
    battle.defenderTotalTimeMs = summary.defenderTotalTimeMs;
    battle.winnerClanId = summary.winnerClanId;
    battle.pointsAwarded = summary.pointsAwarded;
    battle.status = summary.status;
    battle.finalizedAt = finalizedAt;

    if (summary.status === 'completed' && summary.winnerSide !== 'draw') {
      const challengerWon = summary.winnerSide === 'challenger';
      const winnerClan = challengerWon ? cClan : dClan;
      const loserClan = challengerWon ? dClan : cClan;
      let actualLoss = 0;
      if (winnerClan) {
        winnerClan.points += summary.pointsAwarded;
        winnerClan.wins += 1;
      }
      if (loserClan) {
        const nextLoser = Math.max(0, loserClan.points - 15);
        actualLoss = loserClan.points - nextLoser;
        loserClan.points = nextLoser;
        loserClan.losses += 1;
      }
      const fac = this.faculties.get(battle.facultyId);
      if (fac) {
        fac.totalPoints = Math.max(0, fac.totalPoints + summary.pointsAwarded - actualLoss);
      }
    }

    this.applyPlayerAwards(finalizedAwards, nowMs);

    return {
      battle: structuredClone(battle),
      boards: structuredClone(resolvedBoards),
      finalized: true,
    };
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

    if (battle.status === 'lineup') {
      if (nowMs >= getBattleLineupExpiresAtMs(battle)) {
        await this.finalizeBattle(battleId, nowMs);
        throw new HttpError(400, 'Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana.');
      }
      throw new HttpError(400, 'Bitka je još u fazi biranja tabli.');
    }

    if (battle.status === 'active' && nowMs >= getBattleEndsAtMs(battle)) {
      if (nowMs >= getBattleEndsAtMs(battle) + BATTLE_END_GRACE_MS) {
        await this.finalizeBattle(battleId, nowMs);
      }
      throw new HttpError(400, 'Vreme za ovu bitku (30 minuta) je isteklo.');
    }

    if (battle.status !== 'active') throw new HttpError(400, 'Bitka trenutno nije aktivna.');

    const battleEndsAtMs = getBattleEndsAtMs(battle);
    if (battleEndsAtMs - nowMs < BATTLE_MIN_START_REMAINING_MS) {
      throw new HttpError(400, 'Bitka se završava za manje od 20 sekundi');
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
    return { seedKey: `${battleId}_b${boardNumber}`, battleEndsAtMs };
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
    if (
      opts.checkExpiry &&
      (nowMs > session.expiresAt ||
        (typeof session.battleEndsAt === 'number' &&
          (session.startedAt >= session.battleEndsAt ||
            nowMs >= session.battleEndsAt + BATTLE_END_GRACE_MS)))
    ) {
      throw new HttpError(400, 'Vreme za ovu rundu ili bitku je isteklo.');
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
    if (
      battle.status === 'completed' ||
      battle.status === 'expired' ||
      battle.status === 'cancelled'
    ) {
      throw new HttpError(400, 'Bitka je već završena, istekla ili otkazana.');
    }
    if (battle.status === 'lineup') {
      if (nowMs >= getBattleLineupExpiresAtMs(battle)) {
        await this.finalizeBattle(battleId, nowMs);
        throw new HttpError(400, 'Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana.');
      }
      throw new HttpError(400, 'Bitka još nije aktivirana.');
    }
    const battleEndsAtMs = getBattleEndsAtMs(battle);
    if (session.startedAt >= battleEndsAtMs || nowMs >= battleEndsAtMs + BATTLE_END_GRACE_MS) {
      if (nowMs >= battleEndsAtMs + BATTLE_END_GRACE_MS) {
        await this.finalizeBattle(battleId, nowMs);
      }
      throw new HttpError(400, 'Vreme za ovu bitku (30 minuta) je isteklo.');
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

    let privateScoreMap = this.privateScores.get(battleId);
    if (!privateScoreMap) {
      privateScoreMap = new Map();
      this.privateScores.set(battleId, privateScoreMap);
    }
    const existingPrivate = privateScoreMap.get(boardNumber);
    const realChallengerPts =
      side === 'challenger'
        ? session.finalPoints
        : (existingPrivate?.challengerPoints ?? board.challengerPoints);
    const realChallengerTime =
      side === 'challenger'
        ? session.finalTimeMs
        : (existingPrivate?.challengerTimeMs ?? board.challengerTimeMs);
    const realDefenderPts =
      side === 'defender'
        ? session.finalPoints
        : (existingPrivate?.defenderPoints ?? board.defenderPoints);
    const realDefenderTime =
      side === 'defender'
        ? session.finalTimeMs
        : (existingPrivate?.defenderTimeMs ?? board.defenderTimeMs);

    privateScoreMap.set(boardNumber, {
      boardNumber,
      challengerPoints: realChallengerPts,
      challengerTimeMs: realChallengerTime,
      defenderPoints: realDefenderPts,
      defenderTimeMs: realDefenderTime,
    });

    const bothDone =
      (side === 'challenger' && (board.status === 'defender_done' || battle.isRivalSimulation)) ||
      (side === 'defender' && board.status === 'challenger_done');
    board.status = bothDone
      ? 'resolved'
      : side === 'challenger'
        ? 'challenger_done'
        : 'defender_done';

    if (bothDone) {
      board.challengerPoints = realChallengerPts;
      board.challengerTimeMs = realChallengerTime;
      board.defenderPoints = realDefenderPts;
      board.defenderTimeMs = realDefenderTime;
      if (realChallengerPts > realDefenderPts) board.winnerSide = 'challenger';
      else if (realDefenderPts > realChallengerPts) board.winnerSide = 'defender';
      else if (realChallengerTime < realDefenderTime) board.winnerSide = 'challenger';
      else if (realDefenderTime < realChallengerTime) board.winnerSide = 'defender';
      else board.winnerSide = 'draw';
    } else {
      board.challengerPoints = 0;
      board.challengerTimeMs = 0;
      board.defenderPoints = 0;
      board.defenderTimeMs = 0;
    }

    const boardMap = this.boards.get(battleId)!;
    const allBoards = Array.from(boardMap.values()).sort((a, b) => a.boardNumber - b.boardNumber);
    let cScore = 0;
    let dScore = 0;
    for (const b of allBoards) {
      if (b.winnerSide === 'challenger') cScore++;
      if (b.winnerSide === 'defender') dScore++;
    }
    battle.challengerScore = cScore;
    battle.defenderScore = dScore;

    const wonBoard =
      bothDone && board.winnerSide !== 'draw' ? board.winnerSide === side : undefined;
    const boardAwards: BoardPlayerAward[] = [];
    if (bothDone) {
      boardAwards.push({
        uid: callerUid,
        clanId: user.clanId,
        gameType: board.gameType,
        points: session.finalPoints,
        won: wonBoard,
      });
      const otherSide = side === 'challenger' ? 'defender' : 'challenger';
      const otherUid =
        otherSide === 'challenger' ? board.challengerUserId : board.defenderUserId;
      const otherClanId =
        otherSide === 'challenger' ? battle.challengerClanId : battle.defenderClanId;
      const otherPts = otherSide === 'challenger' ? realChallengerPts : realDefenderPts;
      if (otherUid && !otherUid.startsWith('bot_') && otherUid !== callerUid) {
        boardAwards.push({
          uid: otherUid,
          clanId: otherClanId,
          gameType: board.gameType,
          points: otherPts,
          won: board.winnerSide !== 'draw' ? board.winnerSide === otherSide : undefined,
        });
      }
    }

    const allBoardsPlayed =
      allBoards.length === 5 && allBoards.every((b) => b.status === 'resolved');
    if ((cScore >= 3 || dScore >= 3 || allBoardsPlayed) && !battle.finalizedAt) {
      const prevBoardsSnapshot = allBoards.map((b) => ({ ...b }));
      const resolvedBoards = allBoards.map((b) =>
        resolveBoardOutcome(b, battle.isRivalSimulation, privateScoreMap.get(b.boardNumber)),
      );
      boardAwards.push(
        ...collectResolvedBoardAwards(battle, prevBoardsSnapshot, resolvedBoards, boardNumber),
      );
      for (const rb of resolvedBoards) {
        boardMap.set(rb.boardNumber, rb);
      }
      const winClan = this.clans.get(battle.challengerClanId);
      const loseClan = this.clans.get(battle.defenderClanId);
      const summary = computeBattleFinalSummary(
        battle,
        resolvedBoards,
        winClan?.studyYear ?? battle.challengerYear,
        loseClan?.studyYear ?? battle.defenderYear,
      );
      battle.challengerScore = summary.challengerScore;
      battle.defenderScore = summary.defenderScore;
      battle.challengerTotalPoints = summary.challengerTotalPoints;
      battle.defenderTotalPoints = summary.defenderTotalPoints;
      battle.challengerTotalTimeMs = summary.challengerTotalTimeMs;
      battle.defenderTotalTimeMs = summary.defenderTotalTimeMs;
      battle.winnerClanId = summary.winnerClanId;
      battle.pointsAwarded = summary.pointsAwarded;
      battle.status = summary.status;
      battle.finalizedAt = new Date(nowMs).toISOString();

      if (summary.status === 'completed' && summary.winnerSide !== 'draw') {
        const cWon = summary.winnerSide === 'challenger';
        const wClan = cWon ? winClan : loseClan;
        const lClan = cWon ? loseClan : winClan;
        let actualLoss = 0;
        if (wClan) {
          wClan.points += summary.pointsAwarded;
          wClan.wins += 1;
        }
        if (lClan) {
          const nextLoser = Math.max(0, lClan.points - 15);
          actualLoss = lClan.points - nextLoser;
          lClan.points = nextLoser;
          lClan.losses += 1;
        }
        const fac = this.faculties.get(battle.facultyId);
        if (fac) {
          fac.totalPoints = Math.max(0, fac.totalPoints + summary.pointsAwarded - actualLoss);
        }
      }
    }

    session.battleSettled = true;
    this.applyPlayerAwards(boardAwards, nowMs);

    return {
      battle: structuredClone(battle),
      board: structuredClone(board),
      wonBoard,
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
