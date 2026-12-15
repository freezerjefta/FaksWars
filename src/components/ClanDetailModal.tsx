import { useEffect, useState } from 'react';
import { Crown, Shield, Swords, Trophy, Users, X } from 'lucide-react';
import {
  formatClanSubtitle,
  NOVI_SAD_FACULTIES,
} from '../../shared/noviSadData';
import type {
  ClanBattleDoc,
  ClanDoc,
  ClanMemberDoc,
  UserProfilePublic,
} from '../../shared/types';
import {
  fetchClanMembers,
  fetchClanRecentBattles,
  subscribeClan,
} from '../services/firestoreService';
import { AvatarBadge } from './AvatarBadge';
import { ClanCrestSvg } from './ClanCrestSvg';

interface Props {
  clan: ClanDoc;
  userProfile: UserProfilePublic | null;
  isAuthenticated: boolean;
  onChallengeClan: (defenderClan: ClanDoc) => void;
  onClose: () => void;
}

const BATTLE_STATUS_LABELS: Record<ClanBattleDoc['status'], string> = {
  lineup: 'Biranje tabli',
  active: 'U toku',
  completed: 'Završena',
  expired: 'Istekla',
  cancelled: 'Otkazana',
};

export function ClanDetailModal({
  clan: initialClan,
  userProfile,
  isAuthenticated,
  onChallengeClan,
  onClose,
}: Props) {
  const [liveClan, setLiveClan] = useState<ClanDoc>(initialClan);
  const [members, setMembers] = useState<ClanMemberDoc[]>([]);
  const [recentBattles, setRecentBattles] = useState<ClanBattleDoc[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(isAuthenticated);

  useEffect(() => {
    setLiveClan(initialClan);
    const unsub = subscribeClan(initialClan.id, (updated) => {
      if (updated) setLiveClan(updated);
    });
    return () => {
      unsub();
    };
  }, [initialClan]);

  useEffect(() => {
    if (!isAuthenticated) {
      setMembers([]);
      setRecentBattles([]);
      setLoadingDetails(false);
      return;
    }

    let cancelled = false;
    setLoadingDetails(true);
    Promise.all([
      fetchClanMembers(initialClan.id).catch(() => [] as ClanMemberDoc[]),
      fetchClanRecentBattles(initialClan.id, initialClan.facultyId).catch(
        () => [] as ClanBattleDoc[],
      ),
    ])
      .then(([m, b]) => {
        if (cancelled) return;
        const sortedMembers = [...m].sort((a, bMem) => {
          if (a.role !== bMem.role) return a.role === 'captain' ? -1 : 1;
          return (bMem.level ?? 1) - (a.level ?? 1);
        });
        setMembers(sortedMembers);
        setRecentBattles(b);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetails(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialClan.id, initialClan.facultyId, isAuthenticated]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const faculty = NOVI_SAD_FACULTIES.find((f) => f.id === liveClan.facultyId);
  const isMyClan = userProfile?.clanId === liveClan.id;
  const canChallenge =
    Boolean(userProfile) &&
    !isMyClan &&
    userProfile?.facultyId === liveClan.facultyId;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B120B]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Pregled klana ${liveClan.name}`}
    >
      <div className="w-full max-w-3xl bg-[#F5ECD9] border border-[#B99C72] rounded-2xl shadow-[0_20px_50px_rgba(27,18,11,0.35)] overflow-hidden my-auto max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="bg-[#EAD9BC] border-b border-[#B99C72] p-5 sm:p-6 flex items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <ClanCrestSvg config={liveClan.crestConfig} size={68} className="shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#9E2A2B]">
                <span>{faculty?.name ?? liveClan.facultyId.toUpperCase()}</span>
                {isMyClan && (
                  <>
                    <span>·</span>
                    <span className="text-[#285E3A]">Tvoj klan</span>
                  </>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#2A1D12] truncate mt-0.5">
                {liveClan.name}
              </h2>
              <p className="text-xs sm:text-sm text-[#5C442E]">
                {formatClanSubtitle(liveClan.departmentName, liveClan.studyYear)}
              </p>
              <div className="flex flex-wrap items-center gap-4 mt-2 text-xs font-mono-nums text-[#4F3B27]">
                <span className="text-[#9E2A2B] font-bold flex items-center gap-1">
                  <Trophy className="w-3.5 h-3.5" /> {liveClan.points} pts
                </span>
                <span>
                  {liveClan.wins}W / {liveClan.losses}L
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-[#6A5037]" /> {liveClan.memberCount} članova
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-[#F5ECD9] border border-[#B99C72] text-[#4F3B27] hover:text-[#9E2A2B] hover:border-[#9E2A2B] transition-colors shrink-0"
            aria-label="Zatvori pregled klana"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {canChallenge && (
            <div className="p-4 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#4F3B27]">
                Klan sa tvog fakulteta — spreman za 5v5 izazov.
              </div>
              <button
                type="button"
                onClick={() => {
                  onChallengeClan(liveClan);
                  onClose();
                }}
                className="px-4 py-2.5 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Swords className="w-4 h-4" />
                Izazovi na bitku
              </button>
            </div>
          )}

          {!isAuthenticated ? (
            <div className="p-5 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] text-center text-sm text-[#5C442E]">
              Prijavi se putem Google naloga da vidiš listu članova i poslednjih 10 bitaka ovog klana.
            </div>
          ) : loadingDetails ? (
            <div className="py-8 text-center text-sm text-[#6A5037]">
              Učitavanje članova i istorije bitaka...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Members List */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[#2A1D12] flex items-center gap-2 border-b border-[#D5C09D] pb-2">
                  <Users className="w-4 h-4 text-[#9E2A2B]" />
                  Članovi klana ({members.length})
                </h3>
                {members.length === 0 ? (
                  <p className="text-xs text-[#6A5037] py-4">
                    {liveClan.isStarterRival
                      ? 'Starter rival bot tim (5 unapred pripremljenih igrača).'
                      : 'Nema registrovanih članova.'}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                    {members.map((m) => (
                      <div
                        key={m.uid}
                        className="p-2.5 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <AvatarBadge
                            config={m.avatarConfig}
                            username={m.username}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-[#2A1D12] truncate">
                                {m.username}
                              </span>
                              {m.role === 'captain' && (
                                <Crown
                                  className="w-3.5 h-3.5 text-[#B47B2B] fill-[#D99B26] shrink-0"
                                  aria-label="Kapiten"
                                />
                              )}
                            </div>
                            <div className="text-[11px] text-[#5C442E]">
                              {m.role === 'captain' ? 'Kapiten' : 'Član'}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-mono-nums font-bold text-[#9E2A2B] shrink-0">
                          Nivo {m.level ?? 1}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Last 10 Battles */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[#2A1D12] flex items-center gap-2 border-b border-[#D5C09D] pb-2">
                  <Shield className="w-4 h-4 text-[#9E2A2B]" />
                  Poslednjih 10 bitaka
                </h3>
                {recentBattles.length === 0 ? (
                  <p className="text-xs text-[#6A5037] py-4">
                    Ovaj klan još nema odigranih bitaka.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                    {recentBattles.map((b) => {
                      const isChallenger = b.challengerClanId === liveClan.id;
                      const opponentName = isChallenger
                        ? b.defenderClanName
                        : b.challengerClanName;
                      const myScore = isChallenger ? b.challengerScore : b.defenderScore;
                      const oppScore = isChallenger ? b.defenderScore : b.challengerScore;
                      const won = b.status === 'completed' && b.winnerClanId === liveClan.id;
                      const lost =
                        b.status === 'completed' &&
                        Boolean(b.winnerClanId) &&
                        b.winnerClanId !== liveClan.id;

                      return (
                        <div
                          key={b.id}
                          className="p-2.5 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#2A1D12] truncate">
                              vs {opponentName}
                            </div>
                            <div className="text-[11px] text-[#6A5037] mt-0.5">
                              {BATTLE_STATUS_LABELS[b.status] ?? b.status}
                              {won && (
                                <span className="text-[#285E3A] font-semibold">
                                  {' '}
                                  · Pobeda (+{b.pointsAwarded} pts)
                                </span>
                              )}
                              {lost && (
                                <span className="text-[#9E2A2B] font-semibold"> · Poraz</span>
                              )}
                            </div>
                          </div>
                          <span className="font-mono-nums font-bold text-sm text-[#2A1D12] shrink-0">
                            {myScore} : {oppScore}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
