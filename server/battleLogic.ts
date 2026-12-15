import { calculateBattlePoints } from '../shared/noviSadData.ts';
import type {
  BattleBoardDoc,
  BattleLineupSlot,
  ClanBattleDoc,
  StudyYear,
} from '../shared/types.ts';

export function getBattleLineupExpiresAtMs(battle: ClanBattleDoc): number {
  const raw = battle.lineupExpiresAt || battle.expiresAt;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function getBattleEndsAtMs(battle: ClanBattleDoc): number {
  const raw = battle.endsAt || battle.expiresAt;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function buildLineupsFromBoards(
  boards: BattleBoardDoc[],
  challengerCaptainId: string,
  defenderCaptainId: string,
): {
  challengerLineup: BattleLineupSlot[];
  defenderLineup: BattleLineupSlot[];
  participantUids: string[];
} {
  const sorted = [...boards].sort((a, b) => a.boardNumber - b.boardNumber);
  const challengerLineup: BattleLineupSlot[] = [];
  const defenderLineup: BattleLineupSlot[] = [];
  const participants = new Set<string>();
  if (challengerCaptainId) participants.add(challengerCaptainId);
  if (defenderCaptainId) participants.add(defenderCaptainId);

  for (const b of sorted) {
    if (b.challengerUserId) {
      challengerLineup.push({
        boardNumber: b.boardNumber,
        uid: b.challengerUserId,
        username: b.challengerUsername,
      });
      participants.add(b.challengerUserId);
    }
    if (b.defenderUserId) {
      defenderLineup.push({
        boardNumber: b.boardNumber,
        uid: b.defenderUserId,
        username: b.defenderUsername,
      });
      if (!b.defenderUserId.startsWith('bot_')) {
        participants.add(b.defenderUserId);
      }
    }
  }

  return {
    challengerLineup,
    defenderLineup,
    participantUids: Array.from(participants).slice(0, 12),
  };
}

export interface PrivateBoardScoreDoc {
  boardNumber: number;
  challengerPoints: number;
  challengerTimeMs: number;
  defenderPoints: number;
  defenderTimeMs: number;
}

export function resolveBoardOutcome(
  board: BattleBoardDoc,
  isRivalSimulation: boolean,
  privateScore?: PrivateBoardScoreDoc,
): BattleBoardDoc {
  if (board.status === 'resolved') {
    return board;
  }

  const cPlayed = board.status === 'challenger_done';
  const dPlayed = board.status === 'defender_done';

  // Neither side played -> unplayed board is a draw (0 points, goes to neither clan)
  if (!cPlayed && !dPlayed) {
    return {
      ...board,
      challengerPoints: 0,
      challengerTimeMs: 0,
      defenderPoints: 0,
      defenderTimeMs: 0,
      winnerSide: 'draw',
      status: 'resolved',
    };
  }

  const cPts = cPlayed ? (privateScore?.challengerPoints ?? board.challengerPoints) : 0;
  const cTime = cPlayed ? (privateScore?.challengerTimeMs ?? board.challengerTimeMs) : 0;
  const dPts = dPlayed || isRivalSimulation ? (privateScore?.defenderPoints ?? board.defenderPoints) : 0;
  const dTime =
    dPlayed || isRivalSimulation ? (privateScore?.defenderTimeMs ?? board.defenderTimeMs) : 0;

  let winnerSide: BattleBoardDoc['winnerSide'];
  if (cPts > dPts) {
    winnerSide = 'challenger';
  } else if (dPts > cPts) {
    winnerSide = 'defender';
  } else if (cPlayed && !dPlayed) {
    winnerSide = 'challenger';
  } else if (dPlayed && !cPlayed) {
    winnerSide = 'defender';
  } else if (cTime < dTime) {
    winnerSide = 'challenger';
  } else if (dTime < cTime) {
    winnerSide = 'defender';
  } else {
    winnerSide = 'draw';
  }

  return {
    ...board,
    challengerPoints: cPts,
    challengerTimeMs: cTime,
    defenderPoints: dPts,
    defenderTimeMs: dTime,
    winnerSide,
    status: 'resolved',
  };
}

export function computeBattleFinalSummary(
  battle: ClanBattleDoc,
  resolvedBoards: BattleBoardDoc[],
  challengerYear: StudyYear,
  defenderYear: StudyYear,
): {
  challengerScore: number;
  defenderScore: number;
  challengerTotalPoints: number;
  defenderTotalPoints: number;
  challengerTotalTimeMs: number;
  defenderTotalTimeMs: number;
  winnerSide: 'challenger' | 'defender' | 'draw';
  status: 'completed' | 'expired';
  winnerClanId: string;
  pointsAwarded: number;
} {
  let challengerScore = 0;
  let defenderScore = 0;
  let challengerTotalPoints = 0;
  let defenderTotalPoints = 0;
  let challengerTotalTimeMs = 0;
  let defenderTotalTimeMs = 0;

  for (const b of resolvedBoards) {
    if (b.winnerSide === 'challenger') challengerScore += 1;
    if (b.winnerSide === 'defender') defenderScore += 1;
    challengerTotalPoints += b.challengerPoints ?? 0;
    defenderTotalPoints += b.defenderPoints ?? 0;
    challengerTotalTimeMs += b.challengerTimeMs ?? 0;
    defenderTotalTimeMs += b.defenderTimeMs ?? 0;
  }

  let winnerSide: 'challenger' | 'defender' | 'draw' = 'draw';
  if (challengerScore !== defenderScore) {
    winnerSide = challengerScore > defenderScore ? 'challenger' : 'defender';
  } else if (challengerTotalPoints !== defenderTotalPoints) {
    winnerSide = challengerTotalPoints > defenderTotalPoints ? 'challenger' : 'defender';
  } else if (
    (challengerTotalTimeMs > 0 || defenderTotalTimeMs > 0) &&
    challengerTotalTimeMs !== defenderTotalTimeMs
  ) {
    if (challengerTotalTimeMs > 0 && defenderTotalTimeMs > 0) {
      winnerSide = challengerTotalTimeMs < defenderTotalTimeMs ? 'challenger' : 'defender';
    } else {
      winnerSide = challengerTotalTimeMs > 0 ? 'challenger' : 'defender';
    }
  }

  if (winnerSide === 'draw') {
    return {
      challengerScore,
      defenderScore,
      challengerTotalPoints,
      defenderTotalPoints,
      challengerTotalTimeMs,
      defenderTotalTimeMs,
      winnerSide: 'draw',
      status: 'expired',
      winnerClanId: '',
      pointsAwarded: 0,
    };
  }

  const challengerWon = winnerSide === 'challenger';
  const winnerYear = challengerWon ? challengerYear : defenderYear;
  const loserYear = challengerWon ? defenderYear : challengerYear;

  return {
    challengerScore,
    defenderScore,
    challengerTotalPoints,
    defenderTotalPoints,
    challengerTotalTimeMs,
    defenderTotalTimeMs,
    winnerSide,
    status: 'completed',
    winnerClanId: challengerWon ? battle.challengerClanId : battle.defenderClanId,
    pointsAwarded: calculateBattlePoints(winnerYear, loserYear),
  };
}
