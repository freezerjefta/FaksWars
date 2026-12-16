import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Crown,
  Shield,
  Swords,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  formatClanSubtitle,
  NOVI_SAD_FACULTIES,
} from '../../shared/noviSadData';
import type {
  ClanBattleDoc,
  ClanDoc,
  ClanMemberDoc,
  FriendshipDoc,
  UserProfilePublic,
} from '../../shared/types';
import {
  acceptFriendRequest,
  fetchClanMembers,
  fetchClanRecentBattles,
  removeFriendship,
  sendFriendRequest,
  subscribeClan,
  subscribeMyFriendships,
  syncClanMembersOnServer,
} from '../services/firestoreService';
import {
  formatFriendActionError,
  resolveMemberFriendshipState,
} from '../utils/friendshipUi';
import { AvatarBadge } from './AvatarBadge';
import { ClanCrestSvg } from './ClanCrestSvg';

interface Props {
  clan: ClanDoc;
  userProfile: UserProfilePublic | null;
  isAuthenticated: boolean;
  onChallengeClan: (defenderClan: ClanDoc) => void;
  onClanSynced?: (clan: ClanDoc) => void;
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
  onClanSynced,
  onClose,
}: Props) {
  const [liveClan, setLiveClan] = useState<ClanDoc>(initialClan);
  const [members, setMembers] = useState<ClanMemberDoc[]>([]);
  const [recentBattles, setRecentBattles] = useState<ClanBattleDoc[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(isAuthenticated);
  const [friendships, setFriendships] = useState<FriendshipDoc[]>([]);
  const [selectedMember, setSelectedMember] = useState<ClanMemberDoc | null>(null);
  const [friendActionLoading, setFriendActionLoading] = useState(false);
  const [friendError, setFriendError] = useState<string | null>(null);
  const onClanSyncedRef = useRef(onClanSynced);
  onClanSyncedRef.current = onClanSynced;

  const myUid = userProfile?.uid ?? null;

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
    setSelectedMember(null);
    setFriendError(null);
  }, [initialClan.id]);

  useEffect(() => {
    if (!isAuthenticated || !myUid) {
      setFriendships([]);
      return;
    }

    const unsub = subscribeMyFriendships(
      myUid,
      (list) => {
        setFriendships(list);
      },
      (err) => {
        setFriendError(formatFriendActionError(err, 'load'));
      },
    );

    return () => {
      unsub();
    };
  }, [isAuthenticated, myUid]);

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
      initialClan.isStarterRival
        ? Promise.resolve(null)
        : syncClanMembersOnServer(initialClan.id).catch(() => null),
      fetchClanMembers(initialClan.id).catch(() => [] as ClanMemberDoc[]),
      fetchClanRecentBattles(initialClan.id, initialClan.facultyId).catch(
        () => [] as ClanBattleDoc[],
      ),
    ])
      .then(([synced, m, b]) => {
        if (cancelled) return;
        const resolvedMembers =
          synced && synced.members.length >= m.length ? synced.members : m;
        if (synced?.clan) {
          setLiveClan(synced.clan);
          if (synced.clan.memberCount !== initialClan.memberCount) {
            onClanSyncedRef.current?.(synced.clan);
          }
        }
        const sortedMembers = [...resolvedMembers].sort((a, bMem) => {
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
  }, [initialClan.id, initialClan.facultyId, initialClan.isStarterRival, isAuthenticated]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedMember) {
          setSelectedMember(null);
          setFriendError(null);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, selectedMember]);

  const memberFriendshipState = useMemo(() => {
    if (!selectedMember) return null;
    return resolveMemberFriendshipState(myUid, selectedMember.uid, friendships);
  }, [friendships, myUid, selectedMember]);

  const selectedFriendship = memberFriendshipState?.friendship ?? null;

  useEffect(() => {
    setFriendError(null);
  }, [selectedMember?.uid, memberFriendshipState?.kind]);

  const handleSendFriendRequest = async () => {
    if (!myUid || !selectedMember || friendActionLoading) return;
    if (selectedMember.uid === myUid) return;
    if (selectedFriendship) {
      if (selectedFriendship.status === 'accepted') {
        setFriendError('Već ste prijatelji.');
      } else if (selectedFriendship.requesterId === myUid) {
        setFriendError('Zahtev je već poslat.');
      } else {
        setFriendError('Ovaj član ti je već poslao zahtev — klikni „Prihvati zahtev“.');
      }
      return;
    }

    setFriendActionLoading(true);
    setFriendError(null);
    try {
      await sendFriendRequest(myUid, selectedMember.uid);
    } catch (err) {
      setFriendError(formatFriendActionError(err, 'send', selectedFriendship, myUid));
    } finally {
      setFriendActionLoading(false);
    }
  };

  const handleAcceptFriendRequest = async () => {
    if (!selectedFriendship || friendActionLoading) return;
    setFriendActionLoading(true);
    setFriendError(null);
    try {
      await acceptFriendRequest(selectedFriendship.id);
    } catch (err) {
      setFriendError(formatFriendActionError(err, 'accept', selectedFriendship, myUid));
    } finally {
      setFriendActionLoading(false);
    }
  };

  const handleCancelFriendRequest = async () => {
    if (!selectedFriendship || friendActionLoading) return;
    setFriendActionLoading(true);
    setFriendError(null);
    try {
      await removeFriendship(selectedFriendship.id);
    } catch (err) {
      setFriendError(formatFriendActionError(err, 'cancel', selectedFriendship, myUid));
    } finally {
      setFriendActionLoading(false);
    }
  };

  const faculty = NOVI_SAD_FACULTIES.find((f) => f.id === liveClan.facultyId);
  const facultyDisplayName = faculty?.name ?? liveClan.facultyId.toUpperCase();
  const isMyClan = userProfile?.clanId === liveClan.id;
  const canChallenge =
    Boolean(userProfile) &&
    !isMyClan &&
    userProfile?.facultyId === liveClan.facultyId;

  return (
    <>
    <div
      className="fixed inset-0 z-50 bg-[#1B120B]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Pregled klana ${liveClan.name}`}
    >
      <div className="relative w-full max-w-3xl bg-[#F5ECD9] border border-[#B99C72] rounded-2xl shadow-[0_20px_50px_rgba(27,18,11,0.35)] overflow-hidden my-auto max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="bg-[#EAD9BC] border-b border-[#B99C72] p-5 sm:p-6 flex items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <ClanCrestSvg config={liveClan.crestConfig} size={68} className="shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#9E2A2B]">
                <span>{facultyDisplayName}</span>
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
                    {members.map((m) => {
                      const memberFriendship = myUid
                        ? friendships.find((f) => f.participants.includes(m.uid))
                        : undefined;
                      const isFriend = memberFriendship?.status === 'accepted';
                      const isSelected = selectedMember?.uid === m.uid;

                      return (
                        <button
                          key={m.uid}
                          type="button"
                          onClick={() => {
                            setSelectedMember(m);
                            setFriendError(null);
                          }}
                          aria-label={`Otvori profil člana ${m.username}`}
                          className={`w-full text-left p-2.5 rounded-xl border flex items-center justify-between gap-3 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#9E2A2B] ${
                            isSelected
                              ? 'bg-[#E3CFA9] border-[#9E2A2B]'
                              : 'bg-[#EAD9BC] border-[#C7AE88] hover:border-[#9E2A2B] hover:bg-[#E5D2B0]'
                          }`}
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
                                {isFriend && (
                                  <UserCheck
                                    className="w-3.5 h-3.5 text-[#285E3A] shrink-0"
                                    aria-label="Prijatelj"
                                  />
                                )}
                              </div>
                              <div className="text-[11px] text-[#5C442E]">
                                {m.role === 'captain' ? 'Kapiten' : 'Član'}
                              </div>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs font-mono-nums font-bold text-[#9E2A2B] shrink-0">
                            <span>Nivo {m.level ?? 1}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-[#73593E]" aria-hidden="true" />
                          </span>
                        </button>
                      );
                    })}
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

    {/* Member Mini-Profile Popup */}
    {selectedMember && (
      <div
        className="fixed inset-0 z-[60] bg-[#1B120B]/55 flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setSelectedMember(null);
                setFriendError(null);
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-label={`Profil člana ${selectedMember.username}`}
          >
            <div className="w-full max-w-sm bg-[#F5ECD9] border border-[#B99C72] rounded-2xl shadow-[0_20px_50px_rgba(27,18,11,0.45)] p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <AvatarBadge
                    config={selectedMember.avatarConfig}
                    username={selectedMember.username}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-[#2A1D12] truncate">
                      {selectedMember.username}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5C442E] mt-0.5">
                      <span className="inline-flex items-center gap-1 font-medium">
                        {selectedMember.role === 'captain' && (
                          <Crown
                            className="w-3.5 h-3.5 text-[#B47B2B] fill-[#D99B26] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {selectedMember.role === 'captain' ? 'Kapiten' : 'Član'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-nums font-bold text-[#9E2A2B]">
                        Nivo {selectedMember.level ?? 1}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedMember(null);
                    setFriendError(null);
                  }}
                  className="p-2 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] text-[#4F3B27] hover:text-[#9E2A2B] hover:border-[#9E2A2B] transition-colors shrink-0"
                  aria-label="Zatvori profil člana"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="border-t border-[#D5C09D] pt-3 space-y-2 text-xs">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[#6A5037]">Klan</span>
                  <span className="font-semibold text-[#2A1D12] text-right">
                    {liveClan.name}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[#6A5037]">Fakultet</span>
                  <span className="font-semibold text-[#2A1D12] text-right">
                    {facultyDisplayName}
                  </span>
                </div>
              </div>

              {friendError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl bg-[#9E2A2B]/10 border border-[#9E2A2B]/30 text-xs text-[#9E2A2B] font-medium"
                >
                  {friendError}
                </div>
              )}

              {memberFriendshipState &&
                memberFriendshipState.kind !== 'self' &&
                memberFriendshipState.kind !== 'unauthenticated' && (
                <div className="border-t border-[#D5C09D] pt-3">
                  {memberFriendshipState.kind === 'none' && (
                    <button
                      type="button"
                      disabled={friendActionLoading}
                      onClick={handleSendFriendRequest}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] disabled:opacity-60 text-[#FAF3E6] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      {friendActionLoading ? 'Slanje...' : 'Dodaj prijatelja'}
                    </button>
                  )}
                  {memberFriendshipState.kind === 'accepted' && (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-4 rounded-xl bg-[#3E6B48]/15 border border-[#3E6B48]/40 text-[#285E3A] text-xs font-semibold flex items-center justify-center gap-2 cursor-default"
                    >
                      Prijatelji ✓
                    </button>
                  )}
                  {memberFriendshipState.kind === 'outgoing_pending' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled
                        className="flex-1 py-2.5 px-4 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] text-[#5C442E] text-xs font-semibold cursor-default"
                      >
                        Zahtev poslat
                      </button>
                      <button
                        type="button"
                        disabled={friendActionLoading}
                        onClick={handleCancelFriendRequest}
                        className="py-2.5 px-3 rounded-xl text-xs font-semibold text-[#9E2A2B] hover:bg-[#9E2A2B]/10 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        {friendActionLoading ? '...' : 'Otkaži'}
                      </button>
                    </div>
                  )}
                  {memberFriendshipState.kind === 'incoming_pending' && (
                    <button
                      type="button"
                      disabled={friendActionLoading}
                      onClick={handleAcceptFriendRequest}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#285E3A] hover:bg-[#1F4B2E] disabled:opacity-60 text-[#FAF3E6] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      {friendActionLoading ? 'Prihvatanje...' : 'Prihvati zahtev'}
                    </button>
                  )}
                </div>
              )}
        </div>
      </div>
    )}
    </>
  );
}

