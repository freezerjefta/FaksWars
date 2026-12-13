import { useEffect, useState } from 'react';
import {
  Clock,
  Crown,
  Paintbrush,
  Play,
  Shield,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import {
  calculateBattlePoints,
  formatClanSubtitle,
  MINI_GAME_META,
  NOVI_SAD_FACULTIES,
  STUDY_YEAR_LABELS,
} from '../../shared/noviSadData';
import type {
  BattleBoardDoc,
  BattleLineupSlot,
  ClanBattleDoc,
  ClanDoc,
  ClanMemberDoc,
  PlayoffTournamentDoc,
  UserProfilePublic,
} from '../../shared/types';
import {
  acceptClanBattleChallenge,
  advancePlayoffRound,
  createClanBattleChallenge,
  fetchBattleBoards,
  fetchClanMembers,
  submitBattleBoardScore,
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
  onRefreshAll: () => Promise<void>;
  onRefreshProfile: () => Promise<void>;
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
  onRefreshAll,
  onRefreshProfile,
}: Props) {
  const [subTab, setSubTab] = useState<'battles' | 'playoff'>('battles');
  const [members, setMembers] = useState<ClanMemberDoc[]>([]);
  const [selectedBattle, setSelectedBattle] = useState<ClanBattleDoc | null>(
    battles[0] ?? null,
  );
  const [boards, setBoards] = useState<BattleBoardDoc[]>([]);
  const [defenderClanId, setDefenderClanId] = useState<string>(
    preselectedDefender?.id || '',
  );
  const [creatingBattle, setCreatingBattle] = useState(false);
  const [battleError, setBattleError] = useState('');
  const [playoffError, setPlayoffError] = useState('');
  const [activeBoardPlay, setActiveBoardPlay] = useState<{
    battle: ClanBattleDoc;
    board: BattleBoardDoc;
  } | null>(null);
  const [advancingPlayoff, setAdvancingPlayoff] = useState(false);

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

  useEffect(() => {
    fetchClanMembers(myClan.id).then(setMembers).catch(() => {});
  }, [myClan.id]);

  useEffect(() => {
    if (!selectedBattle && battles[0]) {
      setSelectedBattle(battles[0]);
    }
  }, [battles, selectedBattle]);

  useEffect(() => {
    if (!selectedBattle) {
      setBoards([]);
      return;
    }
    fetchBattleBoards(selectedBattle.id).then(setBoards).catch(() => {});
  }, [selectedBattle]);

  const isCaptain = myClan.captainId === profile.uid;
  const chosenDefender = sameFacultyRivals.find((c) => c.id === defenderClanId);

  function buildDefaultLineup(): BattleLineupSlot[] {
    const basePool =
      members.length > 0
        ? members.map((m) => ({ uid: m.uid, username: m.username }))
        : [{ uid: profile.uid, username: profile.username }];

    // Always fill 5 boards; ensure current user is included on Board 1 so they can immediately play!
    const slots: BattleLineupSlot[] = [];
    for (let i = 0; i < 5; i++) {
      const m = i === 0 ? { uid: profile.uid, username: profile.username } : basePool[i % basePool.length];
      slots.push({
        boardNumber: i + 1,
        uid: m.uid,
        username: m.username,
      });
    }
    return slots;
  }

  async function handleStartChallenge() {
    if (!chosenDefender) return;
    setCreatingBattle(true);
    setBattleError('');
    try {
      const lineup = buildDefaultLineup();
      const created = await createClanBattleChallenge({
        myProfile: profile,
        myClan,
        defenderClan: chosenDefender,
        challengerLineup: lineup,
      });
      onClearPreselected();
      await onRefreshAll();
      setSelectedBattle(created);
    } catch (err) {
      setBattleError(err instanceof Error ? err.message : 'Greška pri pokretanju bitke.');
    } finally {
      setCreatingBattle(false);
    }
  }

  async function handleAcceptBattle(battle: ClanBattleDoc) {
    setBattleError('');
    try {
      const lineup = buildDefaultLineup();
      await acceptClanBattleChallenge(battle.id, lineup);
      await onRefreshAll();
      const refreshedBoards = await fetchBattleBoards(battle.id);
      setBoards(refreshedBoards);
    } catch (err) {
      setBattleError(err instanceof Error ? err.message : 'Greška pri prihvatanju izazova.');
    }
  }

  async function handleBoardPlayFinish(res: GameFinishResult) {
    if (!activeBoardPlay) return;
    const { battle, board } = activeBoardPlay;
    const updated = await submitBattleBoardScore({
      battleId: battle.id,
      boardNumber: board.boardNumber,
      sessionId: res.sessionId,
    });
    setSelectedBattle(updated.battle);
    const refreshedBoards = await fetchBattleBoards(updated.battle.id);
    setBoards(refreshedBoards);
    await Promise.all([onRefreshProfile(), onRefreshAll()]);
  }

  async function handleAdvancePlayoff() {
    if (!playoff) return;
    setAdvancingPlayoff(true);
    setPlayoffError('');
    try {
      await advancePlayoffRound();
      await onRefreshAll();
    } catch (err) {
      setPlayoffError(
        err instanceof Error ? err.message : 'Greška pri odigravanju Playoff runde.',
      );
    } finally {
      setAdvancingPlayoff(false);
    }
  }

  const myFaculty = NOVI_SAD_FACULTIES.find((f) => f.id === myClan.facultyId);

  return (
    <div className="space-y-6">
      {/* Clan HQ Header */}
      <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-5 shadow-[0_4px_16px_rgba(42,29,18,0.08)]">
        <div className="flex items-center gap-4 min-w-0">
          <ClanCrestSvg config={myClan.crestConfig} size={68} className="shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#9E2A2B] font-semibold">
              <span>{myFaculty?.shortName}</span>
              <span>·</span>
              <span>{isCaptain ? 'Kapiten klana' : 'Član klana'}</span>
            </div>
            <h2 className="text-2xl font-bold text-[#2A1D12] truncate">{myClan.name}</h2>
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
                      <div className="text-[#2A1D12] font-semibold">
                        {formatClanSubtitle(chosenDefender.departmentName, chosenDefender.studyYear)}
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

            {/* Active & Past Faculty Battles */}
            <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-5 space-y-3 shadow-[0_4px_14px_rgba(42,29,18,0.07)]">
              <h3 className="text-sm font-bold text-[#2A1D12]">
                Bitke na {myFaculty?.shortName} ({battles.length})
              </h3>
              {battles.length === 0 ? (
                <p className="text-xs text-[#6A5037] py-6 text-center">
                  Nema aktivnih bitaka. Pokreni prvu bitku iznad!
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                  {battles.map((b) => {
                    const isSelected = selectedBattle?.id === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedBattle(b)}
                        className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                          isSelected
                            ? 'bg-[#B47B2B]/14 border-[#9E2A2B]'
                            : 'bg-[#EAD9BC] border-[#C7AE88] hover:border-[#7C5D3E]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs text-[#5C442E] mb-1">
                          <span>
                            {b.status === 'completed'
                              ? 'Završena'
                              : b.status === 'pending_accept'
                                ? 'Čeka prihvatanje'
                                : 'Aktivna · Rok 24h'}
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

          {/* Right: 5-Board Detail View */}
          <div className="lg:col-span-7 bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-6 space-y-5 shadow-[0_4px_14px_rgba(42,29,18,0.07)]">
            {!selectedBattle ? (
              <div className="py-20 text-center text-sm text-[#6A5037]">
                Izaberi bitku sa leve strane ili pokreni novi 5v5 izazov.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D5C09D] pb-4">
                  <div>
                    <div className="text-xs text-[#9E2A2B] font-semibold">
                      Asinhroni 5v5 Best-of-5 · {selectedBattle.status === 'completed' ? 'Završeno' : 'U toku'}
                    </div>
                    <h3 className="text-xl font-bold text-[#2A1D12] mt-0.5">
                      {selectedBattle.challengerClanName} vs {selectedBattle.defenderClanName}
                    </h3>
                    <p className="text-xs text-[#5C442E]">
                      {selectedBattle.challengerSubtitle} · protiv · {selectedBattle.defenderSubtitle}
                    </p>
                  </div>
                  <div className="text-right font-mono-nums">
                    <div className="text-3xl font-bold text-[#9E2A2B]">
                      {selectedBattle.challengerScore} : {selectedBattle.defenderScore}
                    </div>
                    {selectedBattle.status === 'completed' && (
                      <div className="text-xs text-[#285E3A] font-semibold">
                        Pobednik +{selectedBattle.pointsAwarded} pts
                      </div>
                    )}
                  </div>
                </div>

                {selectedBattle.status === 'pending_accept' &&
                  selectedBattle.defenderClanId === myClan.id && (
                    <div className="p-4 rounded-xl bg-[#B47B2B]/14 border border-[#B47B2B] flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm text-[#2A1D12] font-medium">
                        Primili ste izazov! Rasporedi 5 tabli i započni meč.
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAcceptBattle(selectedBattle)}
                        className="px-4 py-2 rounded-xl bg-[#9E2A2B] text-[#FAF3E6] font-semibold text-xs hover:bg-[#822021]"
                      >
                        Prihvati Izazov
                      </button>
                    </div>
                  )}

                <div className="space-y-3">
                  {boards.map((board) => {
                    const gameMeta = MINI_GAME_META[board.gameType];
                    const mySide: 'challenger' | 'defender' | null =
                      selectedBattle.challengerClanId === myClan.id
                        ? 'challenger'
                        : selectedBattle.defenderClanId === myClan.id
                          ? 'defender'
                          : null;
                    const isMyBoard =
                      mySide === 'challenger'
                        ? board.challengerUserId === profile.uid
                        : mySide === 'defender'
                          ? board.defenderUserId === profile.uid
                          : false;

                    const alreadyPlayedMySide =
                      mySide === 'challenger'
                        ? board.status === 'challenger_done' || board.status === 'resolved'
                        : mySide === 'defender'
                          ? board.status === 'defender_done' || board.status === 'resolved'
                          : true;

                    const canPlay =
                      selectedBattle.status === 'active' &&
                      mySide !== null &&
                      isMyBoard &&
                      !alreadyPlayedMySide;

                    return (
                      <div
                        key={board.boardNumber}
                        className="p-4 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs text-[#6A5037]">
                            <span className="font-mono-nums font-bold text-[#9E2A2B]">
                              Tabla {board.boardNumber}
                            </span>
                            <span>·</span>
                            <span className="font-semibold text-[#2A1D12]">{gameMeta.title}</span>
                          </div>
                          <div className="text-xs text-[#4F3B27]">
                            {board.challengerUsername} ({board.challengerPoints} pts
                            {board.challengerTimeMs > 0
                              ? ` / ${(board.challengerTimeMs / 1000).toFixed(2)}s`
                              : ''}
                            ) vs {board.defenderUsername} ({board.defenderPoints} pts
                            {board.defenderTimeMs > 0
                              ? ` / ${(board.defenderTimeMs / 1000).toFixed(2)}s`
                              : ''}
                            )
                          </div>
                        </div>

                        <div className="shrink-0">
                          {board.status === 'resolved' ? (
                            <span
                              className={`text-xs font-bold ${
                                board.winnerSide === mySide
                                  ? 'text-[#285E3A]'
                                  : mySide
                                    ? 'text-[#9E2A2B]'
                                    : 'text-[#9C6112]'
                              }`}
                            >
                              {board.winnerSide === 'challenger'
                                ? `Pobeda: ${board.challengerUsername}`
                                : `Pobeda: ${board.defenderUsername}`}
                            </span>
                          ) : canPlay ? (
                            <button
                              type="button"
                              onClick={() =>
                                setActiveBoardPlay({
                                  battle: selectedBattle,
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
                              {alreadyPlayedMySide ? 'Čeka se rival' : 'Zaključano'}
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

      {subTab === 'playoff' && playoff && (
        <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-6 space-y-6 shadow-[0_4px_16px_rgba(42,29,18,0.08)]">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D5C09D] pb-4">
            <div>
              <div className="text-xs text-[#9C6112] font-semibold flex items-center gap-1.5">
                <Crown className="w-4 h-4 fill-[#D99B26]" />
                Svake subote · Playoff #1 klanova fakulteta
              </div>
              <h3 className="text-2xl font-bold text-[#2A1D12] mt-1">{playoff.weekLabel}</h3>
              <p className="text-xs text-[#5C442E]">
                Četvrtfinale (12:00–14:30) → Polufinale (15:30–18:00) → Finale (19:30–22:00)
              </p>
            </div>

            {playoff.status === 'completed' ? (
              <div className="px-4 py-2.5 rounded-xl bg-[#B47B2B]/16 border border-[#B47B2B] text-[#7A4A0B] text-sm font-bold flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#B47B2B]" />
                Šampion Novog Sada: {playoff.championClanName}
              </div>
            ) : (
              <button
                type="button"
                disabled={advancingPlayoff}
                onClick={handleAdvancePlayoff}
                className="px-5 py-2.5 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-xs transition-colors disabled:opacity-50"
              >
                {advancingPlayoff ? 'Odigravanje runde...' : 'Odigraj Sledeću Playoff Rundu'}
              </button>
            )}
          </div>

          {playoffError && (
            <p className="text-xs text-[#9E2A2B] font-medium bg-[#FBF3E4] border border-[#9E2A2B]/40 rounded-xl px-4 py-2.5">
              {playoffError}
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {(['quarterfinal', 'semifinal', 'final'] as const).map((roundKey) => {
              const roundMatches = playoff.matches.filter((m) => m.round === roundKey);
              const title =
                roundKey === 'quarterfinal'
                  ? 'Četvrtfinale (12:00–14:30)'
                  : roundKey === 'semifinal'
                    ? 'Polufinale (15:30–18:00)'
                    : 'Veliko Finale (19:30–22:00)';
              return (
                <div key={roundKey} className="space-y-3">
                  <div className="text-xs font-bold text-[#4F3B27]">{title}</div>
                  {roundMatches.map((m) => (
                    <div
                      key={m.matchId}
                      className="p-4 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] space-y-2"
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#6A5037]">
                        <span>{m.slotLabel}</span>
                        <span>{m.status === 'completed' ? 'Završeno' : m.status === 'live' ? 'U toku' : 'Zakazano'}</span>
                      </div>
                      <div
                        className={`flex items-center justify-between text-sm ${
                          m.winnerClanId && m.winnerClanId === m.clanAId
                            ? 'text-[#9E2A2B] font-bold'
                            : 'text-[#2A1D12]'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 shrink-0" />
                          {m.clanAName} {m.clanAFaculty ? `(${m.clanAFaculty})` : ''}
                        </span>
                        <span className="font-mono-nums font-bold">{m.scoreA}</span>
                      </div>
                      <div
                        className={`flex items-center justify-between text-sm ${
                          m.winnerClanId && m.winnerClanId === m.clanBId
                            ? 'text-[#9E2A2B] font-bold'
                            : 'text-[#2A1D12]'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 shrink-0" />
                          {m.clanBName} {m.clanBFaculty ? `(${m.clanBFaculty})` : ''}
                        </span>
                        <span className="font-mono-nums font-bold">{m.scoreB}</span>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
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
