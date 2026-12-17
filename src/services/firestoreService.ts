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
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_GAME_STATS,
  getBelgradeDateString,
  getDeterministicClanId,
  getWeeklyPlayoffSchedule,
  NOVI_SAD_DEPARTMENTS,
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
  DuelRecordDoc,
  FacultyFirestoreState,
  FriendlyDuelDoc,
  FriendshipDoc,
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

  const existingOwnSnap = await getDoc(doc(db, 'users_public', user.uid)).catch(() => null);
  let publicProfile: UserProfilePublic;

  if (existingOwnSnap?.exists()) {
    publicProfile = existingOwnSnap.data() as UserProfilePublic;
  } else {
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

    publicProfile = {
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

export async function hasMyClanMemberRecord(clanId: string, uid: string): Promise<boolean> {
  const snap = await getDoc(doc(db, 'clans', clanId, 'members', uid));
  return snap.exists();
}

export async function syncClanMembersOnServer(
  clanId: string,
): Promise<{ clan: ClanDoc; members: ClanMemberDoc[] }> {
  return apiFetch<{ clan: ClanDoc; members: ClanMemberDoc[] }>('/api/clan/sync-members', {
    method: 'POST',
    body: JSON.stringify({ clanId }),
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
// Weekly Faks Ratovi Playoff
// ---------------------------------------------------------------------------
export async function fetchCurrentPlayoffTournament(): Promise<PlayoffTournamentDoc> {
  try {
    const res = await apiFetch<{ tournament: PlayoffTournamentDoc }>('/api/playoff/current', {
      method: 'GET',
    });
    return res.tournament;
  } catch (error) {
    const schedule = getWeeklyPlayoffSchedule();
    try {
      const snap = await getDoc(doc(db, 'playoff_tournaments', schedule.weekId));
      if (snap.exists()) {
        return snap.data() as PlayoffTournamentDoc;
      }
    } catch {
      // Ignore fallback read failure and rethrow original API error
    }
    throw error;
  }
}

export async function syncCurrentPlayoffTournament(): Promise<PlayoffTournamentDoc> {
  const res = await apiFetch<{ tournament: PlayoffTournamentDoc }>('/api/playoff/current', {
    method: 'POST',
  });
  return res.tournament;
}

export function subscribePlayoffTournament(
  tournamentId: string,
  onData: (tournament: PlayoffTournamentDoc | null) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'playoff_tournaments', tournamentId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as PlayoffTournamentDoc) : null);
    },
    (err) => {
      console.error(`subscribePlayoffTournament(${tournamentId}) error:`, err);
      onError?.(err);
    },
  );
}

// ---------------------------------------------------------------------------
// Friendly 1v1 Duels (Zero points / XP / stats side effects)
// ---------------------------------------------------------------------------
export function subscribeMyFriendlyDuels(
  uid: string,
  onData: (duels: FriendlyDuelDoc[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'friendly_duels'),
    where('participantUids', 'array-contains', uid),
    orderBy('createdAtMs', 'desc'),
    limit(30),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as FriendlyDuelDoc)
        .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      onData(list);
    },
    (err) => {
      console.error('subscribeMyFriendlyDuels error:', err);
      onError?.(err);
    },
  );
}

export function subscribeFriendlyDuel(
  duelId: string,
  onData: (duel: FriendlyDuelDoc | null) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'friendly_duels', duelId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as FriendlyDuelDoc) : null);
    },
    (err) => {
      console.error(`subscribeFriendlyDuel(${duelId}) error:`, err);
      onError?.(err);
    },
  );
}

export function subscribeFriendlyDuelBoards(
  duelId: string,
  onData: (boards: BattleBoardDoc[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'friendly_duels', duelId, 'boards'),
    orderBy('boardNumber', 'asc'),
    limit(5),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as BattleBoardDoc));
    },
    (err) => {
      console.error(`subscribeFriendlyDuelBoards(${duelId}) error:`, err);
      onError?.(err);
    },
  );
}

export function subscribeMyDuelRecords(
  uid: string,
  onData: (records: DuelRecordDoc[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'duel_records'),
    where('participantUids', 'array-contains', uid),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as DuelRecordDoc));
    },
    (err) => {
      console.error('subscribeMyDuelRecords error:', err);
      onError?.(err);
    },
  );
}

export async function createFriendlyDuel(
  targetUid: string,
): Promise<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }> {
  return apiFetch<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }>('/api/duel/create', {
    method: 'POST',
    body: JSON.stringify({ targetUid }),
  });
}

export async function acceptFriendlyDuel(
  duelId: string,
): Promise<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }> {
  return apiFetch<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }>('/api/duel/accept', {
    method: 'POST',
    body: JSON.stringify({ duelId }),
  });
}

export async function declineFriendlyDuel(
  duelId: string,
): Promise<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }> {
  return apiFetch<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }>('/api/duel/decline', {
    method: 'POST',
    body: JSON.stringify({ duelId }),
  });
}

export async function cancelFriendlyDuel(
  duelId: string,
): Promise<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }> {
  return apiFetch<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[] }>('/api/duel/cancel', {
    method: 'POST',
    body: JSON.stringify({ duelId }),
  });
}

export async function finalizeFriendlyDuel(
  duelId: string,
): Promise<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[]; finalized: boolean }> {
  return apiFetch<{ duel: FriendlyDuelDoc; boards: BattleBoardDoc[]; finalized: boolean }>(
    '/api/duel/finalize',
    {
      method: 'POST',
      body: JSON.stringify({ duelId }),
    },
  );
}

export async function submitFriendlyDuelBoardScore(params: {
  duelId: string;
  boardNumber: number;
  sessionId: string;
}): Promise<{
  duel: FriendlyDuelDoc;
  board: BattleBoardDoc;
  wonBoard?: boolean;
  points: number;
  timeMs: number;
}> {
  return apiFetch<{
    duel: FriendlyDuelDoc;
    board: BattleBoardDoc;
    wonBoard?: boolean;
    points: number;
    timeMs: number;
  }>('/api/duel/submit-board', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}
