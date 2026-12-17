import type { BattleBoardDoc, DuelRecordDoc, FriendlyDuelDoc } from '../shared/types.ts';

export function getDuelEndsAtMs(duel: Pick<FriendlyDuelDoc, 'endsAt' | 'endsAtMs'>): number {
  if (typeof duel.endsAtMs === 'number' && Number.isFinite(duel.endsAtMs)) {
    return duel.endsAtMs;
  }
  if (duel.endsAt) {
    const parsed = new Date(duel.endsAt).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function getDuelInviteExpiresAtMs(
  duel: Pick<FriendlyDuelDoc, 'inviteExpiresAt' | 'inviteExpiresAtMs'>,
): number {
  if (typeof duel.inviteExpiresAtMs === 'number' && Number.isFinite(duel.inviteExpiresAtMs)) {
    return duel.inviteExpiresAtMs;
  }
  const parsed = new Date(duel.inviteExpiresAt).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

export function resolveDuelFinalSummary(
  duel: Pick<FriendlyDuelDoc, 'challengerUid' | 'defenderUid'>,
  resolvedBoards: BattleBoardDoc[],
): {
  challengerScore: number;
  defenderScore: number;
  challengerTotalPoints: number;
  defenderTotalPoints: number;
  challengerTotalTimeMs: number;
  defenderTotalTimeMs: number;
  winnerSide: 'challenger' | 'defender' | 'draw';
  winnerUid: string;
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

  const winnerUid =
    winnerSide === 'challenger'
      ? duel.challengerUid
      : winnerSide === 'defender'
        ? duel.defenderUid
        : '';

  return {
    challengerScore,
    defenderScore,
    challengerTotalPoints,
    defenderTotalPoints,
    challengerTotalTimeMs,
    defenderTotalTimeMs,
    winnerSide,
    winnerUid,
  };
}

export function computeUpdatedDuelRecord(
  existing: DuelRecordDoc | null,
  pairId: string,
  winnerUid: string,
  uid1: string,
  uid2: string,
): DuelRecordDoc {
  const [uidA, uidB] = [uid1, uid2].sort();
  const base: DuelRecordDoc = existing
    ? { ...existing }
    : {
        id: pairId,
        uidA,
        uidB,
        participantUids: [uidA, uidB],
        winsA: 0,
        winsB: 0,
        draws: 0,
        totalDuels: 0,
      };

  const next: DuelRecordDoc = {
    ...base,
    id: pairId,
    uidA,
    uidB,
    participantUids: [uidA, uidB],
    totalDuels: (base.totalDuels ?? 0) + 1,
    winsA: (base.winsA ?? 0) + (winnerUid === uidA ? 1 : 0),
    winsB: (base.winsB ?? 0) + (winnerUid === uidB ? 1 : 0),
    draws: (base.draws ?? 0) + (!winnerUid ? 1 : 0),
  };
  return next;
}
