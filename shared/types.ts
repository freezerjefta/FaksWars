export type StudyYear = 1 | 2 | 3 | 4 | 5;

export type MiniGameType = 'slagalica' | 'moj_broj' | 'spojnice' | 'skocko' | 'asocijacije';

export type ShieldShape = 'classic' | 'hexagon' | 'round' | 'cyber';
export type CrestPattern = 'solid' | 'vertical' | 'diagonal' | 'checker' | 'chevron' | 'cross' | 'lightning' | 'rings' | 'halves';
export type CrestFinish = 'matte' | 'metallic' | 'carbon' | 'marble' | 'gradient' | 'brushed';
export type CrestEmblem = 'code' | 'atom' | 'book' | 'crown' | 'wolf' | 'owl' | 'compass' | 'bolt' | 'swords' | 'shield_star' | 'flask' | 'flame';

export interface CrestConfig {
  shield: ShieldShape;
  primaryColor: string;
  secondaryColor: string;
  borderColor: string;
  pattern: CrestPattern;
  finish: CrestFinish;
  emblem: CrestEmblem;
}

export interface AvatarConfig {
  avatarId: string;
  customDataUrl?: string;
  frameId: 'iron' | 'amber_steel' | 'emerald_circuit' | 'royal_gold' | 'champion_crown';
  bgId: 'obsidian' | 'danube_night' | 'crimson_forge' | 'campus_emerald';
  badges: string[];
}

export interface GameStatEntry {
  wins: number;
  losses: number;
  bestScore: number;
  played: number;
}

export type GameStatsMap = Record<MiniGameType, GameStatEntry>;

export interface UserProfilePublic {
  uid: string;
  username: string;
  usernameLower: string;
  facultyId: string;
  departmentId: string;
  studyYear: StudyYear;
  clanId: string;
  semesterLockedUntil: string;
  level: number;
  xp: number;
  streakDays: number;
  lastActiveDate: string;
  avatarConfig: AvatarConfig;
  gameStats: GameStatsMap;
  achievements: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FacultyInfo {
  id: string;
  name: string;
  shortName: string;
  latitude: number;
  longitude: number;
  address: string;
  campusZone: 'kampus' | 'centar' | 'bolnica';
  mapX: number; // Normalized 0-1000 SVG coordinate for Novi Sad tactical map
  mapY: number; // Normalized 0-620 SVG coordinate for Novi Sad tactical map
  accentColor: string;
}

export interface DepartmentInfo {
  id: string;
  facultyId: string;
  name: string;
  shortCode: string;
}

export interface FacultyFirestoreState {
  id: string;
  name: string;
  shortName: string;
  latitude: number;
  longitude: number;
  address: string;
  topClanId?: string;
  topClanName?: string;
  currentCrownUntil?: string;
  totalPoints: number;
}

export interface ClanDoc {
  id: string;
  facultyId: string;
  departmentId: string;
  departmentName: string;
  studyYear: StudyYear;
  name: string;
  crestConfig: CrestConfig;
  points: number;
  wins: number;
  losses: number;
  memberCount: number;
  captainId: string;
  isStarterRival: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClanMemberDoc {
  uid: string;
  username: string;
  role: 'captain' | 'member';
  level: number;
  avatarConfig: AvatarConfig;
  joinedAt?: unknown;
}

export interface FriendshipDoc {
  id: string;
  requesterId: string;
  addresseeId: string;
  participants: string[];
  status: 'pending' | 'accepted';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BattleLineupSlot {
  boardNumber: number;
  uid: string;
  username: string;
}

export type BattleStatus = 'lineup' | 'active' | 'completed' | 'expired' | 'cancelled';

export interface ClanBattleDoc {
  id: string;
  facultyId: string;
  challengerClanId: string;
  defenderClanId: string;
  challengerClanName: string;
  defenderClanName: string;
  challengerSubtitle: string;
  defenderSubtitle: string;
  challengerYear: StudyYear;
  defenderYear: StudyYear;
  challengerCaptainId: string;
  defenderCaptainId: string;
  participantUids: string[];
  challengerLineup: BattleLineupSlot[];
  defenderLineup: BattleLineupSlot[];
  status: BattleStatus;
  challengerScore: number;
  defenderScore: number;
  challengerTotalPoints?: number;
  defenderTotalPoints?: number;
  challengerTotalTimeMs?: number;
  defenderTotalTimeMs?: number;
  winnerClanId: string;
  pointsAwarded: number;
  isPlayoff: boolean;
  playoffId?: string;
  round?: 'quarterfinal' | 'semifinal' | 'final';
  matchIndex?: number;
  playoffChallengerSeed?: number;
  playoffDefenderSeed?: number;
  forfeit?: boolean;
  forfeitReason?: string;
  tiebreakReason?: string;
  isRivalSimulation: boolean;
  lineupExpiresAt: string;
  startedAt?: string;
  endsAt?: string;
  finalizedAt?: string;
  expiresAt: string;
  createdAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BattleBoardDoc {
  boardNumber: number;
  gameType: MiniGameType;
  gameSeed: Record<string, unknown>;
  challengerUserId: string;
  challengerUsername: string;
  defenderUserId: string;
  defenderUsername: string;
  challengerPoints: number;
  challengerTimeMs: number;
  defenderPoints: number;
  defenderTimeMs: number;
  winnerSide: 'pending' | 'challenger' | 'defender' | 'draw';
  status: 'pending' | 'challenger_done' | 'defender_done' | 'resolved';
  updatedAt?: unknown;
}

export type FriendlyDuelStatus =
  | 'pending'
  | 'active'
  | 'completed'
  | 'expired'
  | 'declined'
  | 'cancelled';

export interface FriendlyDuelDoc {
  id: string;
  pairId: string;
  participantUids: [string, string];
  challengerUid: string;
  challengerUsername: string;
  challengerAvatarConfig: AvatarConfig;
  defenderUid: string;
  defenderUsername: string;
  defenderAvatarConfig: AvatarConfig;
  status: FriendlyDuelStatus;
  challengerScore: number;
  defenderScore: number;
  challengerTotalPoints?: number;
  defenderTotalPoints?: number;
  challengerTotalTimeMs?: number;
  defenderTotalTimeMs?: number;
  winnerSide: 'pending' | 'challenger' | 'defender' | 'draw';
  winnerUid: string;
  inviteExpiresAt: string;
  inviteExpiresAtMs: number;
  startedAt?: string;
  endsAt?: string;
  endsAtMs?: number;
  finalizedAt?: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DuelRecordDoc {
  id: string;
  uidA: string;
  uidB: string;
  participantUids: [string, string];
  winsA: number;
  winsB: number;
  draws: number;
  totalDuels: number;
  updatedAt?: unknown;
}

export interface PlayoffParticipantSeed {
  seed: number;
  clanId: string;
  clanName: string;
  facultyId: string;
  facultyShortName: string;
  points: number;
  memberCount: number;
  crestConfig: CrestConfig;
}

export interface PlayoffMatchEntry {
  matchId: string;
  round: 'quarterfinal' | 'semifinal' | 'final';
  matchIndex?: number;
  windowLabel: string;
  slotLabel: string;
  clanAId: string;
  clanAName: string;
  clanAFaculty: string;
  clanACrest?: CrestConfig;
  clanASeed?: number;
  clanBId: string;
  clanBName: string;
  clanBFaculty: string;
  clanBCrest?: CrestConfig;
  clanBSeed?: number;
  scoreA: number;
  scoreB: number;
  winnerClanId: string;
  status: 'scheduled' | 'lineup' | 'live' | 'completed';
  battleId?: string;
  scheduledStartAt?: string;
  endsAt?: string;
  forfeit?: boolean;
  forfeitReason?: string;
  bye?: boolean;
  tiebreakHigherSeed?: boolean;
}

export interface PlayoffTournamentDoc {
  id: string;
  weekId?: string;
  weekLabel: string;
  status: 'upcoming' | 'not_held' | 'quarterfinals' | 'semifinals' | 'finals' | 'completed';
  lockAt?: string;
  qfAt?: string;
  sfAt?: string;
  finalAt?: string;
  nextWeekId?: string;
  nextLockAt?: string;
  notHeldReason?: string;
  prizesAwarded?: boolean;
  championClanId: string;
  championClanName: string;
  championFacultyId: string;
  championCrest?: CrestConfig;
  runnerUpClanId?: string;
  runnerUpClanName?: string;
  participants?: PlayoffParticipantSeed[];
  matches: PlayoffMatchEntry[];
  updatedAt?: unknown;
}

export interface SpojnicePair {
  left: string;
  right: string;
}

export interface SpojniceSetData {
  id: string;
  title: string;
  category: string;
  pairs: SpojnicePair[];
  active?: boolean;
  createdAt?: unknown;
  createdBy?: string;
}

export interface AsocijacijaColumnData {
  clues: [string, string, string, string];
  answers: string[];
}

export interface AsocijacijaSetData {
  id: string;
  title: string;
  columns: {
    A: AsocijacijaColumnData;
    B: AsocijacijaColumnData;
    V: AsocijacijaColumnData;
    G: AsocijacijaColumnData;
  };
  finalAnswers: string[];
  active?: boolean;
  createdAt?: unknown;
  createdBy?: string;
}

