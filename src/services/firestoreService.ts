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

  if (!existingData) {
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

export async function updateUserAvatar(
  profile: UserProfilePublic,
  avatarConfig: AvatarConfig,
): Promise<UserProfilePublic> {
  try {
    await updateDoc(doc(db, 'users_public', profile.uid), {
      avatarConfig,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'clans', profile.clanId, 'members', profile.uid), {
      avatarConfig,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users_public/${profile.uid}`);
  }

  return {
    ...profile,
    avatarConfig,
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
        defenderPoints: 0,
        defenderTimeMs: 0,
        winnerSide: 'pending',
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    }

    if (isRivalSim) {
      await apiFetch<{ updatedBoards: number[] }>('/api/battle/simulate-rival-board', {
        method: 'POST',
        body: JSON.stringify({ battleId }),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clan_battles/${battleId}`);
  }

  return battleDoc;
}

export async function acceptClanBattleChallenge(
  battleId: string,
  defenderLineup: BattleLineupSlot[],
): Promise<void> {
  await apiFetch<{ ok: boolean }>('/api/battle/accept', {
    method: 'POST',
    body: JSON.stringify({ battleId, defenderLineup }),
  });
}

export async function submitBattleBoardScore(params: {
  battleId: string;
  boardNumber: number;
  sessionId: string;
}): Promise<{
  battle: ClanBattleDoc;
  board: BattleBoardDoc;
  wonBoard?: boolean;
  points: number;
  timeMs: number;
}> {
  return apiFetch<{
    battle: ClanBattleDoc;
    board: BattleBoardDoc;
    wonBoard?: boolean;
    points: number;
    timeMs: number;
  }>('/api/battle/submit-board', {
    method: 'POST',
    body: JSON.stringify(params),
  });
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
      const res = await apiFetch<{ tournament: PlayoffTournamentDoc }>('/api/playoff/ensure', {
        method: 'POST',
      });
      return res.tournament;
    } catch {
      // Fall through to read-only local representation if server ensure fails
    }
  }
  return initial;
}

export async function advancePlayoffRound(): Promise<PlayoffTournamentDoc> {
  const res = await apiFetch<{ tournament: PlayoffTournamentDoc }>('/api/playoff/advance', {
    method: 'POST',
  });
  return res.tournament;
}
