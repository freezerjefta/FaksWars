import {
  DEFAULT_CREST_CONFIG,
  formatClanSubtitle,
  formatPlayoffTimeLabel,
  getPlayoffRoundWindowLabel,
  NOVI_SAD_FACULTIES,
  PLAYOFF_MAX_CLANS,
  PLAYOFF_MIN_CLAN_MEMBERS,
  PLAYOFF_MIN_CLANS,
  PLAYOFF_MIN_LINEUP_MS,
  PLAYOFF_PRIZES,
  type WeeklyPlayoffSchedule,
} from '../shared/noviSadData.ts';
import type {
  BattleBoardDoc,
  ClanBattleDoc,
  ClanDoc,
  PlayoffMatchEntry,
  PlayoffParticipantSeed,
  PlayoffTournamentDoc,
} from '../shared/types.ts';
import type { PrivateBoardScoreDoc } from './battleLogic.ts';
import { generateBattleBoardsSeed } from './gameEngine.ts';

export function getPlayoffBattleId(weekId: string, matchId: string): string {
  return `playoff_${weekId}_${matchId}`;
}

function compareClansByRank(a: ClanDoc, b: ClanDoc): number {
  if (b.points !== a.points) return b.points - a.points;
  if (b.wins !== a.wins) return b.wins - a.wins;
  if (a.losses !== b.losses) return a.losses - b.losses;
  return a.id.localeCompare(b.id);
}

export function selectPlayoffParticipants(clans: ClanDoc[]): PlayoffParticipantSeed[] {
  const eligible = clans.filter(
    (c) => !c.isStarterRival && (c.memberCount ?? 0) >= PLAYOFF_MIN_CLAN_MEMBERS,
  );

  const facultyWinners: ClanDoc[] = [];
  const knownFacultyIds = new Set(NOVI_SAD_FACULTIES.map((f) => f.id));

  for (const fac of NOVI_SAD_FACULTIES) {
    const facClans = eligible
      .filter((c) => c.facultyId === fac.id)
      .sort(compareClansByRank);
    if (facClans[0]) {
      facultyWinners.push(facClans[0]);
    }
  }

  // Fallback in case custom faculty IDs are present in tests
  for (const c of eligible) {
    if (!knownFacultyIds.has(c.facultyId) && !facultyWinners.some((w) => w.facultyId === c.facultyId)) {
      const group = eligible.filter((x) => x.facultyId === c.facultyId).sort(compareClansByRank);
      if (group[0]) {
        facultyWinners.push(group[0]);
        knownFacultyIds.add(c.facultyId);
      }
    }
  }

  facultyWinners.sort(compareClansByRank);
  const topSeeds = facultyWinners.slice(0, PLAYOFF_MAX_CLANS);
  if (topSeeds.length < PLAYOFF_MIN_CLANS) {
    return [];
  }

  return topSeeds.map((clan, idx) => {
    const facMeta = NOVI_SAD_FACULTIES.find((f) => f.id === clan.facultyId);
    return {
      seed: idx + 1,
      clanId: clan.id,
      clanName: clan.name,
      facultyId: clan.facultyId,
      facultyShortName: facMeta?.shortName ?? clan.facultyId.toUpperCase(),
      points: clan.points,
      memberCount: clan.memberCount,
      crestConfig: clan.crestConfig ?? DEFAULT_CREST_CONFIG,
    };
  });
}

export function resolveHigherSeedClanId(
  match: Pick<PlayoffMatchEntry, 'clanAId' | 'clanASeed' | 'clanBId' | 'clanBSeed'>,
): string {
  if (match.clanAId && !match.clanBId) return match.clanAId;
  if (match.clanBId && !match.clanAId) return match.clanBId;
  const seedA = typeof match.clanASeed === 'number' ? match.clanASeed : 999;
  const seedB = typeof match.clanBSeed === 'number' ? match.clanBSeed : 999;
  return seedA <= seedB ? match.clanAId : match.clanBId;
}

function getRoundScheduledIso(
  round: 'quarterfinal' | 'semifinal' | 'final',
  schedule: WeeklyPlayoffSchedule,
): string {
  if (round === 'quarterfinal') return schedule.qfAtIso;
  if (round === 'semifinal') return schedule.sfAtIso;
  return schedule.finalAtIso;
}

export function getMatchScheduledStartMs(
  match: PlayoffMatchEntry,
  tournament: Pick<PlayoffTournamentDoc, 'qfAt' | 'sfAt' | 'finalAt'>,
): number {
  const raw =
    match.scheduledStartAt ??
    (match.round === 'quarterfinal'
      ? tournament.qfAt
      : match.round === 'semifinal'
        ? tournament.sfAt
        : tournament.finalAt);
  if (!raw) return 0;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function resolvePlayoffMatchStartTiming(
  round: 'quarterfinal' | 'semifinal' | 'final',
  roundStartMs: number,
  nowMs: number,
): {
  scheduledStartMs: number;
  scheduledStartIso: string;
  windowLabel: string;
  shifted: boolean;
} {
  const shifted = roundStartMs - nowMs < PLAYOFF_MIN_LINEUP_MS;
  const scheduledStartMs = shifted ? nowMs + PLAYOFF_MIN_LINEUP_MS : roundStartMs;
  return {
    scheduledStartMs,
    scheduledStartIso: new Date(scheduledStartMs).toISOString(),
    windowLabel: shifted
      ? formatPlayoffTimeLabel(scheduledStartMs)
      : getPlayoffRoundWindowLabel(round),
    shifted,
  };
}

function getSideInfoFromMatch(match: PlayoffMatchEntry, clanId: string) {
  if (!clanId) {
    return null;
  }
  if (clanId === match.clanAId) {
    return {
      clanId: match.clanAId,
      clanName: match.clanAName,
      faculty: match.clanAFaculty,
      crest: match.clanACrest,
      seed: match.clanASeed,
    };
  }
  if (clanId === match.clanBId) {
    return {
      clanId: match.clanBId,
      clanName: match.clanBName,
      faculty: match.clanBFaculty,
      crest: match.clanBCrest,
      seed: match.clanBSeed,
    };
  }
  return null;
}

export function propagateBracketSlots(matches: PlayoffMatchEntry[]): void {
  const byId = new Map(matches.map((m) => [m.matchId, m]));

  const applyFeeder = (
    targetId: string,
    feederAId: string,
    feederBId: string,
    placeholderA: string,
    placeholderB: string,
  ) => {
    const target = byId.get(targetId);
    const fA = byId.get(feederAId);
    const fB = byId.get(feederBId);
    if (!target || !fA || !fB) return;

    const winA = fA.status === 'completed' ? getSideInfoFromMatch(fA, fA.winnerClanId) : null;
    const winB = fB.status === 'completed' ? getSideInfoFromMatch(fB, fB.winnerClanId) : null;

    if (winA) {
      target.clanAId = winA.clanId;
      target.clanAName = winA.clanName;
      target.clanAFaculty = winA.faculty;
      target.clanACrest = winA.crest;
      target.clanASeed = winA.seed;
    } else if (fA.status === 'completed') {
      target.clanAId = '';
      target.clanAName = 'Slobodno';
      target.clanAFaculty = '';
      target.clanACrest = undefined;
      target.clanASeed = undefined;
    } else {
      target.clanAId = '';
      target.clanAName = placeholderA;
      target.clanAFaculty = '';
      target.clanACrest = undefined;
      target.clanASeed = undefined;
    }

    if (winB) {
      target.clanBId = winB.clanId;
      target.clanBName = winB.clanName;
      target.clanBFaculty = winB.faculty;
      target.clanBCrest = winB.crest;
      target.clanBSeed = winB.seed;
    } else if (fB.status === 'completed') {
      target.clanBId = '';
      target.clanBName = 'Slobodno';
      target.clanBFaculty = '';
      target.clanBCrest = undefined;
      target.clanBSeed = undefined;
    } else {
      target.clanBId = '';
      target.clanBName = placeholderB;
      target.clanBFaculty = '';
      target.clanBCrest = undefined;
      target.clanBSeed = undefined;
    }

    // If both feeder matches are completed and at least one opponent is missing -> auto bye
    if (fA.status === 'completed' && fB.status === 'completed' && target.status !== 'completed') {
      if (target.clanAId && !target.clanBId) {
        target.status = 'completed';
        target.winnerClanId = target.clanAId;
        target.bye = true;
      } else if (!target.clanAId && target.clanBId) {
        target.status = 'completed';
        target.winnerClanId = target.clanBId;
        target.bye = true;
      } else if (!target.clanAId && !target.clanBId) {
        target.status = 'completed';
        target.winnerClanId = '';
        target.bye = true;
      }
    }
  };

  applyFeeder('sf_1', 'qf_1', 'qf_2', 'Pobednik QF 1', 'Pobednik QF 2');
  applyFeeder('sf_2', 'qf_3', 'qf_4', 'Pobednik QF 3', 'Pobednik QF 4');
  applyFeeder('final_1', 'sf_1', 'sf_2', 'Pobednik SF 1', 'Pobednik SF 2');
}

export function buildInitialPlayoffTournament(
  schedule: WeeklyPlayoffSchedule,
  clans: ClanDoc[],
): PlayoffTournamentDoc {
  const participants = selectPlayoffParticipants(clans);

  if (participants.length < PLAYOFF_MIN_CLANS) {
    return {
      id: schedule.weekId,
      weekId: schedule.weekId,
      weekLabel: schedule.weekLabel,
      status: 'not_held',
      lockAt: schedule.lockAtIso,
      qfAt: schedule.qfAtIso,
      sfAt: schedule.sfAtIso,
      finalAt: schedule.finalAtIso,
      nextLockAt: schedule.nextLockAtIso,
      notHeldReason: `Turnir ove nedelje nije održan (potrebna su bar ${PLAYOFF_MIN_CLANS} klana sa najmanje ${PLAYOFF_MIN_CLAN_MEMBERS} članova).`,
      prizesAwarded: false,
      championClanId: '',
      championClanName: '',
      championFacultyId: '',
      participants: [],
      matches: [],
    };
  }

  // Bracket seeding: #1 vs #8, #4 vs #5, #2 vs #7, #3 vs #6
  const qfPairs: ReadonlyArray<readonly [number, number, string, number]> = [
    [0, 7, 'QF 1', 0],
    [3, 4, 'QF 2', 1],
    [1, 6, 'QF 3', 2],
    [2, 5, 'QF 4', 3],
  ];

  const matches: PlayoffMatchEntry[] = qfPairs.map(([idxA, idxB, slotLabel, matchIndex]) => {
    const a = participants[idxA];
    const b = participants[idxB];
    const hasBoth = Boolean(a && b);
    const hasOnlyA = Boolean(a && !b);
    const hasNeither = !a && !b;

    return {
      matchId: `qf_${matchIndex + 1}`,
      round: 'quarterfinal',
      matchIndex,
      windowLabel: getPlayoffRoundWindowLabel('quarterfinal'),
      slotLabel,
      clanAId: a?.clanId ?? '',
      clanAName: a?.clanName ?? 'Slobodno',
      clanAFaculty: a?.facultyShortName ?? '',
      ...(a ? { clanACrest: a.crestConfig, clanASeed: a.seed } : {}),
      clanBId: b?.clanId ?? '',
      clanBName: b?.clanName ?? 'Slobodno',
      clanBFaculty: b?.facultyShortName ?? '',
      ...(b ? { clanBCrest: b.crestConfig, clanBSeed: b.seed } : {}),
      scoreA: 0,
      scoreB: 0,
      winnerClanId: hasOnlyA ? a!.clanId : '',
      status: hasBoth ? 'scheduled' : 'completed',
      scheduledStartAt: getRoundScheduledIso('quarterfinal', schedule),
      ...(!hasBoth ? { bye: true } : {}),
      ...(hasNeither ? { winnerClanId: '' } : {}),
    };
  });

  matches.push(
    {
      matchId: 'sf_1',
      round: 'semifinal',
      matchIndex: 0,
      windowLabel: getPlayoffRoundWindowLabel('semifinal'),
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
      scheduledStartAt: getRoundScheduledIso('semifinal', schedule),
    },
    {
      matchId: 'sf_2',
      round: 'semifinal',
      matchIndex: 1,
      windowLabel: getPlayoffRoundWindowLabel('semifinal'),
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
      scheduledStartAt: getRoundScheduledIso('semifinal', schedule),
    },
    {
      matchId: 'final_1',
      round: 'final',
      matchIndex: 0,
      windowLabel: getPlayoffRoundWindowLabel('final'),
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
      scheduledStartAt: getRoundScheduledIso('final', schedule),
    },
  );

  propagateBracketSlots(matches);

  return {
    id: schedule.weekId,
    weekId: schedule.weekId,
    weekLabel: schedule.weekLabel,
    status: deriveTournamentStatus(matches, ''),
    lockAt: schedule.lockAtIso,
    qfAt: schedule.qfAtIso,
    sfAt: schedule.sfAtIso,
    finalAt: schedule.finalAtIso,
    nextLockAt: schedule.nextLockAtIso,
    prizesAwarded: false,
    championClanId: '',
    championClanName: '',
    championFacultyId: '',
    participants,
    matches,
  };
}

export function buildUpcomingPlayoffShell(schedule: WeeklyPlayoffSchedule): PlayoffTournamentDoc {
  return {
    id: schedule.weekId,
    weekId: schedule.weekId,
    weekLabel: schedule.weekLabel,
    status: 'upcoming',
    lockAt: schedule.lockAtIso,
    qfAt: schedule.qfAtIso,
    sfAt: schedule.sfAtIso,
    finalAt: schedule.finalAtIso,
    nextLockAt: schedule.lockAtIso,
    prizesAwarded: false,
    championClanId: '',
    championClanName: '',
    championFacultyId: '',
    participants: [],
    matches: [],
  };
}

export function deriveTournamentStatus(
  matches: PlayoffMatchEntry[],
  championClanId: string,
): PlayoffTournamentDoc['status'] {
  if (championClanId) return 'completed';
  const qfs = matches.filter((m) => m.round === 'quarterfinal');
  const sfs = matches.filter((m) => m.round === 'semifinal');
  const fin = matches.find((m) => m.round === 'final');

  if (fin && fin.status === 'completed' && fin.winnerClanId) {
    return 'completed';
  }
  if (sfs.length > 0 && sfs.every((m) => m.status === 'completed')) {
    return 'finals';
  }
  if (qfs.length > 0 && qfs.every((m) => m.status === 'completed')) {
    return 'semifinals';
  }
  return 'quarterfinals';
}

export function buildPlayoffBattlePayload(params: {
  weekId: string;
  match: PlayoffMatchEntry;
  clanA: ClanDoc;
  clanB: ClanDoc;
  scheduledStartMs: number;
  createdAtMs: number;
}): {
  battle: ClanBattleDoc;
  boards: BattleBoardDoc[];
  privateScores: PrivateBoardScoreDoc[];
} {
  const { weekId, match, clanA, clanB, scheduledStartMs, createdAtMs } = params;
  const battleId = getPlayoffBattleId(weekId, match.matchId);
  const generatedBoards = generateBattleBoardsSeed(battleId);
  const lineupExpiresAt = new Date(scheduledStartMs).toISOString();

  const battle: ClanBattleDoc = {
    id: battleId,
    facultyId: clanA.facultyId,
    challengerClanId: clanA.id,
    defenderClanId: clanB.id,
    challengerClanName: clanA.name,
    defenderClanName: clanB.name,
    challengerSubtitle: formatClanSubtitle(clanA.departmentName, clanA.studyYear),
    defenderSubtitle: formatClanSubtitle(clanB.departmentName, clanB.studyYear),
    challengerYear: clanA.studyYear,
    defenderYear: clanB.studyYear,
    challengerCaptainId: clanA.captainId,
    defenderCaptainId: clanB.captainId,
    participantUids: Array.from(new Set([clanA.captainId, clanB.captainId].filter(Boolean))),
    challengerLineup: [],
    defenderLineup: [],
    status: 'lineup',
    challengerScore: 0,
    defenderScore: 0,
    winnerClanId: '',
    pointsAwarded: 0,
    isPlayoff: true,
    playoffId: weekId,
    round: match.round,
    matchIndex: match.matchIndex ?? 0,
    ...(typeof match.clanASeed === 'number' ? { playoffChallengerSeed: match.clanASeed } : {}),
    ...(typeof match.clanBSeed === 'number' ? { playoffDefenderSeed: match.clanBSeed } : {}),
    isRivalSimulation: false,
    lineupExpiresAt,
    expiresAt: lineupExpiresAt,
    createdAtMs,
  };

  const boards: BattleBoardDoc[] = generatedBoards.map((gb) => ({
    boardNumber: gb.boardNumber,
    gameType: gb.gameType,
    gameSeed: gb.gameSeed,
    challengerUserId: '',
    challengerUsername: '',
    defenderUserId: '',
    defenderUsername: '',
    challengerPoints: 0,
    challengerTimeMs: 0,
    defenderPoints: 0,
    defenderTimeMs: 0,
    winnerSide: 'pending',
    status: 'pending',
  }));

  const privateScores: PrivateBoardScoreDoc[] = generatedBoards.map((gb) => ({
    boardNumber: gb.boardNumber,
    challengerPoints: 0,
    challengerTimeMs: 0,
    defenderPoints: 0,
    defenderTimeMs: 0,
  }));

  return { battle, boards, privateScores };
}

export interface PlayoffClanPrize {
  clanId: string;
  pointsDelta: number;
  role: 'winner' | 'runnerUp' | 'semifinalist';
}

export function computePlayoffPrizes(matches: PlayoffMatchEntry[]): {
  championClanId: string;
  runnerUpClanId: string;
  prizes: PlayoffClanPrize[];
} {
  const fin = matches.find((m) => m.round === 'final');
  if (!fin || fin.status !== 'completed' || !fin.winnerClanId) {
    return { championClanId: '', runnerUpClanId: '', prizes: [] };
  }

  const championClanId = fin.winnerClanId;
  const runnerUpClanId =
    fin.clanAId && fin.clanBId
      ? championClanId === fin.clanAId
        ? fin.clanBId
        : fin.clanAId
      : '';

  const prizes: PlayoffClanPrize[] = [
    { clanId: championClanId, pointsDelta: PLAYOFF_PRIZES.winner, role: 'winner' },
  ];

  if (runnerUpClanId) {
    prizes.push({ clanId: runnerUpClanId, pointsDelta: PLAYOFF_PRIZES.runnerUp, role: 'runnerUp' });
  }

  const sfs = matches.filter((m) => m.round === 'semifinal');
  for (const sf of sfs) {
    if (sf.status === 'completed' && !sf.bye && sf.clanAId && sf.clanBId && sf.winnerClanId) {
      const loserId = sf.winnerClanId === sf.clanAId ? sf.clanBId : sf.clanAId;
      if (loserId && loserId !== championClanId && loserId !== runnerUpClanId) {
        prizes.push({
          clanId: loserId,
          pointsDelta: PLAYOFF_PRIZES.semifinalist,
          role: 'semifinalist',
        });
      }
    }
  }

  return { championClanId, runnerUpClanId, prizes };
}
