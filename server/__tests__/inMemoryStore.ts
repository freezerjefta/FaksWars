import crypto from 'node:crypto';
import {
  BATTLE_ACTIVE_DURATION_MS,
  BATTLE_END_GRACE_MS,
  BATTLE_LINEUP_DURATION_MS,
  BATTLE_MIN_START_REMAINING_MS,
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_GAME_STATS,
  formatClanSubtitle,
  FRIENDLY_DUEL_INVITE_TTL_MS,
  FRIENDLY_DUEL_MAX_PENDING_SENT,
  getBelgradeDateString,
  getCanonicalPairId,
  getWeeklyPlayoffSchedule,
  MAX_BOARDS_PER_PLAYER,
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
  sanitizeCrestConfig,
  type WeeklyPlayoffSchedule,
} from '../../shared/noviSadData.ts';
import type {
  AsocijacijaSetData,
  BattleBoardDoc,
  BattleLineupSlot,
  ClanBattleDoc,
  ClanDoc,
  ClanMemberDoc,
  CrestConfig,
  DuelRecordDoc,
  FacultyFirestoreState,
  FriendlyDuelDoc,
  FriendshipDoc,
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
  computeUpdatedDuelRecord,
  getDuelEndsAtMs,
  getDuelInviteExpiresAtMs,
  resolveDuelFinalSummary,
} from '../duelLogic.ts';
import {
  computeDeterministicRivalScore,
  generateBattleBoardsSeed,
} from '../gameEngine.ts';
import {
  buildInitialPlayoffTournament,
  buildPlayoffBattlePayload,
  buildUpcomingPlayoffShell,
  computePlayoffPrizes,
  deriveTournamentStatus,
  getMatchScheduledStartMs,
  getPlayoffBattleId,
  propagateBracketSlots,
  resolveHigherSeedClanId,
  resolvePlayoffMatchStartTiming,
} from '../playoffLogic.ts';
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
  playoffs = new Map<string, PlayoffTournamentDoc>();
  friendships = new Map<string, FriendshipDoc>();
  duels = new Map<string, FriendlyDuelDoc>();
  duelBoards = new Map<string, Map<number, BattleBoardDoc>>();
  duelPrivateScores = new Map<string, Map<number, PrivateBoardScoreDoc>>();
  duelRecords = new Map<string, DuelRecordDoc>();
  private syncLock: Promise<void> = Promise.resolve();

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
    this.playoffs.clear();
    this.friendships.clear();
    this.duels.clear();
    this.duelBoards.clear();
    this.duelPrivateScores.clear();
    this.duelRecords.clear();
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
    const missingUsers = Array.from(this.users.values()).filter(
      (u) => u.clanId === expectedClanId && !members!.has(u.uid) && u.uid !== params.callerUid,
    );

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
        memberCount: 1 + missingUsers.length,
        captainId: params.callerUid,
        isStarterRival: false,
      };
      this.clans.set(expectedClanId, newClan);
      members.set(params.callerUid, {
        uid: params.callerUid,
        username: user.username,
        role: 'captain',
      });
      for (const extraUser of missingUsers) {
        members.set(extraUser.uid, {
          uid: extraUser.uid,
          username: extraUser.username,
          role: 'member',
        });
      }
      return { clan: structuredClone(newClan), role: 'captain' as const };
    }

    const role: 'captain' | 'member' =
      existingClan.captainId === params.callerUid ? 'captain' : 'member';
    const callerAdded = !members.has(params.callerUid);
    if (callerAdded) {
      members.set(params.callerUid, {
        uid: params.callerUid,
        username: user.username,
        role,
      });
    }
    for (const extraUser of missingUsers) {
      members.set(extraUser.uid, {
        uid: extraUser.uid,
        username: extraUser.username,
        role: existingClan.captainId === extraUser.uid ? 'captain' : 'member',
      });
    }

    const actualCount = Math.max(1, members.size);
    if (callerAdded || missingUsers.length > 0 || existingClan.memberCount !== actualCount) {
      existingClan.memberCount = actualCount;
    }

    const existingMember = members.get(params.callerUid);
    return {
      clan: structuredClone(existingClan),
      role: existingMember?.role ?? role,
    };
  }

  async syncClanMembers(clanId: string): Promise<{ clan: ClanDoc; members: ClanMemberDoc[] }> {
    const cleanId = clanId.trim();
    if (!cleanId || cleanId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(cleanId)) {
      throw new HttpError(400, 'Neispravan ID klana.');
    }
    const clan = this.clans.get(cleanId);
    if (!clan) {
      throw new HttpError(404, 'Klan nije pronađen.');
    }
    let members = this.clanMembers.get(cleanId);
    if (!members) {
      members = new Map();
      this.clanMembers.set(cleanId, members);
    }

    if (!clan.isStarterRival) {
      let added = 0;
      for (const u of this.users.values()) {
        if (u.clanId !== cleanId || members.has(u.uid)) continue;
        members.set(u.uid, {
          uid: u.uid,
          username: u.username,
          role: clan.captainId === u.uid ? 'captain' : 'member',
        });
        added += 1;
      }
      const actualCount = Math.max(1, members.size);
      if (added > 0 || (members.size > 0 && clan.memberCount !== actualCount)) {
        clan.memberCount = actualCount;
      }
    }

    const membersList: ClanMemberDoc[] = Array.from(members.values()).map((m) => {
      const profile = this.users.get(m.uid);
      return {
        uid: m.uid,
        username: profile?.username ?? m.username,
        role: m.role,
        level: profile?.level ?? 1,
        avatarConfig: profile?.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
      };
    });

    return {
      clan: structuredClone(clan),
      members: membersList,
    };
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
    const preBattle = this.battles.get(params.battleId);
    if (preBattle?.isPlayoff && (preBattle.status === 'lineup' || preBattle.status === 'active')) {
      await this.syncCurrentPlayoff(nowMs);
    }
    const battle = this.battles.get(params.battleId);
    if (!battle) throw new HttpError(404, 'Bitka nije pronađena.');
    const user = this.users.get(params.callerUid);
    if (!user) throw new HttpError(403, 'Profil studenta nije pronađen.');

    if (battle.status === 'lineup' && nowMs >= getBattleLineupExpiresAtMs(battle)) {
      if (battle.isPlayoff) {
        throw new HttpError(400, 'Vreme za biranje tabli za ovu Playoff rundu je isteklo.');
      }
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
    if (allFilled && !battle.isPlayoff) {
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
    const preBattle = this.battles.get(params.battleId);
    if (preBattle?.isPlayoff && (preBattle.status === 'lineup' || preBattle.status === 'active')) {
      await this.syncCurrentPlayoff(nowMs);
    }
    const battle = this.battles.get(params.battleId);
    if (!battle) throw new HttpError(404, 'Bitka nije pronađena.');
    const user = this.users.get(params.callerUid);
    if (!user) throw new HttpError(403, 'Profil studenta nije pronađen.');

    if (battle.status === 'lineup' && nowMs >= getBattleLineupExpiresAtMs(battle)) {
      if (battle.isPlayoff) {
        throw new HttpError(400, 'Vreme za biranje tabli za ovu Playoff rundu je isteklo.');
      }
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
    const preBattle = this.battles.get(battleId);
    if (!preBattle) throw new HttpError(404, 'Bitka nije pronađena.');

    if (preBattle.isPlayoff) {
      const wasAlreadyFinalized = Boolean(
        preBattle.finalizedAt ||
          preBattle.status === 'completed' ||
          preBattle.status === 'expired' ||
          preBattle.status === 'cancelled',
      );
      await this.syncCurrentPlayoff(nowMs);
      const freshBattle = this.battles.get(battleId) ?? preBattle;
      const freshBoardMap = this.boards.get(battleId);
      const freshBoards = freshBoardMap
        ? Array.from(freshBoardMap.values()).sort((a, b) => a.boardNumber - b.boardNumber)
        : [];
      const isNowFinalized = Boolean(
        freshBattle.finalizedAt ||
          freshBattle.status === 'completed' ||
          freshBattle.status === 'expired' ||
          freshBattle.status === 'cancelled',
      );
      return {
        battle: structuredClone(freshBattle),
        boards: structuredClone(freshBoards),
        finalized: !wasAlreadyFinalized && isNowFinalized,
      };
    }

    const battle = preBattle;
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
      if (battle.isPlayoff || nowMs < getBattleLineupExpiresAtMs(battle)) {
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

    if (!battle.isPlayoff && summary.status === 'completed' && summary.winnerSide !== 'draw') {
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
    const preBattle = this.battles.get(battleId);
    if (preBattle?.isPlayoff && (preBattle.status === 'lineup' || preBattle.status === 'active')) {
      await this.syncCurrentPlayoff(nowMs);
    }
    const battle = this.battles.get(battleId);
    if (!battle) throw new HttpError(404, 'Bitka nije pronađena.');
    const board = this.boards.get(battleId)?.get(boardNumber);
    if (!board) throw new HttpError(404, 'Tabla bitke nije pronađena.');
    const user = this.users.get(uid);
    if (!user) throw new HttpError(403, 'Profil studenta nije pronađen.');

    if (battle.status === 'lineup') {
      if (!battle.isPlayoff && nowMs >= getBattleLineupExpiresAtMs(battle)) {
        await this.finalizeBattle(battleId, nowMs);
        throw new HttpError(400, 'Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana.');
      }
      throw new HttpError(
        400,
        battle.isPlayoff
          ? 'Playoff meč još nije počeo (kreće u zakazano vreme runde).'
          : 'Bitka je još u fazi biranja tabli.',
      );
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
    const preBattle = this.battles.get(battleId);
    if (preBattle?.isPlayoff && preBattle.status === 'lineup') {
      await this.syncCurrentPlayoff(nowMs);
    }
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
      if (!battle.isPlayoff && nowMs >= getBattleLineupExpiresAtMs(battle)) {
        await this.finalizeBattle(battleId, nowMs);
        throw new HttpError(400, 'Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana.');
      }
      throw new HttpError(400, 'Bitka još nije aktivirana.');
    }
    const battleEndsAtMs = getBattleEndsAtMs(battle);
    if (session.startedAt >= battleEndsAtMs || nowMs >= battleEndsAtMs + BATTLE_END_GRACE_MS) {
      if (nowMs >= battleEndsAtMs + BATTLE_END_GRACE_MS) {
        await this.finalizeBattle(battleId, nowMs);
      } else if (battle.isPlayoff) {
        await this.syncCurrentPlayoff(nowMs);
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

      if (!battle.isPlayoff && summary.status === 'completed' && summary.winnerSide !== 'draw') {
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

    if (
      battle.isPlayoff &&
      (battle.status === 'completed' ||
        battle.status === 'expired' ||
        Boolean(battle.finalizedAt))
    ) {
      await this.syncCurrentPlayoff(nowMs);
    }

    const latestBattle = this.battles.get(battleId) ?? battle;
    return {
      battle: structuredClone(latestBattle),
      board: structuredClone(board),
      wonBoard,
      points: session.finalPoints,
      timeMs: session.finalTimeMs,
    };
  }

  private syncWeekSync(
    schedule: WeeklyPlayoffSchedule,
    nowMs: number,
    allowCreate: boolean,
  ): PlayoffTournamentDoc | null {
    const existing = this.playoffs.get(schedule.weekId) ?? null;
    if (!existing && !allowCreate) return null;
    if (
      existing &&
      (existing.status === 'not_held' ||
        (existing.status === 'completed' && existing.prizesAwarded))
    ) {
      return structuredClone(existing);
    }

    const clanList = Array.from(this.clans.values());
    const tournament: PlayoffTournamentDoc = existing
      ? structuredClone(existing)
      : buildInitialPlayoffTournament(schedule, clanList);

    if (tournament.status === 'not_held') {
      this.playoffs.set(schedule.weekId, structuredClone(tournament));
      return structuredClone(tournament);
    }

    for (const round of ['quarterfinal', 'semifinal', 'final'] as const) {
      propagateBracketSlots(tournament.matches);
      const roundStartMs =
        round === 'quarterfinal'
          ? schedule.qfAtMs
          : round === 'semifinal'
            ? schedule.sfAtMs
            : schedule.finalAtMs;

      for (const m of tournament.matches) {
        if (m.round !== round) continue;
        if (m.status === 'completed') continue;
        if (!m.clanAId || !m.clanBId) continue;

        const bId = m.battleId || getPlayoffBattleId(schedule.weekId, m.matchId);
        m.battleId = bId;
        m.scheduledStartAt = m.scheduledStartAt || new Date(roundStartMs).toISOString();

        let battle = this.battles.get(bId);
        if (!battle) {
          const clanA = this.clans.get(m.clanAId);
          const clanB = this.clans.get(m.clanBId);
          if (!clanA || !clanB) continue;

          const timing = resolvePlayoffMatchStartTiming(round, roundStartMs, nowMs);
          m.scheduledStartAt = timing.scheduledStartIso;
          m.windowLabel = timing.windowLabel;

          const payload = buildPlayoffBattlePayload({
            weekId: schedule.weekId,
            match: m,
            clanA,
            clanB,
            scheduledStartMs: timing.scheduledStartMs,
            createdAtMs: nowMs,
          });
          this.battles.set(bId, payload.battle);
          const boardMap = new Map<number, BattleBoardDoc>();
          for (const bd of payload.boards) boardMap.set(bd.boardNumber, bd);
          this.boards.set(bId, boardMap);
          const pMap = new Map<number, PrivateBoardScoreDoc>();
          for (const ps of payload.privateScores) pMap.set(ps.boardNumber, ps);
          this.privateScores.set(bId, pMap);
          battle = payload.battle;
        }

        const boardMap = this.boards.get(bId)!;
        const boardsList = Array.from(boardMap.values()).sort(
          (a, b) => a.boardNumber - b.boardNumber,
        );
        const pMap = this.privateScores.get(bId);

        if (battle.status === 'lineup') {
          m.status = 'lineup';
          const schedMs = getMatchScheduledStartMs(m, tournament) || roundStartMs;
          if (nowMs >= schedMs) {
            const cReady =
              boardsList.length === 5 && boardsList.every((bd) => Boolean(bd.challengerUserId));
            const dReady =
              boardsList.length === 5 && boardsList.every((bd) => Boolean(bd.defenderUserId));

            if (cReady && dReady) {
              battle.status = 'active';
              battle.startedAt = new Date(nowMs).toISOString();
              battle.endsAt = new Date(nowMs + BATTLE_ACTIVE_DURATION_MS).toISOString();
              battle.expiresAt = battle.endsAt;
              m.status = 'live';
              m.endsAt = battle.endsAt;
            } else {
              let winnerClanId = '';
              let forfeitReason = '';
              if (cReady && !dReady) {
                winnerClanId = m.clanAId;
                forfeitReason = `${m.clanBName} nije popunio svih 5 tabli do početka runde.`;
              } else if (!cReady && dReady) {
                winnerClanId = m.clanBId;
                forfeitReason = `${m.clanAName} nije popunio svih 5 tabli do početka runde.`;
              } else {
                winnerClanId = resolveHigherSeedClanId(m);
                forfeitReason =
                  'Nijedan klan nije popunio svih 5 tabli do početka runde — prolazi bolje rangirani klan.';
              }
              battle.status = 'completed';
              battle.winnerClanId = winnerClanId;
              battle.pointsAwarded = 0;
              battle.finalizedAt = new Date(nowMs).toISOString();
              battle.forfeit = true;
              battle.forfeitReason = forfeitReason;
              m.status = 'completed';
              m.winnerClanId = winnerClanId;
              m.forfeit = true;
              m.forfeitReason = forfeitReason;
              m.scoreA = 0;
              m.scoreB = 0;
            }
          }
        }

        if (battle.status === 'active') {
          m.status = 'live';
          m.endsAt = battle.endsAt;
          m.scoreA = battle.challengerScore;
          m.scoreB = battle.defenderScore;

          const allResolved =
            boardsList.length === 5 && boardsList.every((bd) => bd.status === 'resolved');
          const endsAtMs = getBattleEndsAtMs(battle);
          if (allResolved || nowMs >= endsAtMs + BATTLE_END_GRACE_MS) {
            const resolvedBoards = boardsList.map((bd) =>
              resolveBoardOutcome(bd, battle!.isRivalSimulation, pMap?.get(bd.boardNumber)),
            );
            const awards = collectResolvedBoardAwards(battle, boardsList, resolvedBoards);
            for (const rb of resolvedBoards) {
              boardMap.set(rb.boardNumber, rb);
            }
            const cClan = this.clans.get(battle.challengerClanId);
            const dClan = this.clans.get(battle.defenderClanId);
            const summary = computeBattleFinalSummary(
              battle,
              resolvedBoards,
              cClan?.studyYear ?? battle.challengerYear,
              dClan?.studyYear ?? battle.defenderYear,
            );
            const isRawDraw =
              summary.challengerScore === summary.defenderScore &&
              summary.challengerTotalPoints === summary.defenderTotalPoints &&
              summary.challengerTotalTimeMs === summary.defenderTotalTimeMs;
            const winnerClanId = summary.winnerClanId || resolveHigherSeedClanId(m);

            battle.challengerScore = summary.challengerScore;
            battle.defenderScore = summary.defenderScore;
            battle.challengerTotalPoints = summary.challengerTotalPoints;
            battle.defenderTotalPoints = summary.defenderTotalPoints;
            battle.challengerTotalTimeMs = summary.challengerTotalTimeMs;
            battle.defenderTotalTimeMs = summary.defenderTotalTimeMs;
            battle.winnerClanId = winnerClanId;
            battle.pointsAwarded = 0;
            battle.status = 'completed';
            battle.finalizedAt = new Date(nowMs).toISOString();
            if (isRawDraw) {
              battle.tiebreakReason = 'Nerešeno posle 30 min — prolazi bolje rangirani klan.';
              m.tiebreakHigherSeed = true;
            }
            this.applyPlayerAwards(awards, nowMs);

            m.status = 'completed';
            m.scoreA = summary.challengerScore;
            m.scoreB = summary.defenderScore;
            m.winnerClanId = winnerClanId;
          }
        } else if (battle.status === 'completed' || battle.status === 'expired') {
          const winnerClanId = battle.winnerClanId || resolveHigherSeedClanId(m);
          if (battle.status === 'expired' || !battle.winnerClanId) {
            battle.status = 'completed';
            battle.winnerClanId = winnerClanId;
            battle.tiebreakReason = 'Nerešeno posle 30 min — prolazi bolje rangirani klan.';
            m.tiebreakHigherSeed = true;
          }
          m.status = 'completed';
          m.scoreA = battle.challengerScore;
          m.scoreB = battle.defenderScore;
          m.winnerClanId = winnerClanId;
          if (battle.forfeit) {
            m.forfeit = true;
            m.forfeitReason = battle.forfeitReason;
          }
        }
      }

      propagateBracketSlots(tournament.matches);
    }

    const fin = tournament.matches.find((m) => m.round === 'final');
    if (fin && fin.status === 'completed' && fin.winnerClanId) {
      tournament.championClanId = fin.winnerClanId;
      const champClan = this.clans.get(fin.winnerClanId);
      const champIsA = fin.clanAId === fin.winnerClanId;
      tournament.championClanName =
        champClan?.name ?? (champIsA ? fin.clanAName : fin.clanBName);
      const champFacultyId =
        champClan?.facultyId ??
        NOVI_SAD_FACULTIES.find(
          (f) =>
            f.shortName.toLowerCase() ===
            (champIsA ? fin.clanAFaculty : fin.clanBFaculty).toLowerCase(),
        )?.id ??
        '';
      tournament.championFacultyId = champFacultyId;
      tournament.championCrest =
        champClan?.crestConfig ?? (champIsA ? fin.clanACrest : fin.clanBCrest);

      const { runnerUpClanId, prizes } = computePlayoffPrizes(tournament.matches);
      if (runnerUpClanId) {
        const runnerClan = this.clans.get(runnerUpClanId);
        tournament.runnerUpClanId = runnerUpClanId;
        tournament.runnerUpClanName =
          runnerClan?.name ??
          (fin.clanAId === runnerUpClanId ? fin.clanAName : fin.clanBName);
      }

      if (!tournament.prizesAwarded) {
        const ensureFac = (facId: string): FacultyFirestoreState | null => {
          const existing = this.faculties.get(facId);
          if (existing) return existing;
          const meta = NOVI_SAD_FACULTIES.find((f) => f.id === facId);
          if (!meta) return null;
          const created: FacultyFirestoreState = {
            id: meta.id,
            name: meta.name,
            shortName: meta.shortName,
            latitude: meta.latitude,
            longitude: meta.longitude,
            address: meta.address,
            totalPoints: 0,
            topClanId: '',
            topClanName: '',
            currentCrownUntil: '',
          };
          this.faculties.set(facId, created);
          return created;
        };

        for (const prize of prizes) {
          const clan = this.clans.get(prize.clanId);
          if (!clan) continue;
          clan.points += prize.pointsDelta;
          const fac = ensureFac(clan.facultyId);
          if (fac) fac.totalPoints = (fac.totalPoints ?? 0) + prize.pointsDelta;
        }
        if (champFacultyId) {
          const champFac = ensureFac(champFacultyId);
          if (champFac) {
            champFac.topClanId = tournament.championClanId;
            champFac.topClanName = tournament.championClanName;
            champFac.currentCrownUntil = schedule.nextLockAtIso;
          }
        }
        tournament.prizesAwarded = true;
      }
    }

    tournament.status = deriveTournamentStatus(tournament.matches, tournament.championClanId);
    this.playoffs.set(schedule.weekId, structuredClone(tournament));
    return structuredClone(tournament);
  }

  async getCurrentPlayoff(nowMs: number): Promise<PlayoffTournamentDoc> {
    const thisWeek = getWeeklyPlayoffSchedule(nowMs);
    const prevWeek = getWeeklyPlayoffSchedule(thisWeek.prevWeekRefMs);

    const existing = this.playoffs.get(thisWeek.weekId);
    if (existing) {
      return structuredClone(existing);
    }

    if (nowMs < thisWeek.lockAtMs) {
      const prevExisting = this.playoffs.get(prevWeek.weekId);
      if (prevExisting && prevExisting.status === 'completed') {
        return {
          ...structuredClone(prevExisting),
          nextWeekId: thisWeek.weekId,
          nextLockAt: thisWeek.lockAtIso,
        };
      }
    }

    return buildUpcomingPlayoffShell(thisWeek);
  }

  async syncCurrentPlayoff(nowMs: number): Promise<PlayoffTournamentDoc> {
    const run = async () => {
      const thisWeek = getWeeklyPlayoffSchedule(nowMs);
      const prevWeek = getWeeklyPlayoffSchedule(thisWeek.prevWeekRefMs);

      if (nowMs >= thisWeek.lockAtMs) {
        const synced = this.syncWeekSync(thisWeek, nowMs, true);
        return synced ?? buildUpcomingPlayoffShell(thisWeek);
      }

      const prevSynced = this.syncWeekSync(prevWeek, nowMs, false);
      if (prevSynced && prevSynced.status === 'completed') {
        return {
          ...prevSynced,
          nextWeekId: thisWeek.weekId,
          nextLockAt: thisWeek.lockAtIso,
        };
      }

      return buildUpcomingPlayoffShell(thisWeek);
    };

    const next = this.syncLock.then(run, run);
    this.syncLock = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async createDuel(
    params: { callerUid: string; targetUid: string },
    nowMs: number,
  ): Promise<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }> {
    const { callerUid, targetUid } = params;
    if (!targetUid || targetUid === callerUid) {
      throw new HttpError(400, 'Ne možeš izazvati samog sebe na duel.');
    }

    const caller = this.users.get(callerUid);
    const target = this.users.get(targetUid);
    if (!caller || !target) {
      throw new HttpError(404, 'Profil igrača nije pronađen.');
    }

    const pairId = getCanonicalPairId(callerUid, targetUid);
    const friendship = this.friendships.get(pairId);
    if (!friendship) {
      throw new HttpError(403, 'Možeš izazvati samo prihvaćenog prijatelja.');
    }
    if (friendship.status !== 'accepted') {
      throw new HttpError(403, 'Prijateljstvo mora biti prihvaćeno pre slanja poziva za duel.');
    }

    for (const d of this.duels.values()) {
      if (d.status === 'pending' && nowMs >= getDuelInviteExpiresAtMs(d)) {
        d.status = 'expired';
        d.finalizedAt = new Date(nowMs).toISOString();
      } else if (
        d.pairId === pairId &&
        d.status === 'active' &&
        nowMs >= getDuelEndsAtMs(d) + BATTLE_END_GRACE_MS
      ) {
        await this.finalizeDuel(d.id, nowMs);
      }
    }

    for (const d of this.duels.values()) {
      if (d.pairId === pairId && (d.status === 'pending' || d.status === 'active')) {
        throw new HttpError(409, 'Već postoji aktivan duel ili poslat poziv između vas.');
      }
    }

    const callerPending = Array.from(this.duels.values()).filter(
      (d) => d.challengerUid === callerUid && d.status === 'pending',
    ).length;
    if (callerPending >= FRIENDLY_DUEL_MAX_PENDING_SENT) {
      throw new HttpError(
        429,
        `Dostigao si maksimum od ${FRIENDLY_DUEL_MAX_PENDING_SENT} poslatih poziva na čekanju.`,
      );
    }

    const duelId = crypto.randomUUID();
    const generatedBoards = generateBattleBoardsSeed(duelId);
    const inviteExpiresAtMs = nowMs + FRIENDLY_DUEL_INVITE_TTL_MS;
    const inviteExpiresAt = new Date(inviteExpiresAtMs).toISOString();
    const [uidA, uidB] = [callerUid, targetUid].sort();

    const duel: FriendlyDuelDoc = {
      id: duelId,
      pairId,
      participantUids: [uidA, uidB],
      challengerUid: callerUid,
      challengerUsername: caller.username,
      challengerAvatarConfig: caller.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
      defenderUid: targetUid,
      defenderUsername: target.username,
      defenderAvatarConfig: target.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
      status: 'pending',
      challengerScore: 0,
      defenderScore: 0,
      winnerSide: 'pending',
      winnerUid: '',
      inviteExpiresAt,
      inviteExpiresAtMs,
      createdAtMs: nowMs,
    };

    const boardMap = new Map<number, BattleBoardDoc>();
    const privMap = new Map<number, PrivateBoardScoreDoc>();
    const boardsList: BattleBoardDoc[] = generatedBoards.map((gb) => {
      const boardDoc: BattleBoardDoc = {
        boardNumber: gb.boardNumber,
        gameType: gb.gameType,
        gameSeed: gb.gameSeed,
        challengerUserId: callerUid,
        challengerUsername: caller.username,
        defenderUserId: targetUid,
        defenderUsername: target.username,
        challengerPoints: 0,
        challengerTimeMs: 0,
        defenderPoints: 0,
        defenderTimeMs: 0,
        winnerSide: 'pending',
        status: 'pending',
      };
      boardMap.set(gb.boardNumber, boardDoc);
      privMap.set(gb.boardNumber, {
        boardNumber: gb.boardNumber,
        challengerPoints: 0,
        challengerTimeMs: 0,
        defenderPoints: 0,
        defenderTimeMs: 0,
      });
      return boardDoc;
    });

    this.duels.set(duelId, duel);
    this.duelBoards.set(duelId, boardMap);
    this.duelPrivateScores.set(duelId, privMap);

    return { duel: structuredClone(duel), boards: structuredClone(boardsList) };
  }

  async respondToDuelInvite(
    params: { duelId: string; callerUid: string; action: 'accept' | 'decline' | 'cancel' },
    nowMs: number,
  ): Promise<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }> {
    const duel = this.duels.get(params.duelId);
    if (!duel) throw new HttpError(404, 'Prijateljski duel nije pronađen.');

    if (duel.challengerUid !== params.callerUid && duel.defenderUid !== params.callerUid) {
      throw new HttpError(403, 'Nisi učesnik ovog duela.');
    }
    if (params.action === 'cancel' && duel.challengerUid !== params.callerUid) {
      throw new HttpError(403, 'Samo izazivač može otkazati poziv.');
    }
    if (
      (params.action === 'accept' || params.action === 'decline') &&
      duel.defenderUid !== params.callerUid
    ) {
      throw new HttpError(403, 'Samo pozvani prijatelj može prihvatiti ili odbiti duel.');
    }

    if (duel.status === 'pending' && nowMs >= getDuelInviteExpiresAtMs(duel)) {
      duel.status = 'expired';
      duel.finalizedAt = new Date(nowMs).toISOString();
      throw new HttpError(400, 'Poziv za prijateljski duel je istekao (važio je 24 sata).');
    }

    if (duel.status !== 'pending') {
      throw new HttpError(400, 'Ovaj poziv za duel više nije na čekanju.');
    }

    if (params.action === 'accept') {
      const endsAtMs = nowMs + BATTLE_ACTIVE_DURATION_MS;
      duel.status = 'active';
      duel.startedAt = new Date(nowMs).toISOString();
      duel.endsAtMs = endsAtMs;
      duel.endsAt = new Date(endsAtMs).toISOString();
    } else {
      duel.status = params.action === 'decline' ? 'declined' : 'cancelled';
      duel.finalizedAt = new Date(nowMs).toISOString();
    }

    const boardMap = this.duelBoards.get(params.duelId);
    const boards = boardMap
      ? Array.from(boardMap.values()).sort((a, b) => a.boardNumber - b.boardNumber)
      : [];
    return { duel: structuredClone(duel), boards: structuredClone(boards) };
  }

  async finalizeDuel(duelId: string, nowMs: number) {
    const duel = this.duels.get(duelId);
    if (!duel) throw new HttpError(404, 'Prijateljski duel nije pronađen.');

    const boardMap = this.duelBoards.get(duelId);
    const boardsList = boardMap
      ? Array.from(boardMap.values()).sort((a, b) => a.boardNumber - b.boardNumber)
      : [];

    if (
      duel.finalizedAt ||
      duel.status === 'completed' ||
      duel.status === 'expired' ||
      duel.status === 'declined' ||
      duel.status === 'cancelled'
    ) {
      return { duel: structuredClone(duel), boards: structuredClone(boardsList), finalized: false };
    }

    if (duel.status === 'pending') {
      if (nowMs < getDuelInviteExpiresAtMs(duel)) {
        return {
          duel: structuredClone(duel),
          boards: structuredClone(boardsList),
          finalized: false,
        };
      }
      duel.status = 'expired';
      duel.finalizedAt = new Date(nowMs).toISOString();
      return { duel: structuredClone(duel), boards: structuredClone(boardsList), finalized: true };
    }

    const allBoardsPlayed =
      boardsList.length === 5 && boardsList.every((b) => b.status === 'resolved');
    if (!allBoardsPlayed && nowMs < getDuelEndsAtMs(duel) + BATTLE_END_GRACE_MS) {
      return { duel: structuredClone(duel), boards: structuredClone(boardsList), finalized: false };
    }

    const privMap = this.duelPrivateScores.get(duelId);
    const resolvedBoards = boardsList.map((b) =>
      resolveBoardOutcome(b, false, privMap?.get(b.boardNumber)),
    );
    if (boardMap) {
      for (const rb of resolvedBoards) {
        boardMap.set(rb.boardNumber, rb);
      }
    }

    const summary = resolveDuelFinalSummary(duel, resolvedBoards);
    duel.challengerScore = summary.challengerScore;
    duel.defenderScore = summary.defenderScore;
    duel.challengerTotalPoints = summary.challengerTotalPoints;
    duel.defenderTotalPoints = summary.defenderTotalPoints;
    duel.challengerTotalTimeMs = summary.challengerTotalTimeMs;
    duel.defenderTotalTimeMs = summary.defenderTotalTimeMs;
    duel.winnerSide = summary.winnerSide;
    duel.winnerUid = summary.winnerUid;
    duel.status = 'completed';
    duel.finalizedAt = new Date(nowMs).toISOString();

    const pairId = duel.pairId || getCanonicalPairId(duel.challengerUid, duel.defenderUid);
    const nextRecord = computeUpdatedDuelRecord(
      this.duelRecords.get(pairId) ?? null,
      pairId,
      summary.winnerUid,
      duel.challengerUid,
      duel.defenderUid,
    );
    this.duelRecords.set(pairId, nextRecord);

    return { duel: structuredClone(duel), boards: structuredClone(resolvedBoards), finalized: true };
  }

  async getDuelStartEligibility(
    duelId: string,
    boardNumber: number,
    gameType: MiniGameType,
    uid: string,
    nowMs: number,
  ) {
    const duel = this.duels.get(duelId);
    if (!duel) throw new HttpError(404, 'Prijateljski duel nije pronađen.');
    const board = this.duelBoards.get(duelId)?.get(boardNumber);
    if (!board) throw new HttpError(404, 'Tabla duela nije pronađena.');

    if (uid !== duel.challengerUid && uid !== duel.defenderUid) {
      throw new HttpError(403, 'Nisi učesnik ovog duela.');
    }

    if (duel.status === 'pending') {
      if (nowMs >= getDuelInviteExpiresAtMs(duel)) {
        await this.finalizeDuel(duelId, nowMs);
        throw new HttpError(400, 'Poziv za prijateljski duel je istekao (24 sata).');
      }
      throw new HttpError(400, 'Duel još nije prihvaćen.');
    }

    if (duel.status === 'active' && nowMs >= getDuelEndsAtMs(duel)) {
      if (nowMs >= getDuelEndsAtMs(duel) + BATTLE_END_GRACE_MS) {
        await this.finalizeDuel(duelId, nowMs);
      }
      throw new HttpError(400, 'Vreme za ovaj duel (30 minuta) je isteklo.');
    }

    if (duel.status !== 'active') throw new HttpError(400, 'Duel trenutno nije aktivan.');

    const duelEndsAtMs = getDuelEndsAtMs(duel);
    if (duelEndsAtMs - nowMs < BATTLE_MIN_START_REMAINING_MS) {
      throw new HttpError(400, 'Duel se završava za manje od 20 sekundi.');
    }

    if (board.gameType !== gameType) {
      throw new HttpError(400, 'Tip mini-igre ne odgovara izabranoj tabli.');
    }

    const canChallenger =
      uid === duel.challengerUid &&
      (board.status === 'pending' || board.status === 'defender_done');
    const canDefender =
      uid === duel.defenderUid &&
      (board.status === 'pending' || board.status === 'challenger_done');

    if (!canChallenger && !canDefender) {
      throw new HttpError(403, 'Već si odigrao ovu tablu duela.');
    }

    return { seedKey: `duel_${duelId}_b${boardNumber}`, duelEndsAtMs };
  }

  async settleDuelBoard(
    duelId: string,
    boardNumber: number,
    sessionId: string,
    callerUid: string,
    nowMs: number,
  ) {
    const session = this.sessions.get(sessionId);
    const duel = this.duels.get(duelId);
    const board = this.duelBoards.get(duelId)?.get(boardNumber);

    if (!session) throw new HttpError(404, 'Sesija igre nije pronađena.');
    if (!duel) throw new HttpError(404, 'Prijateljski duel nije pronađen.');
    if (!board) throw new HttpError(404, 'Tabla duela nije pronađena.');
    if (session.uid !== callerUid) throw new HttpError(403, 'Sesija ne pripada igraču.');
    if (!session.finished) throw new HttpError(400, 'Igra nije završena.');
    if (session.battleSettled) throw new HttpError(409, 'Već upisano na tablu.');
    if (
      session.mode !== 'duel' ||
      session.duelId !== duelId ||
      session.boardNumber !== boardNumber
    ) {
      throw new HttpError(400, 'Sesija ne pripada ovoj tabli duela.');
    }

    if (
      duel.status === 'completed' ||
      duel.status === 'expired' ||
      duel.status === 'declined' ||
      duel.status === 'cancelled'
    ) {
      throw new HttpError(400, 'Duel je već završen, istekao ili otkazan.');
    }

    if (duel.status === 'pending') {
      if (nowMs >= getDuelInviteExpiresAtMs(duel)) {
        await this.finalizeDuel(duelId, nowMs);
        throw new HttpError(400, 'Poziv za prijateljski duel je istekao (24 sata).');
      }
      throw new HttpError(400, 'Duel još nije prihvaćen.');
    }

    const duelEndsAtMs = getDuelEndsAtMs(duel);
    if (session.startedAt >= duelEndsAtMs || nowMs >= duelEndsAtMs + BATTLE_END_GRACE_MS) {
      if (nowMs >= duelEndsAtMs + BATTLE_END_GRACE_MS) {
        await this.finalizeDuel(duelId, nowMs);
      }
      throw new HttpError(400, 'Vreme za ovaj duel (30 minuta) je isteklo.');
    }

    if (board.status === 'resolved') throw new HttpError(409, 'Ova tabla je već rešena.');
    if (board.gameType !== session.gameType) {
      throw new HttpError(400, 'Tip igre sesije ne odgovara ovoj tabli.');
    }

    const side =
      callerUid === duel.challengerUid
        ? 'challenger'
        : callerUid === duel.defenderUid
          ? 'defender'
          : null;
    if (!side) throw new HttpError(403, 'Nisi učesnik ovog duela.');
    if (
      (side === 'challenger' && board.status === 'challenger_done') ||
      (side === 'defender' && board.status === 'defender_done')
    ) {
      throw new HttpError(409, 'Već si odigrao ovu tablu.');
    }

    let privMap = this.duelPrivateScores.get(duelId);
    if (!privMap) {
      privMap = new Map();
      this.duelPrivateScores.set(duelId, privMap);
    }
    const existingPrivate = privMap.get(boardNumber);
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

    privMap.set(boardNumber, {
      boardNumber,
      challengerPoints: realChallengerPts,
      challengerTimeMs: realChallengerTime,
      defenderPoints: realDefenderPts,
      defenderTimeMs: realDefenderTime,
    });

    const bothDone =
      (side === 'challenger' && board.status === 'defender_done') ||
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

    const boardMap = this.duelBoards.get(duelId)!;
    const allBoards = Array.from(boardMap.values()).sort((a, b) => a.boardNumber - b.boardNumber);
    let cScore = 0;
    let dScore = 0;
    for (const b of allBoards) {
      if (b.winnerSide === 'challenger') cScore += 1;
      if (b.winnerSide === 'defender') dScore += 1;
    }
    duel.challengerScore = cScore;
    duel.defenderScore = dScore;

    const wonBoard =
      bothDone && board.winnerSide !== 'draw' ? board.winnerSide === side : undefined;

    const allBoardsPlayed =
      allBoards.length === 5 && allBoards.every((b) => b.status === 'resolved');
    if (allBoardsPlayed && !duel.finalizedAt) {
      const summary = resolveDuelFinalSummary(duel, allBoards);
      duel.challengerScore = summary.challengerScore;
      duel.defenderScore = summary.defenderScore;
      duel.challengerTotalPoints = summary.challengerTotalPoints;
      duel.defenderTotalPoints = summary.defenderTotalPoints;
      duel.challengerTotalTimeMs = summary.challengerTotalTimeMs;
      duel.defenderTotalTimeMs = summary.defenderTotalTimeMs;
      duel.winnerSide = summary.winnerSide;
      duel.winnerUid = summary.winnerUid;
      duel.status = 'completed';
      duel.finalizedAt = new Date(nowMs).toISOString();

      const pairId = duel.pairId || getCanonicalPairId(duel.challengerUid, duel.defenderUid);
      const nextRecord = computeUpdatedDuelRecord(
        this.duelRecords.get(pairId) ?? null,
        pairId,
        summary.winnerUid,
        duel.challengerUid,
        duel.defenderUid,
      );
      this.duelRecords.set(pairId, nextRecord);
    }

    session.battleSettled = true;
    return {
      duel: structuredClone(duel),
      board: structuredClone(board),
      wonBoard,
      points: session.finalPoints,
      timeMs: session.finalTimeMs,
    };
  }
}
