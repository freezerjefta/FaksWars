import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Clock,
  Crown,
  Paintbrush,
  Play,
  RefreshCw,
  Swords,
  Timer,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  BATTLE_END_GRACE_MS,
  BATTLE_ENDING_WARNING_MS,
  BATTLE_MIN_START_REMAINING_MS,
  calculateBattlePoints,
  DEFAULT_CREST_CONFIG,
  formatClanSubtitle,
  formatPlayoffTimeLabel,
  getPlayoffRoundWindowLabel,
  MAX_BOARDS_PER_PLAYER,
  MINI_GAME_META,
  NOVI_SAD_FACULTIES,
  PLAYOFF_PRIZES,
  STUDY_YEAR_LABELS,
} from '../../shared/noviSadData';
import type {
  BattleBoardDoc,
  ClanBattleDoc,
  ClanDoc,
  CrestConfig,
  PlayoffMatchEntry,
  PlayoffTournamentDoc,
  UserProfilePublic,
} from '../../shared/types';
import {
  claimBattleBoard,
  createClanBattleChallenge,
  finalizeBattle,
  subscribeBattle,
  subscribeBattleBoards,
  submitBattleBoardScore,
  unclaimBattleBoard,
} from '../services/firestoreService';
import { ClanCrestSvg } from './ClanCrestSvg';
import { MiniGameArena, type GameFinishResult } from './games/MiniGameArena';

interface Props {
  profile: UserProfilePublic;
  myClan: ClanDoc;
  allClans: ClanDoc[];
  battles: ClanBattleDoc[];
  playoff: PlayoffTournamentDoc | null;
  preselectedDefender: ClanDoc | null;
  onClearPreselected: () => void;
  onOpenCrestBuilder: () => void;
  onInspectClan: (clanOrId: ClanDoc | string) => void;
  onSyncPlayoff: () => Promise<PlayoffTournamentDoc>;
  onRefreshAll: () => Promise<void>;
  onRefreshProfile: () => Promise<void>;
}

function formatCountdown(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(clamped / 86400);
  const hours = Math.floor((clamped % 86400) / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function getBattleTargetDeadlineMs(battle: ClanBattleDoc): number {
  if (battle.status === 'lineup') {
    return new Date(battle.lineupExpiresAt || battle.expiresAt).getTime();
  }
  if (battle.status === 'active') {
    return new Date(battle.endsAt || battle.expiresAt).getTime();
  }
  return 0;
}

function getBattleStatusLabel(b: ClanBattleDoc): string {
  switch (b.status) {
    case 'lineup':
      return 'Biranje tabli';
    case 'active':
      return 'Aktivna (30 min)';
    case 'completed':
      return 'Završena';
    case 'expired':
      return 'Istekla (Nerešeno)';
    case 'cancelled':
      return 'Otkazana';
  }
}

function getNextPlayoffCountdownTarget(
  playoff: PlayoffTournamentDoc,
  nowMs: number,
): { label: string; targetMs: number } | null {
  const parseIso = (iso?: string): number => {
    if (!iso) return 0;
    const t = new Date(iso).getTime();
    return Number.isFinite(t) ? t : 0;
  };

  if (playoff.status === 'upcoming') {
    const lockMs = parseIso(playoff.lockAt);
    if (lockMs > 0) {
      return { label: 'Zaključavanje učesnika (petak 20:00)', targetMs: lockMs };
    }
  }

  if (playoff.status === 'not_held' || playoff.status === 'completed') {
    const nextLockMs = parseIso(playoff.nextLockAt);
    if (nextLockMs > 0) {
      return { label: 'Sledeći ciklus (petak 20:00)', targetMs: nextLockMs };
    }
    return null;
  }

  const liveMatchEnds = playoff.matches
    .filter((m) => m.status === 'live' && m.endsAt)
    .map((m) => parseIso(m.endsAt))
    .filter((t) => t > nowMs)
    .sort((a, b) => a - b);

  if (liveMatchEnds[0]) {
    return { label: 'Do kraja runde u toku', targetMs: liveMatchEnds[0] };
  }

  const lineupMatchStarts = playoff.matches
    .filter((m) => m.status === 'lineup' && m.scheduledStartAt)
    .map((m) => parseIso(m.scheduledStartAt))
    .filter((t) => t > nowMs)
    .sort((a, b) => a - b);

  if (lineupMatchStarts[0]) {
    return { label: 'Sledeći meč počinje', targetMs: lineupMatchStarts[0] };
  }

  const qfMs = parseIso(playoff.qfAt);
  if (qfMs > nowMs) {
    return { label: 'Četvrtfinale počinje (subota 18:00)', targetMs: qfMs };
  }
  const sfMs = parseIso(playoff.sfAt);
  if (sfMs > nowMs) {
    return { label: 'Polufinale počinje (subota 19:00)', targetMs: sfMs };
  }
  const finalMs = parseIso(playoff.finalAt);
  if (finalMs > nowMs) {
    return { label: 'Veliko Finale počinje (subota 20:00)', targetMs: finalMs };
  }

  return null;
}

function getPlayoffMatchStatusLabel(m: PlayoffMatchEntry, nowMs: number): {
  label: string;
  toneClass: string;
  countdownMs?: number;
} {
  if (m.bye) {
    return { label: 'Slobodan prolaz', toneClass: 'text-[#7A4A0B] font-bold' };
  }
  if (m.forfeit) {
    return { label: 'Forfeit', toneClass: 'text-[#9E2A2B] font-bold' };
  }
  if (m.status === 'completed') {
    return { label: 'Završeno', toneClass: 'text-[#285E3A] font-bold' };
  }
  if (m.status === 'live') {
    const endMs = m.endsAt ? new Date(m.endsAt).getTime() : 0;
    const left = endMs > 0 ? Math.max(0, endMs - nowMs) : 0;
    return {
      label: 'Uživo',
      toneClass: 'text-[#285E3A] font-bold',
      countdownMs: left,
    };
  }
  if (m.status === 'lineup') {
    const startMs = m.scheduledStartAt ? new Date(m.scheduledStartAt).getTime() : 0;
    const left = startMs > 0 ? Math.max(0, startMs - nowMs) : 0;
    return {
      label: 'Biranje tabli',
      toneClass: 'text-[#9C6112] font-bold',
      countdownMs: left,
    };
  }
  return { label: 'Čeka par', toneClass: 'text-[#6A5037]' };
}

export function ClanBattlesAndPlayoffView({
  profile,
  myClan,
  allClans,
  battles,
  playoff,
  preselectedDefender,
  onClearPreselected,
  onOpenCrestBuilder,
  onInspectClan,
  onSyncPlayoff,
  onRefreshAll,
  onRefreshProfile,
}: Props) {
  const [subTab, setSubTab] = useState<'battles' | 'playoff'>('battles');
  const [selectedBattleId, setSelectedBattleId] = useState<string | null>(
    battles[0]?.id ?? null,
  );
  const [liveBattle, setLiveBattle] = useState<ClanBattleDoc | null>(null);
  const [boards, setBoards] = useState<BattleBoardDoc[]>([]);
  const [defenderClanId, setDefenderClanId] = useState<string>(
    preselectedDefender?.id || '',
  );
  const [creatingBattle, setCreatingBattle] = useState(false);
  const [claimingBoardNumber, setClaimingBoardNumber] = useState<number | null>(null);
  const [battleError, setBattleError] = useState('');
  const [playoffError, setPlayoffError] = useState('');
  const [activeBoardPlay, setActiveBoardPlay] = useState<{
    battle: ClanBattleDoc;
    board: BattleBoardDoc;
  } | null>(null);
  const [syncingPlayoff, setSyncingPlayoff] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [opponentNotice, setOpponentNotice] = useState<string>('');
  const [highlightedBoard, setHighlightedBoard] = useState<number | null>(null);

  const playoffBoundarySyncKeyRef = useRef<string>('');

  const finalizeRequestedKeyRef = useRef<string>('');
  const prevBoardsSnapshotRef = useRef<{
    battleId: string;
    statuses: Map<number, BattleBoardDoc['status']>;
  }>({ battleId: '', statuses: new Map() });
  const highlightTimerRef = useRef<number | null>(null);

  const sameFacultyRivals = allClans.filter(
    (c) => c.facultyId === myClan.facultyId && c.id !== myClan.id,
  );

  useEffect(() => {
    if (preselectedDefender && preselectedDefender.facultyId === myClan.facultyId) {
      setDefenderClanId(preselectedDefender.id);
      setSubTab('battles');
    } else if (!defenderClanId && sameFacultyRivals[0]) {
      setDefenderClanId(sameFacultyRivals[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedDefender, myClan.id]);

  // Keep a valid battle selected when battles list updates via onSnapshot
  useEffect(() => {
    if (!selectedBattleId && battles[0]) {
      setSelectedBattleId(battles[0].id);
    }
  }, [battles, selectedBattleId]);

  const activeBattle: ClanBattleDoc | null =
    (liveBattle && liveBattle.id === selectedBattleId ? liveBattle : null) ??
    battles.find((b) => b.id === selectedBattleId) ??
    null;

  const activeBattleRef = useRef<ClanBattleDoc | null>(activeBattle);
  activeBattleRef.current = activeBattle;

  // Live subscription for selected battle + its 5 boards (strict cleanup on unmount/change)
  useEffect(() => {
    if (!selectedBattleId) {
      setLiveBattle(null);
      setBoards([]);
      return;
    }

    setOpponentNotice('');
    setHighlightedBoard(null);
    prevBoardsSnapshotRef.current = { battleId: '', statuses: new Map() };

    const unsubBattle = subscribeBattle(selectedBattleId, (updated) => {
      if (updated) {
        setLiveBattle(updated);
      }
    });

    const unsubBoards = subscribeBattleBoards(selectedBattleId, (nextBoards) => {
      const sorted = [...nextBoards].sort((a, b) => a.boardNumber - b.boardNumber);
      setBoards(sorted);

      const prev = prevBoardsSnapshotRef.current;
      const currentBattle = activeBattleRef.current;

      if (prev.battleId === selectedBattleId && currentBattle) {
        const mySide: 'challenger' | 'defender' | null =
          currentBattle.challengerClanId === myClan.id
            ? 'challenger'
            : currentBattle.defenderClanId === myClan.id
              ? 'defender'
              : null;

        if (mySide) {
          for (const b of sorted) {
            const oldStatus = prev.statuses.get(b.boardNumber);
            if (!oldStatus) continue;
            const oppPlayedBefore =
              mySide === 'challenger'
                ? oldStatus === 'defender_done' || oldStatus === 'resolved'
                : oldStatus === 'challenger_done' || oldStatus === 'resolved';
            const oppPlayedNow =
              mySide === 'challenger'
                ? b.status === 'defender_done' || b.status === 'resolved'
                : b.status === 'challenger_done' || b.status === 'resolved';

            if (!oppPlayedBefore && oppPlayedNow) {
              setOpponentNotice(
                `Protivnik je odigrao tablu ${b.boardNumber} (${MINI_GAME_META[b.gameType].title})`,
              );
              setHighlightedBoard(b.boardNumber);
              if (highlightTimerRef.current) {
                window.clearTimeout(highlightTimerRef.current);
              }
              highlightTimerRef.current = window.setTimeout(() => {
                setHighlightedBoard(null);
                setOpponentNotice('');
              }, 5000);
            }
          }
        }
      }

      const nextStatuses = new Map<number, BattleBoardDoc['status']>();
      for (const b of sorted) {
        nextStatuses.set(b.boardNumber, b.status);
      }
      prevBoardsSnapshotRef.current = {
        battleId: selectedBattleId,
        statuses: nextStatuses,
      };
    });

    return () => {
      unsubBattle();
      unsubBoards();
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBattleId, myClan.id]);

  // 1-second countdown ticker while selected battle is in lineup/active OR playoff tab/battle is open
  const battlePhase = activeBattle?.status;
  const activeIsPlayoff = Boolean(activeBattle?.isPlayoff);
  const activePlayoffBattleId = activeIsPlayoff ? activeBattle?.id : undefined;
  useEffect(() => {
    const needsBattleTick = battlePhase === 'lineup' || battlePhase === 'active';
    const needsPlayoffTick = subTab === 'playoff' || activeIsPlayoff;
    if (!needsBattleTick && !needsPlayoffTick) {
      return;
    }
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(interval);
    };
  }, [selectedBattleId, battlePhase, subTab, activeIsPlayoff]);

  // Lazy server sync when opening Playoff tab or entering a playoff battle
  const handleSyncPlayoff = useCallback(async () => {
    setSyncingPlayoff(true);
    setPlayoffError('');
    try {
      await onSyncPlayoff();
    } catch (err) {
      setPlayoffError(
        err instanceof Error ? err.message : 'Greška pri sinhronizaciji Playoff turnira.',
      );
    } finally {
      setSyncingPlayoff(false);
    }
  }, [onSyncPlayoff]);

  useEffect(() => {
    if (subTab === 'playoff' || activePlayoffBattleId) {
      void handleSyncPlayoff();
    }
  }, [subTab, activePlayoffBattleId, handleSyncPlayoff]);

  // Auto-sync when countdown to round start (or live round end + grace) reaches 0 while viewing Playoff tab or playoff battle
  useEffect(() => {
    const isViewingPlayoff = subTab === 'playoff' || activeIsPlayoff;
    if (!isViewingPlayoff || !playoff) return;
    const dueTimestamps = [
      playoff.status === 'upcoming' && playoff.lockAt ? new Date(playoff.lockAt).getTime() : 0,
      ...playoff.matches
        .filter((m) => m.status === 'lineup' && m.scheduledStartAt)
        .map((m) => new Date(m.scheduledStartAt!).getTime()),
      ...playoff.matches
        .filter((m) => m.status === 'live' && m.endsAt)
        .map((m) => new Date(m.endsAt!).getTime() + BATTLE_END_GRACE_MS),
    ].filter((t) => t > 0 && nowMs >= t);

    if (dueTimestamps.length === 0) return;
    const boundaryKey = `${playoff.id}:${playoff.status}:${dueTimestamps.length}:${Math.max(...dueTimestamps)}`;
    if (playoffBoundarySyncKeyRef.current === boundaryKey) return;
    playoffBoundarySyncKeyRef.current = boundaryKey;

    onSyncPlayoff().catch(() => {
      // Ignore transient error; user can also refresh manually
    });
  }, [subTab, activeIsPlayoff, playoff, nowMs, onSyncPlayoff]);

  // Poll every 60s while Playoff tab or playoff battle is open and a round is in progress
  const hasLivePlayoffRound =
    Boolean(playoff?.matches.some((m) => m.status === 'live')) ||
    Boolean(activeIsPlayoff && battlePhase === 'active');

  useEffect(() => {
    const isViewingPlayoff = subTab === 'playoff' || activeIsPlayoff;
    if (!isViewingPlayoff || !hasLivePlayoffRound) return;

    const interval = window.setInterval(() => {
      onSyncPlayoff().catch(() => {
        // Ignore transient polling error
      });
    }, 60_000);

    return () => {
      window.clearInterval(interval);
    };
  }, [subTab, activeIsPlayoff, hasLivePlayoffRound, onSyncPlayoff]);

  // Auto-finalize / sync on client when timer + 5s battle-end grace reaches 0
  useEffect(() => {
    if (!activeBattle) return;
    if (activeBattle.status !== 'lineup' && activeBattle.status !== 'active') return;
    const deadlineMs = getBattleTargetDeadlineMs(activeBattle);
    const finalizeAtMs =
      activeBattle.status === 'active' ? deadlineMs + BATTLE_END_GRACE_MS : deadlineMs;
    if (!deadlineMs || nowMs < finalizeAtMs) return;

    const reqKey = `${activeBattle.id}:${activeBattle.status}`;
    if (finalizeRequestedKeyRef.current === reqKey) return;
    finalizeRequestedKeyRef.current = reqKey;

    if (activeBattle.isPlayoff) {
      onSyncPlayoff().catch(() => {
        // Ignore if already advanced
      });
      return;
    }

    finalizeBattle(activeBattle.id)
      .then((res) => {
        if (res.battle) setLiveBattle(res.battle);
        if (res.boards?.length) setBoards(res.boards);
        if (res.finalized) {
          void onRefreshAll();
          void onRefreshProfile();
        }
      })
      .catch(() => {
        // Server rejects or ignores if clock skew / already finalized
      });
  }, [activeBattle, nowMs, onSyncPlayoff, onRefreshAll, onRefreshProfile]);

  const isCaptain = myClan.captainId === profile.uid;
  const chosenDefender = sameFacultyRivals.find((c) => c.id === defenderClanId);

  async function handleStartChallenge() {
    if (!chosenDefender) return;
    setCreatingBattle(true);
    setBattleError('');
    try {
      const created = await createClanBattleChallenge(chosenDefender.id);
      onClearPreselected();
      setSelectedBattleId(created.battle.id);
      setLiveBattle(created.battle);
      setBoards(created.boards);
    } catch (err) {
      setBattleError(err instanceof Error ? err.message : 'Greška pri pokretanju bitke.');
    } finally {
      setCreatingBattle(false);
    }
  }

  async function handleClaimBoard(battleId: string, boardNumber: number) {
    setClaimingBoardNumber(boardNumber);
    setBattleError('');
    try {
      const res = await claimBattleBoard(battleId, boardNumber);
      setLiveBattle(res.battle);
      setBoards(res.boards);
    } catch (err) {
      setBattleError(err instanceof Error ? err.message : 'Greška pri zauzimanju table.');
    } finally {
      setClaimingBoardNumber(null);
    }
  }

  async function handleUnclaimBoard(battleId: string, boardNumber: number) {
    setClaimingBoardNumber(boardNumber);
    setBattleError('');
    try {
      const res = await unclaimBattleBoard(battleId, boardNumber);
      setLiveBattle(res.battle);
      setBoards(res.boards);
    } catch (err) {
      setBattleError(err instanceof Error ? err.message : 'Greška pri odjavi sa table.');
    } finally {
      setClaimingBoardNumber(null);
    }
  }

  async function handleBoardPlayFinish(res: GameFinishResult) {
    if (!activeBoardPlay) return;
    const { battle, board } = activeBoardPlay;
    await submitBattleBoardScore({
      battleId: battle.id,
      boardNumber: board.boardNumber,
      sessionId: res.sessionId,
    });
    if (battle.isPlayoff) {
      await onSyncPlayoff().catch(() => undefined);
    }
    await onRefreshProfile();
  }

  function resolveClanCrest(clanId: string, matchCrest?: CrestConfig): CrestConfig {
    return matchCrest ?? allClans.find((c) => c.id === clanId)?.crestConfig ?? DEFAULT_CREST_CONFIG;
  }

  function enterPlayoffBattle(battleId: string) {
    setBattleError('');
    setSelectedBattleId(battleId);
    setSubTab('battles');
  }

  const myFaculty = NOVI_SAD_FACULTIES.find((f) => f.id === myClan.facultyId);

  const deadlineMs = activeBattle ? getBattleTargetDeadlineMs(activeBattle) : 0;
  const remainingMs = deadlineMs > 0 ? Math.max(0, deadlineMs - nowMs) : 0;
  const isEndingUnderTwoMin =
    activeBattle?.status === 'active' &&
    remainingMs > 0 &&
    remainingMs < BATTLE_ENDING_WARNING_MS;
  const isUnderTwentySec =
    activeBattle?.status === 'active' &&
    remainingMs > 0 &&
    remainingMs < BATTLE_MIN_START_REMAINING_MS;

  const mySide: 'challenger' | 'defender' | null = activeBattle
    ? activeBattle.challengerClanId === myClan.id
      ? 'challenger'
      : activeBattle.defenderClanId === myClan.id
        ? 'defender'
        : null
    : null;

  const myClaimedBoardsCount =
    mySide !== null
      ? boards.filter((b) =>
          mySide === 'challenger'
            ? b.challengerUserId === profile.uid
            : b.defenderUserId === profile.uid,
        ).length
      : 0;

  const challengerClaimedCount = boards.filter((b) => Boolean(b.challengerUserId)).length;
  const defenderClaimedCount = boards.filter((b) => Boolean(b.defenderUserId)).length;

  return (
    <div className="space-y-6">
      {/* Clan HQ Header */}
      <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-5 shadow-[0_4px_16px_rgba(42,29,18,0.08)]">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => onInspectClan(myClan)}
            className="shrink-0 focus:outline-none hover:opacity-90 transition-opacity"
            title="Pregled klana"
          >
            <ClanCrestSvg config={myClan.crestConfig} size={68} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#9E2A2B] font-semibold">
              <span>{myFaculty?.shortName}</span>
              <span>·</span>
              <span>{isCaptain ? 'Kapiten klana' : 'Član klana'}</span>
            </div>
            <button
              type="button"
              onClick={() => onInspectClan(myClan)}
              className="text-2xl font-bold text-[#2A1D12] hover:text-[#9E2A2B] transition-colors truncate block text-left"
            >
              {myClan.name}
            </button>
            <p className="text-xs text-[#5C442E]">
              {formatClanSubtitle(myClan.departmentName, myClan.studyYear)}
            </p>
            <div className="flex items-center gap-4 text-xs font-mono-nums text-[#4F3B27] mt-1.5">
              <span className="text-[#9E2A2B] font-bold">{myClan.points} pts</span>
              <span>{myClan.wins}W / {myClan.losses}L</span>
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-[#6A5037]" /> {myClan.memberCount} članova
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isCaptain && (
            <button
              type="button"
              onClick={onOpenCrestBuilder}
              className="px-4 py-2.5 rounded-xl bg-[#EAD9BC] border border-[#B99C72] hover:border-[#9E2A2B] text-[#2A1D12] text-xs font-semibold flex items-center gap-2 transition-colors"
            >
              <Paintbrush className="w-4 h-4 text-[#9E2A2B]" />
              Uredi Grb i Ime Klana
            </button>
          )}
          <div className="flex items-center gap-1 p-1 bg-[#EAD9BC] border border-[#B99C72] rounded-xl">
            <button
              type="button"
              onClick={() => setSubTab('battles')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subTab === 'battles'
                  ? 'bg-[#9E2A2B] text-[#FAF3E6]'
                  : 'text-[#4F3B27] hover:text-[#2A1D12]'
              }`}
            >
              5v5 Klan Bitke
            </button>
            <button
              type="button"
              onClick={() => setSubTab('playoff')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subTab === 'playoff'
                  ? 'bg-[#9E2A2B] text-[#FAF3E6]'
                  : 'text-[#4F3B27] hover:text-[#2A1D12]'
              }`}
            >
              Subotnji Faks Ratovi
            </button>
          </div>
        </div>
      </div>

      {subTab === 'battles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Launch Challenge + Battles List */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-5 space-y-4 shadow-[0_4px_14px_rgba(42,29,18,0.07)]">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#2A1D12] flex items-center gap-2">
                  <Swords className="w-4 h-4 text-[#9E2A2B]" />
                  Izazovi Klan (Isti Fakultet)
                </h3>
                <span className="text-[11px] text-[#6A5037] font-mono-nums">Best-of-5</span>
              </div>

              {sameFacultyRivals.length === 0 ? (
                <p className="text-xs text-[#5C442E]">
                  Još uvek nema drugih klanova na tvom fakultetu.
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-xs text-[#5C442E] mb-1.5">
                      Protivnički klan sa {myFaculty?.shortName}
                    </label>
                    <select
                      value={defenderClanId}
                      onChange={(e) => setDefenderClanId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#FBF5E8] border border-[#B99C72] text-sm text-[#2A1D12] focus:outline-none focus:border-[#9E2A2B]"
                    >
                      {sameFacultyRivals.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({STUDY_YEAR_LABELS[c.studyYear]} · {c.points} pts)
                        </option>
                      ))}
                    </select>
                  </div>

                  {chosenDefender && (
                    <div className="p-3 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onInspectClan(chosenDefender)}
                          className="text-[#2A1D12] font-semibold hover:text-[#9E2A2B] underline decoration-[#B99C72] underline-offset-2 text-left"
                        >
                          {chosenDefender.name}
                        </button>
                        <span className="text-[11px] text-[#6A5037]">
                          {STUDY_YEAR_LABELS[chosenDefender.studyYear]}
                        </span>
                      </div>
                      <div className="text-[#5C442E]">
                        Nagrada za pobedu:{' '}
                        <span className="text-[#9E2A2B] font-mono-nums font-bold">
                          +{calculateBattlePoints(myClan.studyYear, chosenDefender.studyYear)} pts
                        </span>
                        {myClan.studyYear < chosenDefender.studyYear && (
                          <span className="text-[#285E3A] font-semibold">
                            {' '}
                            (uključuje underdog bonus!)
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {battleError && <p className="text-xs text-[#9E2A2B] font-medium">{battleError}</p>}

                  <button
                    type="button"
                    disabled={creatingBattle || !chosenDefender}
                    onClick={handleStartChallenge}
                    className="w-full py-3 px-4 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-sm transition-colors disabled:opacity-50"
                  >
                    {creatingBattle ? 'Postavljanje 5 tabli...' : 'Pokreni 5v5 Klan Bitku'}
                  </button>
                </>
              )}
            </div>

            {/* My Active Playoff Matches Shortcut */}
            {playoff &&
              playoff.matches.some(
                (m) => (m.clanAId === myClan.id || m.clanBId === myClan.id) && m.battleId && !m.bye,
              ) && (
                <div className="bg-[#F5ECD9] border border-[#B47B2B] rounded-2xl p-4 space-y-2.5 shadow-[0_4px_14px_rgba(42,29,18,0.07)]">
                  <h3 className="text-xs font-bold text-[#7A4A0B] flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 fill-[#D99B26] text-[#9C6112]" />
                    Playoff Mečevi Tvog Klana
                  </h3>
                  <div className="space-y-2">
                    {playoff.matches
                      .filter(
                        (m) =>
                          (m.clanAId === myClan.id || m.clanBId === myClan.id) &&
                          m.battleId &&
                          !m.bye,
                      )
                      .map((m) => {
                        const info = getPlayoffMatchStatusLabel(m, nowMs);
                        const isSelected = activeBattle?.id === m.battleId;
                        return (
                          <button
                            key={m.matchId}
                            type="button"
                            onClick={() => enterPlayoffBattle(m.battleId!)}
                            className={`w-full text-left p-3 rounded-xl border transition-colors ${
                              isSelected
                                ? 'bg-[#B47B2B]/18 border-[#9E2A2B]'
                                : 'bg-[#EAD9BC] border-[#C7AE88] hover:border-[#9E2A2B]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] mb-1">
                              <span className="font-bold text-[#7A4A0B]">
                                {m.slotLabel} · {m.windowLabel}
                              </span>
                              <span className={info.toneClass}>{info.label}</span>
                            </div>
                            <div className="text-xs font-semibold text-[#2A1D12] truncate">
                              {m.clanAName} vs {m.clanBName}
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

            {/* Active & Past Faculty Battles (Live via onSnapshot) */}
            <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-5 space-y-3 shadow-[0_4px_14px_rgba(42,29,18,0.07)]">
              <h3 className="text-sm font-bold text-[#2A1D12]">
                Bitke na {myFaculty?.shortName} ({battles.length})
              </h3>
              {battles.length === 0 ? (
                <p className="text-xs text-[#6A5037] py-6 text-center">
                  Nema aktivnih bitaka. Pokreni prvu bitku iznad!
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {battles.map((b) => {
                    const isSelected = activeBattle?.id === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setBattleError('');
                          setSelectedBattleId(b.id);
                        }}
                        className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                          isSelected
                            ? 'bg-[#B47B2B]/14 border-[#9E2A2B]'
                            : 'bg-[#EAD9BC] border-[#C7AE88] hover:border-[#7C5D3E]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs text-[#5C442E] mb-1">
                          <span
                            className={
                              b.status === 'active'
                                ? 'text-[#285E3A] font-semibold'
                                : b.status === 'lineup'
                                  ? 'text-[#9C6112] font-semibold'
                                  : ''
                            }
                          >
                            {getBattleStatusLabel(b)}
                          </span>
                          <span className="font-mono-nums font-bold text-[#9E2A2B]">
                            {b.challengerScore} : {b.defenderScore}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-[#2A1D12] truncate">
                          {b.challengerClanName} vs {b.defenderClanName}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: 5-Board Live Detail View */}
          <div className="lg:col-span-7 bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-6 space-y-5 shadow-[0_4px_14px_rgba(42,29,18,0.07)]">
            {!activeBattle ? (
              <div className="py-20 text-center text-sm text-[#6A5037]">
                Izaberi bitku sa leve strane ili pokreni novi 5v5 izazov.
              </div>
            ) : (
              <>
                {/* Battle Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#D5C09D] pb-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#9E2A2B] font-semibold">
                      {activeBattle.isPlayoff ? (
                        <span className="inline-flex items-center gap-1 text-[#7A4A0B]">
                          <Crown className="w-3.5 h-3.5 fill-[#D99B26]" />
                          Playoff{' '}
                          {activeBattle.lineupExpiresAt
                            ? `· ${formatPlayoffTimeLabel(new Date(activeBattle.lineupExpiresAt).getTime())}`
                            : activeBattle.round
                              ? `· ${getPlayoffRoundWindowLabel(activeBattle.round)}`
                              : ''}
                        </span>
                      ) : (
                        <span>5v5 Best-of-5</span>
                      )}
                      <span>·</span>
                      <span>{getBattleStatusLabel(activeBattle)}</span>
                      {activeBattle.isPlayoff && (
                        <button
                          type="button"
                          onClick={() => setSubTab('playoff')}
                          className="ml-auto text-[11px] underline text-[#7A4A0B] hover:text-[#9E2A2B]"
                        >
                          Nazad na bracket
                        </button>
                      )}
                    </div>
                    <h3 className="text-xl font-bold text-[#2A1D12] mt-1 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onInspectClan(activeBattle.challengerClanId)}
                        className="hover:text-[#9E2A2B] underline decoration-[#C7AE88] underline-offset-2 transition-colors text-left"
                      >
                        {activeBattle.challengerClanName}
                      </button>
                      <span className="text-sm font-normal text-[#6A5037]">vs</span>
                      <button
                        type="button"
                        onClick={() => onInspectClan(activeBattle.defenderClanId)}
                        className="hover:text-[#9E2A2B] underline decoration-[#C7AE88] underline-offset-2 transition-colors text-left"
                      >
                        {activeBattle.defenderClanName}
                      </button>
                    </h3>
                    <p className="text-xs text-[#5C442E] mt-0.5">
                      {activeBattle.challengerSubtitle} · protiv · {activeBattle.defenderSubtitle}
                    </p>
                  </div>

                  <div className="text-right font-mono-nums shrink-0">
                    <div className="text-3xl font-bold text-[#9E2A2B]">
                      {activeBattle.challengerScore} : {activeBattle.defenderScore}
                    </div>
                    {(activeBattle.status === 'lineup' || activeBattle.status === 'active') && (
                      <div
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold mt-1 ${
                          isEndingUnderTwoMin ? 'text-[#9E2A2B]' : 'text-[#4F3B27]'
                        }`}
                      >
                        <Timer className="w-3.5 h-3.5 text-[#9E2A2B]" />
                        <span>
                          {activeBattle.status === 'lineup'
                            ? activeBattle.isPlayoff
                              ? 'Do početka runde: '
                              : 'Biranje: '
                            : 'Preostalo: '}
                          {formatCountdown(remainingMs)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Opponent Play Highlight */}
                {opponentNotice && (
                  <div className="px-4 py-2.5 rounded-xl bg-[#B47B2B]/18 border border-[#B47B2B] text-xs font-semibold text-[#6E4409] flex items-center justify-between gap-2">
                    <span>{opponentNotice}</span>
                  </div>
                )}

                {/* Phase Banner: Lineup vs Result */}
                {activeBattle.status === 'lineup' && (
                  <div className="p-4 rounded-xl bg-[#EAD9BC] border border-[#B99C72] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#2A1D12]">
                      <span>
                        Popuna postava — svaki igrač može uzeti najviše {MAX_BOARDS_PER_PLAYER} tablu
                      </span>
                      <span className="font-mono-nums text-[#9E2A2B]">
                        {challengerClaimedCount}/5 vs {defenderClaimedCount}/5
                      </span>
                    </div>
                    <p className="text-xs text-[#5C442E]">
                      {activeBattle.isPlayoff
                        ? 'Playoff meč — biranje tabli je otvoreno do zakazanog početka runde. Bitka od 30 minuta kreće tačno na vreme (ako neka strana nema svih 5 tabli, pobedu dobija protivnik službenim rezultatom).'
                        : `Bitka od 30 minuta automatski počinje čim svih 5 tabli budu zauzete na obe strane${
                            activeBattle.isRivalSimulation ? ' (bot rival je već postavljen).' : '.'
                          } Ako se postave ne popune za 2 sata, bitka se otkazuje bez bodova.`}
                    </p>
                  </div>
                )}

                {activeBattle.status === 'completed' && (
                  <div className="p-4 rounded-xl bg-[#285E3A]/10 border border-[#285E3A]/40 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-sm font-bold text-[#285E3A] flex items-center gap-2">
                        <Trophy className="w-4 h-4" />
                        Pobednik:{' '}
                        {activeBattle.winnerClanId === activeBattle.challengerClanId
                          ? activeBattle.challengerClanName
                          : activeBattle.defenderClanName}
                      </div>
                      {activeBattle.forfeitReason && (
                        <div className="text-xs text-[#7F1D1D] font-medium">
                          {activeBattle.forfeitReason}
                        </div>
                      )}
                      {activeBattle.tiebreakReason && (
                        <div className="text-xs text-[#7A4A0B] font-medium">
                          {activeBattle.tiebreakReason}
                        </div>
                      )}
                      {!activeBattle.forfeit && typeof activeBattle.challengerTotalPoints === 'number' && (
                        <div className="text-xs text-[#4F3B27] font-mono-nums">
                          Ukupno poena: {activeBattle.challengerTotalPoints} :{' '}
                          {activeBattle.defenderTotalPoints ?? 0}
                        </div>
                      )}
                    </div>
                    <div className="text-sm font-mono-nums font-bold text-[#285E3A]">
                      {activeBattle.isPlayoff && activeBattle.pointsAwarded === 0
                        ? 'Playoff prolaz'
                        : `+${activeBattle.pointsAwarded} pts`}
                    </div>
                  </div>
                )}

                {activeBattle.status === 'expired' && (
                  <div className="p-4 rounded-xl bg-[#EAD9BC] border border-[#B99C72] text-xs font-semibold text-[#5C442E]">
                    Bitka je istekla nerešenim rezultatom ({activeBattle.challengerScore} :{' '}
                    {activeBattle.defenderScore}) — nije dodeljen nijedan poen.
                  </div>
                )}

                {activeBattle.status === 'cancelled' && (
                  <div className="p-4 rounded-xl bg-[#FBF3E4] border border-[#9E2A2B]/40 flex items-center gap-2.5 text-xs font-medium text-[#7F1D1D]">
                    <Ban className="w-4 h-4 shrink-0" />
                    <span>
                      Bitka je otkazana jer postave nisu popunjene u roku od 2 sata (0 bodova).
                    </span>
                  </div>
                )}

                {isEndingUnderTwoMin && (
                  <div className="p-3.5 rounded-xl bg-[#9E2A2B]/10 border border-[#9E2A2B]/50 flex items-start gap-2.5 text-xs font-semibold text-[#7F1D1D]">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-[#9E2A2B] mt-0.5" />
                    <span>
                      {isUnderTwentySec
                        ? 'Bitka se završava za manje od 20 sekundi — pokretanje novih igara nije dozvoljeno.'
                        : `Upozorenje: Do kraja bitke je ostalo manje od 2 minuta (${formatCountdown(remainingMs)}). Započni i predaj svoju tablu što pre!`}
                    </span>
                  </div>
                )}

                {battleError && (
                  <p className="text-xs text-[#9E2A2B] font-medium bg-[#FBF3E4] border border-[#9E2A2B]/40 rounded-xl px-4 py-2.5">
                    {battleError}
                  </p>
                )}

                {/* 5 Boards List */}
                <div className="space-y-3">
                  {boards.map((board) => {
                    const gameMeta = MINI_GAME_META[board.gameType];
                    const isMyBoard =
                      mySide === 'challenger'
                        ? board.challengerUserId === profile.uid
                        : mySide === 'defender'
                          ? board.defenderUserId === profile.uid
                          : false;

                    const mySlotUid =
                      mySide === 'challenger'
                        ? board.challengerUserId
                        : mySide === 'defender'
                          ? board.defenderUserId
                          : '';

                    const alreadyPlayedMySide =
                      mySide === 'challenger'
                        ? board.status === 'challenger_done' || board.status === 'resolved'
                        : mySide === 'defender'
                          ? board.status === 'defender_done' || board.status === 'resolved'
                          : true;

                    const canClaimSlot =
                      activeBattle.status === 'lineup' &&
                      remainingMs > 0 &&
                      mySide !== null &&
                      !(activeBattle.isRivalSimulation && mySide === 'defender') &&
                      !mySlotUid &&
                      myClaimedBoardsCount < MAX_BOARDS_PER_PLAYER;

                    const canUnclaimSlot =
                      activeBattle.status === 'lineup' &&
                      remainingMs > 0 &&
                      mySide !== null &&
                      isMyBoard;

                    const canPlay =
                      activeBattle.status === 'active' &&
                      remainingMs > 0 &&
                      mySide !== null &&
                      isMyBoard &&
                      !alreadyPlayedMySide;

                    const isHighlighted = highlightedBoard === board.boardNumber;

                    return (
                      <div
                        key={board.boardNumber}
                        className={`p-4 rounded-xl border transition-colors flex flex-wrap items-center justify-between gap-4 ${
                          isHighlighted
                            ? 'bg-[#B47B2B]/18 border-[#B47B2B]'
                            : 'bg-[#EAD9BC] border-[#C7AE88]'
                        }`}
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs text-[#6A5037]">
                            <span className="font-mono-nums font-bold text-[#9E2A2B]">
                              Tabla {board.boardNumber}
                            </span>
                            <span>·</span>
                            <span className="font-semibold text-[#2A1D12]">{gameMeta.title}</span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#4F3B27]">
                            <div className="truncate">
                              <span
                                className={
                                  board.challengerUserId
                                    ? 'font-semibold text-[#2A1D12]'
                                    : 'text-[#8C6D4B] italic'
                                }
                              >
                                {board.challengerUsername || 'Slobodno mesto'}
                              </span>{' '}
                              <span className="font-mono-nums text-[#5C442E]">
                                {board.status === 'resolved'
                                  ? `(${board.challengerPoints} pts${
                                      board.challengerTimeMs > 0
                                        ? ` / ${(board.challengerTimeMs / 1000).toFixed(2)}s`
                                        : ''
                                    })`
                                  : board.status === 'challenger_done'
                                    ? '(Odigrano · skriveno)'
                                    : '(Čeka se)'}
                              </span>
                            </div>

                            <div className="truncate">
                              <span
                                className={
                                  board.defenderUserId
                                    ? 'font-semibold text-[#2A1D12]'
                                    : 'text-[#8C6D4B] italic'
                                }
                              >
                                {board.defenderUsername || 'Slobodno mesto'}
                              </span>{' '}
                              <span className="font-mono-nums text-[#5C442E]">
                                {board.status === 'resolved'
                                  ? `(${board.defenderPoints} pts${
                                      board.defenderTimeMs > 0
                                        ? ` / ${(board.defenderTimeMs / 1000).toFixed(2)}s`
                                        : ''
                                    })`
                                  : board.status === 'defender_done'
                                    ? '(Odigrano · skriveno)'
                                    : '(Čeka se)'}
                              </span>
                            </div>
                          </div>

                          {canPlay && isEndingUnderTwoMin && (
                            <div className="text-[11px] font-semibold text-[#9E2A2B] flex items-center gap-1 pt-0.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {isUnderTwentySec
                                  ? 'Bitka se završava za manje od 20 sekundi'
                                  : 'Ostalo manje od 2 minuta do kraja bitke'}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="shrink-0">
                          {activeBattle.status === 'lineup' ? (
                            canUnclaimSlot ? (
                              <button
                                type="button"
                                disabled={claimingBoardNumber === board.boardNumber}
                                onClick={() =>
                                  handleUnclaimBoard(activeBattle.id, board.boardNumber)
                                }
                                className="px-3.5 py-2 rounded-xl bg-[#F5ECD9] border border-[#9E2A2B]/60 hover:bg-[#9E2A2B]/10 text-[#9E2A2B] font-semibold text-xs transition-colors disabled:opacity-50"
                              >
                                {claimingBoardNumber === board.boardNumber
                                  ? 'Odjava...'
                                  : 'Odustani'}
                              </button>
                            ) : canClaimSlot ? (
                              <button
                                type="button"
                                disabled={claimingBoardNumber === board.boardNumber}
                                onClick={() =>
                                  handleClaimBoard(activeBattle.id, board.boardNumber)
                                }
                                className="px-3.5 py-2 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-xs transition-colors disabled:opacity-50"
                              >
                                {claimingBoardNumber === board.boardNumber
                                  ? 'Zauzimanje...'
                                  : `Uzmi tablu (${gameMeta.title})`}
                              </button>
                            ) : mySlotUid ? (
                              <span className="text-xs text-[#285E3A] font-semibold inline-flex items-center gap-1">
                                <UserCheck className="w-3.5 h-3.5" /> Zauzeto
                              </span>
                            ) : (
                              <span className="text-xs text-[#6A5037]">
                                {mySide ? 'Već držiš tablu' : 'Slobodno'}
                              </span>
                            )
                          ) : board.status === 'resolved' ? (
                            <span
                              className={`text-xs font-bold ${
                                board.winnerSide === 'draw'
                                  ? 'text-[#6A5037]'
                                  : board.winnerSide === mySide
                                    ? 'text-[#285E3A]'
                                    : mySide
                                      ? 'text-[#9E2A2B]'
                                      : 'text-[#9C6112]'
                              }`}
                            >
                              {board.winnerSide === 'draw'
                                ? 'Nerešeno'
                                : board.winnerSide === 'challenger'
                                  ? `Pobeda: ${board.challengerUsername}`
                                  : `Pobeda: ${board.defenderUsername}`}
                            </span>
                          ) : canPlay && isUnderTwentySec ? (
                            <button
                              type="button"
                              onClick={() => setBattleError('Bitka se završava za manje od 20 sekundi')}
                              className="px-3.5 py-2 rounded-xl bg-[#EAD9BC] border border-[#9E2A2B]/40 text-[#9E2A2B] font-semibold text-xs flex items-center gap-1.5"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Manje od 20s
                            </button>
                          ) : canPlay ? (
                            <button
                              type="button"
                              onClick={() =>
                                setActiveBoardPlay({
                                  battle: activeBattle,
                                  board,
                                })
                              }
                              className="px-4 py-2 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-xs flex items-center gap-1.5"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" /> Odigraj Tablu
                            </button>
                          ) : (
                            <span className="text-xs text-[#6A5037] inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {activeBattle.status === 'cancelled'
                                ? 'Otkazano'
                                : alreadyPlayedMySide && isMyBoard
                                  ? 'Čeka se rival'
                                  : 'Zaključano'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {subTab === 'playoff' && (
        <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-6 space-y-6 shadow-[0_4px_16px_rgba(42,29,18,0.08)]">
          {!playoff ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-[#5C442E]">Učitavanje Playoff turnira...</p>
              <button
                type="button"
                disabled={syncingPlayoff}
                onClick={handleSyncPlayoff}
                className="px-4 py-2 rounded-xl bg-[#9E2A2B] text-[#FAF3E6] text-xs font-semibold disabled:opacity-50"
              >
                {syncingPlayoff ? 'Osvežavanje...' : 'Učitaj Playoff'}
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D5C09D] pb-4">
                <div>
                  <div className="text-xs text-[#9C6112] font-semibold flex items-center gap-1.5">
                    <Crown className="w-4 h-4 fill-[#D99B26]" />
                    Nedeljni turnir · Zaključavanje petak 20:00 (min 5 članova po klanu)
                  </div>
                  <h3 className="text-2xl font-bold text-[#2A1D12] mt-1">{playoff.weekLabel}</h3>
                  <p className="text-xs text-[#5C442E]">
                    Četvrtfinale (subota 18:00) → Polufinale (subota 19:00) → Finale (subota 20:00) · Nagrade: +{PLAYOFF_PRIZES.winner} / +{PLAYOFF_PRIZES.runnerUp} / +{PLAYOFF_PRIZES.semifinalist} pts
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {(() => {
                    const nextTarget = getNextPlayoffCountdownTarget(playoff, nowMs);
                    if (!nextTarget) return null;
                    return (
                      <div className="px-3.5 py-2 rounded-xl bg-[#EAD9BC] border border-[#B99C72] text-right">
                        <div className="text-[11px] text-[#5C442E] font-medium">
                          {nextTarget.label}
                        </div>
                        <div className="text-sm font-mono-nums font-bold text-[#9E2A2B] inline-flex items-center gap-1.5">
                          <Timer className="w-3.5 h-3.5" />
                          {formatCountdown(nextTarget.targetMs - nowMs)}
                        </div>
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    disabled={syncingPlayoff}
                    onClick={handleSyncPlayoff}
                    className="px-3.5 py-2 rounded-xl bg-[#EAD9BC] border border-[#B99C72] hover:border-[#9E2A2B] text-[#2A1D12] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingPlayoff ? 'animate-spin' : ''}`} />
                    {syncingPlayoff ? 'Sinhronizacija...' : 'Osveži'}
                  </button>
                </div>
              </div>

              {playoff.status === 'completed' && playoff.championClanName && (
                <div className="p-4 rounded-xl bg-[#B47B2B]/16 border border-[#B47B2B] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <ClanCrestSvg
                      config={resolveClanCrest(playoff.championClanId, playoff.championCrest)}
                      size={44}
                    />
                    <div>
                      <div className="text-xs font-bold text-[#9C6112] flex items-center gap-1.5">
                        <Trophy className="w-4 h-4 text-[#B47B2B]" />
                        Šampion Novog Sada (+{PLAYOFF_PRIZES.winner} pts & Kruna na mapi)
                      </div>
                      <button
                        type="button"
                        onClick={() => onInspectClan(playoff.championClanId)}
                        className="text-lg font-bold text-[#2A1D12] hover:text-[#9E2A2B] hover:underline text-left"
                      >
                        {playoff.championClanName}
                      </button>
                    </div>
                  </div>
                  {playoff.runnerUpClanName && (
                    <div className="text-xs text-[#4F3B27]">
                      Finalista (+{PLAYOFF_PRIZES.runnerUp} pts):{' '}
                      <span className="font-semibold text-[#2A1D12]">
                        {playoff.runnerUpClanName}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {playoff.status === 'not_held' && (
                <div className="p-4 rounded-xl bg-[#FBF3E4] border border-[#9E2A2B]/40 text-xs text-[#7F1D1D] space-y-1">
                  <div className="font-bold">Turnir se ne održava ove nedelje</div>
                  <p>{playoff.notHeldReason || 'Nema dovoljno kvalifikovanih klanova (min 2 klana sa bar 5 članova).'}</p>
                </div>
              )}

              {playoff.status === 'upcoming' && (
                <div className="p-4 rounded-xl bg-[#EAD9BC] border border-[#B99C72] text-xs text-[#4F3B27]">
                  Učesnici se zaključavaju u petak u 20:00 (po 1 najbolje rangirani klan sa bar 5 članova sa svakog fakulteta, najviše 8 klanova po poenima).
                </div>
              )}

              {playoffError && (
                <p className="text-xs text-[#9E2A2B] font-medium bg-[#FBF3E4] border border-[#9E2A2B]/40 rounded-xl px-4 py-2.5">
                  {playoffError}
                </p>
              )}

              {playoff.matches.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {(['quarterfinal', 'semifinal', 'final'] as const).map((roundKey) => {
                    const roundMatches = playoff.matches.filter((m) => m.round === roundKey);
                    const title =
                      roundKey === 'quarterfinal'
                        ? 'Četvrtfinale · Subota 18:00'
                        : roundKey === 'semifinal'
                          ? 'Polufinale · Subota 19:00'
                          : 'Veliko Finale · Subota 20:00';

                    return (
                      <div key={roundKey} className="space-y-3">
                        <div className="text-xs font-bold text-[#4F3B27]">{title}</div>
                        {roundMatches.map((m) => {
                          const statusInfo = getPlayoffMatchStatusLabel(m, nowMs);
                          const isMyMatch =
                            (Boolean(m.clanAId) && m.clanAId === myClan.id) ||
                            (Boolean(m.clanBId) && m.clanBId === myClan.id);
                          const canInspectA = Boolean(m.clanAId) && !m.clanAId.startsWith('seed_');
                          const canInspectB = Boolean(m.clanBId) && !m.clanBId.startsWith('seed_');
                          const baseRoundIso =
                            roundKey === 'quarterfinal'
                              ? playoff.qfAt
                              : roundKey === 'semifinal'
                                ? playoff.sfAt
                                : playoff.finalAt;
                          const isShiftedStart =
                            !m.bye &&
                            Boolean(m.scheduledStartAt && baseRoundIso) &&
                            new Date(m.scheduledStartAt!).getTime() >
                              new Date(baseRoundIso!).getTime();

                          return (
                            <div
                              key={m.matchId}
                              className={`p-4 rounded-xl border space-y-2.5 ${
                                isMyMatch
                                  ? 'bg-[#FBF3DC] border-[#B47B2B]'
                                  : 'bg-[#EAD9BC] border-[#C7AE88]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] text-[#6A5037]">
                                <span className="font-semibold">
                                  {m.slotLabel}
                                  {!m.bye && m.windowLabel ? (
                                    <span
                                      className={
                                        isShiftedStart
                                          ? 'text-[#9E2A2B] font-bold'
                                          : 'text-[#6A5037] font-normal'
                                      }
                                    >
                                      {' '}
                                      · {isShiftedStart ? `Pomereno: ${m.windowLabel}` : m.windowLabel}
                                    </span>
                                  ) : null}
                                </span>
                                <span className={`${statusInfo.toneClass} font-mono-nums shrink-0`}>
                                  {statusInfo.label}
                                  {typeof statusInfo.countdownMs === 'number' &&
                                  statusInfo.countdownMs > 0
                                    ? ` · ${formatCountdown(statusInfo.countdownMs)}`
                                    : ''}
                                </span>
                              </div>

                              {/* Side A */}
                              <div
                                className={`flex items-center justify-between gap-2 text-sm ${
                                  m.winnerClanId && m.winnerClanId === m.clanAId
                                    ? 'text-[#9E2A2B] font-bold'
                                    : 'text-[#2A1D12]'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {canInspectA ? (
                                    <ClanCrestSvg
                                      config={resolveClanCrest(m.clanAId, m.clanACrest)}
                                      size={22}
                                      className="shrink-0"
                                    />
                                  ) : (
                                    <div className="w-[22px] h-[22px] rounded bg-[#DFCCA8] border border-[#B99C72] shrink-0" />
                                  )}
                                  {typeof m.clanASeed === 'number' && m.clanASeed > 0 && (
                                    <span className="text-[10px] font-mono-nums font-bold text-[#7A4A0B] shrink-0">
                                      #{m.clanASeed}
                                    </span>
                                  )}
                                  {canInspectA ? (
                                    <button
                                      type="button"
                                      onClick={() => onInspectClan(m.clanAId)}
                                      className="truncate hover:underline text-left"
                                    >
                                      {m.clanAName}{' '}
                                      {m.clanAFaculty ? (
                                        <span className="text-[11px] text-[#6A5037]">
                                          ({m.clanAFaculty})
                                        </span>
                                      ) : null}
                                    </button>
                                  ) : (
                                    <span className="truncate text-[#6A5037]">{m.clanAName}</span>
                                  )}
                                </div>
                                <span className="font-mono-nums font-bold shrink-0">
                                  {m.bye ? '—' : m.scoreA}
                                </span>
                              </div>

                              {/* Side B */}
                              <div
                                className={`flex items-center justify-between gap-2 text-sm ${
                                  m.winnerClanId && m.winnerClanId === m.clanBId
                                    ? 'text-[#9E2A2B] font-bold'
                                    : 'text-[#2A1D12]'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {canInspectB ? (
                                    <ClanCrestSvg
                                      config={resolveClanCrest(m.clanBId, m.clanBCrest)}
                                      size={22}
                                      className="shrink-0"
                                    />
                                  ) : (
                                    <div className="w-[22px] h-[22px] rounded bg-[#DFCCA8] border border-[#B99C72] shrink-0" />
                                  )}
                                  {typeof m.clanBSeed === 'number' && m.clanBSeed > 0 && (
                                    <span className="text-[10px] font-mono-nums font-bold text-[#7A4A0B] shrink-0">
                                      #{m.clanBSeed}
                                    </span>
                                  )}
                                  {canInspectB ? (
                                    <button
                                      type="button"
                                      onClick={() => onInspectClan(m.clanBId)}
                                      className="truncate hover:underline text-left"
                                    >
                                      {m.clanBName}{' '}
                                      {m.clanBFaculty ? (
                                        <span className="text-[11px] text-[#6A5037]">
                                          ({m.clanBFaculty})
                                        </span>
                                      ) : null}
                                    </button>
                                  ) : (
                                    <span className="truncate text-[#6A5037]">{m.clanBName}</span>
                                  )}
                                </div>
                                <span className="font-mono-nums font-bold shrink-0">
                                  {m.bye ? '—' : m.scoreB}
                                </span>
                              </div>

                              {(m.forfeitReason || m.tiebreakHigherSeed) && (
                                <p className="text-[11px] text-[#7A4A0B] leading-snug pt-0.5">
                                  {m.forfeitReason || 'Nerešeno posle 30 min — prolazi bolje rangirani klan.'}
                                </p>
                              )}

                              {isMyMatch && m.battleId && !m.bye && (
                                <button
                                  type="button"
                                  onClick={() => enterPlayoffBattle(m.battleId!)}
                                  className="w-full mt-1 py-2 px-3 rounded-lg bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <Swords className="w-3.5 h-3.5" />
                                  Uđi u meč
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeBoardPlay && (
        <MiniGameArena
          gameType={activeBoardPlay.board.gameType}
          battleContext={{
            battleId: activeBoardPlay.battle.id,
            boardNumber: activeBoardPlay.board.boardNumber,
          }}
          contextTitle={`Tabla ${activeBoardPlay.board.boardNumber} · ${activeBoardPlay.battle.challengerClanName} vs ${activeBoardPlay.battle.defenderClanName}`}
          onFinish={handleBoardPlayFinish}
          onClose={() => setActiveBoardPlay(null)}
        />
      )}
    </div>
  );
}
