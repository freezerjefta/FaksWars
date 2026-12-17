import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  Flame,
  Lock,
  Search,
  Swords,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AVATAR_BACKGROUNDS,
  AVATAR_FRAMES,
  AVATAR_GALLERY,
  formatClanSubtitle,
  getCanonicalPairId,
  MINI_GAME_META,
  NOVI_SAD_FACULTIES,
} from '../../shared/noviSadData';
import type {
  AvatarConfig,
  ClanDoc,
  DuelRecordDoc,
  FriendlyDuelDoc,
  FriendshipDoc,
  MiniGameType,
  UserProfilePublic,
} from '../../shared/types';
import {
  acceptFriendRequest,
  acceptFriendlyDuel,
  createFriendlyDuel,
  declineFriendlyDuel,
  getUserProfile,
  removeFriendship,
  searchStudentsByUsername,
  sendFriendRequest,
} from '../services/firestoreService';
import { AvatarBadge } from './AvatarBadge';
import { ClanCrestSvg } from './ClanCrestSvg';

interface Props {
  profile: UserProfilePublic;
  clan: ClanDoc;
  allClans: ClanDoc[];
  friendships: FriendshipDoc[];
  friendlyDuels: FriendlyDuelDoc[];
  duelRecords: DuelRecordDoc[];
  onOpenDuel: (duel: FriendlyDuelDoc) => void;
  onRefreshFriends: () => Promise<void>;
  onSaveAvatar: (avatarConfig: AvatarConfig) => Promise<void>;
}

export function ProfileAndFriendsView({
  profile,
  clan,
  allClans,
  friendships,
  friendlyDuels,
  duelRecords,
  onOpenDuel,
  onRefreshFriends,
  onSaveAvatar,
}: Props) {
  const [draftAvatar, setDraftAvatar] = useState<AvatarConfig>(profile.avatarConfig);
  const [savingAvatar, setSavingAvatar] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<UserProfilePublic[]>([]);
  const [searching, setSearching] = useState(false);
  const [friendProfiles, setFriendProfiles] = useState<Record<string, UserProfilePublic>>({});
  const [loadingFriendUids, setLoadingFriendUids] = useState<Record<string, boolean>>({});
  const requestedFriendUidsRef = useRef<Set<string>>(new Set());
  const [inspectedFriend, setInspectedFriend] = useState<UserProfilePublic | null>(null);
  const [feedback, setFeedback] = useState('');
  const [duelBusyKey, setDuelBusyKey] = useState('');
  const [duelError, setDuelError] = useState('');

  useEffect(() => {
    const targetUids = Array.from(
      new Set(
        friendships
          .map((f) => f.participants.find((id) => id !== profile.uid) ?? '')
          .filter((uid) => uid.length > 0 && !requestedFriendUidsRef.current.has(uid)),
      ),
    );
    if (targetUids.length === 0) return;

    let cancelled = false;
    for (const uid of targetUids) {
      requestedFriendUidsRef.current.add(uid);
    }
    setLoadingFriendUids((prev) => {
      const next = { ...prev };
      for (const uid of targetUids) next[uid] = true;
      return next;
    });

    Promise.all(
      targetUids.map(async (uid) => {
        const fetched = await getUserProfile(uid).catch(() => null);
        return { uid, fetched };
      }),
    )
      .then((results) => {
        if (cancelled) {
          for (const uid of targetUids) {
            requestedFriendUidsRef.current.delete(uid);
          }
          return;
        }
        setFriendProfiles((prev) => {
          const next = { ...prev };
          for (const { uid, fetched } of results) {
            if (fetched) next[uid] = fetched;
          }
          return next;
        });
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingFriendUids((prev) => {
          const next = { ...prev };
          for (const uid of targetUids) delete next[uid];
          return next;
        });
      });

    return () => {
      cancelled = true;
    };
  }, [friendships, profile.uid]);

  const fac = NOVI_SAD_FACULTIES.find((f) => f.id === profile.facultyId);
  const xpIntoLevel = profile.xp % 150;
  const xpPercent = Math.min(100, Math.round((xpIntoLevel / 150) * 100));

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 96;
      canvas.height = 96;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, 96, 96);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        setDraftAvatar((prev) => ({
          ...prev,
          avatarId: 'uploaded',
          customDataUrl: dataUrl,
        }));
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  async function handleSaveAvatarClick() {
    setSavingAvatar(true);
    try {
      await onSaveAvatar(draftAvatar);
      setFeedback('Avatar je uspešno sačuvan.');
    } finally {
      setSavingAvatar(false);
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchTerm.trim()) return;
    setSearching(true);
    try {
      const list = await searchStudentsByUsername(searchTerm);
      setSearchResults(list.filter((u) => u.uid !== profile.uid));
    } finally {
      setSearching(false);
    }
  }

  async function ensureFriendProfileLoaded(uid: string) {
    if (friendProfiles[uid]) return friendProfiles[uid];
    const p = await getUserProfile(uid);
    if (p) {
      setFriendProfiles((prev) => ({ ...prev, [uid]: p }));
    }
    return p;
  }

  async function handleInspect(uid: string) {
    const p = await ensureFriendProfileLoaded(uid);
    if (p) setInspectedFriend(p);
  }

  const incomingRequests = friendships.filter(
    (f) => f.status === 'pending' && f.addresseeId === profile.uid,
  );
  const acceptedFriends = friendships.filter((f) => f.status === 'accepted');

  const nowMs = Date.now();
  const isDuelLive = (d: FriendlyDuelDoc) => {
    if (d.status === 'active') return true;
    if (d.status === 'pending') {
      const exp =
        typeof d.inviteExpiresAtMs === 'number'
          ? d.inviteExpiresAtMs
          : new Date(d.inviteExpiresAt).getTime();
      return Number.isFinite(exp) ? nowMs < exp : true;
    }
    return false;
  };

  const incomingDuelInvites = friendlyDuels.filter(
    (d) => d.status === 'pending' && d.defenderUid === profile.uid && isDuelLive(d),
  );
  const activeOrRecentDuels = friendlyDuels
    .filter((d) => !(d.status === 'pending' && d.defenderUid === profile.uid && isDuelLive(d)))
    .slice(0, 5);

  function getPairH2H(otherUid: string): { myWins: number; oppWins: number; total: number } {
    const pairId = getCanonicalPairId(profile.uid, otherUid);
    const rec = duelRecords.find((r) => r.id === pairId);
    if (!rec) return { myWins: 0, oppWins: 0, total: 0 };
    const myWins = rec.uidA === profile.uid ? rec.winsA : rec.winsB;
    const oppWins = rec.uidA === profile.uid ? rec.winsB : rec.winsA;
    return { myWins, oppWins, total: rec.totalDuels };
  }

  async function handleChallengeToDuel(targetUid: string) {
    setDuelBusyKey(`challenge_${targetUid}`);
    setDuelError('');
    try {
      const created = await createFriendlyDuel(targetUid);
      onOpenDuel(created.duel);
    } catch (err) {
      setDuelError(
        err instanceof Error ? err.message : 'Slanje izazova za prijateljski duel nije uspelo.',
      );
    } finally {
      setDuelBusyKey('');
    }
  }

  async function handleAcceptDuelInvite(duel: FriendlyDuelDoc) {
    setDuelBusyKey(`accept_${duel.id}`);
    setDuelError('');
    try {
      const res = await acceptFriendlyDuel(duel.id);
      onOpenDuel(res.duel);
    } catch (err) {
      setDuelError(err instanceof Error ? err.message : 'Prihvatanje duela nije uspelo.');
    } finally {
      setDuelBusyKey('');
    }
  }

  async function handleDeclineDuelInvite(duelId: string) {
    setDuelBusyKey(`decline_${duelId}`);
    setDuelError('');
    try {
      await declineFriendlyDuel(duelId);
    } catch (err) {
      setDuelError(err instanceof Error ? err.message : 'Odbijanje duela nije uspelo.');
    } finally {
      setDuelBusyKey('');
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Profile, Progression & Custom Avatar Builder */}
      <div className="lg:col-span-7 space-y-6">
        <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-6 space-y-5 shadow-[0_4px_16px_rgba(42,29,18,0.08)]">
          <div className="flex flex-wrap items-center gap-5">
            <AvatarBadge config={draftAvatar} username={profile.username} size="xl" />
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-bold text-[#2A1D12] truncate">{profile.username}</h2>
                <span className="text-xs font-mono-nums text-[#9E2A2B] font-bold">
                  Level {profile.level}
                </span>
                <span className="text-xs text-[#5C442E] flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-[#9C6112]" />
                  <span className="font-mono-nums">{profile.streakDays} dana niz</span>
                </span>
              </div>
              <p className="text-sm text-[#3D2B1B] font-medium">
                {fac?.shortName} · {clan.name}
              </p>
              <p className="text-xs text-[#6A5037]">
                {formatClanSubtitle(clan.departmentName, clan.studyYear)}
              </p>

              {/* XP Progress Bar */}
              <div className="pt-2">
                <div className="flex justify-between text-xs text-[#6A5037] font-mono-nums mb-1">
                  <span>XP Napredak</span>
                  <span>{xpIntoLevel} / 150 XP</span>
                </div>
                <div className="h-2.5 w-full bg-[#DFCCA8] rounded-full overflow-hidden border border-[#B99C72]">
                  <div
                    className="h-full bg-[#9E2A2B] transition-all duration-300"
                    style={{ width: `${xpPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Semester Lock Notice */}
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] text-xs text-[#5C442E]">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[#9E2A2B] shrink-0" />
              <span>Fakultet, smer i godina su zaključani do kraja semestra.</span>
            </div>
            <span className="font-mono-nums text-[#73593E]">15.02.2027</span>
          </div>

          {/* Per-Game Stats */}
          <div>
            <h3 className="text-sm font-semibold text-[#2A1D12] mb-3">
              Statistika po mini-igrama
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(Object.keys(MINI_GAME_META) as MiniGameType[]).map((g) => {
                const st = profile.gameStats[g];
                return (
                  <div
                    key={g}
                    className="p-3 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex items-center justify-between"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#2A1D12]">
                        {MINI_GAME_META[g].title}
                      </div>
                      <div className="text-xs text-[#6A5037] font-mono-nums">
                        {st.wins}W / {st.losses}L · {st.played} mečeva
                      </div>
                    </div>
                    <div className="text-right font-mono-nums">
                      <div className="text-xs text-[#6A5037]">Rekord</div>
                      <div className="text-sm font-bold text-[#9E2A2B]">{st.bestScore}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Achievements */}
          <div>
            <h3 className="text-sm font-semibold text-[#2A1D12] mb-2">Osvojena dostignuća</h3>
            <div className="flex flex-wrap gap-3 text-xs text-[#4F3B27]">
              {profile.achievements.map((ach) => (
                <span key={ach} className="inline-flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-[#9C6112]" />
                  {ach}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Custom Avatar Editor */}
        <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-6 space-y-4 shadow-[0_4px_16px_rgba(42,29,18,0.08)]">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-[#2A1D12]">Prilagodi Avatar i Okvir</h3>
            <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-[#EAD9BC] border border-[#B99C72] hover:border-[#9E2A2B] text-xs font-semibold text-[#2A1D12] flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-[#9E2A2B]" />
              Otpremi sliku
              <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {AVATAR_GALLERY.map((av) => {
              const locked = profile.level < av.unlockLevel;
              const active = draftAvatar.avatarId === av.id;
              return (
                <button
                  key={av.id}
                  type="button"
                  disabled={locked}
                  onClick={() => setDraftAvatar({ ...draftAvatar, avatarId: av.id })}
                  className={`p-2 rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-[#B47B2B]/18 border-[#9E2A2B]'
                      : 'bg-[#EAD9BC] border-[#C7AE88] hover:border-[#7C5D3E]'
                  } ${locked ? 'opacity-45 cursor-not-allowed' : ''}`}
                >
                  <img
                    src={av.imageUrl}
                    alt={av.name}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-square object-cover rounded-lg mb-1.5"
                  />
                  <div className="text-[11px] font-semibold text-[#2A1D12] truncate">{av.name}</div>
                  <div className="text-[10px] text-[#6A5037] font-mono-nums">
                    {locked ? `Lvl ${av.unlockLevel}` : 'Otključano'}
                  </div>
                </button>
              );
            })}
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#4F3B27] mb-1.5">Okvir avatara</span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {AVATAR_FRAMES.map((fr) => {
                const locked = profile.level < fr.unlockLevel && fr.id !== 'champion_crown';
                return (
                  <button
                    key={fr.id}
                    type="button"
                    disabled={locked}
                    onClick={() => setDraftAvatar({ ...draftAvatar, frameId: fr.id })}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border text-left transition-colors ${
                      draftAvatar.frameId === fr.id
                        ? 'bg-[#9E2A2B]/12 border-[#9E2A2B] text-[#7F1D1D]'
                        : 'bg-[#EAD9BC] border-[#C7AE88] text-[#4F3B27]'
                    } ${locked ? 'opacity-45 cursor-not-allowed' : ''}`}
                  >
                    {fr.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#4F3B27] mb-1.5">Pozadina</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {AVATAR_BACKGROUNDS.map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => setDraftAvatar({ ...draftAvatar, bgId: bg.id })}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                    draftAvatar.bgId === bg.id
                      ? 'bg-[#9E2A2B]/12 border-[#9E2A2B] text-[#7F1D1D]'
                      : 'bg-[#EAD9BC] border-[#C7AE88] text-[#4F3B27]'
                  }`}
                >
                  {bg.name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-[#285E3A] font-semibold">{feedback}</span>
            <button
              type="button"
              disabled={savingAvatar}
              onClick={handleSaveAvatarClick}
              className="px-5 py-2.5 rounded-xl bg-[#9E2A2B] text-[#FAF3E6] font-semibold text-sm hover:bg-[#822021] transition-colors disabled:opacity-50"
            >
              {savingAvatar ? 'Čuvanje...' : 'Sačuvaj Avatar'}
            </button>
          </div>
        </div>
      </div>

      {/* Right Column: Friends Search, Requests & Friend Profile Inspector */}
      <div className="lg:col-span-5 space-y-6">
        <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-6 space-y-4 shadow-[0_4px_16px_rgba(42,29,18,0.08)]">
          <h3 className="text-lg font-bold text-[#2A1D12]">Lista Prijatelja</h3>

          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#73593E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Pretraži studenta po username-u..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FBF5E8] border border-[#B99C72] text-sm text-[#2A1D12] placeholder-[#8A7154] focus:outline-none focus:border-[#9E2A2B]"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-4 py-2.5 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-xs font-semibold transition-colors"
            >
              Traži
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="space-y-2 border-t border-[#D5C09D] pt-3">
              <div className="text-xs text-[#6A5037]">Rezultati pretrage</div>
              {searchResults.map((stu) => {
                const already = friendships.find((f) => f.participants.includes(stu.uid));
                const stuClan = allClans.find((c) => c.id === stu.clanId);
                return (
                  <div
                    key={stu.uid}
                    className="p-2.5 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarBadge config={stu.avatarConfig} username={stu.username} size="sm" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#2A1D12] truncate">
                          {stu.username}
                        </div>
                        <div className="text-[11px] text-[#5C442E] truncate">
                          {stuClan?.name ?? stu.facultyId.toUpperCase()} · Lvl {stu.level}
                        </div>
                      </div>
                    </div>
                    {already ? (
                      <span className="text-xs text-[#6A5037] shrink-0">
                        {already.status === 'accepted' ? 'Prijatelji' : 'Poslato'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await sendFriendRequest(profile.uid, stu.uid);
                          await onRefreshFriends();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#9E2A2B] text-[#FAF3E6] text-xs font-semibold flex items-center gap-1 shrink-0"
                      >
                        <UserPlus className="w-3.5 h-3.5" /> Dodaj
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Incoming Requests */}
          {incomingRequests.length > 0 && (
            <div className="space-y-2 border-t border-[#D5C09D] pt-3">
              <div className="text-xs text-[#9E2A2B] font-semibold">
                Zahtevi za prijateljstvo ({incomingRequests.length})
              </div>
              {incomingRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-3 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => handleInspect(req.requesterId)}
                    className="text-xs text-[#2A1D12] font-medium hover:underline text-left truncate"
                  >
                    {friendProfiles[req.requesterId]?.username ||
                      (loadingFriendUids[req.requesterId] ? 'Učitavanje...' : 'Nepoznat korisnik')}
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await acceptFriendRequest(req.id);
                        await onRefreshFriends();
                      }}
                      className="p-2 rounded-lg bg-[#3E6B48]/20 text-[#285E3A] hover:bg-[#3E6B48]/30"
                      aria-label="Prihvati"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await removeFriendship(req.id);
                        await onRefreshFriends();
                      }}
                      className="p-2 rounded-lg bg-[#9E2A2B]/15 text-[#9E2A2B] hover:bg-[#9E2A2B]/25"
                      aria-label="Odbij"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Incoming Friendly Duel Invites */}
          {(incomingDuelInvites.length > 0 || duelError) && (
            <div className="space-y-2 border-t border-[#D5C09D] pt-3">
              {duelError && (
                <div className="px-3 py-2 rounded-xl bg-[#9E2A2B]/12 border border-[#9E2A2B]/40 text-xs font-semibold text-[#7F1D1D]">
                  {duelError}
                </div>
              )}
              {incomingDuelInvites.length > 0 && (
                <>
                  <div className="text-xs text-[#9E2A2B] font-semibold flex items-center gap-1.5">
                    <Swords className="w-3.5 h-3.5" />
                    Pozivi za prijateljski duel ({incomingDuelInvites.length})
                  </div>
                  {incomingDuelInvites.map((d) => (
                    <div
                      key={d.id}
                      className="p-3 rounded-xl bg-[#FBF5E8] border border-[#B47B2B] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <AvatarBadge
                            config={d.challengerAvatarConfig}
                            username={d.challengerUsername}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#2A1D12] truncate">
                              {d.challengerUsername} te izaziva na 1v1 duel
                            </div>
                            <div className="text-[11px] text-[#6A5037]">
                              Prijateljski duel — ne računa se za poene
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={duelBusyKey === `accept_${d.id}`}
                          onClick={() => handleAcceptDuelInvite(d)}
                          className="flex-1 py-1.5 px-3 rounded-lg bg-[#285E3A] hover:bg-[#1F4A2E] text-[#FAF3E6] text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" /> Prihvati
                        </button>
                        <button
                          type="button"
                          disabled={duelBusyKey === `decline_${d.id}`}
                          onClick={() => handleDeclineDuelInvite(d.id)}
                          className="py-1.5 px-3 rounded-lg bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#7F1D1D] text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" /> Odbij
                        </button>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {/* Accepted Friends */}
          <div className="space-y-2 border-t border-[#D5C09D] pt-3">
            <div className="text-xs text-[#6A5037]">
              Tvoji prijatelji ({acceptedFriends.length})
            </div>
            {acceptedFriends.length === 0 ? (
              <p className="text-xs text-[#73593E] py-4 text-center">
                Pretraži kolege po username-u i dodaj ih u prijatelje.
              </p>
            ) : (
              acceptedFriends.map((f) => {
                const otherUid = f.participants.find((id) => id !== profile.uid) ?? '';
                const cached = friendProfiles[otherUid];
                const isLoadingFriend = Boolean(loadingFriendUids[otherUid]);
                const liveDuel = friendlyDuels.find(
                  (d) => d.participantUids.includes(otherUid) && isDuelLive(d),
                );
                const h2h = getPairH2H(otherUid);
                return (
                  <div
                    key={f.id}
                    className="p-3 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex flex-wrap items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleInspect(otherUid)}
                      className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                    >
                      {cached ? (
                        <AvatarBadge config={cached.avatarConfig} username={cached.username} size="sm" />
                      ) : (
                        <UserCheck className="w-4 h-4 text-[#285E3A] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#2A1D12] truncate">
                          {cached?.username || (isLoadingFriend ? 'Učitavanje...' : 'Nepoznat korisnik')}
                        </div>
                        {h2h.total > 0 && (
                          <div className="text-[10px] font-mono-nums text-[#6A5037]">
                            Duel skor: {h2h.myWins}–{h2h.oppWins}
                          </div>
                        )}
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {liveDuel ? (
                        <button
                          type="button"
                          onClick={() => onOpenDuel(liveDuel)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#9E2A2B]/15 border border-[#9E2A2B]/40 text-[#9E2A2B] text-xs font-bold flex items-center gap-1 hover:bg-[#9E2A2B]/25"
                        >
                          <Swords className="w-3.5 h-3.5" />
                          {liveDuel.status === 'active' ? 'Otvori duel' : 'Poziv poslat'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={duelBusyKey === `challenge_${otherUid}`}
                          onClick={() => handleChallengeToDuel(otherUid)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                        >
                          <Swords className="w-3.5 h-3.5" /> Izazovi na duel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleInspect(otherUid)}
                        className="text-xs text-[#5C442E] font-semibold hover:text-[#2A1D12] px-1.5 py-1"
                      >
                        Profil
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Active & Recent Friendly Duels */}
          {activeOrRecentDuels.length > 0 && (
            <div className="space-y-2 border-t border-[#D5C09D] pt-3">
              <div className="text-xs text-[#6A5037]">Prijateljski dueli 1v1</div>
              {activeOrRecentDuels.map((d) => {
                const oppName =
                  d.challengerUid === profile.uid ? d.defenderUsername : d.challengerUsername;
                const myScore =
                  d.challengerUid === profile.uid ? d.challengerScore : d.defenderScore;
                const oppScore =
                  d.challengerUid === profile.uid ? d.defenderScore : d.challengerScore;
                const statusLabel =
                  d.status === 'active'
                    ? 'U toku'
                    : d.status === 'pending'
                      ? 'Čeka odgovor'
                      : d.status === 'completed'
                        ? d.winnerUid === profile.uid
                          ? 'Pobeda'
                          : d.winnerUid
                            ? 'Poraz'
                            : 'Nerešeno'
                        : d.status === 'expired'
                          ? 'Istekao'
                          : d.status === 'declined'
                            ? 'Odbijen'
                            : 'Otkazan';
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onOpenDuel(d)}
                    className="w-full p-2.5 rounded-xl bg-[#EAD9BC] hover:bg-[#E1CCA8] border border-[#C7AE88] flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#2A1D12] truncate">
                        vs {oppName}
                      </div>
                      <div className="text-[11px] text-[#6A5037]">
                        {statusLabel} · Ne računa se za poene
                      </div>
                    </div>
                    <span className="font-mono-nums text-xs font-bold text-[#9E2A2B] shrink-0">
                      {myScore} : {oppScore}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Friend Profile Inspector */}
        {inspectedFriend && (
          <div className="bg-[#F5ECD9] border border-[#B47B2B] rounded-2xl p-5 space-y-3 shadow-[0_4px_16px_rgba(42,29,18,0.1)]">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <AvatarBadge
                  config={inspectedFriend.avatarConfig}
                  username={inspectedFriend.username}
                  size="md"
                />
                <div>
                  <h4 className="text-base font-bold text-[#2A1D12]">{inspectedFriend.username}</h4>
                  <p className="text-xs text-[#5C442E] font-mono-nums">
                    Level {inspectedFriend.level} · {inspectedFriend.xp} XP
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedFriend(null)}
                className="text-[#6A5037] hover:text-[#2A1D12]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {(() => {
              const fc = allClans.find((c) => c.id === inspectedFriend.clanId);
              if (!fc) return null;
              return (
                <div className="p-3 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] flex items-center gap-3">
                  <ClanCrestSvg config={fc.crestConfig} size={40} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#2A1D12] truncate">{fc.name}</div>
                    <div className="text-[11px] text-[#5C442E] truncate">
                      {formatClanSubtitle(fc.departmentName, fc.studyYear)}
                    </div>
                    <div className="text-[11px] text-[#9E2A2B] font-mono-nums font-semibold">
                      {fc.points} pts · {fc.wins}W / {fc.losses}L
                    </div>
                  </div>
                </div>
              );
            })()}
            {(() => {
              const isAccepted = acceptedFriends.some((f) =>
                f.participants.includes(inspectedFriend.uid),
              );
              if (!isAccepted) return null;
              const liveDuel = friendlyDuels.find(
                (d) => d.participantUids.includes(inspectedFriend.uid) && isDuelLive(d),
              );
              const h2h = getPairH2H(inspectedFriend.uid);
              return (
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#5C442E] font-mono-nums">
                    Međusobni duel skor: <strong>{h2h.myWins} – {h2h.oppWins}</strong>
                  </span>
                  {liveDuel ? (
                    <button
                      type="button"
                      onClick={() => onOpenDuel(liveDuel)}
                      className="px-3.5 py-2 rounded-xl bg-[#9E2A2B]/15 border border-[#9E2A2B]/40 text-[#9E2A2B] text-xs font-bold flex items-center gap-1.5"
                    >
                      <Swords className="w-3.5 h-3.5" />
                      {liveDuel.status === 'active' ? 'Otvori aktivan duel' : 'Otvori poslat poziv'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={duelBusyKey === `challenge_${inspectedFriend.uid}`}
                      onClick={() => handleChallengeToDuel(inspectedFriend.uid)}
                      className="px-3.5 py-2 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Swords className="w-3.5 h-3.5" /> Izazovi na duel
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}
