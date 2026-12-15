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
  formatClanSubtitle,
  getBelgradeDateString,
  MAX_BOARDS_PER_PLAYER,
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
  sanitizeCrestConfig,
} from '../shared/noviSadData.ts';
import type {
  BattleBoardDoc,
  BattleLineupSlot,
  ClanBattleDoc,
  ClanDoc,
  CrestConfig,
  FacultyFirestoreState,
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
  computeDeterministicRivalScore,
  generateBattleBoardsSeed,
  type SkockoSymbol,
} from './gameEngine.ts';
import { HttpError } from './httpError.ts';

export { HttpError };

export type AsocijacijeTarget = 'A' | 'B' | 'V' | 'G' | 'FINAL';

export interface GameSessionDoc {
  sessionId: string;
  uid: string;
  mode: 'practice' | 'battle';
  gameType: MiniGameType;
  seedKey: string;
  battleId?: string;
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

  ensurePlayoffTournament(): Promise<PlayoffTournamentDoc>;
  advancePlayoff(nowMs: number): Promise<PlayoffTournamentDoc>;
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
        const memberRef = clanRef.collection('members').doc(callerUid);
        const facRef = db.collection('faculties').doc(user.facultyId);

        const [clanSnap, memberSnap, facSnap] = await Promise.all([
          tx.get(clanRef),
          tx.get(memberRef),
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

        if (clanSnap.exists && memberSnap.exists) {
          const existingClan = clanSnap.data() as ClanDoc;
          const memberData = memberSnap.data() as { role: 'captain' | 'member' };
          return { clan: existingClan, role: memberData.role };
        }

        if (!clanSnap.exists) {
          const cleanName =
            typeof customClanName === 'string' && customClanName.trim().length >= 3
              ? customClanName.trim().slice(0, 48)
              : `${dept.shortCode} Legija`;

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
            memberCount: 1,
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
            avatarConfig: user.avatarConfig,
            joinedAt: FieldValue.serverTimestamp(),
          });
          return { clan: newClan, role: 'captain' };
        }

        const existingClan = clanSnap.data() as ClanDoc;
        const role: 'captain' | 'member' =
          existingClan.captainId === callerUid ? 'captain' : 'member';
        const nextCount = (existingClan.memberCount ?? 0) + 1;

        tx.update(clanRef, {
          memberCount: nextCount,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(memberRef, {
          uid: callerUid,
          username: user.username,
          role,
          level: user.level ?? 1,
          avatarConfig: user.avatarConfig,
          joinedAt: FieldValue.serverTimestamp(),
        });

        return {
          clan: { ...existingClan, memberCount: nextCount },
          role,
        };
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

        if (allFilled) {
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
          if (nowMs < getBattleLineupExpiresAtMs(battle)) {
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

        if (summary.status === 'completed' && summary.winnerSide !== 'draw') {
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
          if (nowMs >= getBattleLineupExpiresAtMs(battle)) {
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

            if (summary.status === 'completed' && summary.winnerSide !== 'draw') {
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

          return { expiredError: 'Vreme za ovu bitku (30 minuta) je isteklo.' };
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

          if (summary.status === 'completed' && summary.winnerSide !== 'draw') {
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
        throw new HttpError(400, txOutcome.expiredError);
      }

      return txOutcome as {
        battle: ClanBattleDoc;
        board: BattleBoardDoc;
        wonBoard?: boolean;
        points: number;
        timeMs: number;
      };
    },

    async ensurePlayoffTournament() {
      const tournamentId = 'faks_rat_current';
      const ref = db.collection('playoff_tournaments').doc(tournamentId);
      const snap = await ref.get();
      if (snap.exists) {
        return snap.data() as PlayoffTournamentDoc;
      }

      const clansSnap = await db.collection('clans').orderBy('points', 'desc').limit(120).get();
      const clans = clansSnap.docs
        .map((d) => d.data() as ClanDoc)
        .filter((c) => !c.isStarterRival);

      const topByFaculty: ClanDoc[] = [];
      for (const fac of NOVI_SAD_FACULTIES) {
        const facClans = clans
          .filter((c) => c.facultyId === fac.id)
          .sort((a, b) => b.points - a.points);
        if (facClans[0]) topByFaculty.push(facClans[0]);
      }
      topByFaculty.sort((a, b) => b.points - a.points);
      const seeds = topByFaculty.slice(0, 8);

      const qfPairs = [
        [0, 7, 'QF 1'],
        [3, 4, 'QF 2'],
        [1, 6, 'QF 3'],
        [2, 5, 'QF 4'],
      ] as const;

      const matches: PlayoffMatchEntry[] = qfPairs.map(([iA, iB, label], idx) => {
        const a = seeds[iA];
        const b = seeds[iB];
        return {
          matchId: `qf_${idx + 1}`,
          round: 'quarterfinal',
          windowLabel: 'Subota 12:00 – 14:30',
          slotLabel: label,
          clanAId: a?.id ?? `seed_${iA}`,
          clanAName: a?.name ?? 'TBD',
          clanAFaculty: a?.facultyId?.toUpperCase() ?? 'NS',
          clanBId: b?.id ?? `seed_${iB}`,
          clanBName: b?.name ?? 'TBD',
          clanBFaculty: b?.facultyId?.toUpperCase() ?? 'NS',
          scoreA: 0,
          scoreB: 0,
          winnerClanId: '',
          status: 'scheduled',
        };
      });

      matches.push(
        {
          matchId: 'sf_1',
          round: 'semifinal',
          windowLabel: 'Subota 15:30 – 18:00',
          slotLabel: 'SF 1',
          clanAId: '',
          clanAName: 'Pobednik QF 1',
          clanAFaculty: '',
          clanBId: '',
          clanBName: 'Pobednik QF 2',
          clanBFaculty: '',
          scoreA: 0,
          scoreB: 0,
          winnerClanId: '',
          status: 'scheduled',
        },
        {
          matchId: 'sf_2',
          round: 'semifinal',
          windowLabel: 'Subota 15:30 – 18:00',
          slotLabel: 'SF 2',
          clanAId: '',
          clanAName: 'Pobednik QF 3',
          clanAFaculty: '',
          clanBId: '',
          clanBName: 'Pobednik QF 4',
          clanBFaculty: '',
          scoreA: 0,
          scoreB: 0,
          winnerClanId: '',
          status: 'scheduled',
        },
        {
          matchId: 'final_1',
          round: 'final',
          windowLabel: 'Subota 19:30 – 22:00',
          slotLabel: 'FINALE',
          clanAId: '',
          clanAName: 'Pobednik SF 1',
          clanAFaculty: '',
          clanBId: '',
          clanBName: 'Pobednik SF 2',
          clanBFaculty: '',
          scoreA: 0,
          scoreB: 0,
          winnerClanId: '',
          status: 'scheduled',
        },
      );

      const initial: PlayoffTournamentDoc = {
        id: tournamentId,
        weekLabel: 'Subotnji Faks Rat — Sezona Novi Sad',
        status: 'quarterfinals',
        championClanId: '',
        championClanName: '',
        championFacultyId: '',
        matches,
      };

      await ref.set({ ...initial, updatedAt: FieldValue.serverTimestamp() });
      return initial;
    },

    async advancePlayoff(nowMs) {
      const tournamentId = 'faks_rat_current';
      const ref = db.collection('playoff_tournaments').doc(tournamentId);
      const clansSnap = await db.collection('clans').orderBy('points', 'desc').limit(120).get();
      const clans = clansSnap.docs.map((d) => d.data() as ClanDoc);

      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) {
          throw new HttpError(404, 'Playoff turnir nije pronađen.');
        }
        const tournament = snap.data() as PlayoffTournamentDoc;
        if (tournament.status === 'completed') {
          throw new HttpError(400, 'Playoff turnir je već završen.');
        }

        const nextMatches = tournament.matches.map((m) => ({ ...m }));
        let nextStatus: PlayoffTournamentDoc['status'] = tournament.status;
        let championClanId = tournament.championClanId;
        let championClanName = tournament.championClanName;
        let championFacultyId = tournament.championFacultyId;

        const pickWinner = (m: PlayoffMatchEntry) => {
          const cA = clans.find((c) => c.id === m.clanAId);
          const cB = clans.find((c) => c.id === m.clanBId);
          const wA = (cA?.points ?? 300) + Math.random() * 140;
          const wB = (cB?.points ?? 300) + Math.random() * 140;
          const aWins = wA >= wB;
          m.scoreA = aWins ? 3 : Math.random() > 0.5 ? 2 : 1;
          m.scoreB = aWins ? (Math.random() > 0.5 ? 2 : 1) : 3;
          m.winnerClanId = aWins ? m.clanAId : m.clanBId;
          m.status = 'completed';
          return aWins
            ? { id: m.clanAId, name: m.clanAName, fac: m.clanAFaculty }
            : { id: m.clanBId, name: m.clanBName, fac: m.clanBFaculty };
        };

        const qfs = nextMatches.filter((m) => m.round === 'quarterfinal');
        const sfs = nextMatches.filter((m) => m.round === 'semifinal');
        const fin = nextMatches.find((m) => m.round === 'final');

        if (qfs.some((m) => m.status !== 'completed')) {
          const winners = qfs.map((m) =>
            m.status === 'completed'
              ? {
                  id: m.winnerClanId,
                  name: m.winnerClanId === m.clanAId ? m.clanAName : m.clanBName,
                  fac: m.winnerClanId === m.clanAId ? m.clanAFaculty : m.clanBFaculty,
                }
              : pickWinner(m),
          );
          if (sfs[0]) {
            sfs[0].clanAId = winners[0].id;
            sfs[0].clanAName = winners[0].name;
            sfs[0].clanAFaculty = winners[0].fac;
            sfs[0].clanBId = winners[1].id;
            sfs[0].clanBName = winners[1].name;
            sfs[0].clanBFaculty = winners[1].fac;
            sfs[0].status = 'live';
          }
          if (sfs[1]) {
            sfs[1].clanAId = winners[2].id;
            sfs[1].clanAName = winners[2].name;
            sfs[1].clanAFaculty = winners[2].fac;
            sfs[1].clanBId = winners[3].id;
            sfs[1].clanBName = winners[3].name;
            sfs[1].clanBFaculty = winners[3].fac;
            sfs[1].status = 'live';
          }
          nextStatus = 'semifinals';
        } else if (sfs.some((m) => m.status !== 'completed')) {
          const winners = sfs.map((m) =>
            m.status === 'completed'
              ? {
                  id: m.winnerClanId,
                  name: m.winnerClanId === m.clanAId ? m.clanAName : m.clanBName,
                  fac: m.winnerClanId === m.clanAId ? m.clanAFaculty : m.clanBFaculty,
                }
              : pickWinner(m),
          );
          if (fin) {
            fin.clanAId = winners[0].id;
            fin.clanAName = winners[0].name;
            fin.clanAFaculty = winners[0].fac;
            fin.clanBId = winners[1].id;
            fin.clanBName = winners[1].name;
            fin.clanBFaculty = winners[1].fac;
            fin.status = 'live';
          }
          nextStatus = 'finals';
        } else if (fin && fin.status !== 'completed') {
          const champ = pickWinner(fin);
          championClanId = champ.id;
          championClanName = champ.name;
          championFacultyId = champ.fac.toLowerCase();
          nextStatus = 'completed';

          const facMatch = NOVI_SAD_FACULTIES.find(
            (f) =>
              f.id === championFacultyId ||
              f.shortName.toLowerCase() === champ.fac.toLowerCase(),
          );
          if (facMatch) {
            championFacultyId = facMatch.id;
            const facRef = db.collection('faculties').doc(facMatch.id);
            const facSnap = await tx.get(facRef);
            if (facSnap.exists) {
              tx.update(facRef, {
                topClanId: champ.id,
                topClanName: champ.name,
                currentCrownUntil: new Date(nowMs + 7 * 86400000).toISOString(),
              });
            }
          }
        }

        const updated: PlayoffTournamentDoc = {
          ...tournament,
          status: nextStatus,
          championClanId,
          championClanName,
          championFacultyId,
          matches: nextMatches,
        };

        tx.update(ref, {
          status: nextStatus,
          championClanId,
          championClanName,
          championFacultyId,
          matches: nextMatches,
          updatedAt: FieldValue.serverTimestamp(),
        });

        return updated;
      });
    },
  };
}

