import crypto from 'node:crypto';
import {
  FieldValue,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore';
import {
  BATTLE_ACTIVE_DURATION_MS,
  BATTLE_END_GRACE_MS,
  BATTLE_LINEUP_DURATION_MS,
  BATTLE_MIN_START_REMAINING_MS,
  DEFAULT_AVATAR_CONFIG,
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
} from '../shared/noviSadData.ts';
import type {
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
  PlayoffMatchEntry,
  PlayoffTournamentDoc,
  UserProfilePublic,
} from '../shared/types.ts';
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
} from './battleLogic.ts';
import {
  createFirestoreContentProvider,
  type ActiveGameContent,
} from './contentCache.ts';
import {
  computeUpdatedDuelRecord,
  getDuelEndsAtMs,
  getDuelInviteExpiresAtMs,
  resolveDuelFinalSummary,
} from './duelLogic.ts';
import {
  computeDeterministicRivalScore,
  generateBattleBoardsSeed,
  type SkockoSymbol,
} from './gameEngine.ts';
import { HttpError } from './httpError.ts';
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
} from './playoffLogic.ts';

export { HttpError };

export type AsocijacijeTarget = 'A' | 'B' | 'V' | 'G' | 'FINAL';

export interface GameSessionDoc {
  sessionId: string;
  uid: string;
  mode: 'practice' | 'battle' | 'duel';
  gameType: MiniGameType;
  seedKey: string;
  battleId?: string;
  duelId?: string;
  boardNumber?: number;
  battleEndsAt?: number;
  startedAt: number;
  expiresAt: number;
  durationMs: number;
  finished: boolean;
  finalPoints: number;
  finalTimeMs: number;
  won: boolean;
  practiceSettled: boolean;
  battleSettled: boolean;
  // Slagalica
  letters?: string[];
  maxTileLength?: number;
  bestWord?: string;
  // Moj broj
  target?: number;
  numbers?: number[];
  // Spojnice
  setId?: string;
  title?: string;
  category?: string;
  leftItems?: string[];
  rightItems?: string[];
  attempts?: Array<{ leftText: string; rightText: string; correct: boolean }>;
  usedRight?: string[];
  correctCount?: number;
  // Skocko
  secret?: SkockoSymbol[];
  attemptsUsed?: number;
  guesses?: Array<{ guess: SkockoSymbol[]; exact: number; misplaced: number }>;
  // Asocijacije
  openedClues?: Record<'A' | 'B' | 'V' | 'G', number[]>;
  solvedColumns?: Record<'A' | 'B' | 'V' | 'G', boolean>;
  wrongGuesses?: Record<AsocijacijeTarget, number>;
  finalSolved?: boolean;
}

export interface SeedClaimDoc {
  id: string;
  uid: string;
  seedKey: string;
  sessionId: string;
  startedAt: number;
  expiresAt: number;
  submitted: boolean;
}

export function buildClaimId(uid: string, seedKey: string): string {
  // Safe Firestore doc id without slashes
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeSeed = seedKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${safeUid}__${safeSeed}`.slice(0, 128);
}

function readTimestampMs(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (
    raw &&
    typeof raw === 'object' &&
    'toMillis' in raw &&
    typeof (raw as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (raw as { toMillis: () => number }).toMillis();
  }
  return 0;
}

interface AwardTargetSnaps {
  uid: string;
  uRef: DocumentReference;
  uSnap: DocumentSnapshot;
  mRef: DocumentReference;
  mSnap: DocumentSnapshot;
}

async function readAwardTargets(
  db: Firestore,
  tx: Transaction,
  awards: BoardPlayerAward[],
  preloadedCaller?: AwardTargetSnaps,
): Promise<Map<string, AwardTargetSnaps>> {
  const byUid = new Map<string, AwardTargetSnaps>();
  if (awards.length === 0) return byUid;

  const pending: Array<{ uid: string; clanId: string }> = [];
  const seen = new Set<string>();
  for (const a of awards) {
    if (seen.has(a.uid)) continue;
    seen.add(a.uid);
    if (preloadedCaller && a.uid === preloadedCaller.uid) {
      byUid.set(a.uid, preloadedCaller);
    } else {
      pending.push({ uid: a.uid, clanId: a.clanId });
    }
  }

  if (pending.length > 0) {
    const fetched = await Promise.all(
      pending.map(async ({ uid, clanId }) => {
        const uRef = db.collection('users_public').doc(uid);
        const mRef = db.collection('clans').doc(clanId).collection('members').doc(uid);
        const [uSnap, mSnap] = await Promise.all([tx.get(uRef), tx.get(mRef)]);
        return { uid, uRef, uSnap, mRef, mSnap };
      }),
    );
    for (const entry of fetched) {
      byUid.set(entry.uid, entry);
    }
  }

  return byUid;
}

function writePlayerAwards(
  tx: Transaction,
  awards: BoardPlayerAward[],
  targets: Map<string, AwardTargetSnaps>,
  nowMs: number,
) {
  if (awards.length === 0) return;
  const grouped = new Map<string, BoardPlayerAward[]>();
  for (const a of awards) {
    const list = grouped.get(a.uid) ?? [];
    list.push(a);
    grouped.set(a.uid, list);
  }
  for (const [uid, userAwards] of grouped.entries()) {
    const target = targets.get(uid);
    if (!target || !target.uSnap.exists) continue;
    let currentProfile = target.uSnap.data() as UserProfilePublic;
    let latestProg: ReturnType<typeof computeNextUserProgress> | null = null;
    for (const a of userAwards) {
      latestProg = computeNextUserProgress(
        currentProfile,
        {
          addXp: 25 + a.points,
          gameType: a.gameType,
          score: a.points,
          won: a.won,
        },
        nowMs,
      );
      currentProfile = { ...currentProfile, ...latestProg };
    }
    if (latestProg) {
      tx.update(target.uRef, {
        ...latestProg,
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (target.mSnap.exists) {
        tx.update(target.mRef, { level: latestProg.level });
      }
    }
  }
}

export interface ServerStore {
  getActiveContent(nowMs: number): Promise<ActiveGameContent>;
  invalidateContentCache(): void;

  joinClan(
    params: {
      callerUid: string;
      customClanName?: string;
      customCrestConfig?: CrestConfig;
    },
    nowMs: number,
  ): Promise<{ clan: ClanDoc; role: 'captain' | 'member' }>;

  syncClanMembers(clanId: string): Promise<{ clan: ClanDoc; members: ClanMemberDoc[] }>;

  createBattle(
    params: {
      callerUid: string;
      defenderClanId: string;
    },
    nowMs: number,
  ): Promise<{ battle: ClanBattleDoc; boards: BattleBoardDoc[] }>;

  claimBattleBoard(
    params: {
      battleId: string;
      boardNumber: number;
      callerUid: string;
    },
    nowMs: number,
  ): Promise<{ battle: ClanBattleDoc; boards: BattleBoardDoc[] }>;

  unclaimBattleBoard(
    params: {
      battleId: string;
      boardNumber: number;
      callerUid: string;
    },
    nowMs: number,
  ): Promise<{ battle: ClanBattleDoc; boards: BattleBoardDoc[] }>;

  finalizeBattle(
    battleId: string,
    nowMs: number,
  ): Promise<{ battle: ClanBattleDoc; boards: BattleBoardDoc[]; finalized: boolean }>;

  getBattleStartEligibility(
    battleId: string,
    boardNumber: number,
    gameType: MiniGameType,
    uid: string,
    nowMs: number,
  ): Promise<{ seedKey: string; battleEndsAtMs: number }>;

  startSession(
    session: GameSessionDoc,
    claim: SeedClaimDoc | null,
    nowMs: number,
  ): Promise<GameSessionDoc>;

  mutateSession<T>(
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
  ): Promise<T>;

  settleBattleBoard(
    battleId: string,
    boardNumber: number,
    sessionId: string,
    callerUid: string,
    nowMs: number,
  ): Promise<{
    battle: ClanBattleDoc;
    board: BattleBoardDoc;
    wonBoard?: boolean;
    points: number;
    timeMs: number;
  }>;

  getCurrentPlayoff(nowMs: number): Promise<PlayoffTournamentDoc>;
  syncCurrentPlayoff(nowMs: number): Promise<PlayoffTournamentDoc>;

  createDuel(
    params: {
      callerUid: string;
      targetUid: string;
    },
    nowMs: number,
  ): Promise<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }>;

  respondToDuelInvite(
    params: {
      duelId: string;
      callerUid: string;
      action: 'accept' | 'decline' | 'cancel';
    },
    nowMs: number,
  ): Promise<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }>;

  finalizeDuel(
    duelId: string,
    nowMs: number,
  ): Promise<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[]; finalized: boolean }>;

  getDuelStartEligibility(
    duelId: string,
    boardNumber: number,
    gameType: MiniGameType,
    uid: string,
    nowMs: number,
  ): Promise<{ seedKey: string; duelEndsAtMs: number }>;

  settleDuelBoard(
    duelId: string,
    boardNumber: number,
    sessionId: string,
    callerUid: string,
    nowMs: number,
  ): Promise<{
    duel: FriendlyDuelDoc;
    board: BattleBoardDoc;
    wonBoard?: boolean;
    points: number;
    timeMs: number;
  }>;
}

// ---------------------------------------------------------------------------
// Production Firestore Store (Firebase Admin SDK)
// ---------------------------------------------------------------------------
export function createFirestoreStore(db: Firestore): ServerStore {
  const contentProvider = createFirestoreContentProvider(db);

  return {
    async getActiveContent(nowMs) {
      return contentProvider.getActiveContent(nowMs);
    },

    invalidateContentCache() {
      contentProvider.invalidate();
    },

    async joinClan({ callerUid, customClanName, customCrestConfig }) {
      const userRef = db.collection('users_public').doc(callerUid);

      return db.runTransaction(async (tx) => {
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists) {
          throw new HttpError(404, 'Profil studenta nije pronađen.');
        }
        const user = userSnap.data() as UserProfilePublic;
        const dept = NOVI_SAD_DEPARTMENTS.find(
          (d) => d.id === user.departmentId && d.facultyId === user.facultyId,
        );
        if (!dept) {
          throw new HttpError(400, 'Neispravan smer ili fakultet u profilu.');
        }

        const expectedClanId = `${dept.id}_y${user.studyYear}`;
        if (user.clanId !== expectedClanId) {
          throw new HttpError(400, 'ID klana u profilu ne odgovara smeru i godini.');
        }

        const clanRef = db.collection('clans').doc(expectedClanId);
        const membersColRef = clanRef.collection('members');
        const memberRef = membersColRef.doc(callerUid);
        const facRef = db.collection('faculties').doc(user.facultyId);
        const clanUsersQuery = db
          .collection('users_public')
          .where('clanId', '==', expectedClanId);

        const [clanSnap, memberSnap, membersSnap, clanUsersSnap, facSnap] = await Promise.all([
          tx.get(clanRef),
          tx.get(memberRef),
          tx.get(membersColRef),
          tx.get(clanUsersQuery),
          tx.get(facRef),
        ]);

        if (!facSnap.exists) {
          const facMeta = NOVI_SAD_FACULTIES.find((f) => f.id === user.facultyId);
          if (facMeta) {
            const facDoc: FacultyFirestoreState = {
              id: facMeta.id,
              name: facMeta.name,
              shortName: facMeta.shortName,
              latitude: facMeta.latitude,
              longitude: facMeta.longitude,
              address: facMeta.address,
              topClanId: '',
              topClanName: '',
              currentCrownUntil: '',
              totalPoints: 0,
            };
            tx.set(facRef, facDoc);
          }
        }

        const existingMemberUids = new Set(membersSnap.docs.map((d) => d.id));
        const missingUsers: UserProfilePublic[] = [];
        for (const docSnap of clanUsersSnap.docs) {
          const u = docSnap.data() as UserProfilePublic;
          if (!existingMemberUids.has(u.uid) && u.uid !== callerUid) {
            missingUsers.push(u);
          }
        }

        if (!clanSnap.exists) {
          const cleanName =
            typeof customClanName === 'string' && customClanName.trim().length >= 3
              ? customClanName.trim().slice(0, 48)
              : `${dept.shortCode} Legija`;

          const totalCount = 1 + missingUsers.length;
          const newClan: ClanDoc = {
            id: expectedClanId,
            facultyId: user.facultyId,
            departmentId: dept.id,
            departmentName: dept.name,
            studyYear: user.studyYear,
            name: cleanName,
            crestConfig: sanitizeCrestConfig(customCrestConfig),
            points: 0,
            wins: 0,
            losses: 0,
            memberCount: totalCount,
            captainId: callerUid,
            isStarterRival: false,
          };

          tx.set(clanRef, {
            ...newClan,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          tx.set(memberRef, {
            uid: callerUid,
            username: user.username,
            role: 'captain',
            level: user.level ?? 1,
            avatarConfig: user.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
            joinedAt: FieldValue.serverTimestamp(),
          });
          for (const extraUser of missingUsers) {
            tx.set(membersColRef.doc(extraUser.uid), {
              uid: extraUser.uid,
              username: extraUser.username,
              role: 'member',
              level: extraUser.level ?? 1,
              avatarConfig: extraUser.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
              joinedAt: FieldValue.serverTimestamp(),
            });
          }
          return { clan: newClan, role: 'captain' };
        }

        const existingClan = clanSnap.data() as ClanDoc;
        const callerRole: 'captain' | 'member' =
          existingClan.captainId === callerUid ? 'captain' : 'member';
        const callerAdded = !memberSnap.exists;

        if (callerAdded) {
          tx.set(memberRef, {
            uid: callerUid,
            username: user.username,
            role: callerRole,
            level: user.level ?? 1,
            avatarConfig: user.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
            joinedAt: FieldValue.serverTimestamp(),
          });
        }

        for (const extraUser of missingUsers) {
          tx.set(membersColRef.doc(extraUser.uid), {
            uid: extraUser.uid,
            username: extraUser.username,
            role: existingClan.captainId === extraUser.uid ? 'captain' : 'member',
            level: extraUser.level ?? 1,
            avatarConfig: extraUser.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
            joinedAt: FieldValue.serverTimestamp(),
          });
        }

        const actualCount = Math.max(
          1,
          existingMemberUids.size + (callerAdded ? 1 : 0) + missingUsers.length,
        );
        if (callerAdded || missingUsers.length > 0 || existingClan.memberCount !== actualCount) {
          tx.update(clanRef, {
            memberCount: actualCount,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return {
            clan: { ...existingClan, memberCount: actualCount },
            role: callerRole,
          };
        }

        const existingRole =
          (memberSnap.data() as { role?: 'captain' | 'member' } | undefined)?.role ?? callerRole;
        return { clan: existingClan, role: existingRole };
      });
    },

    async syncClanMembers(clanId) {
      const cleanId = clanId.trim();
      if (!cleanId || cleanId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(cleanId)) {
        throw new HttpError(400, 'Neispravan ID klana.');
      }

      const clanRef = db.collection('clans').doc(cleanId);
      const membersColRef = clanRef.collection('members');
      const usersQuery = db.collection('users_public').where('clanId', '==', cleanId);

      return db.runTransaction(async (tx) => {
        const [clanSnap, membersSnap, usersSnap] = await Promise.all([
          tx.get(clanRef),
          tx.get(membersColRef),
          tx.get(usersQuery),
        ]);

        if (!clanSnap.exists) {
          throw new HttpError(404, 'Klan nije pronađen.');
        }

        let clan = clanSnap.data() as ClanDoc;
        const membersList: ClanMemberDoc[] = membersSnap.docs.map(
          (d) => d.data() as ClanMemberDoc,
        );

        if (clan.isStarterRival) {
          return { clan, members: membersList };
        }

        const existingUids = new Set(membersList.map((m) => m.uid));
        let added = 0;

        for (const docSnap of usersSnap.docs) {
          const u = docSnap.data() as UserProfilePublic;
          if (!u?.uid || existingUids.has(u.uid)) continue;
          existingUids.add(u.uid);
          const newMember: ClanMemberDoc = {
            uid: u.uid,
            username: u.username,
            role: clan.captainId === u.uid ? 'captain' : 'member',
            level: u.level ?? 1,
            avatarConfig: u.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
          };
          tx.set(membersColRef.doc(u.uid), {
            ...newMember,
            joinedAt: FieldValue.serverTimestamp(),
          });
          membersList.push(newMember);
          added += 1;
        }

        const actualCount = Math.max(1, membersList.length);
        if (added > 0 || (membersList.length > 0 && clan.memberCount !== actualCount)) {
          tx.update(clanRef, {
            memberCount: actualCount,
            updatedAt: FieldValue.serverTimestamp(),
          });
          clan = { ...clan, memberCount: actualCount };
        }

        return { clan, members: membersList };
      });
    },

    async createBattle({ callerUid, defenderClanId }, nowMs) {
      const callerRef = db.collection('users_public').doc(callerUid);

      return db.runTransaction(async (tx) => {
        const callerSnap = await tx.get(callerRef);
        if (!callerSnap.exists) {
          throw new HttpError(403, 'Profil studenta nije pronađen.');
        }
        const caller = callerSnap.data() as UserProfilePublic;

        if (!caller.clanId) {
          throw new HttpError(403, 'Moraš pripadati klanu da bi pokrenuo bitku.');
        }
        if (caller.clanId === defenderClanId) {
          throw new HttpError(400, 'Ne možeš izazvati sopstveni klan.');
        }

        const challengerClanRef = db.collection('clans').doc(caller.clanId);
        const defenderClanRef = db.collection('clans').doc(defenderClanId);
        const callerMemberRef = challengerClanRef.collection('members').doc(callerUid);

        const cooldownCutoff = nowMs - 48 * 3600 * 1000;
        const facultyBattlesQuery = db
          .collection('clan_battles')
          .where('facultyId', '==', caller.facultyId)
          .where('createdAtMs', '>=', cooldownCutoff);

        const [
          challengerClanSnap,
          defenderClanSnap,
          callerMemberSnap,
          facBattlesSnap,
        ] = await Promise.all([
          tx.get(challengerClanRef),
          tx.get(defenderClanRef),
          tx.get(callerMemberRef),
          tx.get(facultyBattlesQuery),
        ]);

        if (!challengerClanSnap.exists) {
          throw new HttpError(404, 'Klan izazivača nije pronađen.');
        }
        if (!defenderClanSnap.exists) {
          throw new HttpError(404, 'Protivnički klan nije pronađen.');
        }
        if (!callerMemberSnap.exists) {
          throw new HttpError(403, 'Nisi verifikovani član klana izazivača.');
        }

        const challengerClan = challengerClanSnap.data() as ClanDoc;
        const defenderClan = defenderClanSnap.data() as ClanDoc;

        if (challengerClan.facultyId !== defenderClan.facultyId) {
          throw new HttpError(400, 'Klan bitke se mogu igrati isključivo unutar istog fakulteta.');
        }

        const todayBelgrade = getBelgradeDateString(nowMs);
        let rivalBattlesToday = 0;

        for (const docSnap of facBattlesSnap.docs) {
          const b = docSnap.data() as ClanBattleDoc;
          if (b.status === 'cancelled') continue;
          const bCreatedMs = b.createdAtMs ?? readTimestampMs(b.createdAt);

          const isSamePair =
            (b.challengerClanId === challengerClan.id && b.defenderClanId === defenderClan.id) ||
            (b.challengerClanId === defenderClan.id && b.defenderClanId === challengerClan.id);

          if (
            !defenderClan.isStarterRival &&
            !b.isRivalSimulation &&
            isSamePair &&
            bCreatedMs > cooldownCutoff
          ) {
            throw new HttpError(
              429,
              'Između ova dva klana važi pauza od 48 sati pre novog izazova.',
            );
          }

          if (
            defenderClan.isStarterRival &&
            b.isRivalSimulation &&
            b.challengerClanId === challengerClan.id &&
            bCreatedMs > 0 &&
            getBelgradeDateString(bCreatedMs) === todayBelgrade
          ) {
            rivalBattlesToday++;
          }
        }

        if (defenderClan.isStarterRival && rivalBattlesToday >= 3) {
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

        const participantSet = new Set<string>([
          callerUid,
          challengerClan.captainId,
          defenderClan.captainId,
        ]);

        const battleDoc: ClanBattleDoc = {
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
          participantUids: Array.from(participantSet).slice(0, 12),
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

        const battleRef = db.collection('clan_battles').doc(battleId);
        tx.set(battleRef, {
          ...battleDoc,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        const boardDocs: BattleBoardDoc[] = generatedBoards.map((gb) => {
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

          const boardDoc: BattleBoardDoc = {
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

          const boardRef = battleRef.collection('boards').doc(String(gb.boardNumber));
          tx.set(boardRef, {
            ...boardDoc,
            updatedAt: FieldValue.serverTimestamp(),
          });

          const privateScoreDoc: PrivateBoardScoreDoc = {
            boardNumber: gb.boardNumber,
            challengerPoints: 0,
            challengerTimeMs: 0,
            defenderPoints: realDefenderPoints,
            defenderTimeMs: realDefenderTimeMs,
          };
          const privateScoreRef = battleRef.collection('private_scores').doc(String(gb.boardNumber));
          tx.set(privateScoreRef, {
            ...privateScoreDoc,
            updatedAt: FieldValue.serverTimestamp(),
          });

          return boardDoc;
        });

        return { battle: battleDoc, boards: boardDocs };
      });
    },

    async claimBattleBoard({ battleId, boardNumber, callerUid }, nowMs) {
      if (!Number.isInteger(boardNumber) || boardNumber < 1 || boardNumber > 5) {
        throw new HttpError(400, 'Neispravan broj table (1–5).');
      }

      const battleRef = db.collection('clan_battles').doc(battleId);
      const userRef = db.collection('users_public').doc(callerUid);

      const preBattleSnap = await battleRef.get();
      if (preBattleSnap.exists) {
        const preBattle = preBattleSnap.data() as ClanBattleDoc;
        if (preBattle.isPlayoff && (preBattle.status === 'lineup' || preBattle.status === 'active')) {
          await this.syncCurrentPlayoff(nowMs);
        }
      }

      const outcome = await db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map((n) =>
          battleRef.collection('boards').doc(String(n)),
        );
        const [battleSnap, userSnap, ...boardSnaps] = await Promise.all([
          tx.get(battleRef),
          tx.get(userRef),
          ...boardRefs.map((r) => tx.get(r)),
        ]);

        if (!battleSnap.exists) {
          throw new HttpError(404, 'Bitka nije pronađena.');
        }
        if (!userSnap.exists) {
          throw new HttpError(403, 'Profil studenta nije pronađen.');
        }

        const battle = battleSnap.data() as ClanBattleDoc;
        const user = userSnap.data() as UserProfilePublic;
        const boards = boardSnaps.filter((s) => s.exists).map((s) => s.data() as BattleBoardDoc);

        if (battle.status === 'lineup' && nowMs >= getBattleLineupExpiresAtMs(battle)) {
          if (battle.isPlayoff) {
            return {
              expiredError: 'Vreme za biranje tabli za ovu Playoff rundu je isteklo.',
            };
          }
          tx.update(battleRef, {
            status: 'cancelled',
            winnerClanId: '',
            pointsAwarded: 0,
            finalizedAt: new Date(nowMs).toISOString(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          return {
            expiredError: 'Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana.',
          };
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

        const memberRef = db
          .collection('clans')
          .doc(user.clanId)
          .collection('members')
          .doc(callerUid);
        const memberSnap = await tx.get(memberRef);
        if (!memberSnap.exists) {
          throw new HttpError(403, 'Nisi verifikovani član ovog klana.');
        }
        const memberData = memberSnap.data() as { username?: string };
        const playerUsername = memberData.username || user.username;

        const targetIdx = boardNumber - 1;
        const targetBoard = boards.find((b) => b.boardNumber === boardNumber);
        if (!targetBoard) {
          throw new HttpError(404, 'Tabla bitke nije pronađena.');
        }

        const currentSlotUid =
          side === 'challenger' ? targetBoard.challengerUserId : targetBoard.defenderUserId;
        if (currentSlotUid) {
          throw new HttpError(409, 'Ova tabla je već zauzeta na strani tvog klana.');
        }

        const alreadyClaimedCount = boards.filter((b) =>
          side === 'challenger'
            ? b.challengerUserId === callerUid
            : b.defenderUserId === callerUid,
        ).length;
        if (alreadyClaimedCount >= MAX_BOARDS_PER_PLAYER) {
          throw new HttpError(
            409,
            `Jedan igrač može zauzeti najviše ${MAX_BOARDS_PER_PLAYER} tablu u bitki.`,
          );
        }

        const updatedTargetBoard: BattleBoardDoc = {
          ...targetBoard,
          ...(side === 'challenger'
            ? { challengerUserId: callerUid, challengerUsername: playerUsername }
            : { defenderUserId: callerUid, defenderUsername: playerUsername }),
        };

        const nextBoards = boards.map((b) =>
          b.boardNumber === boardNumber ? updatedTargetBoard : b,
        );
        const { challengerLineup, defenderLineup, participantUids } = buildLineupsFromBoards(
          nextBoards,
          battle.challengerCaptainId,
          battle.defenderCaptainId,
        );

        const allFilled =
          nextBoards.length === 5 &&
          nextBoards.every((b) => Boolean(b.challengerUserId) && Boolean(b.defenderUserId));

        let nextStatus: ClanBattleDoc['status'] = battle.status;
        let startedAt = battle.startedAt;
        let endsAt = battle.endsAt;
        let expiresAt = battle.expiresAt;

        if (allFilled && !battle.isPlayoff) {
          nextStatus = 'active';
          startedAt = new Date(nowMs).toISOString();
          endsAt = new Date(nowMs + BATTLE_ACTIVE_DURATION_MS).toISOString();
          expiresAt = endsAt;
        }

        tx.update(boardRefs[targetIdx], {
          ...(side === 'challenger'
            ? { challengerUserId: callerUid, challengerUsername: playerUsername }
            : { defenderUserId: callerUid, defenderUsername: playerUsername }),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.update(battleRef, {
          challengerLineup,
          defenderLineup,
          participantUids,
          status: nextStatus,
          ...(startedAt ? { startedAt } : {}),
          ...(endsAt ? { endsAt } : {}),
          expiresAt,
          updatedAt: FieldValue.serverTimestamp(),
        });

        const updatedBattle: ClanBattleDoc = {
          ...battle,
          challengerLineup,
          defenderLineup,
          participantUids,
          status: nextStatus,
          ...(startedAt ? { startedAt } : {}),
          ...(endsAt ? { endsAt } : {}),
          expiresAt,
        };

        return { battle: updatedBattle, boards: nextBoards };
      });

      if ('expiredError' in outcome && outcome.expiredError) {
        throw new HttpError(400, outcome.expiredError);
      }
      return outcome as { battle: ClanBattleDoc; boards: BattleBoardDoc[] };
    },

    async unclaimBattleBoard({ battleId, boardNumber, callerUid }, nowMs) {
      if (!Number.isInteger(boardNumber) || boardNumber < 1 || boardNumber > 5) {
        throw new HttpError(400, 'Neispravan broj table (1–5).');
      }

      const battleRef = db.collection('clan_battles').doc(battleId);
      const userRef = db.collection('users_public').doc(callerUid);

      const preBattleSnap = await battleRef.get();
      if (preBattleSnap.exists) {
        const preBattle = preBattleSnap.data() as ClanBattleDoc;
        if (preBattle.isPlayoff && (preBattle.status === 'lineup' || preBattle.status === 'active')) {
          await this.syncCurrentPlayoff(nowMs);
        }
      }

      const outcome = await db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map((n) =>
          battleRef.collection('boards').doc(String(n)),
        );
        const [battleSnap, userSnap, ...boardSnaps] = await Promise.all([
          tx.get(battleRef),
          tx.get(userRef),
          ...boardRefs.map((r) => tx.get(r)),
        ]);

        if (!battleSnap.exists) {
          throw new HttpError(404, 'Bitka nije pronađena.');
        }
        if (!userSnap.exists) {
          throw new HttpError(403, 'Profil studenta nije pronađen.');
        }

        const battle = battleSnap.data() as ClanBattleDoc;
        const user = userSnap.data() as UserProfilePublic;
        const boards = boardSnaps.filter((s) => s.exists).map((s) => s.data() as BattleBoardDoc);

        if (battle.status === 'lineup' && nowMs >= getBattleLineupExpiresAtMs(battle)) {
          if (battle.isPlayoff) {
            return {
              expiredError: 'Vreme za biranje tabli za ovu Playoff rundu je isteklo.',
            };
          }
          tx.update(battleRef, {
            status: 'cancelled',
            winnerClanId: '',
            pointsAwarded: 0,
            finalizedAt: new Date(nowMs).toISOString(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          return {
            expiredError: 'Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana.',
          };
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

        const targetIdx = boardNumber - 1;
        const targetBoard = boards.find((b) => b.boardNumber === boardNumber);
        if (!targetBoard) {
          throw new HttpError(404, 'Tabla bitke nije pronađena.');
        }

        const currentSlotUid =
          side === 'challenger' ? targetBoard.challengerUserId : targetBoard.defenderUserId;
        if (currentSlotUid !== callerUid) {
          throw new HttpError(403, 'Nisi zauzeo ovu tablu.');
        }

        const updatedTargetBoard: BattleBoardDoc = {
          ...targetBoard,
          ...(side === 'challenger'
            ? { challengerUserId: '', challengerUsername: '' }
            : { defenderUserId: '', defenderUsername: '' }),
        };

        const nextBoards = boards.map((b) =>
          b.boardNumber === boardNumber ? updatedTargetBoard : b,
        );
        const { challengerLineup, defenderLineup, participantUids } = buildLineupsFromBoards(
          nextBoards,
          battle.challengerCaptainId,
          battle.defenderCaptainId,
        );

        tx.update(boardRefs[targetIdx], {
          ...(side === 'challenger'
            ? { challengerUserId: '', challengerUsername: '' }
            : { defenderUserId: '', defenderUsername: '' }),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.update(battleRef, {
          challengerLineup,
          defenderLineup,
          participantUids,
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          battle: {
            ...battle,
            challengerLineup,
            defenderLineup,
            participantUids,
          },
          boards: nextBoards,
        };
      });

      if ('expiredError' in outcome && outcome.expiredError) {
        throw new HttpError(400, outcome.expiredError);
      }
      return outcome as { battle: ClanBattleDoc; boards: BattleBoardDoc[] };
    },

    async finalizeBattle(battleId, nowMs) {
      const battleRef = db.collection('clan_battles').doc(battleId);

      const preSnap = await battleRef.get();
      if (!preSnap.exists) {
        throw new HttpError(404, 'Bitka nije pronađena.');
      }
      const preBattle = preSnap.data() as ClanBattleDoc;
      if (preBattle.isPlayoff) {
        const wasAlreadyFinalized = Boolean(
          preBattle.finalizedAt ||
            preBattle.status === 'completed' ||
            preBattle.status === 'expired' ||
            preBattle.status === 'cancelled',
        );
        await this.syncCurrentPlayoff(nowMs);
        const boardRefs = [1, 2, 3, 4, 5].map((n) =>
          battleRef.collection('boards').doc(String(n)),
        );
        const [freshBattleSnap, ...freshBoardSnaps] = await Promise.all([
          battleRef.get(),
          ...boardRefs.map((r) => r.get()),
        ]);
        const freshBattle = (
          freshBattleSnap.exists ? freshBattleSnap.data() : preBattle
        ) as ClanBattleDoc;
        const freshBoards = freshBoardSnaps
          .filter((s) => s.exists)
          .map((s) => s.data() as BattleBoardDoc);
        const isNowFinalized = Boolean(
          freshBattle.finalizedAt ||
            freshBattle.status === 'completed' ||
            freshBattle.status === 'expired' ||
            freshBattle.status === 'cancelled',
        );
        return {
          battle: freshBattle,
          boards: freshBoards,
          finalized: !wasAlreadyFinalized && isNowFinalized,
        };
      }

      return db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map((n) =>
          battleRef.collection('boards').doc(String(n)),
        );
        const privateScoreRefs = [1, 2, 3, 4, 5].map((n) =>
          battleRef.collection('private_scores').doc(String(n)),
        );
        const [battleSnap, ...restSnaps] = await Promise.all([
          tx.get(battleRef),
          ...boardRefs.map((r) => tx.get(r)),
          ...privateScoreRefs.map((r) => tx.get(r)),
        ]);
        const boardSnaps = restSnaps.slice(0, 5);
        const privateScoreSnaps = restSnaps.slice(5, 10);

        if (!battleSnap.exists) {
          throw new HttpError(404, 'Bitka nije pronađena.');
        }

        const battle = battleSnap.data() as ClanBattleDoc;
        const boards = boardSnaps.filter((s) => s.exists).map((s) => s.data() as BattleBoardDoc);
        const privateScoreMap = new Map<number, PrivateBoardScoreDoc>();
        for (const s of privateScoreSnaps) {
          if (s.exists) {
            const ps = s.data() as PrivateBoardScoreDoc;
            privateScoreMap.set(ps.boardNumber, ps);
          }
        }

        if (
          battle.finalizedAt ||
          battle.status === 'completed' ||
          battle.status === 'expired' ||
          battle.status === 'cancelled'
        ) {
          return { battle, boards, finalized: false };
        }

        if (battle.status === 'lineup') {
          if (battle.isPlayoff || nowMs < getBattleLineupExpiresAtMs(battle)) {
            return { battle, boards, finalized: false };
          }
          const finalizedAt = new Date(nowMs).toISOString();
          tx.update(battleRef, {
            status: 'cancelled',
            winnerClanId: '',
            pointsAwarded: 0,
            finalizedAt,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return {
            battle: {
              ...battle,
              status: 'cancelled',
              winnerClanId: '',
              pointsAwarded: 0,
              finalizedAt,
            },
            boards,
            finalized: true,
          };
        }

        // battle.status === 'active'
        const allBoardsPlayed =
          boards.length === 5 && boards.every((b) => b.status === 'resolved');
        const endsAtMs = getBattleEndsAtMs(battle);
        if (!allBoardsPlayed && nowMs < endsAtMs + BATTLE_END_GRACE_MS) {
          return { battle, boards, finalized: false };
        }

        const challengerClanRef = db.collection('clans').doc(battle.challengerClanId);
        const defenderClanRef = db.collection('clans').doc(battle.defenderClanId);
        const facultyRef = db.collection('faculties').doc(battle.facultyId);

        const [cClanSnap, dClanSnap, facSnap] = await Promise.all([
          tx.get(challengerClanRef),
          tx.get(defenderClanRef),
          tx.get(facultyRef),
        ]);

        const resolvedBoards = boards.map((b) =>
          resolveBoardOutcome(b, battle.isRivalSimulation, privateScoreMap.get(b.boardNumber)),
        );
        const finalizedAwards = collectResolvedBoardAwards(battle, boards, resolvedBoards);
        const awardTargets = await readAwardTargets(db, tx, finalizedAwards);

        const cClan = cClanSnap.exists ? (cClanSnap.data() as ClanDoc) : null;
        const dClan = dClanSnap.exists ? (dClanSnap.data() as ClanDoc) : null;

        const summary = computeBattleFinalSummary(
          battle,
          resolvedBoards,
          cClan?.studyYear ?? battle.challengerYear,
          dClan?.studyYear ?? battle.defenderYear,
        );
        const finalizedAt = new Date(nowMs).toISOString();

        for (let i = 0; i < boardSnaps.length; i++) {
          if (!boardSnaps[i].exists) continue;
          const prev = boardSnaps[i].data() as BattleBoardDoc;
          const next = resolvedBoards.find((rb) => rb.boardNumber === prev.boardNumber);
          if (next && prev.status !== 'resolved') {
            tx.update(boardRefs[i], {
              challengerPoints: next.challengerPoints,
              challengerTimeMs: next.challengerTimeMs,
              defenderPoints: next.defenderPoints,
              defenderTimeMs: next.defenderTimeMs,
              winnerSide: next.winnerSide,
              status: 'resolved',
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        }

        tx.update(battleRef, {
          challengerScore: summary.challengerScore,
          defenderScore: summary.defenderScore,
          challengerTotalPoints: summary.challengerTotalPoints,
          defenderTotalPoints: summary.defenderTotalPoints,
          challengerTotalTimeMs: summary.challengerTotalTimeMs,
          defenderTotalTimeMs: summary.defenderTotalTimeMs,
          winnerClanId: summary.winnerClanId,
          pointsAwarded: summary.pointsAwarded,
          status: summary.status,
          finalizedAt,
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (!battle.isPlayoff && summary.status === 'completed' && summary.winnerSide !== 'draw') {
          const challengerWon = summary.winnerSide === 'challenger';
          const winnerClanRef = challengerWon ? challengerClanRef : defenderClanRef;
          const loserClanRef = challengerWon ? defenderClanRef : challengerClanRef;
          const winnerData = challengerWon ? cClan : dClan;
          const loserData = challengerWon ? dClan : cClan;

          let actualLoss = 0;
          if (winnerData) {
            tx.update(winnerClanRef, {
              points: winnerData.points + summary.pointsAwarded,
              wins: winnerData.wins + 1,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
          if (loserData) {
            const newLoserPoints = Math.max(0, loserData.points - 15);
            actualLoss = loserData.points - newLoserPoints;
            tx.update(loserClanRef, {
              points: newLoserPoints,
              losses: loserData.losses + 1,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
          if (facSnap.exists) {
            const facData = facSnap.data() as FacultyFirestoreState;
            const nextFacPoints = Math.max(
              0,
              (facData.totalPoints ?? 0) + summary.pointsAwarded - actualLoss,
            );
            tx.update(facultyRef, { totalPoints: nextFacPoints });
          }
        }

        writePlayerAwards(tx, finalizedAwards, awardTargets, nowMs);

        return {
          battle: {
            ...battle,
            challengerScore: summary.challengerScore,
            defenderScore: summary.defenderScore,
            challengerTotalPoints: summary.challengerTotalPoints,
            defenderTotalPoints: summary.defenderTotalPoints,
            challengerTotalTimeMs: summary.challengerTotalTimeMs,
            defenderTotalTimeMs: summary.defenderTotalTimeMs,
            winnerClanId: summary.winnerClanId,
            pointsAwarded: summary.pointsAwarded,
            status: summary.status,
            finalizedAt,
          },
          boards: resolvedBoards,
          finalized: true,
        };
      });
    },

    async getBattleStartEligibility(battleId, boardNumber, gameType, uid, nowMs) {
      const battleRef = db.collection('clan_battles').doc(battleId);
      const boardRef = battleRef.collection('boards').doc(String(boardNumber));
      const userRef = db.collection('users_public').doc(uid);

      const preBattleSnap = await battleRef.get();
      if (preBattleSnap.exists) {
        const preBattle = preBattleSnap.data() as ClanBattleDoc;
        if (preBattle.isPlayoff && (preBattle.status === 'lineup' || preBattle.status === 'active')) {
          await this.syncCurrentPlayoff(nowMs);
        }
      }

      const [battleSnap, boardSnap, userSnap] = await Promise.all([
        battleRef.get(),
        boardRef.get(),
        userRef.get(),
      ]);

      if (!battleSnap.exists) {
        throw new HttpError(404, 'Bitka nije pronađena.');
      }
      if (!boardSnap.exists) {
        throw new HttpError(404, 'Tabla bitke nije pronađena.');
      }
      if (!userSnap.exists) {
        throw new HttpError(403, 'Profil studenta nije pronađen.');
      }

      const battle = battleSnap.data() as ClanBattleDoc;
      const board = boardSnap.data() as BattleBoardDoc;
      const user = userSnap.data() as UserProfilePublic;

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

      if (battle.status !== 'active') {
        throw new HttpError(400, 'Bitka trenutno nije aktivna.');
      }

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

      return {
        seedKey: `${battleId}_b${boardNumber}`,
        battleEndsAtMs,
      };
    },

    async startSession(session, claim, nowMs) {
      if (!claim) {
        await db.collection('game_sessions').doc(session.sessionId).set(session);
        return session;
      }

      const claimRef = db.collection('game_seed_claims').doc(claim.id);
      const sessionRef = db.collection('game_sessions').doc(session.sessionId);

      return db.runTransaction(async (tx) => {
        const claimSnap = await tx.get(claimRef);
        let existingSessionSnap = null;
        if (claimSnap.exists) {
          const existingClaim = claimSnap.data() as SeedClaimDoc;
          existingSessionSnap = await tx.get(
            db.collection('game_sessions').doc(existingClaim.sessionId),
          );
          const existingSession = existingSessionSnap.exists
            ? (existingSessionSnap.data() as GameSessionDoc)
            : null;
          if (
            existingClaim.submitted ||
            existingSession?.finished ||
            nowMs > existingClaim.expiresAt
          ) {
            throw new HttpError(409, 'Ova runda je već odigrana ili je isteklo vreme.');
          }
          if (existingSession) {
            return existingSession;
          }
        }

        tx.set(claimRef, claim);
        tx.set(sessionRef, session);
        return session;
      });
    },

    async mutateSession(sessionId, uid, opts, nowMs, mutator) {
      const sessionRef = db.collection('game_sessions').doc(sessionId);

      return db.runTransaction(async (tx) => {
        const sessionSnap = await tx.get(sessionRef);
        if (!sessionSnap.exists) {
          throw new HttpError(404, 'Sesija igre nije pronađena.');
        }
        const session = sessionSnap.data() as GameSessionDoc;
        if (session.uid !== uid) {
          throw new HttpError(403, 'Nemaš pristup ovoj sesiji igre.');
        }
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

        const claimRef = opts.markClaimSubmitted
          ? db.collection('game_seed_claims').doc(buildClaimId(uid, session.seedKey))
          : null;
        const userRef = opts.settlePractice
          ? db.collection('users_public').doc(uid)
          : null;

        const [claimSnap, userSnap] = await Promise.all([
          claimRef ? tx.get(claimRef) : Promise.resolve(null),
          userRef ? tx.get(userRef) : Promise.resolve(null),
        ]);

        if (claimSnap && claimSnap.exists) {
          const claimData = claimSnap.data() as SeedClaimDoc;
          if (claimData.submitted) {
            throw new HttpError(409, 'Rezultat za ovu rundu je već predat.');
          }
        }

        const userProfile = userSnap?.exists ? (userSnap.data() as UserProfilePublic) : null;
        const memberRef =
          opts.settlePractice && userProfile
            ? db
                .collection('clans')
                .doc(userProfile.clanId)
                .collection('members')
                .doc(uid)
            : null;

        const memberSnap = memberRef ? await tx.get(memberRef) : null;

        const out = mutator(session);
        const patch: Record<string, unknown> = { ...(out.patch ?? {}) };
        const isFinishing = out.patch?.finished === true;

        if (
          isFinishing &&
          opts.settlePractice &&
          session.mode === 'practice' &&
          !session.practiceSettled &&
          userProfile &&
          typeof out.awardPoints === 'number'
        ) {
          const xpBonus = 15 + out.awardPoints;
          const nextProg = computeNextUserProgress(
            userProfile,
            {
              addXp: xpBonus,
              gameType: session.gameType,
              score: out.awardPoints,
              won: out.awardWon ?? out.awardPoints > 0,
            },
            nowMs,
          );

          const userUpdates: Record<string, unknown> = {
            ...nextProg,
            updatedAt: FieldValue.serverTimestamp(),
          };

          patch.practiceSettled = true;
          tx.update(userRef!, userUpdates);
          if (memberRef && memberSnap?.exists) {
            tx.update(memberRef, { level: nextProg.level });
          }
        }

        if (Object.keys(patch).length > 0) {
          tx.update(sessionRef, patch);
        }

        if (isFinishing && claimRef && claimSnap && claimSnap.exists) {
          tx.update(claimRef, { submitted: true });
        }

        return out.result;
      });
    },

    async settleBattleBoard(battleId, boardNumber, sessionId, callerUid, nowMs) {
      const sessionRef = db.collection('game_sessions').doc(sessionId);
      const battleRef = db.collection('clan_battles').doc(battleId);
      const userRef = db.collection('users_public').doc(callerUid);

      const preBattleSnap = await battleRef.get();
      if (preBattleSnap.exists) {
        const preBattle = preBattleSnap.data() as ClanBattleDoc;
        if (preBattle.isPlayoff && preBattle.status === 'lineup') {
          await this.syncCurrentPlayoff(nowMs);
        }
      }

      const txOutcome = await db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map((n) =>
          battleRef.collection('boards').doc(String(n)),
        );
        const privateScoreRefs = [1, 2, 3, 4, 5].map((n) =>
          battleRef.collection('private_scores').doc(String(n)),
        );

        const [sessionSnap, battleSnap, userSnap, ...restSnaps] = await Promise.all([
          tx.get(sessionRef),
          tx.get(battleRef),
          tx.get(userRef),
          ...boardRefs.map((r) => tx.get(r)),
          ...privateScoreRefs.map((r) => tx.get(r)),
        ]);
        const boardSnaps = restSnaps.slice(0, 5);
        const privateScoreSnaps = restSnaps.slice(5, 10);

        if (!sessionSnap.exists) {
          throw new HttpError(404, 'Sesija igre nije pronađena.');
        }
        if (!battleSnap.exists) {
          throw new HttpError(404, 'Bitka nije pronađena.');
        }
        if (!userSnap.exists) {
          throw new HttpError(403, 'Profil studenta nije pronađen.');
        }

        const session = sessionSnap.data() as GameSessionDoc;
        const battle = battleSnap.data() as ClanBattleDoc;
        const user = userSnap.data() as UserProfilePublic;

        if (session.uid !== callerUid) {
          throw new HttpError(403, 'Sesija ne pripada prijavljenom igraču.');
        }
        if (!session.finished) {
          throw new HttpError(400, 'Igra još nije završena.');
        }
        if (session.battleSettled) {
          throw new HttpError(409, 'Rezultat ove sesije je već upisan na tablu.');
        }
        if (
          session.mode !== 'battle' ||
          session.battleId !== battleId ||
          session.boardNumber !== boardNumber
        ) {
          throw new HttpError(400, 'Sesija ne pripada ovoj tabli bitke.');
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
            tx.update(battleRef, {
              status: 'cancelled',
              winnerClanId: '',
              pointsAwarded: 0,
              finalizedAt: new Date(nowMs).toISOString(),
              updatedAt: FieldValue.serverTimestamp(),
            });
            return {
              expiredError: 'Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana.',
            };
          }
          throw new HttpError(400, 'Bitka još nije aktivirana.');
        }

        // Read clans, faculty, and member doc BEFORE any writes
        const challengerClanRef = db.collection('clans').doc(battle.challengerClanId);
        const defenderClanRef = db.collection('clans').doc(battle.defenderClanId);
        const facultyRef = db.collection('faculties').doc(battle.facultyId);
        const memberRef = db.collection('clans').doc(user.clanId).collection('members').doc(callerUid);

        const [cClanSnap, dClanSnap, facSnap, memberSnap] = await Promise.all([
          tx.get(challengerClanRef),
          tx.get(defenderClanRef),
          tx.get(facultyRef),
          tx.get(memberRef),
        ]);

        const existingBoards = boardSnaps
          .filter((s) => s.exists)
          .map((s) => s.data() as BattleBoardDoc);
        const privateScoreMap = new Map<number, PrivateBoardScoreDoc>();
        for (const s of privateScoreSnaps) {
          if (s.exists) {
            const ps = s.data() as PrivateBoardScoreDoc;
            privateScoreMap.set(ps.boardNumber, ps);
          }
        }
        const cClan = cClanSnap.exists ? (cClanSnap.data() as ClanDoc) : null;
        const dClan = dClanSnap.exists ? (dClanSnap.data() as ClanDoc) : null;

        const battleEndsAtMs = getBattleEndsAtMs(battle);
        if (
          session.startedAt >= battleEndsAtMs ||
          nowMs >= battleEndsAtMs + BATTLE_END_GRACE_MS
        ) {
          if (nowMs >= battleEndsAtMs + BATTLE_END_GRACE_MS && !battle.finalizedAt) {
            const resolvedBoards = existingBoards.map((b) =>
              resolveBoardOutcome(b, battle.isRivalSimulation, privateScoreMap.get(b.boardNumber)),
            );
            const expiredAwards = collectResolvedBoardAwards(battle, existingBoards, resolvedBoards);
            const expiredAwardTargets = await readAwardTargets(db, tx, expiredAwards, {
              uid: callerUid,
              uRef: userRef,
              uSnap: userSnap,
              mRef: memberRef,
              mSnap: memberSnap,
            });
            const summary = computeBattleFinalSummary(
              battle,
              resolvedBoards,
              cClan?.studyYear ?? battle.challengerYear,
              dClan?.studyYear ?? battle.defenderYear,
            );
            const finalizedAt = new Date(nowMs).toISOString();

            for (let i = 0; i < boardSnaps.length; i++) {
              if (!boardSnaps[i].exists) continue;
              const prev = boardSnaps[i].data() as BattleBoardDoc;
              const next = resolvedBoards.find((rb) => rb.boardNumber === prev.boardNumber);
              if (next && prev.status !== 'resolved') {
                tx.update(boardRefs[i], {
                  challengerPoints: next.challengerPoints,
                  challengerTimeMs: next.challengerTimeMs,
                  defenderPoints: next.defenderPoints,
                  defenderTimeMs: next.defenderTimeMs,
                  winnerSide: next.winnerSide,
                  status: 'resolved',
                  updatedAt: FieldValue.serverTimestamp(),
                });
              }
            }

            tx.update(battleRef, {
              challengerScore: summary.challengerScore,
              defenderScore: summary.defenderScore,
              challengerTotalPoints: summary.challengerTotalPoints,
              defenderTotalPoints: summary.defenderTotalPoints,
              challengerTotalTimeMs: summary.challengerTotalTimeMs,
              defenderTotalTimeMs: summary.defenderTotalTimeMs,
              winnerClanId: summary.winnerClanId,
              pointsAwarded: summary.pointsAwarded,
              status: summary.status,
              finalizedAt,
              updatedAt: FieldValue.serverTimestamp(),
            });

            if (!battle.isPlayoff && summary.status === 'completed' && summary.winnerSide !== 'draw') {
              const challengerWon = summary.winnerSide === 'challenger';
              const winnerClanRef = challengerWon ? challengerClanRef : defenderClanRef;
              const loserClanRef = challengerWon ? defenderClanRef : challengerClanRef;
              const winnerData = challengerWon ? cClan : dClan;
              const loserData = challengerWon ? dClan : cClan;

              let actualLoss = 0;
              if (winnerData) {
                tx.update(winnerClanRef, {
                  points: winnerData.points + summary.pointsAwarded,
                  wins: winnerData.wins + 1,
                  updatedAt: FieldValue.serverTimestamp(),
                });
              }
              if (loserData) {
                const newLoserPoints = Math.max(0, loserData.points - 15);
                actualLoss = loserData.points - newLoserPoints;
                tx.update(loserClanRef, {
                  points: newLoserPoints,
                  losses: loserData.losses + 1,
                  updatedAt: FieldValue.serverTimestamp(),
                });
              }
              if (facSnap.exists) {
                const facData = facSnap.data() as FacultyFirestoreState;
                const nextFacPoints = Math.max(
                  0,
                  (facData.totalPoints ?? 0) + summary.pointsAwarded - actualLoss,
                );
                tx.update(facultyRef, { totalPoints: nextFacPoints });
              }
            }

            writePlayerAwards(tx, expiredAwards, expiredAwardTargets, nowMs);
          }

          return {
            expiredError: 'Vreme za ovu bitku (30 minuta) je isteklo.',
            syncPlayoffAfter: Boolean(battle.isPlayoff),
          };
        }

        const targetIdx = boardNumber - 1;
        const targetBoardSnap = boardSnaps[targetIdx];
        if (!targetBoardSnap?.exists) {
          throw new HttpError(404, 'Tabla bitke nije pronađena.');
        }
        const targetBoard = targetBoardSnap.data() as BattleBoardDoc;
        if (targetBoard.gameType !== session.gameType) {
          throw new HttpError(400, 'Tip igre sesije ne odgovara ovoj tabli.');
        }
        if (targetBoard.status === 'resolved') {
          throw new HttpError(409, 'Ova tabla je već rešena.');
        }

        let side: 'challenger' | 'defender';
        if (
          targetBoard.challengerUserId === callerUid &&
          user.clanId === battle.challengerClanId
        ) {
          if (targetBoard.status === 'challenger_done') {
            throw new HttpError(409, 'Izazivač je već odigrao ovu tablu.');
          }
          side = 'challenger';
        } else if (
          targetBoard.defenderUserId === callerUid &&
          user.clanId === battle.defenderClanId
        ) {
          if (targetBoard.status === 'defender_done') {
            throw new HttpError(409, 'Branilac je već odigrao ovu tablu.');
          }
          side = 'defender';
        } else {
          throw new HttpError(403, 'Nisi učesnik ove table.');
        }

        const points = session.finalPoints;
        const timeMs = session.finalTimeMs;

        const existingPrivate = privateScoreMap.get(boardNumber);
        const prevChallengerPts = existingPrivate?.challengerPoints ?? targetBoard.challengerPoints;
        const prevChallengerTime = existingPrivate?.challengerTimeMs ?? targetBoard.challengerTimeMs;
        const prevDefenderPts = existingPrivate?.defenderPoints ?? targetBoard.defenderPoints;
        const prevDefenderTime = existingPrivate?.defenderTimeMs ?? targetBoard.defenderTimeMs;

        const realChallengerPts = side === 'challenger' ? points : prevChallengerPts;
        const realChallengerTime = side === 'challenger' ? timeMs : prevChallengerTime;
        const realDefenderPts = side === 'defender' ? points : prevDefenderPts;
        const realDefenderTime = side === 'defender' ? timeMs : prevDefenderTime;

        const bothDone =
          (side === 'challenger' &&
            (targetBoard.status === 'defender_done' || battle.isRivalSimulation)) ||
          (side === 'defender' && targetBoard.status === 'challenger_done');

        let winnerSide: BattleBoardDoc['winnerSide'] = 'pending';
        let nextBoardStatus: BattleBoardDoc['status'] =
          side === 'challenger' ? 'challenger_done' : 'defender_done';

        if (bothDone) {
          nextBoardStatus = 'resolved';
          if (realChallengerPts > realDefenderPts) {
            winnerSide = 'challenger';
          } else if (realDefenderPts > realChallengerPts) {
            winnerSide = 'defender';
          } else if (realChallengerTime < realDefenderTime) {
            winnerSide = 'challenger';
          } else if (realDefenderTime < realChallengerTime) {
            winnerSide = 'defender';
          } else {
            winnerSide = 'draw';
          }
        }

        const nextPrivateScore: PrivateBoardScoreDoc = {
          boardNumber,
          challengerPoints: realChallengerPts,
          challengerTimeMs: realChallengerTime,
          defenderPoints: realDefenderPts,
          defenderTimeMs: realDefenderTime,
        };
        privateScoreMap.set(boardNumber, nextPrivateScore);

        const publicChallengerPts = bothDone ? realChallengerPts : 0;
        const publicChallengerTime = bothDone ? realChallengerTime : 0;
        const publicDefenderPts = bothDone ? realDefenderPts : 0;
        const publicDefenderTime = bothDone ? realDefenderTime : 0;

        const updatedBoard: BattleBoardDoc = {
          ...targetBoard,
          challengerPoints: publicChallengerPts,
          challengerTimeMs: publicChallengerTime,
          defenderPoints: publicDefenderPts,
          defenderTimeMs: publicDefenderTime,
          winnerSide,
          status: nextBoardStatus,
        };

        const mergedBoards = existingBoards.map((b) =>
          b.boardNumber === boardNumber ? updatedBoard : b,
        );

        let cScore = 0;
        let dScore = 0;
        for (const b of mergedBoards) {
          if (b.winnerSide === 'challenger') cScore++;
          if (b.winnerSide === 'defender') dScore++;
        }

        const allBoardsPlayed =
          mergedBoards.length === 5 && mergedBoards.every((b) => b.status === 'resolved');
        const shouldCompleteNow = (cScore >= 3 || dScore >= 3 || allBoardsPlayed) && !battle.finalizedAt;

        const resolvedBoards = shouldCompleteNow
          ? mergedBoards.map((b) =>
              resolveBoardOutcome(b, battle.isRivalSimulation, privateScoreMap.get(b.boardNumber)),
            )
          : null;

        const wonBoard =
          nextBoardStatus === 'resolved' && winnerSide !== 'draw'
            ? winnerSide === side
            : undefined;

        const boardAwards: BoardPlayerAward[] = [];
        if (bothDone) {
          boardAwards.push({
            uid: callerUid,
            clanId: user.clanId,
            gameType: targetBoard.gameType,
            points,
            won: wonBoard,
          });
          const otherSide = side === 'challenger' ? 'defender' : 'challenger';
          const otherUid =
            otherSide === 'challenger'
              ? targetBoard.challengerUserId
              : targetBoard.defenderUserId;
          const otherClanId =
            otherSide === 'challenger' ? battle.challengerClanId : battle.defenderClanId;
          const otherPts = otherSide === 'challenger' ? realChallengerPts : realDefenderPts;
          if (otherUid && !otherUid.startsWith('bot_') && otherUid !== callerUid) {
            boardAwards.push({
              uid: otherUid,
              clanId: otherClanId,
              gameType: targetBoard.gameType,
              points: otherPts,
              won: winnerSide !== 'draw' ? winnerSide === otherSide : undefined,
            });
          }
        }
        if (resolvedBoards) {
          boardAwards.push(
            ...collectResolvedBoardAwards(battle, existingBoards, resolvedBoards, boardNumber),
          );
        }

        // Read all affected player profiles BEFORE any transaction writes
        const awardTargets = await readAwardTargets(db, tx, boardAwards, {
          uid: callerUid,
          uRef: userRef,
          uSnap: userSnap,
          mRef: memberRef,
          mSnap: memberSnap,
        });

        let battleStatus: ClanBattleDoc['status'] = battle.status;
        let winnerClanId = battle.winnerClanId;
        let pointsAwarded = battle.pointsAwarded;
        let finalizedAt = battle.finalizedAt;

        tx.set(privateScoreRefs[targetIdx], {
          ...nextPrivateScore,
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.update(boardRefs[targetIdx], {
          challengerPoints: publicChallengerPts,
          challengerTimeMs: publicChallengerTime,
          defenderPoints: publicDefenderPts,
          defenderTimeMs: publicDefenderTime,
          winnerSide,
          status: nextBoardStatus,
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (shouldCompleteNow && resolvedBoards) {
          for (let i = 0; i < boardSnaps.length; i++) {
            const bNum = i + 1;
            if (bNum === boardNumber || !boardSnaps[i]?.exists) continue;
            const prev = boardSnaps[i].data() as BattleBoardDoc;
            const next = resolvedBoards.find((rb) => rb.boardNumber === prev.boardNumber);
            if (next && prev.status !== 'resolved') {
              tx.update(boardRefs[i], {
                challengerPoints: next.challengerPoints,
                challengerTimeMs: next.challengerTimeMs,
                defenderPoints: next.defenderPoints,
                defenderTimeMs: next.defenderTimeMs,
                winnerSide: next.winnerSide,
                status: 'resolved',
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
          }

          const summary = computeBattleFinalSummary(
            battle,
            resolvedBoards,
            cClan?.studyYear ?? battle.challengerYear,
            dClan?.studyYear ?? battle.defenderYear,
          );
          battleStatus = summary.status;
          winnerClanId = summary.winnerClanId;
          pointsAwarded = summary.pointsAwarded;
          finalizedAt = new Date(nowMs).toISOString();

          tx.update(battleRef, {
            challengerScore: summary.challengerScore,
            defenderScore: summary.defenderScore,
            challengerTotalPoints: summary.challengerTotalPoints,
            defenderTotalPoints: summary.defenderTotalPoints,
            challengerTotalTimeMs: summary.challengerTotalTimeMs,
            defenderTotalTimeMs: summary.defenderTotalTimeMs,
            winnerClanId,
            pointsAwarded,
            status: battleStatus,
            finalizedAt,
            updatedAt: FieldValue.serverTimestamp(),
          });

          if (!battle.isPlayoff && summary.status === 'completed' && summary.winnerSide !== 'draw') {
            const challengerWon = summary.winnerSide === 'challenger';
            const winnerClanRef = challengerWon ? challengerClanRef : defenderClanRef;
            const loserClanRef = challengerWon ? defenderClanRef : challengerClanRef;
            const winnerData = challengerWon ? cClan : dClan;
            const loserData = challengerWon ? dClan : cClan;

            let actualLoss = 0;
            if (winnerData) {
              tx.update(winnerClanRef, {
                points: winnerData.points + pointsAwarded,
                wins: winnerData.wins + 1,
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
            if (loserData) {
              const newLoserPoints = Math.max(0, loserData.points - 15);
              actualLoss = loserData.points - newLoserPoints;
              tx.update(loserClanRef, {
                points: newLoserPoints,
                losses: loserData.losses + 1,
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
            if (facSnap.exists) {
              const facData = facSnap.data() as FacultyFirestoreState;
              const nextFacPoints = Math.max(
                0,
                (facData.totalPoints ?? 0) + pointsAwarded - actualLoss,
              );
              tx.update(facultyRef, {
                totalPoints: nextFacPoints,
              });
            }
          }
        } else {
          tx.update(battleRef, {
            challengerScore: cScore,
            defenderScore: dScore,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        tx.update(sessionRef, { battleSettled: true });
        writePlayerAwards(tx, boardAwards, awardTargets, nowMs);

        return {
          battle: {
            ...battle,
            challengerScore: cScore,
            defenderScore: dScore,
            winnerClanId,
            pointsAwarded,
            status: battleStatus,
            ...(finalizedAt ? { finalizedAt } : {}),
          },
          board: updatedBoard,
          wonBoard,
          points,
          timeMs,
        };
      });

      if ('expiredError' in txOutcome && txOutcome.expiredError) {
        if ('syncPlayoffAfter' in txOutcome && txOutcome.syncPlayoffAfter) {
          await this.syncCurrentPlayoff(nowMs);
        }
        throw new HttpError(400, txOutcome.expiredError);
      }

      const result = txOutcome as {
        battle: ClanBattleDoc;
        board: BattleBoardDoc;
        wonBoard?: boolean;
        points: number;
        timeMs: number;
      };

      if (
        result.battle.isPlayoff &&
        (result.battle.status === 'completed' ||
          result.battle.status === 'expired' ||
          Boolean(result.battle.finalizedAt))
      ) {
        await this.syncCurrentPlayoff(nowMs);
        const freshSnap = await battleRef.get();
        if (freshSnap.exists) {
          result.battle = freshSnap.data() as ClanBattleDoc;
        }
      }

      return result;
    },

    async getCurrentPlayoff(nowMs) {
      const thisWeek = getWeeklyPlayoffSchedule(nowMs);
      const prevWeek = getWeeklyPlayoffSchedule(thisWeek.prevWeekRefMs);

      const thisSnap = await db.collection('playoff_tournaments').doc(thisWeek.weekId).get();
      if (thisSnap.exists) {
        return thisSnap.data() as PlayoffTournamentDoc;
      }

      if (nowMs < thisWeek.lockAtMs) {
        const prevSnap = await db.collection('playoff_tournaments').doc(prevWeek.weekId).get();
        if (prevSnap.exists) {
          const prevData = prevSnap.data() as PlayoffTournamentDoc;
          if (prevData.status === 'completed') {
            return {
              ...prevData,
              nextWeekId: thisWeek.weekId,
              nextLockAt: thisWeek.lockAtIso,
            };
          }
        }
      }

      return buildUpcomingPlayoffShell(thisWeek);
    },

    async syncCurrentPlayoff(nowMs) {
      const thisWeek = getWeeklyPlayoffSchedule(nowMs);
      const prevWeek = getWeeklyPlayoffSchedule(thisWeek.prevWeekRefMs);

      const syncWeekInTx = async (
        schedule: WeeklyPlayoffSchedule,
        allowCreate: boolean,
      ): Promise<PlayoffTournamentDoc | null> => {
        const tournamentRef = db.collection('playoff_tournaments').doc(schedule.weekId);
        const matchIds = ['qf_1', 'qf_2', 'qf_3', 'qf_4', 'sf_1', 'sf_2', 'final_1'] as const;
        const battleRefs = matchIds.map((mId) =>
          db.collection('clan_battles').doc(getPlayoffBattleId(schedule.weekId, mId)),
        );

        return db.runTransaction(async (tx) => {
          // PHASE 1: ALL READS BEFORE ANY WRITES
          const [tournamentSnap, clansSnap, facultiesSnap, ...battleSnaps] = await Promise.all([
            tx.get(tournamentRef),
            tx.get(db.collection('clans').orderBy('points', 'desc').limit(250)),
            tx.get(db.collection('faculties').limit(20)),
            ...battleRefs.map((ref) => tx.get(ref)),
          ]);

          if (!tournamentSnap.exists && !allowCreate) {
            return null;
          }

          const existingTournament = tournamentSnap.exists
            ? (tournamentSnap.data() as PlayoffTournamentDoc)
            : null;
          if (
            existingTournament &&
            (existingTournament.status === 'not_held' ||
              (existingTournament.status === 'completed' && existingTournament.prizesAwarded))
          ) {
            return existingTournament;
          }

          const clansMap = new Map<string, ClanDoc>();
          const clanList: ClanDoc[] = [];
          for (const d of clansSnap.docs) {
            const c = d.data() as ClanDoc;
            clansMap.set(c.id, c);
            clanList.push(c);
          }

          const facultiesMap = new Map<string, FacultyFirestoreState>();
          for (const d of facultiesSnap.docs) {
            const f = d.data() as FacultyFirestoreState;
            facultiesMap.set(f.id, f);
          }

          const battlesMap = new Map<string, ClanBattleDoc>();
          const activeBattleIds: string[] = [];
          for (let i = 0; i < matchIds.length; i++) {
            const bSnap = battleSnaps[i];
            if (bSnap?.exists) {
              const b = bSnap.data() as ClanBattleDoc;
              battlesMap.set(b.id, b);
              if (b.status === 'lineup' || b.status === 'active') {
                activeBattleIds.push(b.id);
              }
            }
          }

          // Read boards & private_scores for non-completed playoff battles
          const boardsByBattle = new Map<string, BattleBoardDoc[]>();
          const privateByBattle = new Map<string, Map<number, PrivateBoardScoreDoc>>();
          if (activeBattleIds.length > 0) {
            const boardReads = await Promise.all(
              activeBattleIds.map(async (bId) => {
                const bRef = db.collection('clan_battles').doc(bId);
                const boardRefs = [1, 2, 3, 4, 5].map((n) => bRef.collection('boards').doc(String(n)));
                const privRefs = [1, 2, 3, 4, 5].map((n) =>
                  bRef.collection('private_scores').doc(String(n)),
                );
                const snaps = await Promise.all([
                  ...boardRefs.map((r) => tx.get(r)),
                  ...privRefs.map((r) => tx.get(r)),
                ]);
                return { bId, boardSnaps: snaps.slice(0, 5), privSnaps: snaps.slice(5, 10) };
              }),
            );
            for (const entry of boardReads) {
              boardsByBattle.set(
                entry.bId,
                entry.boardSnaps.filter((s) => s.exists).map((s) => s.data() as BattleBoardDoc),
              );
              const pMap = new Map<number, PrivateBoardScoreDoc>();
              for (const ps of entry.privSnaps) {
                if (ps.exists) {
                  const pData = ps.data() as PrivateBoardScoreDoc;
                  pMap.set(pData.boardNumber, pData);
                }
              }
              privateByBattle.set(entry.bId, pMap);
            }
          }

          // Pre-read player award targets for any existing active battle that is finishing right now
          const allPendingAwards: BoardPlayerAward[] = [];
          for (const bId of activeBattleIds) {
            const b = battlesMap.get(bId);
            if (!b || b.status !== 'active') continue;
            const bBoards = boardsByBattle.get(bId) ?? [];
            const pMap = privateByBattle.get(bId);
            const allResolved = bBoards.length === 5 && bBoards.every((bd) => bd.status === 'resolved');
            const endsAtMs = getBattleEndsAtMs(b);
            if (allResolved || nowMs >= endsAtMs + BATTLE_END_GRACE_MS) {
              const resolved = bBoards.map((bd) =>
                resolveBoardOutcome(bd, b.isRivalSimulation, pMap?.get(bd.boardNumber)),
              );
              allPendingAwards.push(...collectResolvedBoardAwards(b, bBoards, resolved));
            }
          }
          const awardTargets = await readAwardTargets(db, tx, allPendingAwards);

          // PHASE 2: COMPUTE & WRITE
          const tournament: PlayoffTournamentDoc = existingTournament
            ? {
                ...existingTournament,
                matches: existingTournament.matches.map((m) => ({ ...m })),
              }
            : buildInitialPlayoffTournament(schedule, clanList);

          if (tournament.status === 'not_held') {
            tx.set(tournamentRef, {
              ...tournament,
              updatedAt: FieldValue.serverTimestamp(),
            });
            return tournament;
          }

          const newBattlesToCreate: Array<{
            battle: ClanBattleDoc;
            boards: BattleBoardDoc[];
            privateScores: PrivateBoardScoreDoc[];
          }> = [];
          const updatedBattles = new Map<string, Record<string, unknown>>();
          const updatedBoards: Array<{ battleId: string; board: BattleBoardDoc }> = [];
          const roundAwardsToWrite: BoardPlayerAward[] = [];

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

              let battle = battlesMap.get(bId);
              if (!battle) {
                const clanA = clansMap.get(m.clanAId);
                const clanB = clansMap.get(m.clanBId);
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
                battle = payload.battle;
                battlesMap.set(bId, battle);
                boardsByBattle.set(bId, payload.boards);
                const pMap = new Map<number, PrivateBoardScoreDoc>();
                for (const ps of payload.privateScores) pMap.set(ps.boardNumber, ps);
                privateByBattle.set(bId, pMap);
                newBattlesToCreate.push(payload);
              }

              const boards = boardsByBattle.get(bId) ?? [];
              const pMap = privateByBattle.get(bId);

              if (battle.status === 'lineup') {
                m.status = 'lineup';
                const schedMs = getMatchScheduledStartMs(m, tournament) || roundStartMs;
                if (nowMs >= schedMs) {
                  const cReady =
                    boards.length === 5 && boards.every((bd) => Boolean(bd.challengerUserId));
                  const dReady =
                    boards.length === 5 && boards.every((bd) => Boolean(bd.defenderUserId));

                  if (cReady && dReady) {
                    const startedAt = new Date(nowMs).toISOString();
                    const endsAt = new Date(nowMs + BATTLE_ACTIVE_DURATION_MS).toISOString();
                    battle = {
                      ...battle,
                      status: 'active',
                      startedAt,
                      endsAt,
                      expiresAt: endsAt,
                    };
                    battlesMap.set(bId, battle);
                    updatedBattles.set(bId, {
                      status: 'active',
                      startedAt,
                      endsAt,
                      expiresAt: endsAt,
                      updatedAt: FieldValue.serverTimestamp(),
                    });
                    m.status = 'live';
                    m.endsAt = endsAt;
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
                    const finalizedAt = new Date(nowMs).toISOString();
                    battle = {
                      ...battle,
                      status: 'completed',
                      winnerClanId,
                      pointsAwarded: 0,
                      finalizedAt,
                      forfeit: true,
                      forfeitReason,
                    };
                    battlesMap.set(bId, battle);
                    updatedBattles.set(bId, {
                      status: 'completed',
                      winnerClanId,
                      pointsAwarded: 0,
                      finalizedAt,
                      forfeit: true,
                      forfeitReason,
                      updatedAt: FieldValue.serverTimestamp(),
                    });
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
                  boards.length === 5 && boards.every((bd) => bd.status === 'resolved');
                const endsAtMs = getBattleEndsAtMs(battle);
                if (allResolved || nowMs >= endsAtMs + BATTLE_END_GRACE_MS) {
                  const resolvedBoards = boards.map((bd) =>
                    resolveBoardOutcome(bd, battle!.isRivalSimulation, pMap?.get(bd.boardNumber)),
                  );
                  roundAwardsToWrite.push(
                    ...collectResolvedBoardAwards(battle, boards, resolvedBoards),
                  );
                  const cClan = clansMap.get(battle.challengerClanId);
                  const dClan = clansMap.get(battle.defenderClanId);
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
                  const finalizedAt = new Date(nowMs).toISOString();
                  const tiebreakReason = isRawDraw
                    ? 'Nerešeno posle 30 min — prolazi bolje rangirani klan.'
                    : undefined;

                  for (let i = 0; i < boards.length; i++) {
                    const prev = boards[i];
                    const next = resolvedBoards.find((rb) => rb.boardNumber === prev.boardNumber);
                    if (next && prev.status !== 'resolved') {
                      updatedBoards.push({ battleId: bId, board: next });
                    }
                  }

                  battle = {
                    ...battle,
                    challengerScore: summary.challengerScore,
                    defenderScore: summary.defenderScore,
                    challengerTotalPoints: summary.challengerTotalPoints,
                    defenderTotalPoints: summary.defenderTotalPoints,
                    challengerTotalTimeMs: summary.challengerTotalTimeMs,
                    defenderTotalTimeMs: summary.defenderTotalTimeMs,
                    winnerClanId,
                    pointsAwarded: 0,
                    status: 'completed',
                    finalizedAt,
                    ...(tiebreakReason ? { tiebreakReason } : {}),
                  };
                  battlesMap.set(bId, battle);
                  updatedBattles.set(bId, {
                    ...(updatedBattles.get(bId) ?? {}),
                    challengerScore: summary.challengerScore,
                    defenderScore: summary.defenderScore,
                    challengerTotalPoints: summary.challengerTotalPoints,
                    defenderTotalPoints: summary.defenderTotalPoints,
                    challengerTotalTimeMs: summary.challengerTotalTimeMs,
                    defenderTotalTimeMs: summary.defenderTotalTimeMs,
                    winnerClanId,
                    pointsAwarded: 0,
                    status: 'completed',
                    finalizedAt,
                    ...(tiebreakReason ? { tiebreakReason } : {}),
                    updatedAt: FieldValue.serverTimestamp(),
                  });
                  m.status = 'completed';
                  m.scoreA = summary.challengerScore;
                  m.scoreB = summary.defenderScore;
                  m.winnerClanId = winnerClanId;
                  if (isRawDraw) m.tiebreakHigherSeed = true;
                }
              } else if (battle.status === 'completed' || battle.status === 'expired') {
                const winnerClanId = battle.winnerClanId || resolveHigherSeedClanId(m);
                const wasDraw = battle.status === 'expired' || !battle.winnerClanId;
                if (wasDraw) {
                  updatedBattles.set(bId, {
                    status: 'completed',
                    winnerClanId,
                    tiebreakReason: 'Nerešeno posle 30 min — prolazi bolje rangirani klan.',
                    updatedAt: FieldValue.serverTimestamp(),
                  });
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

          // Check tournament completion & award prizes once
          const fin = tournament.matches.find((m) => m.round === 'final');
          if (fin && fin.status === 'completed' && fin.winnerClanId) {
            tournament.championClanId = fin.winnerClanId;
            const champIsA = fin.clanAId === fin.winnerClanId;
            const champClan = clansMap.get(fin.winnerClanId);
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
              const runnerClan = clansMap.get(runnerUpClanId);
              tournament.runnerUpClanId = runnerUpClanId;
              tournament.runnerUpClanName =
                runnerClan?.name ??
                (fin.clanAId === runnerUpClanId ? fin.clanAName : fin.clanBName);
            }

            if (!tournament.prizesAwarded) {
              const facultyDeltas = new Map<string, number>();
              for (const prize of prizes) {
                const clan = clansMap.get(prize.clanId);
                if (!clan) continue;
                const nextPoints = clan.points + prize.pointsDelta;
                tx.update(db.collection('clans').doc(clan.id), {
                  points: nextPoints,
                  updatedAt: FieldValue.serverTimestamp(),
                });
                facultyDeltas.set(
                  clan.facultyId,
                  (facultyDeltas.get(clan.facultyId) ?? 0) + prize.pointsDelta,
                );
              }

              const touchedFaculties = new Set<string>(facultyDeltas.keys());
              if (champFacultyId) touchedFaculties.add(champFacultyId);

              for (const facId of touchedFaculties) {
                const facData = facultiesMap.get(facId);
                const delta = facultyDeltas.get(facId) ?? 0;
                if (facData) {
                  const facUpdates: Record<string, unknown> = {
                    totalPoints: (facData.totalPoints ?? 0) + delta,
                  };
                  if (facId === champFacultyId) {
                    facUpdates.topClanId = tournament.championClanId;
                    facUpdates.topClanName = tournament.championClanName;
                    facUpdates.currentCrownUntil = schedule.nextLockAtIso;
                  }
                  tx.update(db.collection('faculties').doc(facId), facUpdates);
                } else {
                  const facMeta = NOVI_SAD_FACULTIES.find((f) => f.id === facId);
                  if (!facMeta) continue;
                  tx.set(db.collection('faculties').doc(facId), {
                    id: facMeta.id,
                    name: facMeta.name,
                    shortName: facMeta.shortName,
                    latitude: facMeta.latitude,
                    longitude: facMeta.longitude,
                    address: facMeta.address,
                    totalPoints: delta,
                    ...(facId === champFacultyId
                      ? {
                          topClanId: tournament.championClanId,
                          topClanName: tournament.championClanName,
                          currentCrownUntil: schedule.nextLockAtIso,
                        }
                      : {}),
                  });
                }
              }

              tournament.prizesAwarded = true;
            }
          }

          tournament.status = deriveTournamentStatus(
            tournament.matches,
            tournament.championClanId,
          );

          const newlyCreatedIds = new Set<string>();
          for (const item of newBattlesToCreate) {
            newlyCreatedIds.add(item.battle.id);
            const patch = updatedBattles.get(item.battle.id);
            const mergedBattle = patch ? { ...item.battle, ...patch } : item.battle;
            const bRef = db.collection('clan_battles').doc(item.battle.id);
            tx.set(bRef, {
              ...mergedBattle,
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
            for (const bd of item.boards) {
              tx.set(bRef.collection('boards').doc(String(bd.boardNumber)), {
                ...bd,
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
            for (const ps of item.privateScores) {
              tx.set(bRef.collection('private_scores').doc(String(ps.boardNumber)), {
                ...ps,
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
          }

          for (const [bId, patch] of updatedBattles.entries()) {
            if (newlyCreatedIds.has(bId)) continue;
            tx.update(db.collection('clan_battles').doc(bId), patch);
          }

          for (const { battleId: bId, board } of updatedBoards) {
            tx.update(db.collection('clan_battles').doc(bId).collection('boards').doc(String(board.boardNumber)), {
              challengerPoints: board.challengerPoints,
              challengerTimeMs: board.challengerTimeMs,
              defenderPoints: board.defenderPoints,
              defenderTimeMs: board.defenderTimeMs,
              winnerSide: board.winnerSide,
              status: 'resolved',
              updatedAt: FieldValue.serverTimestamp(),
            });
          }

          writePlayerAwards(tx, roundAwardsToWrite, awardTargets, nowMs);

          const cleanTournament = JSON.parse(JSON.stringify(tournament)) as PlayoffTournamentDoc;
          tx.set(tournamentRef, {
            ...cleanTournament,
            updatedAt: FieldValue.serverTimestamp(),
          });

          return cleanTournament;
        });
      };

      if (nowMs >= thisWeek.lockAtMs) {
        const synced = await syncWeekInTx(thisWeek, true);
        return synced ?? buildUpcomingPlayoffShell(thisWeek);
      }

      // Before Friday 20:00 lock of thisWeek: finish previous week if it exists in Firestore
      const prevSynced = await syncWeekInTx(prevWeek, false);
      if (prevSynced && prevSynced.status === 'completed') {
        return {
          ...prevSynced,
          nextWeekId: thisWeek.weekId,
          nextLockAt: thisWeek.lockAtIso,
        };
      }

      return buildUpcomingPlayoffShell(thisWeek);
    },

    async createDuel({ callerUid, targetUid }, nowMs) {
      if (!targetUid || targetUid === callerUid) {
        throw new HttpError(400, 'Ne možeš izazvati samog sebe na duel.');
      }

      const pairId = getCanonicalPairId(callerUid, targetUid);
      const callerRef = db.collection('users_public').doc(callerUid);
      const targetRef = db.collection('users_public').doc(targetUid);
      const friendshipRef = db.collection('friendships').doc(pairId);
      const pairDuelsQuery = db.collection('friendly_duels').where('pairId', '==', pairId);
      const challengerDuelsQuery = db
        .collection('friendly_duels')
        .where('challengerUid', '==', callerUid);
      const duelRecordRef = db.collection('duel_records').doc(pairId);

      const outcome = await db.runTransaction(async (tx) => {
        const [
          callerSnap,
          targetSnap,
          friendshipSnap,
          pairDuelsSnap,
          challengerDuelsSnap,
          duelRecordSnap,
        ] = await Promise.all([
          tx.get(callerRef),
          tx.get(targetRef),
          tx.get(friendshipRef),
          tx.get(pairDuelsQuery),
          tx.get(challengerDuelsQuery),
          tx.get(duelRecordRef),
        ]);

        if (!callerSnap.exists || !targetSnap.exists) {
          throw new HttpError(404, 'Profil igrača nije pronađen.');
        }

        if (!friendshipSnap.exists) {
          throw new HttpError(403, 'Možeš izazvati samo prihvaćenog prijatelja.');
        }
        const friendship = friendshipSnap.data() as FriendshipDoc;
        if (friendship.status !== 'accepted') {
          throw new HttpError(403, 'Prijateljstvo mora biti prihvaćeno pre slanja poziva za duel.');
        }

        const caller = callerSnap.data() as UserProfilePublic;
        const target = targetSnap.data() as UserProfilePublic;

        const staleActivePairDocs = pairDuelsSnap.docs.filter((docSnap) => {
          const d = docSnap.data() as FriendlyDuelDoc;
          return d.status === 'active' && nowMs >= getDuelEndsAtMs(d) + BATTLE_END_GRACE_MS;
        });

        const staleBoardsByDuel = new Map<
          string,
          {
            boardSnaps: DocumentSnapshot[];
            privateSnaps: DocumentSnapshot[];
          }
        >();
        if (staleActivePairDocs.length > 0) {
          const readList = await Promise.all(
            staleActivePairDocs.map(async (docSnap) => {
              const dRef = db.collection('friendly_duels').doc(docSnap.id);
              const bRefs = [1, 2, 3, 4, 5].map((n) => dRef.collection('boards').doc(String(n)));
              const pRefs = [1, 2, 3, 4, 5].map((n) =>
                dRef.collection('private_scores').doc(String(n)),
              );
              const snaps = await Promise.all([
                ...bRefs.map((r) => tx.get(r)),
                ...pRefs.map((r) => tx.get(r)),
              ]);
              return {
                duelId: docSnap.id,
                boardSnaps: snaps.slice(0, 5),
                privateSnaps: snaps.slice(5, 10),
              };
            }),
          );
          for (const entry of readList) {
            staleBoardsByDuel.set(entry.duelId, {
              boardSnaps: entry.boardSnaps,
              privateSnaps: entry.privateSnaps,
            });
          }
        }

        let currentRecord = duelRecordSnap.exists
          ? (duelRecordSnap.data() as DuelRecordDoc)
          : null;
        let recordUpdated = false;
        const finalizedAt = new Date(nowMs).toISOString();
        const expiredPendingIds = new Set<string>();

        for (const docSnap of staleActivePairDocs) {
          const d = docSnap.data() as FriendlyDuelDoc;
          const dRef = db.collection('friendly_duels').doc(d.id);
          const data = staleBoardsByDuel.get(d.id);
          const existingBoards = (data?.boardSnaps ?? [])
            .filter((s) => s.exists)
            .map((s) => s.data() as BattleBoardDoc);
          const privMap = new Map<number, PrivateBoardScoreDoc>();
          for (const s of data?.privateSnaps ?? []) {
            if (s.exists) {
              const ps = s.data() as PrivateBoardScoreDoc;
              privMap.set(ps.boardNumber, ps);
            }
          }
          const resolved = existingBoards.map((b) =>
            resolveBoardOutcome(b, false, privMap.get(b.boardNumber)),
          );
          for (let i = 0; i < (data?.boardSnaps.length ?? 0); i++) {
            const bSnap = data!.boardSnaps[i];
            if (!bSnap.exists) continue;
            const prev = bSnap.data() as BattleBoardDoc;
            const next = resolved.find((rb) => rb.boardNumber === prev.boardNumber);
            if (next && prev.status !== 'resolved') {
              tx.update(dRef.collection('boards').doc(String(prev.boardNumber)), {
                challengerPoints: next.challengerPoints,
                challengerTimeMs: next.challengerTimeMs,
                defenderPoints: next.defenderPoints,
                defenderTimeMs: next.defenderTimeMs,
                winnerSide: next.winnerSide,
                status: 'resolved',
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
          }
          const summary = resolveDuelFinalSummary(d, resolved);
          tx.update(dRef, {
            challengerScore: summary.challengerScore,
            defenderScore: summary.defenderScore,
            challengerTotalPoints: summary.challengerTotalPoints,
            defenderTotalPoints: summary.defenderTotalPoints,
            challengerTotalTimeMs: summary.challengerTotalTimeMs,
            defenderTotalTimeMs: summary.defenderTotalTimeMs,
            winnerSide: summary.winnerSide,
            winnerUid: summary.winnerUid,
            status: 'completed',
            finalizedAt,
            updatedAt: FieldValue.serverTimestamp(),
          });
          currentRecord = computeUpdatedDuelRecord(
            currentRecord,
            pairId,
            summary.winnerUid,
            d.challengerUid,
            d.defenderUid,
          );
          recordUpdated = true;
        }

        if (recordUpdated && currentRecord) {
          tx.set(duelRecordRef, {
            ...currentRecord,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        const markPendingExpiredIfNeeded = (docSnap: DocumentSnapshot): boolean => {
          const d = docSnap.data() as FriendlyDuelDoc;
          if (d.status !== 'pending') return false;
          if (nowMs < getDuelInviteExpiresAtMs(d)) return false;
          if (!expiredPendingIds.has(d.id)) {
            expiredPendingIds.add(d.id);
            tx.update(db.collection('friendly_duels').doc(d.id), {
              status: 'expired',
              finalizedAt,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
          return true;
        };

        let hasLivePairDuel = false;
        for (const docSnap of pairDuelsSnap.docs) {
          const d = docSnap.data() as FriendlyDuelDoc;
          if (d.status === 'pending') {
            if (!markPendingExpiredIfNeeded(docSnap)) {
              hasLivePairDuel = true;
            }
          } else if (d.status === 'active') {
            if (nowMs < getDuelEndsAtMs(d) + BATTLE_END_GRACE_MS) {
              hasLivePairDuel = true;
            }
          }
        }

        let callerPendingCount = 0;
        for (const docSnap of challengerDuelsSnap.docs) {
          const d = docSnap.data() as FriendlyDuelDoc;
          if (d.status === 'pending') {
            if (!markPendingExpiredIfNeeded(docSnap)) {
              callerPendingCount += 1;
            }
          }
        }

        if (hasLivePairDuel) {
          return {
            errorStatus: 409,
            errorMessage: 'Već postoji aktivan duel ili poslat poziv između vas.',
          };
        }

        if (callerPendingCount >= FRIENDLY_DUEL_MAX_PENDING_SENT) {
          return {
            errorStatus: 429,
            errorMessage: `Dostigao si maksimum od ${FRIENDLY_DUEL_MAX_PENDING_SENT} poslatih poziva na čekanju.`,
          };
        }

        const duelId = crypto.randomUUID();
        const generatedBoards = generateBattleBoardsSeed(duelId);
        const inviteExpiresAtMs = nowMs + FRIENDLY_DUEL_INVITE_TTL_MS;
        const inviteExpiresAt = new Date(inviteExpiresAtMs).toISOString();
        const [uidA, uidB] = [callerUid, targetUid].sort();

        const duelDoc: FriendlyDuelDoc = {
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

        const duelRef = db.collection('friendly_duels').doc(duelId);
        tx.set(duelRef, {
          ...duelDoc,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        const boardDocs: BattleBoardDoc[] = generatedBoards.map((gb) => {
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
          tx.set(duelRef.collection('boards').doc(String(gb.boardNumber)), {
            ...boardDoc,
            updatedAt: FieldValue.serverTimestamp(),
          });
          tx.set(duelRef.collection('private_scores').doc(String(gb.boardNumber)), {
            boardNumber: gb.boardNumber,
            challengerPoints: 0,
            challengerTimeMs: 0,
            defenderPoints: 0,
            defenderTimeMs: 0,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return boardDoc;
        });

        return { duel: duelDoc, boards: boardDocs };
      });

      if ('errorMessage' in outcome && outcome.errorMessage) {
        throw new HttpError(outcome.errorStatus ?? 400, outcome.errorMessage);
      }

      return outcome as { duel: FriendlyDuelDoc; boards: BattleBoardDoc[] };
    },

    async respondToDuelInvite({ duelId, callerUid, action }, nowMs) {
      const duelRef = db.collection('friendly_duels').doc(duelId);

      const outcome = await db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map((n) => duelRef.collection('boards').doc(String(n)));
        const [duelSnap, ...boardSnaps] = await Promise.all([
          tx.get(duelRef),
          ...boardRefs.map((r) => tx.get(r)),
        ]);

        if (!duelSnap.exists) {
          throw new HttpError(404, 'Prijateljski duel nije pronađen.');
        }

        const duel = duelSnap.data() as FriendlyDuelDoc;
        const boards = boardSnaps.filter((s) => s.exists).map((s) => s.data() as BattleBoardDoc);

        if (duel.challengerUid !== callerUid && duel.defenderUid !== callerUid) {
          throw new HttpError(403, 'Nisi učesnik ovog duela.');
        }
        if (action === 'cancel' && duel.challengerUid !== callerUid) {
          throw new HttpError(403, 'Samo izazivač može otkazati poziv.');
        }
        if ((action === 'accept' || action === 'decline') && duel.defenderUid !== callerUid) {
          throw new HttpError(403, 'Samo pozvani prijatelj može prihvatiti ili odbiti duel.');
        }

        if (duel.status === 'pending' && nowMs >= getDuelInviteExpiresAtMs(duel)) {
          const finalizedAt = new Date(nowMs).toISOString();
          tx.update(duelRef, {
            status: 'expired',
            finalizedAt,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return {
            expiredError: 'Poziv za prijateljski duel je istekao (važio je 24 sata).',
          };
        }

        if (duel.status !== 'pending') {
          throw new HttpError(400, 'Ovaj poziv za duel više nije na čekanju.');
        }

        if (action === 'accept') {
          const startedAt = new Date(nowMs).toISOString();
          const endsAtMs = nowMs + BATTLE_ACTIVE_DURATION_MS;
          const endsAt = new Date(endsAtMs).toISOString();
          tx.update(duelRef, {
            status: 'active',
            startedAt,
            endsAt,
            endsAtMs,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return {
            duel: {
              ...duel,
              status: 'active' as const,
              startedAt,
              endsAt,
              endsAtMs,
            },
            boards,
          };
        }

        const nextStatus = action === 'decline' ? 'declined' : 'cancelled';
        const finalizedAt = new Date(nowMs).toISOString();
        tx.update(duelRef, {
          status: nextStatus,
          finalizedAt,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return {
          duel: {
            ...duel,
            status: nextStatus as FriendlyDuelDoc['status'],
            finalizedAt,
          },
          boards,
        };
      });

      if ('expiredError' in outcome && outcome.expiredError) {
        throw new HttpError(400, outcome.expiredError);
      }

      return outcome as { duel: FriendlyDuelDoc; boards: BattleBoardDoc[] };
    },

    async finalizeDuel(duelId, nowMs) {
      const duelRef = db.collection('friendly_duels').doc(duelId);

      return db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map((n) => duelRef.collection('boards').doc(String(n)));
        const privRefs = [1, 2, 3, 4, 5].map((n) =>
          duelRef.collection('private_scores').doc(String(n)),
        );
        const [duelSnap, ...restSnaps] = await Promise.all([
          tx.get(duelRef),
          ...boardRefs.map((r) => tx.get(r)),
          ...privRefs.map((r) => tx.get(r)),
        ]);

        if (!duelSnap.exists) {
          throw new HttpError(404, 'Prijateljski duel nije pronađen.');
        }

        const duel = duelSnap.data() as FriendlyDuelDoc;
        const boardSnaps = restSnaps.slice(0, 5);
        const privSnaps = restSnaps.slice(5, 10);
        const boards = boardSnaps.filter((s) => s.exists).map((s) => s.data() as BattleBoardDoc);
        const privMap = new Map<number, PrivateBoardScoreDoc>();
        for (const s of privSnaps) {
          if (s.exists) {
            const ps = s.data() as PrivateBoardScoreDoc;
            privMap.set(ps.boardNumber, ps);
          }
        }

        if (
          duel.finalizedAt ||
          duel.status === 'completed' ||
          duel.status === 'expired' ||
          duel.status === 'declined' ||
          duel.status === 'cancelled'
        ) {
          return { duel, boards, finalized: false };
        }

        if (duel.status === 'pending') {
          if (nowMs < getDuelInviteExpiresAtMs(duel)) {
            return { duel, boards, finalized: false };
          }
          const finalizedAt = new Date(nowMs).toISOString();
          tx.update(duelRef, {
            status: 'expired',
            finalizedAt,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return {
            duel: { ...duel, status: 'expired', finalizedAt },
            boards,
            finalized: true,
          };
        }

        // duel.status === 'active'
        const allBoardsPlayed =
          boards.length === 5 && boards.every((b) => b.status === 'resolved');
        const endsAtMs = getDuelEndsAtMs(duel);
        if (!allBoardsPlayed && nowMs < endsAtMs + BATTLE_END_GRACE_MS) {
          return { duel, boards, finalized: false };
        }

        const pairId = duel.pairId || getCanonicalPairId(duel.challengerUid, duel.defenderUid);
        const recordRef = db.collection('duel_records').doc(pairId);
        const recordSnap = await tx.get(recordRef);
        const existingRecord = recordSnap.exists ? (recordSnap.data() as DuelRecordDoc) : null;

        const resolvedBoards = boards.map((b) =>
          resolveBoardOutcome(b, false, privMap.get(b.boardNumber)),
        );
        const summary = resolveDuelFinalSummary(duel, resolvedBoards);
        const finalizedAt = new Date(nowMs).toISOString();

        for (let i = 0; i < boardSnaps.length; i++) {
          if (!boardSnaps[i].exists) continue;
          const prev = boardSnaps[i].data() as BattleBoardDoc;
          const next = resolvedBoards.find((rb) => rb.boardNumber === prev.boardNumber);
          if (next && prev.status !== 'resolved') {
            tx.update(boardRefs[i], {
              challengerPoints: next.challengerPoints,
              challengerTimeMs: next.challengerTimeMs,
              defenderPoints: next.defenderPoints,
              defenderTimeMs: next.defenderTimeMs,
              winnerSide: next.winnerSide,
              status: 'resolved',
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        }

        tx.update(duelRef, {
          challengerScore: summary.challengerScore,
          defenderScore: summary.defenderScore,
          challengerTotalPoints: summary.challengerTotalPoints,
          defenderTotalPoints: summary.defenderTotalPoints,
          challengerTotalTimeMs: summary.challengerTotalTimeMs,
          defenderTotalTimeMs: summary.defenderTotalTimeMs,
          winnerSide: summary.winnerSide,
          winnerUid: summary.winnerUid,
          status: 'completed',
          finalizedAt,
          updatedAt: FieldValue.serverTimestamp(),
        });

        const nextRecord = computeUpdatedDuelRecord(
          existingRecord,
          pairId,
          summary.winnerUid,
          duel.challengerUid,
          duel.defenderUid,
        );
        tx.set(recordRef, {
          ...nextRecord,
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          duel: {
            ...duel,
            challengerScore: summary.challengerScore,
            defenderScore: summary.defenderScore,
            challengerTotalPoints: summary.challengerTotalPoints,
            defenderTotalPoints: summary.defenderTotalPoints,
            challengerTotalTimeMs: summary.challengerTotalTimeMs,
            defenderTotalTimeMs: summary.defenderTotalTimeMs,
            winnerSide: summary.winnerSide,
            winnerUid: summary.winnerUid,
            status: 'completed',
            finalizedAt,
          },
          boards: resolvedBoards,
          finalized: true,
        };
      });
    },

    async getDuelStartEligibility(duelId, boardNumber, gameType, uid, nowMs) {
      const duelRef = db.collection('friendly_duels').doc(duelId);
      const boardRef = duelRef.collection('boards').doc(String(boardNumber));

      const [duelSnap, boardSnap] = await Promise.all([duelRef.get(), boardRef.get()]);

      if (!duelSnap.exists) {
        throw new HttpError(404, 'Prijateljski duel nije pronađen.');
      }
      if (!boardSnap.exists) {
        throw new HttpError(404, 'Tabla duela nije pronađena.');
      }

      const duel = duelSnap.data() as FriendlyDuelDoc;
      const board = boardSnap.data() as BattleBoardDoc;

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

      if (duel.status !== 'active') {
        throw new HttpError(400, 'Duel trenutno nije aktivan.');
      }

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

      return {
        seedKey: `duel_${duelId}_b${boardNumber}`,
        duelEndsAtMs,
      };
    },

    async settleDuelBoard(duelId, boardNumber, sessionId, callerUid, nowMs) {
      const sessionRef = db.collection('game_sessions').doc(sessionId);
      const duelRef = db.collection('friendly_duels').doc(duelId);

      const txOutcome = await db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map((n) => duelRef.collection('boards').doc(String(n)));
        const privRefs = [1, 2, 3, 4, 5].map((n) =>
          duelRef.collection('private_scores').doc(String(n)),
        );

        const [sessionSnap, duelSnap, ...restSnaps] = await Promise.all([
          tx.get(sessionRef),
          tx.get(duelRef),
          ...boardRefs.map((r) => tx.get(r)),
          ...privRefs.map((r) => tx.get(r)),
        ]);

        const boardSnaps = restSnaps.slice(0, 5);
        const privSnaps = restSnaps.slice(5, 10);

        if (!sessionSnap.exists) {
          throw new HttpError(404, 'Sesija igre nije pronađena.');
        }
        if (!duelSnap.exists) {
          throw new HttpError(404, 'Prijateljski duel nije pronađen.');
        }

        const session = sessionSnap.data() as GameSessionDoc;
        const duel = duelSnap.data() as FriendlyDuelDoc;

        if (session.uid !== callerUid) {
          throw new HttpError(403, 'Sesija ne pripada prijavljenom igraču.');
        }
        if (!session.finished) {
          throw new HttpError(400, 'Igra još nije završena.');
        }
        if (session.battleSettled) {
          throw new HttpError(409, 'Rezultat ove sesije je već upisan na tablu.');
        }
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
            tx.update(duelRef, {
              status: 'expired',
              finalizedAt: new Date(nowMs).toISOString(),
              updatedAt: FieldValue.serverTimestamp(),
            });
            return {
              expiredError: 'Poziv za prijateljski duel je istekao (24 sata).',
            };
          }
          throw new HttpError(400, 'Duel još nije prihvaćen.');
        }

        const pairId = duel.pairId || getCanonicalPairId(duel.challengerUid, duel.defenderUid);
        const recordRef = db.collection('duel_records').doc(pairId);
        const recordSnap = await tx.get(recordRef);
        const existingRecord = recordSnap.exists ? (recordSnap.data() as DuelRecordDoc) : null;

        const existingBoards = boardSnaps
          .filter((s) => s.exists)
          .map((s) => s.data() as BattleBoardDoc);
        const privMap = new Map<number, PrivateBoardScoreDoc>();
        for (const s of privSnaps) {
          if (s.exists) {
            const ps = s.data() as PrivateBoardScoreDoc;
            privMap.set(ps.boardNumber, ps);
          }
        }

        const duelEndsAtMs = getDuelEndsAtMs(duel);
        if (session.startedAt >= duelEndsAtMs || nowMs >= duelEndsAtMs + BATTLE_END_GRACE_MS) {
          if (nowMs >= duelEndsAtMs + BATTLE_END_GRACE_MS && !duel.finalizedAt) {
            const resolvedBoards = existingBoards.map((b) =>
              resolveBoardOutcome(b, false, privMap.get(b.boardNumber)),
            );
            const summary = resolveDuelFinalSummary(duel, resolvedBoards);
            const finalizedAt = new Date(nowMs).toISOString();

            for (let i = 0; i < boardSnaps.length; i++) {
              if (!boardSnaps[i].exists) continue;
              const prev = boardSnaps[i].data() as BattleBoardDoc;
              const next = resolvedBoards.find((rb) => rb.boardNumber === prev.boardNumber);
              if (next && prev.status !== 'resolved') {
                tx.update(boardRefs[i], {
                  challengerPoints: next.challengerPoints,
                  challengerTimeMs: next.challengerTimeMs,
                  defenderPoints: next.defenderPoints,
                  defenderTimeMs: next.defenderTimeMs,
                  winnerSide: next.winnerSide,
                  status: 'resolved',
                  updatedAt: FieldValue.serverTimestamp(),
                });
              }
            }

            tx.update(duelRef, {
              challengerScore: summary.challengerScore,
              defenderScore: summary.defenderScore,
              challengerTotalPoints: summary.challengerTotalPoints,
              defenderTotalPoints: summary.defenderTotalPoints,
              challengerTotalTimeMs: summary.challengerTotalTimeMs,
              defenderTotalTimeMs: summary.defenderTotalTimeMs,
              winnerSide: summary.winnerSide,
              winnerUid: summary.winnerUid,
              status: 'completed',
              finalizedAt,
              updatedAt: FieldValue.serverTimestamp(),
            });

            const nextRecord = computeUpdatedDuelRecord(
              existingRecord,
              pairId,
              summary.winnerUid,
              duel.challengerUid,
              duel.defenderUid,
            );
            tx.set(recordRef, {
              ...nextRecord,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }

          return {
            expiredError: 'Vreme za ovaj duel (30 minuta) je isteklo.',
          };
        }

        const targetIdx = boardNumber - 1;
        const targetBoardSnap = boardSnaps[targetIdx];
        if (!targetBoardSnap?.exists) {
          throw new HttpError(404, 'Tabla duela nije pronađena.');
        }
        const targetBoard = targetBoardSnap.data() as BattleBoardDoc;
        if (targetBoard.gameType !== session.gameType) {
          throw new HttpError(400, 'Tip igre sesije ne odgovara ovoj tabli.');
        }
        if (targetBoard.status === 'resolved') {
          throw new HttpError(409, 'Ova tabla je već rešena.');
        }

        let side: 'challenger' | 'defender';
        if (callerUid === duel.challengerUid) {
          if (targetBoard.status === 'challenger_done') {
            throw new HttpError(409, 'Već si odigrao ovu tablu.');
          }
          side = 'challenger';
        } else if (callerUid === duel.defenderUid) {
          if (targetBoard.status === 'defender_done') {
            throw new HttpError(409, 'Već si odigrao ovu tablu.');
          }
          side = 'defender';
        } else {
          throw new HttpError(403, 'Nisi učesnik ovog duela.');
        }

        const points = session.finalPoints;
        const timeMs = session.finalTimeMs;

        const existingPrivate = privMap.get(boardNumber);
        const realChallengerPts =
          side === 'challenger'
            ? points
            : (existingPrivate?.challengerPoints ?? targetBoard.challengerPoints);
        const realChallengerTime =
          side === 'challenger'
            ? timeMs
            : (existingPrivate?.challengerTimeMs ?? targetBoard.challengerTimeMs);
        const realDefenderPts =
          side === 'defender'
            ? points
            : (existingPrivate?.defenderPoints ?? targetBoard.defenderPoints);
        const realDefenderTime =
          side === 'defender'
            ? timeMs
            : (existingPrivate?.defenderTimeMs ?? targetBoard.defenderTimeMs);

        const bothDone =
          (side === 'challenger' && targetBoard.status === 'defender_done') ||
          (side === 'defender' && targetBoard.status === 'challenger_done');

        let winnerSide: BattleBoardDoc['winnerSide'] = 'pending';
        let nextBoardStatus: BattleBoardDoc['status'] =
          side === 'challenger' ? 'challenger_done' : 'defender_done';

        if (bothDone) {
          nextBoardStatus = 'resolved';
          if (realChallengerPts > realDefenderPts) {
            winnerSide = 'challenger';
          } else if (realDefenderPts > realChallengerPts) {
            winnerSide = 'defender';
          } else if (realChallengerTime < realDefenderTime) {
            winnerSide = 'challenger';
          } else if (realDefenderTime < realChallengerTime) {
            winnerSide = 'defender';
          } else {
            winnerSide = 'draw';
          }
        }

        const nextPrivateScore: PrivateBoardScoreDoc = {
          boardNumber,
          challengerPoints: realChallengerPts,
          challengerTimeMs: realChallengerTime,
          defenderPoints: realDefenderPts,
          defenderTimeMs: realDefenderTime,
        };
        privMap.set(boardNumber, nextPrivateScore);

        const publicChallengerPts = bothDone ? realChallengerPts : 0;
        const publicChallengerTime = bothDone ? realChallengerTime : 0;
        const publicDefenderPts = bothDone ? realDefenderPts : 0;
        const publicDefenderTime = bothDone ? realDefenderTime : 0;

        const updatedBoard: BattleBoardDoc = {
          ...targetBoard,
          challengerPoints: publicChallengerPts,
          challengerTimeMs: publicChallengerTime,
          defenderPoints: publicDefenderPts,
          defenderTimeMs: publicDefenderTime,
          winnerSide,
          status: nextBoardStatus,
        };

        const mergedBoards = existingBoards.map((b) =>
          b.boardNumber === boardNumber ? updatedBoard : b,
        );

        let cScore = 0;
        let dScore = 0;
        for (const b of mergedBoards) {
          if (b.winnerSide === 'challenger') cScore += 1;
          if (b.winnerSide === 'defender') dScore += 1;
        }

        // Each player plays all 5 boards in a friendly duel; complete once all 5 are resolved.
        const allBoardsPlayed =
          mergedBoards.length === 5 && mergedBoards.every((b) => b.status === 'resolved');
        const shouldCompleteNow = allBoardsPlayed && !duel.finalizedAt;

        const wonBoard =
          nextBoardStatus === 'resolved' && winnerSide !== 'draw'
            ? winnerSide === side
            : undefined;

        tx.set(privRefs[targetIdx], {
          ...nextPrivateScore,
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.update(boardRefs[targetIdx], {
          challengerPoints: publicChallengerPts,
          challengerTimeMs: publicChallengerTime,
          defenderPoints: publicDefenderPts,
          defenderTimeMs: publicDefenderTime,
          winnerSide,
          status: nextBoardStatus,
          updatedAt: FieldValue.serverTimestamp(),
        });

        let updatedDuel: FriendlyDuelDoc = {
          ...duel,
          challengerScore: cScore,
          defenderScore: dScore,
        };

        if (shouldCompleteNow) {
          const summary = resolveDuelFinalSummary(duel, mergedBoards);
          const finalizedAt = new Date(nowMs).toISOString();

          tx.update(duelRef, {
            challengerScore: summary.challengerScore,
            defenderScore: summary.defenderScore,
            challengerTotalPoints: summary.challengerTotalPoints,
            defenderTotalPoints: summary.defenderTotalPoints,
            challengerTotalTimeMs: summary.challengerTotalTimeMs,
            defenderTotalTimeMs: summary.defenderTotalTimeMs,
            winnerSide: summary.winnerSide,
            winnerUid: summary.winnerUid,
            status: 'completed',
            finalizedAt,
            updatedAt: FieldValue.serverTimestamp(),
          });

          const nextRecord = computeUpdatedDuelRecord(
            existingRecord,
            pairId,
            summary.winnerUid,
            duel.challengerUid,
            duel.defenderUid,
          );
          tx.set(recordRef, {
            ...nextRecord,
            updatedAt: FieldValue.serverTimestamp(),
          });

          updatedDuel = {
            ...duel,
            challengerScore: summary.challengerScore,
            defenderScore: summary.defenderScore,
            challengerTotalPoints: summary.challengerTotalPoints,
            defenderTotalPoints: summary.defenderTotalPoints,
            challengerTotalTimeMs: summary.challengerTotalTimeMs,
            defenderTotalTimeMs: summary.defenderTotalTimeMs,
            winnerSide: summary.winnerSide,
            winnerUid: summary.winnerUid,
            status: 'completed',
            finalizedAt,
          };
        } else {
          tx.update(duelRef, {
            challengerScore: cScore,
            defenderScore: dScore,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        tx.update(sessionRef, { battleSettled: true });

        return {
          duel: updatedDuel,
          board: updatedBoard,
          wonBoard,
          points,
          timeMs,
        };
      });

      if ('expiredError' in txOutcome && txOutcome.expiredError) {
        throw new HttpError(400, txOutcome.expiredError);
      }

      return txOutcome as {
        duel: FriendlyDuelDoc;
        board: BattleBoardDoc;
        wonBoard?: boolean;
        points: number;
        timeMs: number;
      };
    },
  };
}


