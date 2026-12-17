import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  EyeOff,
  Play,
  RotateCcw,
  ShieldAlert,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import {
  BATTLE_END_GRACE_MS,
  BATTLE_MIN_START_REMAINING_MS,
  getCanonicalPairId,
  MINI_GAME_META,
} from '../../shared/noviSadData';
import type {
  BattleBoardDoc,
  DuelRecordDoc,
  FriendlyDuelDoc,
  UserProfilePublic,
} from '../../shared/types';
import {
  acceptFriendlyDuel,
  cancelFriendlyDuel,
  createFriendlyDuel,
  declineFriendlyDuel,
  finalizeFriendlyDuel,
  subscribeFriendlyDuel,
  subscribeFriendlyDuelBoards,
  submitFriendlyDuelBoardScore,
} from '../services/firestoreService';
import { AvatarBadge } from './AvatarBadge';
import { MiniGameArena, type GameFinishResult } from './games/MiniGameArena';

interface Props {
  initialDuel: FriendlyDuelDoc;
  profile: UserProfilePublic;
  duelRecords: DuelRecordDoc[];
  onSwitchDuel: (duel: FriendlyDuelDoc) => void;
  onClose: () => void;
}

function formatDurationMs(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function FriendlyDuelModal({
  initialDuel,
  profile,
  duelRecords,
  onSwitchDuel,
  onClose,
}: Props) {
  const [duel, setDuel] = useState<FriendlyDuelDoc>(initialDuel);
  const [boards, setBoards] = useState<BattleBoardDoc[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [playingBoard, setPlayingBoard] = useState<BattleBoardDoc | null>(null);
  const [autoFinalizeAttempted, setAutoFinalizeAttempted] = useState(false);

  useEffect(() => {
    setDuel(initialDuel);
    setBoards([]);
    setErrorMsg('');
    setAutoFinalizeAttempted(false);
  }, [initialDuel]);

  useEffect(() => {
    const unsubDuel = subscribeFriendlyDuel(initialDuel.id, (live) => {
      if (live) setDuel(live);
    });
    const unsubBoards = subscribeFriendlyDuelBoards(initialDuel.id, (liveBoards) => {
      setBoards(liveBoards);
    });
    return () => {
      unsubDuel();
      unsubBoards();
    };
  }, [initialDuel.id]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (playingBoard) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playingBoard, onClose]);

  const endsAtMs =
    typeof duel.endsAtMs === 'number'
      ? duel.endsAtMs
      : duel.endsAt
        ? new Date(duel.endsAt).getTime()
        : 0;
  const inviteExpiresAtMs =
    typeof duel.inviteExpiresAtMs === 'number'
      ? duel.inviteExpiresAtMs
      : new Date(duel.inviteExpiresAt).getTime();

  useEffect(() => {
    if (autoFinalizeAttempted) return;
    const shouldFinalizePending =
      duel.status === 'pending' && inviteExpiresAtMs > 0 && nowMs >= inviteExpiresAtMs;
    const shouldFinalizeActive =
      duel.status === 'active' &&
      endsAtMs > 0 &&
      nowMs >= endsAtMs + BATTLE_END_GRACE_MS;

    if (!shouldFinalizePending && !shouldFinalizeActive) return;

    setAutoFinalizeAttempted(true);
    finalizeFriendlyDuel(duel.id)
      .then((res) => {
        setDuel(res.duel);
        if (res.boards.length > 0) setBoards(res.boards);
      })
      .catch(() => {
        // Ignore silent auto-finalize error; user can retry action manually
      });
  }, [autoFinalizeAttempted, duel.id, duel.status, endsAtMs, inviteExpiresAtMs, nowMs]);

  const isChallenger = profile.uid === duel.challengerUid;
  const isDefender = profile.uid === duel.defenderUid;
  const opponentUid = isChallenger ? duel.defenderUid : duel.challengerUid;
  const opponentUsername = isChallenger ? duel.defenderUsername : duel.challengerUsername;

  const pairId = duel.pairId || getCanonicalPairId(duel.challengerUid, duel.defenderUid);
  const record = duelRecords.find((r) => r.id === pairId);
  const myRecordWins = record
    ? record.uidA === profile.uid
      ? record.winsA
      : record.winsB
    : 0;
  const oppRecordWins = record
    ? record.uidA === profile.uid
      ? record.winsB
      : record.winsA
    : 0;
  const recordDraws = record?.draws ?? 0;

  const remainingActiveMs = Math.max(0, endsAtMs - nowMs);
  const remainingInviteMs = Math.max(0, inviteExpiresAtMs - nowMs);
  const canStartNewBoard =
    duel.status === 'active' && remainingActiveMs >= BATTLE_MIN_START_REMAINING_MS;

  async function handleAccept() {
    setBusyAction(true);
    setErrorMsg('');
    try {
      const res = await acceptFriendlyDuel(duel.id);
      setDuel(res.duel);
      if (res.boards.length > 0) setBoards(res.boards);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Prihvatanje duela nije uspelo.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDecline() {
    setBusyAction(true);
    setErrorMsg('');
    try {
      const res = await declineFriendlyDuel(duel.id);
      setDuel(res.duel);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Odbijanje duela nije uspelo.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCancel() {
    setBusyAction(true);
    setErrorMsg('');
    try {
      const res = await cancelFriendlyDuel(duel.id);
      setDuel(res.duel);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Otkazivanje poziva nije uspelo.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRematch() {
    setBusyAction(true);
    setErrorMsg('');
    try {
      const created = await createFriendlyDuel(opponentUid);
      onSwitchDuel(created.duel);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Slanje revanša nije uspelo.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleBoardGameFinish(res: GameFinishResult) {
    if (!playingBoard) return;
    const submitted = await submitFriendlyDuelBoardScore({
      duelId: duel.id,
      boardNumber: playingBoard.boardNumber,
      sessionId: res.sessionId,
    });
    setDuel(submitted.duel);
    setBoards((prev) =>
      prev.some((b) => b.boardNumber === submitted.board.boardNumber)
        ? prev.map((b) => (b.boardNumber === submitted.board.boardNumber ? submitted.board : b))
        : prev,
    );
  }

  const finishedStatus =
    duel.status === 'completed' ||
    duel.status === 'expired' ||
    duel.status === 'declined' ||
    duel.status === 'cancelled';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B120A]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={() => {
        if (!playingBoard) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl bg-[#F5ECD9] border-2 border-[#B99C72] rounded-2xl overflow-hidden my-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#C7AE88] bg-[#EAD9BC]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#9E2A2B]/15 border border-[#9E2A2B]/40 flex items-center justify-center text-[#9E2A2B] shrink-0">
              <Swords className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[#2A1D12] truncate">
                Prijateljski duel 1v1
              </h2>
              <p className="text-[11px] font-semibold text-[#9E2A2B]">
                Prijateljski duel — ne računa se za poene
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#5C442E] hover:text-[#2A1D12] hover:bg-[#DFCCA8] transition-colors"
            aria-label="Zatvori duel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Zero-impact notice */}
          <div className="px-3.5 py-2.5 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex items-center gap-2.5 text-xs text-[#4F3B27]">
            <ShieldAlert className="w-4 h-4 text-[#9E2A2B] shrink-0" />
            <span>
              <strong>Prijateljski duel — ne računa se za poene</strong>, XP, statistiku mini-igara,
              klan, fakultet ni playoff. Pamti se samo vaš međusobni skor.
            </span>
          </div>

          {/* Matchup & Live Scoreboard */}
          <div className="p-4 rounded-2xl bg-[#EAD9BC] border border-[#B99C72] space-y-3">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarBadge
                  config={duel.challengerAvatarConfig}
                  username={duel.challengerUsername}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#2A1D12] truncate">
                    {duel.challengerUsername}
                  </div>
                  <div className="text-[11px] text-[#6A5037]">
                    {duel.challengerUid === profile.uid ? 'Ti · Izazivač' : 'Izazivač'}
                  </div>
                </div>
              </div>

              <div className="text-center px-3 py-1.5 rounded-xl bg-[#F5ECD9] border border-[#B99C72]">
                <div className="font-mono-nums text-xl font-extrabold text-[#2A1D12]">
                  {duel.challengerScore} : {duel.defenderScore}
                </div>
                <div className="text-[10px] text-[#6A5037] uppercase tracking-wide">
                  Table (Best of 5)
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 min-w-0 text-right">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#2A1D12] truncate">
                    {duel.defenderUsername}
                  </div>
                  <div className="text-[11px] text-[#6A5037]">
                    {duel.defenderUid === profile.uid ? 'Ti · Pozvani' : 'Pozvani'}
                  </div>
                </div>
                <AvatarBadge
                  config={duel.defenderAvatarConfig}
                  username={duel.defenderUsername}
                  size="md"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#C7AE88] text-xs">
              <span className="text-[#4F3B27] font-medium">
                Međusobni skor ({profile.username} vs {opponentUsername}):{' '}
                <strong className="font-mono-nums text-[#9E2A2B]">
                  {myRecordWins} – {oppRecordWins}
                </strong>
                {recordDraws > 0 ? ` (${recordDraws} nerešeno)` : ''}
              </span>

              {duel.status === 'pending' && (
                <span className="inline-flex items-center gap-1 font-mono-nums text-[#9C6112] font-semibold">
                  <Clock className="w-3.5 h-3.5" />
                  Poziv važi još: {formatDurationMs(remainingInviteMs)}
                </span>
              )}

              {duel.status === 'active' && (
                <span className="inline-flex items-center gap-1 font-mono-nums text-[#9E2A2B] font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  Preostalo: {formatDurationMs(remainingActiveMs)}
                </span>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#9E2A2B]/12 border border-[#9E2A2B]/40 text-xs font-semibold text-[#7F1D1D]">
              {errorMsg}
            </div>
          )}

          {/* Pending invite actions */}
          {duel.status === 'pending' && (
            <div className="p-4 rounded-xl bg-[#FBF5E8] border border-[#C7AE88] space-y-3">
              {isDefender ? (
                <>
                  <p className="text-sm text-[#2A1D12] font-medium">
                    <strong>{duel.challengerUsername}</strong> te izaziva na prijateljski duel 1v1
                    (svih 5 mini-igara, 30 minuta od prihvatanja).
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleAccept}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-[#285E3A] hover:bg-[#1F4A2E] text-[#FAF3E6] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" /> Prihvati duel
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleDecline}
                      className="py-2.5 px-4 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#7F1D1D] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <X className="w-4 h-4" /> Odbij
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#4F3B27]">
                    Čeka se da <strong>{duel.defenderUsername}</strong> prihvati poziv (ističe za 24h).
                  </p>
                  {isChallenger && (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleCancel}
                      className="px-3.5 py-2 rounded-lg bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#7F1D1D] text-xs font-semibold disabled:opacity-50"
                    >
                      Otkaži poziv
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Final summary & Rematch */}
          {duel.status === 'completed' && (
            <div className="p-4 rounded-xl bg-[#FBF5E8] border border-[#B47B2B] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Trophy className="w-6 h-6 text-[#9C6112] shrink-0" />
                  <div>
                    <div className="text-base font-bold text-[#2A1D12]">
                      {duel.winnerUid === profile.uid
                        ? 'Pobedio si u prijateljskom duelu!'
                        : duel.winnerUid
                          ? `${opponentUsername} je pobedio!`
                          : 'Duel je završen nerešeno!'}
                    </div>
                    <div className="text-xs text-[#5C442E] font-mono-nums">
                      Ukupni poeni: {duel.challengerTotalPoints ?? 0} vs {duel.defenderTotalPoints ?? 0} · Vreme:{' '}
                      {((duel.challengerTotalTimeMs ?? 0) / 1000).toFixed(1)}s vs{' '}
                      {((duel.defenderTotalTimeMs ?? 0) / 1000).toFixed(1)}s
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleRematch}
                  className="px-4 py-2 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Revanš
                </button>
              </div>
            </div>
          )}

          {(duel.status === 'expired' ||
            duel.status === 'declined' ||
            duel.status === 'cancelled') && (
            <div className="p-4 rounded-xl bg-[#FBF5E8] border border-[#C7AE88] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#5C442E]">
                {duel.status === 'expired'
                  ? 'Poziv za prijateljski duel je istekao posle 24 sata.'
                  : duel.status === 'declined'
                    ? 'Poziv za prijateljski duel je odbijen.'
                    : 'Poziv za prijateljski duel je otkazan.'}
              </span>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleRematch}
                className="px-4 py-2 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Izazovi ponovo
              </button>
            </div>
          )}

          {/* 5 Boards */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#6A5037]">
              <span>Svih 5 tabli — svaki igrač igra sve igre</span>
              {duel.status === 'active' && !canStartNewBoard && remainingActiveMs > 0 && (
                <span className="text-[#9E2A2B] font-semibold">
                  Manje od 20s do kraja — nove igre zaključane
                </span>
              )}
            </div>

            {boards.map((board) => {
              const meta = MINI_GAME_META[board.gameType];
              const myDone = isChallenger
                ? board.status === 'challenger_done' || board.status === 'resolved'
                : board.status === 'defender_done' || board.status === 'resolved';
              const oppDone = isChallenger
                ? board.status === 'defender_done' || board.status === 'resolved'
                : board.status === 'challenger_done' || board.status === 'resolved';

              const canPlay = duel.status === 'active' && !myDone && canStartNewBoard;
              const myPts = isChallenger ? board.challengerPoints : board.defenderPoints;
              const oppPts = isChallenger ? board.defenderPoints : board.challengerPoints;
              const myWon =
                board.status === 'resolved' &&
                board.winnerSide !== 'draw' &&
                ((isChallenger && board.winnerSide === 'challenger') ||
                  (isDefender && board.winnerSide === 'defender'));
              const oppWon =
                board.status === 'resolved' &&
                board.winnerSide !== 'draw' &&
                ((isChallenger && board.winnerSide === 'defender') ||
                  (isDefender && board.winnerSide === 'challenger'));

              return (
                <div
                  key={board.boardNumber}
                  className="p-3.5 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono-nums font-bold text-[#9E2A2B]">
                        Tabla {board.boardNumber}
                      </span>
                      <span className="text-sm font-bold text-[#2A1D12]">{meta.title}</span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5C442E]">
                      {board.status === 'resolved' ? (
                        <>
                          <span className="font-mono-nums">
                            Ti: <strong className="text-[#2A1D12]">{myPts}</strong> pts ·{' '}
                            {opponentUsername}:{' '}
                            <strong className="text-[#2A1D12]">{oppPts}</strong> pts
                          </span>
                          <span
                            className={`font-bold ${
                              myWon
                                ? 'text-[#285E3A]'
                                : oppWon
                                  ? 'text-[#9E2A2B]'
                                  : 'text-[#6A5037]'
                            }`}
                          >
                            {myWon ? 'Osvojena tabla' : oppWon ? 'Izgubljena tabla' : 'Nerešeno'}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1">
                            {myDone ? (
                              <>
                                <EyeOff className="w-3 h-3 text-[#285E3A]" />
                                <span className="text-[#285E3A] font-semibold">
                                  Ti: odigrano (skriveno)
                                </span>
                              </>
                            ) : (
                              <span>Ti: čeka igranje</span>
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            {oppDone ? (
                              <>
                                <EyeOff className="w-3 h-3 text-[#9C6112]" />
                                <span className="text-[#9C6112] font-semibold">
                                  {opponentUsername}: odigrao (skriveno)
                                </span>
                              </>
                            ) : (
                              <span>{opponentUsername}: još nije igrao</span>
                            )}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0">
                    {canPlay ? (
                      <button
                        type="button"
                        onClick={() => setPlayingBoard(board)}
                        className="px-4 py-2 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-bold flex items-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" /> Igraj
                      </button>
                    ) : myDone && board.status !== 'resolved' ? (
                      <span className="text-xs font-semibold text-[#285E3A]">Predato</span>
                    ) : finishedStatus && board.status !== 'resolved' ? (
                      <span className="text-xs text-[#73593E]">Zatvoreno</span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {playingBoard && (
        <MiniGameArena
          gameType={playingBoard.gameType}
          battleContext={{ duelId: duel.id, boardNumber: playingBoard.boardNumber }}
          contextTitle={`Prijateljski duel · Tabla ${playingBoard.boardNumber}`}
          onFinish={handleBoardGameFinish}
          onClose={() => setPlayingBoard(null)}
        />
      )}
    </div>
  );
}
