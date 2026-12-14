import crypto from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  calculateBattlePoints,
  DEFAULT_CREST_CONFIG,
  DEFAULT_GAME_STATS,
  formatClanSubtitle,
  getBelgradeDateString,
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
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
  createFirestoreContentProvider,
  type ActiveGameContent,
} from './contentCache.ts';
import {
  computeDeterministicRivalScore,
  generateBattleBoardsSeed,
  type SkockoSymbol,
} from './gameEngine.ts';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type AsocijacijeTarget = 'A' | 'B' | 'V' | 'G' | 'FINAL';

export interface GameSessionDoc {
  sessionId: string;
  uid: string;
  mode: 'practice' | 'battle';
  gameType: MiniGameType;
  seedKey: string;
  battleId?: string;
  boardNumber?: number;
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

function computeNextUserProgress(
  profile: UserProfilePublic,
  patch: {
    addXp: number;
    gameType: MiniGameType;
    score: number;
    won?: boolean;
  },
  nowMs: number,
) {
  const today = getBelgradeDateString(nowMs);
  const newXp = Math.max(0, (profile.xp ?? 0) + patch.addXp);
  const newLevel = Math.max(1, Math.floor(newXp / 150) + 1);

  const nextStats = { ...(profile.gameStats ?? DEFAULT_GAME_STATS) };
  const prev = nextStats[patch.gameType] ?? { wins: 0, losses: 0, bestScore: 0, played: 0 };
  nextStats[patch.gameType] = {
    played: prev.played + 1,
    wins: prev.wins + (patch.won ? 1 : 0),
    losses: prev.losses + (patch.won === false ? 1 : 0),
    bestScore: Math.max(prev.bestScore, patch.score),
  };

  const nextAchievements = [...(profile.achievements ?? [])];
  if (
    newLevel >= 3 &&
    !nextAchievements.includes('Veteran Kampusa') &&
    nextAchievements.length < 40
  ) {
    nextAchievements.push('Veteran Kampusa');
  }

  return {
    level: newLevel,
    xp: newXp,
    lastActiveDate: today,
    gameStats: nextStats,
    achievements: nextAchievements,
  };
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
      challengerLineup: BattleLineupSlot[];
    },
    nowMs: number,
  ): Promise<{ battle: ClanBattleDoc; boards: BattleBoardDoc[] }>;

  getBattleStartEligibility(
    battleId: string,
    boardNumber: number,
    gameType: MiniGameType,
    uid: string,
    nowMs: number,
  ): Promise<{ seedKey: string }>;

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

  simulateRivalBoards(
    battleId: string,
    callerUid: string,
    nowMs: number,
  ): Promise<{ updatedBoards: number[] }>;

  acceptBattle(
    battleId: string,
    callerUid: string,
    defenderLineup: BattleLineupSlot[],
    nowMs: number,
  ): Promise<ClanBattleDoc>;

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
            crestConfig: customCrestConfig ?? DEFAULT_CREST_CONFIG,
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

    async createBattle({ callerUid, defenderClanId, challengerLineup }, nowMs) {
      if (!Array.isArray(challengerLineup) || challengerLineup.length !== 5) {
        throw new HttpError(400, 'Postava izazivača mora imati tačno 5 tabli.');
      }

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

        const uniqueLineupUids = Array.from(new Set(challengerLineup.map((s) => s.uid)));
        const lineupMemberRefs = uniqueLineupUids.map((uid) =>
          challengerClanRef.collection('members').doc(uid),
        );

        const facultyBattlesQuery = db
          .collection('clan_battles')
          .where('facultyId', '==', caller.facultyId);

        const [
          challengerClanSnap,
          defenderClanSnap,
          callerMemberSnap,
          facBattlesSnap,
          ...lineupMemberSnaps
        ] = await Promise.all([
          tx.get(challengerClanRef),
          tx.get(defenderClanRef),
          tx.get(callerMemberRef),
          tx.get(facultyBattlesQuery),
          ...lineupMemberRefs.map((r) => tx.get(r)),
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

        const memberByUid = new Map<string, { uid: string; username: string }>();
        for (const snap of lineupMemberSnaps) {
          if (snap.exists) {
            const data = snap.data() as { uid: string; username: string };
            memberByUid.set(data.uid, data);
          }
        }

        const verifiedChallengerLineup: BattleLineupSlot[] = challengerLineup.map((slot, idx) => {
          const member = memberByUid.get(slot.uid);
          if (!member) {
            throw new HttpError(400, `Igrač ${slot.username || slot.uid} nije član tvog klana.`);
          }
          return {
            boardNumber: idx + 1,
            uid: member.uid,
            username: member.username,
          };
        });

        const cooldownCutoff = nowMs - 48 * 3600 * 1000;
        const todayBelgrade = getBelgradeDateString(nowMs);
        let rivalBattlesToday = 0;

        for (const docSnap of facBattlesSnap.docs) {
          const b = docSnap.data() as ClanBattleDoc;
          const bCreatedMs = b.createdAtMs ?? readTimestampMs(b.createdAt);

          const isSamePair =
            (b.challengerClanId === challengerClan.id && b.defenderClanId === defenderClan.id) ||
            (b.challengerClanId === defenderClan.id && b.defenderClanId === challengerClan.id);

          if (!defenderClan.isStarterRival && !b.isRivalSimulation && isSamePair && bCreatedMs > cooldownCutoff) {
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
          ...verifiedChallengerLineup.map((s) => s.uid),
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
          challengerLineup: verifiedChallengerLineup,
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

        const battleRef = db.collection('clan_battles').doc(battleId);
        tx.set(battleRef, {
          ...battleDoc,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        const boardDocs: BattleBoardDoc[] = generatedBoards.map((gb) => {
          const cSlot = verifiedChallengerLineup[gb.boardNumber - 1];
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

          const boardDoc: BattleBoardDoc = {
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

          const boardRef = battleRef.collection('boards').doc(String(gb.boardNumber));
          tx.set(boardRef, {
            ...boardDoc,
            updatedAt: FieldValue.serverTimestamp(),
          });

          return boardDoc;
        });

        return { battle: battleDoc, boards: boardDocs };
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

      if (battle.status !== 'active') {
        throw new HttpError(400, 'Bitka trenutno nije aktivna.');
      }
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
        if (opts.checkExpiry && nowMs > session.expiresAt) {
          throw new HttpError(400, 'Vreme za ovu rundu je isteklo.');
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

    async simulateRivalBoards(battleId, callerUid, _nowMs) {
      const battleRef = db.collection('clan_battles').doc(battleId);

      return db.runTransaction(async (tx) => {
        const battleSnap = await tx.get(battleRef);
        if (!battleSnap.exists) {
          throw new HttpError(404, 'Bitka nije pronađena.');
        }
        const battle = battleSnap.data() as ClanBattleDoc;
        if (!battle.isRivalSimulation) {
          throw new HttpError(400, 'Ova bitka nije simulacija rivala.');
        }
        if (
          battle.challengerCaptainId !== callerUid &&
          !battle.participantUids.includes(callerUid)
        ) {
          throw new HttpError(403, 'Nemaš dozvolu za pokretanje ove bitke.');
        }

        const defenderClanRef = db.collection('clans').doc(battle.defenderClanId);
        const boardRefs = [1, 2, 3, 4, 5].map((n) =>
          battleRef.collection('boards').doc(String(n)),
        );
        const [defenderClanSnap, ...boardSnaps] = await Promise.all([
          tx.get(defenderClanRef),
          ...boardRefs.map((r) => tx.get(r)),
        ]);

        if (!defenderClanSnap.exists) {
          throw new HttpError(404, 'Protivnički klan nije pronađen.');
        }
        const defenderClan = defenderClanSnap.data() as ClanDoc;
        if (!defenderClan.isStarterRival) {
          throw new HttpError(400, 'Samo starter rivali mogu biti simulirani.');
        }

        const updatedBoards: number[] = [];
        for (let i = 0; i < boardSnaps.length; i++) {
          const bSnap = boardSnaps[i];
          if (!bSnap.exists) continue;
          const board = bSnap.data() as BattleBoardDoc;
          if (board.status !== 'pending') continue;

          const sim = computeDeterministicRivalScore(
            battleId,
            board.boardNumber,
            board.gameType,
            defenderClan.studyYear,
          );
          tx.update(boardRefs[i], {
            defenderPoints: sim.points,
            defenderTimeMs: sim.timeMs,
            status: 'defender_done',
            updatedAt: FieldValue.serverTimestamp(),
          });
          updatedBoards.push(board.boardNumber);
        }

        return { updatedBoards };
      });
    },

    async acceptBattle(battleId, callerUid, defenderLineup, _nowMs) {
      if (!Array.isArray(defenderLineup) || defenderLineup.length !== 5) {
        throw new HttpError(400, 'Postava mora imati tačno 5 tabli.');
      }

      const battleRef = db.collection('clan_battles').doc(battleId);
      const callerRef = db.collection('users_public').doc(callerUid);

      return db.runTransaction(async (tx) => {
        const [battleSnap, callerSnap] = await Promise.all([
          tx.get(battleRef),
          tx.get(callerRef),
        ]);
        if (!battleSnap.exists) throw new HttpError(404, 'Bitka nije pronađena.');
        if (!callerSnap.exists) throw new HttpError(403, 'Profil nije pronađen.');

        const battle = battleSnap.data() as ClanBattleDoc;
        const caller = callerSnap.data() as UserProfilePublic;

        if (battle.status !== 'pending_accept') {
          throw new HttpError(400, 'Izazov je već prihvaćen ili završen.');
        }
        if (caller.clanId !== battle.defenderClanId) {
          throw new HttpError(403, 'Samo član branilačkog klana može prihvatiti izazov.');
        }

        const boardRefs = [1, 2, 3, 4, 5].map((n) =>
          battleRef.collection('boards').doc(String(n)),
        );
        const memberRefs = defenderLineup.map((slot) =>
          db.collection('clans').doc(battle.defenderClanId).collection('members').doc(slot.uid),
        );

        const [boardSnaps, memberSnaps] = await Promise.all([
          Promise.all(boardRefs.map((r) => tx.get(r))),
          Promise.all(memberRefs.map((r) => tx.get(r))),
        ]);

        const verifiedLineup: BattleLineupSlot[] = defenderLineup.map((slot, idx) => {
          const mSnap = memberSnaps[idx];
          if (!mSnap.exists) {
            throw new HttpError(400, `Igrač ${slot.username} nije član branilačkog klana.`);
          }
          const mData = mSnap.data() as { uid: string; username: string };
          return {
            boardNumber: idx + 1,
            uid: mData.uid,
            username: mData.username,
          };
        });

        const mergedParticipants = Array.from(
          new Set([...battle.participantUids, ...verifiedLineup.map((s) => s.uid)]),
        ).slice(0, 12);

        tx.update(battleRef, {
          defenderLineup: verifiedLineup,
          participantUids: mergedParticipants,
          status: 'active',
          updatedAt: FieldValue.serverTimestamp(),
        });

        for (let i = 0; i < boardSnaps.length; i++) {
          if (!boardSnaps[i].exists) continue;
          const slot = verifiedLineup[i];
          tx.update(boardRefs[i], {
            defenderUserId: slot.uid,
            defenderUsername: slot.username,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        return {
          ...battle,
          defenderLineup: verifiedLineup,
          participantUids: mergedParticipants,
          status: 'active',
        };
      });
    },

    async settleBattleBoard(battleId, boardNumber, sessionId, callerUid, nowMs) {
      const sessionRef = db.collection('game_sessions').doc(sessionId);
      const battleRef = db.collection('clan_battles').doc(battleId);
      const userRef = db.collection('users_public').doc(callerUid);

      return db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map((n) =>
          battleRef.collection('boards').doc(String(n)),
        );

        const [sessionSnap, battleSnap, userSnap, ...boardSnaps] = await Promise.all([
          tx.get(sessionRef),
          tx.get(battleRef),
          tx.get(userRef),
          ...boardRefs.map((r) => tx.get(r)),
        ]);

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
        if (battle.status === 'completed' || battle.status === 'expired') {
          throw new HttpError(400, 'Bitka je već završena ili istekla.');
        }
        if (battle.status !== 'active') {
          throw new HttpError(400, 'Bitka još nije aktivirana.');
        }
        if (new Date(battle.expiresAt).getTime() <= nowMs) {
          throw new HttpError(400, 'Rok bitke je istekao.');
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

        const points = session.finalPoints;
        const timeMs = session.finalTimeMs;

        const nextChallengerPts = side === 'challenger' ? points : targetBoard.challengerPoints;
        const nextChallengerTime = side === 'challenger' ? timeMs : targetBoard.challengerTimeMs;
        const nextDefenderPts = side === 'defender' ? points : targetBoard.defenderPoints;
        const nextDefenderTime = side === 'defender' ? timeMs : targetBoard.defenderTimeMs;

        const bothDone =
          (side === 'challenger' &&
            (targetBoard.status === 'defender_done' || battle.isRivalSimulation)) ||
          (side === 'defender' && targetBoard.status === 'challenger_done');

        let winnerSide: BattleBoardDoc['winnerSide'] = 'pending';
        let nextBoardStatus: BattleBoardDoc['status'] =
          side === 'challenger' ? 'challenger_done' : 'defender_done';

        if (bothDone) {
          nextBoardStatus = 'resolved';
          if (nextChallengerPts > nextDefenderPts) {
            winnerSide = 'challenger';
          } else if (nextDefenderPts > nextChallengerPts) {
            winnerSide = 'defender';
          } else {
            winnerSide = nextChallengerTime <= nextDefenderTime ? 'challenger' : 'defender';
          }
        }

        const updatedBoard: BattleBoardDoc = {
          ...targetBoard,
          challengerPoints: nextChallengerPts,
          challengerTimeMs: nextChallengerTime,
          defenderPoints: nextDefenderPts,
          defenderTimeMs: nextDefenderTime,
          winnerSide,
          status: nextBoardStatus,
        };

        // Recompute overall 5-board aggregate score
        let cScore = 0;
        let dScore = 0;
        for (let i = 0; i < boardSnaps.length; i++) {
          const b = i === targetIdx ? updatedBoard : (boardSnaps[i].data() as BattleBoardDoc);
          if (b.winnerSide === 'challenger') cScore++;
          if (b.winnerSide === 'defender') dScore++;
        }

        let battleStatus: ClanBattleDoc['status'] = battle.status;
        let winnerClanId = battle.winnerClanId;
        let pointsAwarded = battle.pointsAwarded;

        // Perform all writes now (all reads complete!)
        tx.update(boardRefs[targetIdx], {
          challengerPoints: nextChallengerPts,
          challengerTimeMs: nextChallengerTime,
          defenderPoints: nextDefenderPts,
          defenderTimeMs: nextDefenderTime,
          winnerSide,
          status: nextBoardStatus,
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (cScore >= 3 || dScore >= 3) {
          battleStatus = 'completed';
          const challengerWon = cScore >= 3;
          winnerClanId = challengerWon ? battle.challengerClanId : battle.defenderClanId;

          const cClan = cClanSnap.exists ? (cClanSnap.data() as ClanDoc) : null;
          const dClan = dClanSnap.exists ? (dClanSnap.data() as ClanDoc) : null;
          const winnerYear = challengerWon
            ? cClan?.studyYear ?? battle.challengerYear
            : dClan?.studyYear ?? battle.defenderYear;
          const loserYear = challengerWon
            ? dClan?.studyYear ?? battle.defenderYear
            : cClan?.studyYear ?? battle.challengerYear;

          pointsAwarded = calculateBattlePoints(winnerYear, loserYear);

          tx.update(battleRef, {
            challengerScore: cScore,
            defenderScore: dScore,
            winnerClanId,
            pointsAwarded,
            status: 'completed',
            updatedAt: FieldValue.serverTimestamp(),
          });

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
            const nextFacPoints = Math.max(0, (facData.totalPoints ?? 0) + pointsAwarded - actualLoss);
            tx.update(facultyRef, {
              totalPoints: nextFacPoints,
            });
          }
        } else {
          tx.update(battleRef, {
            challengerScore: cScore,
            defenderScore: dScore,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        // Award personal XP & game stats on server
        const wonBoard = nextBoardStatus === 'resolved' ? winnerSide === side : undefined;
        const nextProg = computeNextUserProgress(
          user,
          {
            addXp: 25 + points,
            gameType: targetBoard.gameType,
            score: points,
            won: wonBoard,
          },
          nowMs,
        );

        tx.update(sessionRef, { battleSettled: true });
        tx.update(userRef, {
          ...nextProg,
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (memberSnap.exists) {
          tx.update(memberRef, { level: nextProg.level });
        }

        return {
          battle: {
            ...battle,
            challengerScore: cScore,
            defenderScore: dScore,
            winnerClanId,
            pointsAwarded,
            status: battleStatus,
          },
          board: updatedBoard,
          wonBoard,
          points,
          timeMs,
        };
      });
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

