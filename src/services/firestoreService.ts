import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  calculateBattlePoints,
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_CREST_CONFIG,
  DEFAULT_GAME_STATS,
  formatClanSubtitle,
  getDeterministicClanId,
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
} from '../../shared/noviSadData';
import type {
  AvatarConfig,
  BattleBoardDoc,
  BattleLineupSlot,
  ClanBattleDoc,
  ClanDoc,
  ClanMemberDoc,
  CrestConfig,
  FacultyFirestoreState,
  FriendshipDoc,
  MiniGameType,
  PlayoffMatchEntry,
  PlayoffTournamentDoc,
  StudyYear,
  UserProfilePublic,
} from '../../shared/types';
import { apiFetch } from './apiClient';

let seedCheckedThisSession = false;

export async function ensureStarterWorldSeeded(): Promise<void> {
  if (seedCheckedThisSession) return;
  seedCheckedThisSession = true;

  try {
    // Seed faculties catalog only (zero pre-made clans)
    const ftnRef = doc(db, 'faculties', 'ftn');
    const ftnSnap = await getDoc(ftnRef);
    if (!ftnSnap.exists()) {
      const batch = writeBatch(db);
      for (const fac of NOVI_SAD_FACULTIES) {
        const facRef = doc(db, 'faculties', fac.id);
        const payload: FacultyFirestoreState = {
          id: fac.id,
          name: fac.name,
          shortName: fac.shortName,
          latitude: fac.latitude,
          longitude: fac.longitude,
          address: fac.address,
          topClanId: '',
          topClanName: '',
          currentCrownUntil: '',
          totalPoints: 0,
        };
        batch.set(facRef, payload, { merge: true });
      }
      await batch.commit();
    }

    // Remove any legacy pre-seeded starter clans if present
    const legacyQuery = query(
      collection(db, 'clans'),
      where('isStarterRival', '==', true),
      limit(30),
    );
    const legacySnap = await getDocs(legacyQuery);
    if (!legacySnap.empty) {
      const cleanupBatch = writeBatch(db);
      legacySnap.docs.forEach((d) => cleanupBatch.delete(d.ref));
      await cleanupBatch.commit();
    }
  } catch (err) {
    console.warn('Faculty catalog seed skipped or deferred:', err);
  }
}

export async function getUserProfile(uid: string): Promise<UserProfilePublic | null> {
  try {
    const snap = await getDoc(doc(db, 'users_public', uid));
    return snap.exists() ? (snap.data() as UserProfilePublic) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users_public/${uid}`);
  }
}

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  const clean = username.trim().toLowerCase();
  if (clean.length < 3 || clean.length > 24) return false;
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    return !snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `usernames/${clean}`);
  }
}

export async function completeStudentOnboarding(
  user: User,
  input: {
    username: string;
    facultyId: string;
    departmentId: string;
    studyYear: StudyYear;
    customClanName?: string;
    customCrestConfig?: CrestConfig;
  },
): Promise<{ profile: UserProfilePublic; clan: ClanDoc }> {
  const cleanUsername = input.username.trim();
  const usernameLower = cleanUsername.toLowerCase();

  // Verify username availability
  const usernameRef = doc(db, 'usernames', usernameLower);
  const usernameSnap = await getDoc(usernameRef);
  if (usernameSnap.exists() && usernameSnap.data().uid !== user.uid) {
    throw new Error('Ovo korisničko ime je već zauzeto.');
  }

  const dept = NOVI_SAD_DEPARTMENTS.find(
    (d) => d.id === input.departmentId && d.facultyId === input.facultyId,
  );
  if (!dept) {
    throw new Error('Izabrani smer ne pripada izabranom fakultetu.');
  }

  await ensureStarterWorldSeeded();

  const clanId = getDeterministicClanId(dept.id, input.studyYear);
  const clanRef = doc(db, 'clans', clanId);
  const clanSnap = await getDoc(clanRef);

  const today = new Date().toISOString().slice(0, 10);
  const semesterLockedUntil = '2027-02-15T23:59:59Z';

  let role: 'captain' | 'member' = 'member';
  let resultClan: ClanDoc;

  const existingData = clanSnap.exists() ? (clanSnap.data() as ClanDoc) : null;
  const isLegacyStarter = existingData?.isStarterRival === true;

  if (!existingData || isLegacyStarter) {
    if (isLegacyStarter) {
      await deleteDoc(clanRef);
    }
    role = 'captain';
    const clanName =
      input.customClanName && input.customClanName.trim().length >= 3
        ? input.customClanName.trim().slice(0, 48)
        : `${dept.shortCode} Legija`;

    const newClanPayload = {
      id: clanId,
      facultyId: input.facultyId,
      departmentId: dept.id,
      departmentName: dept.name,
      studyYear: input.studyYear,
      name: clanName,
      crestConfig: input.customCrestConfig ?? DEFAULT_CREST_CONFIG,
      points: 0,
      wins: 0,
      losses: 0,
      memberCount: 1,
      captainId: user.uid,
      isStarterRival: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(clanRef, newClanPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `clans/${clanId}`);
    }
    resultClan = newClanPayload as unknown as ClanDoc;
  } else {
    role = existingData.captainId === user.uid ? 'captain' : 'member';
    try {
      await updateDoc(clanRef, {
        memberCount: existingData.memberCount + 1,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clans/${clanId}`);
    }
    resultClan = {
      ...existingData,
      memberCount: existingData.memberCount + 1,
    };
  }

  const publicProfile: UserProfilePublic = {
    uid: user.uid,
    username: cleanUsername,
    usernameLower,
    facultyId: input.facultyId,
    departmentId: dept.id,
    studyYear: input.studyYear,
    clanId,
    semesterLockedUntil,
    level: 1,
    xp: 0,
    streakDays: 1,
    lastActiveDate: today,
    avatarConfig: DEFAULT_AVATAR_CONFIG,
    gameStats: DEFAULT_GAME_STATS,
    achievements: ['Brucoš Arene'],
  };

  try {
    await setDoc(usernameRef, {
      uid: user.uid,
      username: cleanUsername,
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users_private', user.uid), {
      uid: user.uid,
      email: user.email || `${user.uid}@student.uns.ac.rs`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users_public', user.uid), {
      ...publicProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'clans', clanId, 'members', user.uid), {
      uid: user.uid,
      username: cleanUsername,
      role,
      level: 1,
      avatarConfig: DEFAULT_AVATAR_CONFIG,
      joinedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `onboarding/${user.uid}`);
  }

  return { profile: publicProfile, clan: resultClan };
}

export async function fetchAllClans(): Promise<ClanDoc[]> {
  try {
    const q = query(collection(db, 'clans'), orderBy('points', 'desc'), limit(120));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ClanDoc)
      .filter((c) => !c.isStarterRival);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'clans');
  }
}

export async function fetchAllFaculties(): Promise<FacultyFirestoreState[]> {
  try {
    const q = query(collection(db, 'faculties'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FacultyFirestoreState);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'faculties');
  }
}

export async function fetchClanMembers(clanId: string): Promise<ClanMemberDoc[]> {
  try {
    const q = query(collection(db, 'clans', clanId, 'members'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ClanMemberDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `clans/${clanId}/members`);
  }
}

export async function updateClanIdentity(
  clanId: string,
  name: string,
  crestConfig: CrestConfig,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'clans', clanId), {
      name: name.trim().slice(0, 48),
      crestConfig,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clans/${clanId}`);
  }
}

export async function updateUserAvatarAndProgress(
  profile: UserProfilePublic,
  patch: {
    avatarConfig?: AvatarConfig;
    addXp?: number;
    gameType?: MiniGameType;
    score?: number;
    won?: boolean;
    achievement?: string;
  },
): Promise<UserProfilePublic> {
  const today = new Date().toISOString().slice(0, 10);
  const newXp = profile.xp + (patch.addXp ?? 0);
  const newLevel = Math.max(1, Math.floor(newXp / 150) + 1);

  let streakDays = profile.streakDays;
  if (profile.lastActiveDate !== today) {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    streakDays = profile.lastActiveDate === yesterday ? profile.streakDays + 1 : 1;
  }

  const nextStats = { ...profile.gameStats };
  if (patch.gameType) {
    const prev = nextStats[patch.gameType];
    nextStats[patch.gameType] = {
      played: prev.played + 1,
      wins: prev.wins + (patch.won ? 1 : 0),
      losses: prev.losses + (patch.won === false ? 1 : 0),
      bestScore: Math.max(prev.bestScore, patch.score ?? 0),
    };
  }

  const nextAchievements = [...profile.achievements];
  if (patch.achievement && !nextAchievements.includes(patch.achievement) && nextAchievements.length < 40) {
    nextAchievements.push(patch.achievement);
  }
  if (newLevel >= 3 && !nextAchievements.includes('Veteran Kampusa') && nextAchievements.length < 40) {
    nextAchievements.push('Veteran Kampusa');
  }

  const nextAvatar = patch.avatarConfig ?? profile.avatarConfig;

  try {
    await updateDoc(doc(db, 'users_public', profile.uid), {
      level: newLevel,
      xp: newXp,
      streakDays,
      lastActiveDate: today,
      avatarConfig: nextAvatar,
      gameStats: nextStats,
      achievements: nextAchievements,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'clans', profile.clanId, 'members', profile.uid), {
      level: newLevel,
      avatarConfig: nextAvatar,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users_public/${profile.uid}`);
  }

  return {
    ...profile,
    level: newLevel,
    xp: newXp,
    streakDays,
    lastActiveDate: today,
    avatarConfig: nextAvatar,
    gameStats: nextStats,
    achievements: nextAchievements,
  };
}

// ---------------------------------------------------------------------------
// Friendships
// ---------------------------------------------------------------------------
export async function searchStudentsByUsername(prefix: string): Promise<UserProfilePublic[]> {
  const clean = prefix.trim().toLowerCase();
  if (!clean) return [];
  try {
    const q = query(
      collection(db, 'users_public'),
      where('usernameLower', '>=', clean),
      where('usernameLower', '<=', `${clean}\uf8ff`),
      limit(15),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfilePublic);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users_public');
  }
}

export async function fetchMyFriendships(uid: string): Promise<FriendshipDoc[]> {
  try {
    const q = query(
      collection(db, 'friendships'),
      where('participants', 'array-contains', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FriendshipDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'friendships');
  }
}

export async function sendFriendRequest(myUid: string, targetUid: string): Promise<void> {
  if (myUid === targetUid) throw new Error('Ne možeš dodati sebe.');
  const pair = [myUid, targetUid].sort();
  const friendshipId = `${pair[0]}_${pair[1]}`;
  try {
    await setDoc(doc(db, 'friendships', friendshipId), {
      id: friendshipId,
      requesterId: myUid,
      addresseeId: targetUid,
      participants: pair,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `friendships/${friendshipId}`);
  }
}

export async function acceptFriendRequest(friendshipId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'friendships', friendshipId), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `friendships/${friendshipId}`);
  }
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendships', friendshipId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `friendships/${friendshipId}`);
  }
}

// ---------------------------------------------------------------------------
// 5v5 Clan Battles
// ---------------------------------------------------------------------------
export async function fetchFacultyBattles(facultyId: string): Promise<ClanBattleDoc[]> {
  try {
    const q = query(
      collection(db, 'clan_battles'),
      where('facultyId', '==', facultyId),
      limit(50),
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as ClanBattleDoc);
    return list.sort((a, b) => {
      const am = typeof (a.createdAt as { toMillis?: () => number })?.toMillis === 'function'
        ? (a.createdAt as { toMillis: () => number }).toMillis()
        : 0;
      const bm = typeof (b.createdAt as { toMillis?: () => number })?.toMillis === 'function'
        ? (b.createdAt as { toMillis: () => number }).toMillis()
        : 0;
      return bm - am;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'clan_battles');
  }
}

export async function fetchBattleBoards(battleId: string): Promise<BattleBoardDoc[]> {
  try {
    const q = query(
      collection(db, 'clan_battles', battleId, 'boards'),
      orderBy('boardNumber', 'asc'),
      limit(5),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as BattleBoardDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `clan_battles/${battleId}/boards`);
  }
}

export async function createClanBattleChallenge(params: {
  myProfile: UserProfilePublic;
  myClan: ClanDoc;
  defenderClan: ClanDoc;
  challengerLineup: BattleLineupSlot[];
}): Promise<ClanBattleDoc> {
  const { myProfile, myClan, defenderClan, challengerLineup } = params;

  if (myClan.facultyId !== defenderClan.facultyId) {
    throw new Error('Klan bitke se mogu igrati isključivo unutar istog fakulteta!');
  }
  if (myClan.id === defenderClan.id) {
    throw new Error('Ne možeš izazvati sopstveni klan.');
  }

  // 48h cooldown check between the same two clans
  const existing = await fetchFacultyBattles(myClan.facultyId);
  const cutoff = Date.now() - 48 * 3600 * 1000;
  const recentSamePair = existing.find((b) => {
    const samePair =
      (b.challengerClanId === myClan.id && b.defenderClanId === defenderClan.id) ||
      (b.challengerClanId === defenderClan.id && b.defenderClanId === myClan.id);
    if (!samePair) return false;
    const createdMs =
      typeof (b.createdAt as { toMillis?: () => number })?.toMillis === 'function'
        ? (b.createdAt as { toMillis: () => number }).toMillis()
        : 0;
    return createdMs > cutoff && !b.isRivalSimulation;
  });

  if (recentSamePair) {
    throw new Error('Ovaj klan je već izazvan u poslednjih 48 sati.');
  }

  const battleId = `b_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const { boards } = await apiFetch<{
    boards: Array<{ boardNumber: number; gameType: MiniGameType; gameSeed: Record<string, unknown> }>;
  }>('/api/battle/generate-boards', {
    method: 'POST',
    body: JSON.stringify({ battleId }),
  });

  const isRivalSim = defenderClan.isStarterRival;
  const defenderLineup: BattleLineupSlot[] = isRivalSim
    ? Array.from({ length: 5 }, (_, idx) => ({
        boardNumber: idx + 1,
        uid: `bot_${defenderClan.id}_${idx + 1}`,
        username: `${defenderClan.name.split(' ')[0]}_${idx + 1}`,
      }))
    : [];

  const participantSet = new Set<string>([
    myProfile.uid,
    myClan.captainId,
    defenderClan.captainId,
    ...challengerLineup.map((s) => s.uid),
  ]);

  const battleDoc: ClanBattleDoc = {
    id: battleId,
    facultyId: myClan.facultyId,
    challengerClanId: myClan.id,
    defenderClanId: defenderClan.id,
    challengerClanName: myClan.name,
    defenderClanName: defenderClan.name,
    challengerSubtitle: formatClanSubtitle(myClan.departmentName, myClan.studyYear),
    defenderSubtitle: formatClanSubtitle(defenderClan.departmentName, defenderClan.studyYear),
    challengerYear: myClan.studyYear,
    defenderYear: defenderClan.studyYear,
    challengerCaptainId: myClan.captainId,
    defenderCaptainId: defenderClan.captainId,
    participantUids: Array.from(participantSet).slice(0, 12),
    challengerLineup,
    defenderLineup,
    status: isRivalSim ? 'active' : 'pending_accept',
    challengerScore: 0,
    defenderScore: 0,
    winnerClanId: '',
    pointsAwarded: 0,
    isPlayoff: false,
    isRivalSimulation: isRivalSim,
    expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
  };

  try {
    await setDoc(doc(db, 'clan_battles', battleId), {
      ...battleDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const b of boards) {
      const cSlot = challengerLineup[b.boardNumber - 1];
      const dSlot = defenderLineup[b.boardNumber - 1];
      let dPts = 0;
      let dTime = 0;
      let status: BattleBoardDoc['status'] = 'pending';

      if (isRivalSim) {
        const sim = await apiFetch<{ points: number; timeMs: number }>(
          '/api/battle/simulate-rival-board',
          {
            method: 'POST',
            body: JSON.stringify({
              battleId,
              boardNumber: b.boardNumber,
              gameType: b.gameType,
              rivalYear: defenderClan.studyYear,
            }),
          },
        );
        dPts = sim.points;
        dTime = sim.timeMs;
        status = 'defender_done';
      }

      await setDoc(doc(db, 'clan_battles', battleId, 'boards', String(b.boardNumber)), {
        boardNumber: b.boardNumber,
        gameType: b.gameType,
        gameSeed: b.gameSeed,
        challengerUserId: cSlot.uid,
        challengerUsername: cSlot.username,
        defenderUserId: dSlot?.uid ?? `tbd_${b.boardNumber}`,
        defenderUsername: dSlot?.username ?? 'Čeka se postava',
        challengerPoints: 0,
        challengerTimeMs: 0,
        defenderPoints: dPts,
        defenderTimeMs: dTime,
        winnerSide: 'pending',
        status,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clan_battles/${battleId}`);
  }

  return battleDoc;
}

export async function acceptClanBattleChallenge(
  battle: ClanBattleDoc,
  defenderLineup: BattleLineupSlot[],
): Promise<void> {
  const mergedParticipants = Array.from(
    new Set([...battle.participantUids, ...defenderLineup.map((s) => s.uid)]),
  ).slice(0, 12);

  try {
    await updateDoc(doc(db, 'clan_battles', battle.id), {
      defenderLineup,
      participantUids: mergedParticipants,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clan_battles/${battle.id}`);
  }
}

export async function submitBattleBoardScore(params: {
  battle: ClanBattleDoc;
  board: BattleBoardDoc;
  side: 'challenger' | 'defender';
  points: number;
  timeMs: number;
}): Promise<{ battle: ClanBattleDoc; board: BattleBoardDoc }> {
  const { battle, board, side, points, timeMs } = params;
  const boardRef = doc(db, 'clan_battles', battle.id, 'boards', String(board.boardNumber));

  const nextChallengerPts = side === 'challenger' ? points : board.challengerPoints;
  const nextChallengerTime = side === 'challenger' ? timeMs : board.challengerTimeMs;
  const nextDefenderPts = side === 'defender' ? points : board.defenderPoints;
  const nextDefenderTime = side === 'defender' ? timeMs : board.defenderTimeMs;

  const bothDone =
    (side === 'challenger' && (board.status === 'defender_done' || battle.isRivalSimulation)) ||
    (side === 'defender' && board.status === 'challenger_done');

  let winnerSide: BattleBoardDoc['winnerSide'] = 'pending';
  let nextStatus: BattleBoardDoc['status'] =
    side === 'challenger' ? 'challenger_done' : 'defender_done';

  if (bothDone) {
    nextStatus = 'resolved';
    if (nextChallengerPts > nextDefenderPts) {
      winnerSide = 'challenger';
    } else if (nextDefenderPts > nextChallengerPts) {
      winnerSide = 'defender';
    } else {
      // Exact tiebreaker in ms (faster confirmation wins!)
      winnerSide = nextChallengerTime <= nextDefenderTime ? 'challenger' : 'defender';
    }
  }

  try {
    await updateDoc(boardRef, {
      challengerPoints: nextChallengerPts,
      challengerTimeMs: nextChallengerTime,
      defenderPoints: nextDefenderPts,
      defenderTimeMs: nextDefenderTime,
      winnerSide,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `clan_battles/${battle.id}/boards/${board.boardNumber}`,
    );
  }

  // Recalculate battle aggregate
  const allBoards = await fetchBattleBoards(battle.id);
  let cScore = 0;
  let dScore = 0;
  for (const b of allBoards) {
    if (b.winnerSide === 'challenger') cScore++;
    if (b.winnerSide === 'defender') dScore++;
  }

  let battleStatus: ClanBattleDoc['status'] = battle.status;
  let winnerClanId = battle.winnerClanId;
  let pointsAwarded = battle.pointsAwarded;

  if (cScore >= 3 || dScore >= 3) {
    battleStatus = 'completed';
    const challengerWon = cScore >= 3;
    winnerClanId = challengerWon ? battle.challengerClanId : battle.defenderClanId;
    const loserClanId = challengerWon ? battle.defenderClanId : battle.challengerClanId;
    const winnerYear = challengerWon ? battle.challengerYear : battle.defenderYear;
    const loserYear = challengerWon ? battle.defenderYear : battle.challengerYear;
    pointsAwarded = calculateBattlePoints(winnerYear, loserYear);

    try {
      await updateDoc(doc(db, 'clan_battles', battle.id), {
        challengerScore: cScore,
        defenderScore: dScore,
        winnerClanId,
        pointsAwarded,
        status: 'completed',
        updatedAt: serverTimestamp(),
      });

      const winSnap = await getDoc(doc(db, 'clans', winnerClanId));
      const loseSnap = await getDoc(doc(db, 'clans', loserClanId));
      if (winSnap.exists()) {
        const w = winSnap.data() as ClanDoc;
        await updateDoc(doc(db, 'clans', winnerClanId), {
          points: w.points + pointsAwarded,
          wins: w.wins + 1,
          updatedAt: serverTimestamp(),
        });
      }
      if (loseSnap.exists()) {
        const l = loseSnap.data() as ClanDoc;
        await updateDoc(doc(db, 'clans', loserClanId), {
          points: Math.max(0, l.points - 15),
          losses: l.losses + 1,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clan_battles/${battle.id}`);
    }
  } else {
    try {
      await updateDoc(doc(db, 'clan_battles', battle.id), {
        challengerScore: cScore,
        defenderScore: dScore,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clan_battles/${battle.id}`);
    }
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
    board: {
      ...board,
      challengerPoints: nextChallengerPts,
      challengerTimeMs: nextChallengerTime,
      defenderPoints: nextDefenderPts,
      defenderTimeMs: nextDefenderTime,
      winnerSide,
      status: nextStatus,
    },
  };
}

// ---------------------------------------------------------------------------
// Saturday Faks Ratovi Playoff
// ---------------------------------------------------------------------------
export async function fetchOrBuildPlayoffTournament(
  clans: ClanDoc[],
): Promise<PlayoffTournamentDoc> {
  const tournamentId = 'faks_rat_current';
  const ref = doc(db, 'playoff_tournaments', tournamentId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as PlayoffTournamentDoc;
    }
  } catch {
    // Fall through to build local representation if unauthenticated
  }

  // Pick #1 clan per faculty (top 8 faculties)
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

  // Add SF and Final placeholders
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

  if (auth.currentUser) {
    try {
      await setDoc(ref, {
        ...initial,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Ignore if visitor lacks verified token
    }
  }
  return initial;
}

export async function advancePlayoffRound(
  tournament: PlayoffTournamentDoc,
  clans: ClanDoc[],
): Promise<PlayoffTournamentDoc> {
  const nextMatches = tournament.matches.map((m) => ({ ...m }));
  let nextStatus = tournament.status;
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
    const winners = qfs.map((m) => (m.status === 'completed' ? { id: m.winnerClanId, name: m.winnerClanId === m.clanAId ? m.clanAName : m.clanBName, fac: m.winnerClanId === m.clanAId ? m.clanAFaculty : m.clanBFaculty } : pickWinner(m)));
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
    const winners = sfs.map((m) => (m.status === 'completed' ? { id: m.winnerClanId, name: m.winnerClanId === m.clanAId ? m.clanAName : m.clanBName, fac: m.winnerClanId === m.clanAId ? m.clanAFaculty : m.clanBFaculty } : pickWinner(m)));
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

    // Grant Golden Crown on Novi Sad Map to champion faculty!
    const facMatch = NOVI_SAD_FACULTIES.find(
      (f) => f.id === championFacultyId || f.shortName.toLowerCase() === champ.fac.toLowerCase(),
    );
    if (facMatch) {
      championFacultyId = facMatch.id;
      try {
        await updateDoc(doc(db, 'faculties', facMatch.id), {
          topClanId: champ.id,
          topClanName: champ.name,
          currentCrownUntil: new Date(Date.now() + 7 * 86400000).toISOString(),
        });
      } catch {
        // Ignore if not signed in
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

  try {
    await updateDoc(doc(db, 'playoff_tournaments', tournament.id), {
      status: nextStatus,
      championClanId,
      championClanName,
      championFacultyId,
      matches: nextMatches,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `playoff_tournaments/${tournament.id}`);
  }

  return updated;
}
