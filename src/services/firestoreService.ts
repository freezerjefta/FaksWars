import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_GAME_STATS,
  getBelgradeDateString,
  getDeterministicClanId,
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
  sanitizeAvatarConfig,
  sanitizeCrestConfig,
} from '../../shared/noviSadData';
import type {
  AvatarConfig,
  BattleBoardDoc,
  ClanBattleDoc,
  ClanDoc,
  ClanMemberDoc,
  CrestConfig,
  FacultyFirestoreState,
  FriendshipDoc,
  PlayoffMatchEntry,
  PlayoffTournamentDoc,
  StudyYear,
  UserProfilePublic,
} from '../../shared/types';
import { apiFetch } from './apiClient';

export async function ensureStarterWorldSeeded(): Promise<void> {
  // Faculties catalog is seeded server-side (faculties create is admin-only).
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
  if (usernameSnap.exists()) {
    throw new Error('Ovo korisničko ime je već zauzeto.');
  }

  const dept = NOVI_SAD_DEPARTMENTS.find(
    (d) => d.id === input.departmentId && d.facultyId === input.facultyId,
  );
  if (!dept) {
    throw new Error('Izabrani smer ne pripada izabranom fakultetu.');
  }

  const clanId = getDeterministicClanId(dept.id, input.studyYear);
  const today = getBelgradeDateString();
  const semesterLockedUntil = '2027-02-15T23:59:59Z';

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
    streakDays: 0,
    lastActiveDate: today,
    avatarConfig: DEFAULT_AVATAR_CONFIG,
    gameStats: DEFAULT_GAME_STATS,
    achievements: [],
  };

  try {
    const batch = writeBatch(db);
    batch.set(usernameRef, {
      uid: user.uid,
      username: cleanUsername,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users_private', user.uid), {
      uid: user.uid,
      email: user.email || `${user.uid}@student.uns.ac.rs`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users_public', user.uid), {
      ...publicProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `onboarding/${user.uid}`);
  }

  const { clan } = await apiFetch<{ clan: ClanDoc; role: 'captain' | 'member' }>('/api/clan/join', {
    method: 'POST',
    body: JSON.stringify({
      customClanName: input.customClanName,
      customCrestConfig: input.customCrestConfig,
    }),
  });

  return { profile: publicProfile, clan };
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

export async function fetchClanById(clanId: string): Promise<ClanDoc | null> {
  try {
    const snap = await getDoc(doc(db, 'clans', clanId));
    return snap.exists() ? (snap.data() as ClanDoc) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `clans/${clanId}`);
  }
}

export async function joinMyClanOnServer(): Promise<{ clan: ClanDoc; role: 'captain' | 'member' }> {
  return apiFetch<{ clan: ClanDoc; role: 'captain' | 'member' }>('/api/clan/join', {
    method: 'POST',
    body: JSON.stringify({}),
  });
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
  const safeCrest = sanitizeCrestConfig(crestConfig);
  try {
    await updateDoc(doc(db, 'clans', clanId), {
      name: name.trim().slice(0, 48),
      crestConfig: safeCrest,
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
  const safeConfig = sanitizeAvatarConfig(avatarConfig);
  try {
    await updateDoc(doc(db, 'users_public', profile.uid), {
      avatarConfig: safeConfig,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'clans', profile.clanId, 'members', profile.uid), {
      avatarConfig: safeConfig,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users_public/${profile.uid}`);
  }

  return {
    ...profile,
    avatarConfig: safeConfig,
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

export function subscribeMyFriendships(
  uid: string,
  onData: (friendships: FriendshipDoc[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'friendships'),
    where('participants', 'array-contains', uid),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as FriendshipDoc));
    },
    (err) => {
      console.error('subscribeMyFriendships error:', err);
      onError?.(err);
    },
  );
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
// 5v5 Clan Battles & Real-Time Subscriptions
// ---------------------------------------------------------------------------
function readBattleSortMs(b: ClanBattleDoc): number {
  if (typeof b.createdAtMs === 'number' && Number.isFinite(b.createdAtMs)) {
    return b.createdAtMs;
  }
  const ts = b.createdAt as { toMillis?: () => number } | undefined;
  return typeof ts?.toMillis === 'function' ? ts.toMillis() : 0;
}

export async function fetchFacultyBattles(facultyId: string): Promise<ClanBattleDoc[]> {
  try {
    const q = query(
      collection(db, 'clan_battles'),
      where('facultyId', '==', facultyId),
      orderBy('createdAtMs', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as ClanBattleDoc);
    return list.sort((a, b) => readBattleSortMs(b) - readBattleSortMs(a));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'clan_battles');
  }
}

export async function fetchClanRecentBattles(
  clanId: string,
  facultyId: string,
): Promise<ClanBattleDoc[]> {
  const facBattles = await fetchFacultyBattles(facultyId);
  return facBattles
    .filter((b) => b.challengerClanId === clanId || b.defenderClanId === clanId)
    .slice(0, 10);
}

export function subscribeFacultyBattles(
  facultyId: string,
  onData: (battles: ClanBattleDoc[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'clan_battles'),
    where('facultyId', '==', facultyId),
    orderBy('createdAtMs', 'desc'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as ClanBattleDoc)
        .sort((a, b) => readBattleSortMs(b) - readBattleSortMs(a));
      onData(list);
    },
    (err) => {
      console.error('subscribeFacultyBattles error:', err);
      onError?.(err);
    },
  );
}

export function subscribeBattle(
  battleId: string,
  onData: (battle: ClanBattleDoc | null) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'clan_battles', battleId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as ClanBattleDoc) : null);
    },
    (err) => {
      console.error(`subscribeBattle(${battleId}) error:`, err);
      onError?.(err);
    },
  );
}

export function subscribeBattleBoards(
  battleId: string,
  onData: (boards: BattleBoardDoc[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'clan_battles', battleId, 'boards'),
    orderBy('boardNumber', 'asc'),
    limit(5),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as BattleBoardDoc));
    },
    (err) => {
      console.error(`subscribeBattleBoards(${battleId}) error:`, err);
      onError?.(err);
    },
  );
}

export function subscribeClan(
  clanId: string,
  onData: (clan: ClanDoc | null) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'clans', clanId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as ClanDoc) : null);
    },
    (err) => {
      console.error(`subscribeClan(${clanId}) error:`, err);
      onError?.(err);
    },
  );
}

export async function createClanBattleChallenge(
  defenderClanId: string,
): Promise<{ battle: ClanBattleDoc; boards: BattleBoardDoc[] }> {
  return apiFetch<{ battle: ClanBattleDoc; boards: BattleBoardDoc[] }>('/api/battle/create', {
    method: 'POST',
    body: JSON.stringify({ defenderClanId }),
  });
}

export async function claimBattleBoard(
  battleId: string,
  boardNumber: number,
): Promise<{ battle: ClanBattleDoc; boards: BattleBoardDoc[] }> {
  return apiFetch<{ battle: ClanBattleDoc; boards: BattleBoardDoc[] }>(
    '/api/battle/claim-board',
    {
      method: 'POST',
      body: JSON.stringify({ battleId, boardNumber }),
    },
  );
}

export async function unclaimBattleBoard(
  battleId: string,
  boardNumber: number,
): Promise<{ battle: ClanBattleDoc; boards: BattleBoardDoc[] }> {
  return apiFetch<{ battle: ClanBattleDoc; boards: BattleBoardDoc[] }>(
    '/api/battle/unclaim-board',
    {
      method: 'POST',
      body: JSON.stringify({ battleId, boardNumber }),
    },
  );
}

export async function finalizeBattle(
  battleId: string,
): Promise<{ battle: ClanBattleDoc; boards: BattleBoardDoc[]; finalized: boolean }> {
  return apiFetch<{ battle: ClanBattleDoc; boards: BattleBoardDoc[]; finalized: boolean }>(
    '/api/battle/finalize',
    {
      method: 'POST',
      body: JSON.stringify({ battleId }),
    },
  );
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
