import { useCallback, useEffect, useState } from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  ExternalLink,
  Gamepad2,
  LogIn,
  LogOut,
  Map as MapIcon,
  Swords,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth } from './firebase';
import {
  DEFAULT_CREST_CONFIG,
  getWeeklyPlayoffSchedule,
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
} from '../shared/noviSadData';
import type {
  AvatarConfig,
  ClanBattleDoc,
  ClanDoc,
  CrestConfig,
  DuelRecordDoc,
  FacultyFirestoreState,
  FriendlyDuelDoc,
  FriendshipDoc,
  PlayoffTournamentDoc,
  StudyYear,
  UserProfilePublic,
} from '../shared/types';
import {
  completeStudentOnboarding,
  ensureStarterWorldSeeded,
  fetchAllClans,
  fetchAllFaculties,
  fetchClanById,
  fetchCurrentPlayoffTournament,
  fetchMyFriendships,
  getUserProfile,
  hasMyClanMemberRecord,
  joinMyClanOnServer,
  subscribeClan,
  subscribeFacultyBattles,
  subscribeMyDuelRecords,
  subscribeMyFriendlyDuels,
  subscribeMyFriendships,
  subscribePlayoffTournament,
  syncCurrentPlayoffTournament,
  updateClanIdentity,
  updateUserAvatar,
} from './services/firestoreService';
import { ClanBattlesAndPlayoffView } from './components/ClanBattlesAndPlayoffView';
import { ClanDetailModal } from './components/ClanDetailModal';
import { CrestBuilderModal } from './components/CrestBuilderModal';
import { FriendlyDuelModal } from './components/FriendlyDuelModal';
import { InstallPromptModal } from './components/InstallPromptModal';
import { LeaderboardsView } from './components/LeaderboardsView';
import { NoviSadMap } from './components/NoviSadMap';
import { OnboardingModal } from './components/OnboardingModal';
import { PracticeArenaView } from './components/PracticeArenaView';
import { ProfileAndFriendsView } from './components/ProfileAndFriendsView';
import { OfflineIndicator } from './components/PWAInstallButton';

type TabKey = 'map' | 'battles' | 'practice' | 'leaderboards' | 'profile';

function formatAuthError(err: unknown): { message: string; popupBlocked: boolean } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/popup-blocked':
    case 'auth/operation-not-supported-in-this-environment':
      return {
        message:
          'Pregledač je blokirao Google prozor za prijavu. Dozvoli iskačuće prozore (Pop-ups) ili otvori aplikaciju u novom tabu.',
        popupBlocked: true,
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        message: 'Prozor za Google prijavu je zatvoren pre završetka. Pokušaj ponovo.',
        popupBlocked: false,
      };
    case 'auth/unauthorized-domain':
      return {
        message: `Domen "${window.location.hostname}" nije dodat u Firebase Console (Authentication → Settings → Authorized domains).`,
        popupBlocked: false,
      };
    case 'auth/network-request-failed':
      return {
        message: 'Greška u mreži prilikom Google prijave. Proveri internet konekciju.',
        popupBlocked: false,
      };
    default:
      return {
        message: err instanceof Error ? err.message : 'Prijava putem Google naloga nije uspela.',
        popupBlocked: false,
      };
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfilePublic | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<TabKey>('map');
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>(NOVI_SAD_FACULTIES[0].id);

  const [clans, setClans] = useState<ClanDoc[]>([]);
  const [facultyStates, setFacultyStates] = useState<FacultyFirestoreState[]>([]);
  const [battles, setBattles] = useState<ClanBattleDoc[]>([]);
  const [friendships, setFriendships] = useState<FriendshipDoc[]>([]);
  const [friendlyDuels, setFriendlyDuels] = useState<FriendlyDuelDoc[]>([]);
  const [duelRecords, setDuelRecords] = useState<DuelRecordDoc[]>([]);
  const [activeDuel, setActiveDuel] = useState<FriendlyDuelDoc | null>(null);
  const [playoff, setPlayoff] = useState<PlayoffTournamentDoc | null>(null);

  const [preselectedDefender, setPreselectedDefender] = useState<ClanDoc | null>(null);
  const [inspectedClan, setInspectedClan] = useState<ClanDoc | null>(null);
  const [showCrestModal, setShowCrestModal] = useState(false);
  const [authError, setAuthError] = useState('');
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(() => {
    if (typeof window === 'undefined') return false;
    const param = new URLSearchParams(window.location.search).get('install');
    return param === '1' || param === 'true';
  });

  function handleCloseInstallModal() {
    setShowInstallModal(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('install')) {
        url.searchParams.delete('install');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
  }

  const [clanSyncError, setClanSyncError] = useState('');

  const loadWorldData = useCallback(async (userProfile: UserProfilePublic | null) => {
    try {
      const [fetchedClans, fetchedFacs] = await Promise.all([
        fetchAllClans(),
        fetchAllFaculties(),
      ]);

      let mergedClans = fetchedClans;
      if (userProfile) {
        let userClan = mergedClans.find((c) => c.id === userProfile.clanId) ?? null;
        if (!userClan) {
          userClan = await fetchClanById(userProfile.clanId).catch(() => null);
        }
        const hasMemberRecord = userClan
          ? await hasMyClanMemberRecord(userProfile.clanId, userProfile.uid).catch(() => true)
          : false;
        if (!userClan || !hasMemberRecord) {
          try {
            const joined = await joinMyClanOnServer();
            userClan = joined.clan;
            setClanSyncError('');
          } catch (syncErr) {
            setClanSyncError(
              syncErr instanceof Error
                ? syncErr.message
                : 'Sinhronizacija klana sa serverom nije uspela.',
            );
          }
        } else {
          setClanSyncError('');
        }
        if (userClan) {
          const confirmedClan = userClan;
          mergedClans = mergedClans.some((c) => c.id === confirmedClan.id)
            ? mergedClans.map((c) => (c.id === confirmedClan.id ? confirmedClan : c))
            : [confirmedClan, ...mergedClans];
        }
      } else {
        setClanSyncError('');
      }

      setClans(mergedClans);
      setFacultyStates(fetchedFacs);

      const po = await fetchCurrentPlayoffTournament().catch(() => null);
      if (po) {
        setPlayoff(po);
      }

      if (userProfile) {
        const myFriends = await fetchMyFriendships(userProfile.uid);
        setFriendships(myFriends);
      }
    } catch (err) {
      if (!(err instanceof Error && err.message.startsWith('{"error":'))) {
        console.error('Failed loading world data:', err);
      }
    }
  }, []);

  const syncPlayoff = useCallback(async (): Promise<PlayoffTournamentDoc> => {
    const next = await syncCurrentPlayoffTournament();
    setPlayoff((prev) => {
      const newlyCompleted = next.status === 'completed' && prev?.status !== 'completed';
      if (newlyCompleted) {
        Promise.all([fetchAllClans(), fetchAllFaculties()])
          .then(([freshClans, freshFacs]) => {
            setClans(freshClans);
            setFacultyStates(freshFacs);
          })
          .catch(() => {
            // Best-effort refresh
          });
      }
      return next;
    });
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;

    getRedirectResult(auth).catch((err) => {
      if (cancelled) return;
      const formatted = formatAuthError(err);
      setAuthError(formatted.message);
      setPopupBlocked(formatted.popupBlocked);
    });

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return;
      setFirebaseUser(user);
      setProfileLoading(Boolean(user));
      try {
        if (user) {
          setAuthError('');
          setPopupBlocked(false);
          await ensureStarterWorldSeeded();
          const existingProfile = await getUserProfile(user.uid).catch(() => null);
          if (cancelled) return;
          if (existingProfile) {
            setProfile(existingProfile);
            setNeedsOnboarding(false);
            setSelectedFacultyId(existingProfile.facultyId);
            await loadWorldData(existingProfile);
          } else {
            setProfile(null);
            setNeedsOnboarding(true);
            await loadWorldData(null);
          }
        } else {
          setProfile(null);
          setNeedsOnboarding(false);
          setBattles([]);
          setFriendships([]);
          setFriendlyDuels([]);
          setDuelRecords([]);
          setActiveDuel(null);
          await loadWorldData(null);
        }
      } catch (err) {
        console.error('Auth state transition error:', err);
      } finally {
        if (!cancelled) {
          setProfileLoading(false);
          setAuthReady(true);
        }
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [loadWorldData]);

  // Live onSnapshot listeners for user's clan, battles, friendships & friendly duels
  useEffect(() => {
    if (!firebaseUser || !profile) {
      setBattles([]);
      setFriendlyDuels([]);
      setDuelRecords([]);
      return;
    }

    const unsubBattles = subscribeFacultyBattles(profile.facultyId, (liveList) => {
      setBattles(liveList);
    });

    const unsubClan = subscribeClan(profile.clanId, (liveClan) => {
      if (!liveClan) return;
      setClans((prev) => {
        const exists = prev.some((c) => c.id === liveClan.id);
        return exists
          ? prev.map((c) => (c.id === liveClan.id ? liveClan : c))
          : [liveClan, ...prev];
      });
    });

    const unsubFriendships = subscribeMyFriendships(profile.uid, (liveFriendships) => {
      setFriendships(liveFriendships);
    });

    const unsubDuels = subscribeMyFriendlyDuels(profile.uid, (liveDuels) => {
      setFriendlyDuels(liveDuels);
    });

    const unsubDuelRecords = subscribeMyDuelRecords(profile.uid, (liveRecords) => {
      setDuelRecords(liveRecords);
    });

    return () => {
      unsubBattles();
      unsubClan();
      unsubFriendships();
      unsubDuels();
      unsubDuelRecords();
    };
  }, [firebaseUser, profile?.uid, profile?.facultyId, profile?.clanId]);

  const activePlayoffDocId = playoff?.id || getWeeklyPlayoffSchedule().weekId;

  useEffect(() => {
    if (!activePlayoffDocId) return;
    const unsubPlayoff = subscribePlayoffTournament(activePlayoffDocId, (liveTournament) => {
      if (!liveTournament) return;
      setPlayoff((prev) => {
        if (liveTournament.status === 'completed' && prev?.status !== 'completed') {
          Promise.all([fetchAllClans(), fetchAllFaculties()])
            .then(([freshClans, freshFacs]) => {
              setClans(freshClans);
              setFacultyStates(freshFacs);
            })
            .catch(() => {
              // Best-effort refresh
            });
        }
        return liveTournament;
      });
    });
    return () => {
      unsubPlayoff();
    };
  }, [activePlayoffDocId]);

  async function handleGoogleLogin() {
    if (signingIn) return;
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    const popupPromise = signInWithPopup(auth, provider);
    setAuthError('');
    setPopupBlocked(false);
    setSigningIn(true);

    const safetyTimer = window.setTimeout(() => {
      setSigningIn(false);
    }, 15000);

    try {
      await popupPromise;
    } catch (err) {
      const formatted = formatAuthError(err);
      const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

      if (formatted.popupBlocked && !isInIframe) {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirErr) {
          const redirFormatted = formatAuthError(redirErr);
          setAuthError(redirFormatted.message);
          setPopupBlocked(redirFormatted.popupBlocked);
        }
      } else {
        setAuthError(formatted.message);
        setPopupBlocked(formatted.popupBlocked);
      }
    } finally {
      window.clearTimeout(safetyTimer);
      setSigningIn(false);
    }
  }

  async function handleLogout() {
    await signOut(auth);
    setNeedsOnboarding(false);
    setProfile(null);
    setActiveTab('map');
  }

  async function handleCompleteOnboarding(input: {
    username: string;
    facultyId: string;
    departmentId: string;
    studyYear: StudyYear;
    customClanName?: string;
    customCrestConfig?: CrestConfig;
  }) {
    if (!firebaseUser) return;
    const { profile: createdProfile } = await completeStudentOnboarding(firebaseUser, input);
    setProfile(createdProfile);
    setNeedsOnboarding(false);
    setSelectedFacultyId(createdProfile.facultyId);
    await loadWorldData(createdProfile);
  }

  const myClan = clans.find((c) => c.id === profile?.clanId) ?? null;

  const fallbackProfileClan: ClanDoc | null = profile
    ? (() => {
        const dept = NOVI_SAD_DEPARTMENTS.find((d) => d.id === profile.departmentId);
        return {
          id: profile.clanId,
          facultyId: profile.facultyId,
          departmentId: profile.departmentId,
          departmentName: dept?.name ?? profile.departmentId,
          studyYear: profile.studyYear,
          name: dept ? `${dept.shortCode} Legija` : 'Studentski klan',
          crestConfig: DEFAULT_CREST_CONFIG,
          points: 0,
          wins: 0,
          losses: 0,
          memberCount: 1,
          captainId: profile.uid,
          isStarterRival: false,
        };
      })()
    : null;

  async function handleSaveCrest(name: string, crestConfig: CrestConfig) {
    if (!myClan) return;
    await updateClanIdentity(myClan.id, name, crestConfig);
    await loadWorldData(profile);
  }

  const refreshMyProfile = useCallback(async () => {
    if (!firebaseUser) return;
    const fresh = await getUserProfile(firebaseUser.uid).catch(() => null);
    if (fresh) {
      setProfile(fresh);
    }
  }, [firebaseUser]);

  async function handleSaveAvatar(avatarConfig: AvatarConfig) {
    if (!profile) return;
    const updated = await updateUserAvatar(profile, avatarConfig);
    setProfile(updated);
  }

  function handleChallengeFromMap(defenderClan: ClanDoc) {
    if (!firebaseUser) {
      handleGoogleLogin();
      return;
    }
    setPreselectedDefender(defenderClan);
    setActiveTab('battles');
  }

  const handleInspectClan = useCallback(
    async (clanOrId: ClanDoc | string) => {
      if (typeof clanOrId !== 'string') {
        setInspectedClan(clanOrId);
        return;
      }
      const existing = clans.find((c) => c.id === clanOrId);
      if (existing) {
        setInspectedClan(existing);
        return;
      }
      try {
        const fetched = await fetchClanById(clanOrId);
        if (fetched) setInspectedClan(fetched);
      } catch {
        // Ignore if missing
      }
    },
    [clans],
  );

  const navItems: Array<{ id: TabKey; label: string; icon: typeof MapIcon }> = [
    { id: 'map', label: 'Mapa', icon: MapIcon },
    { id: 'battles', label: 'Bitke', icon: Swords },
    { id: 'practice', label: 'Trening', icon: Gamepad2 },
    { id: 'leaderboards', label: 'Rang liste', icon: Trophy },
    { id: 'profile', label: 'Profil', icon: UserIcon },
  ];

  const profileAlertCount = profile
    ? friendlyDuels.filter((d) => {
        if (d.status !== 'pending' || d.defenderUid !== profile.uid) return false;
        const exp =
          typeof d.inviteExpiresAtMs === 'number'
            ? d.inviteExpiresAtMs
            : new Date(d.inviteExpiresAt).getTime();
        return !Number.isFinite(exp) || Date.now() < exp;
      }).length +
      friendships.filter((f) => f.status === 'pending' && f.addresseeId === profile.uid).length
    : 0;

  return (
    <div className="min-h-screen w-full overflow-x-clip text-[#2A1D12] flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-14 w-full bg-[#EFE2C8]/92 backdrop-blur-md border-b border-[#B99C72] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shadow-[0_2px_8px_rgba(42,29,18,0.06)]">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('map')}
          className="text-lg sm:text-xl font-display font-extrabold tracking-wide text-[#2A1D12] whitespace-nowrap shrink-0 hover:text-[#9E2A2B] transition-colors"
        >
          FaksWars
        </button>

        {/* Zone 2: Single-line Nav Links */}
        <nav className="hidden md:flex items-center gap-3.5 lg:gap-7 text-xs lg:text-sm font-semibold min-w-0">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const badgeCount = item.id === 'profile' ? profileAlertCount : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 inline-flex items-center gap-1.5 ${
                  active
                    ? 'text-[#9E2A2B] border-[#9E2A2B]'
                    : 'text-[#5C442E] border-transparent hover:text-[#2A1D12]'
                }`}
              >
                <span>{item.label}</span>
                {badgeCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#9E2A2B] text-[#FAF3E6] text-[10px] font-mono-nums font-bold leading-none">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary Auth Action */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!authReady ? (
            <span className="text-xs text-[#73593E] whitespace-nowrap">Učitavanje...</span>
          ) : firebaseUser ? (
            <button
              type="button"
              onClick={handleLogout}
              className="px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              Odjavi se
            </button>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleLogin}
              className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors shadow-sm disabled:opacity-60"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              {signingIn ? 'Prijavljivanje...' : 'Prijavi se'}
            </button>
          )}
        </div>
      </header>

      {authError && (
        <div className="sticky top-14 z-30 max-w-7xl mx-auto w-full px-3 sm:px-6 pt-3">
          <div className="px-4 py-3 rounded-xl bg-[#FBF3E4] border border-[#9E2A2B]/60 text-xs text-[#7F1D1D] font-medium shadow-md flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 flex-1 min-w-[200px]">
              <p>{authError}</p>
              {popupBlocked && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-bold underline text-[#9E2A2B] hover:text-[#6E1A1B]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Otvori aplikaciju u novom tabu za Google prijavu
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setAuthError('');
                setPopupBlocked(false);
              }}
              className="p-1.5 rounded-lg hover:bg-[#9E2A2B]/10 text-[#7F1D1D]"
              aria-label="Zatvori obaveštenje"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Canvas */}
      <main className="flex-1 max-w-7xl w-full min-w-0 mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-20 md:pb-8">
        {activeTab === 'map' && (
          <NoviSadMap
            clans={clans}
            facultyStates={facultyStates}
            selectedFacultyId={selectedFacultyId}
            onSelectFaculty={setSelectedFacultyId}
            userProfile={profile}
            onChallengeClan={handleChallengeFromMap}
            onInspectClan={handleInspectClan}
          />
        )}

        {activeTab === 'leaderboards' && (
          <LeaderboardsView
            clans={clans}
            facultyStates={facultyStates}
            userProfile={profile}
            onInspectClan={handleInspectClan}
          />
        )}

        {(activeTab === 'battles' || activeTab === 'practice' || activeTab === 'profile') &&
          !firebaseUser && (
            <div className="max-w-lg mx-auto my-12 bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-8 text-center space-y-4 shadow-[0_6px_24px_rgba(42,29,18,0.1)]">
              <h2 className="text-2xl font-bold text-[#2A1D12]">Pridruži se svom fakultetu</h2>
              <p className="text-sm text-[#5C442E] leading-relaxed">
                Prijavi se da zaključaš svoj smer i godinu, osnuješ ili uđeš u klan i igraš 5v5 bitke u Slagalici, Mojem broju, Spojnicama, Skočku i Asocijacijama.
              </p>
              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleLogin}
                className="px-6 py-3 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-sm inline-flex items-center gap-2 transition-colors shadow-sm disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                {signingIn ? 'Otvaranje Google prijave...' : 'Prijavi se Google nalogom'}
              </button>
            </div>
          )}

        {(activeTab === 'battles' || activeTab === 'practice' || activeTab === 'profile') &&
          firebaseUser &&
          profileLoading && (
            <div className="max-w-lg mx-auto my-12 bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-8 text-center text-sm text-[#5C442E]">
              Učitavanje studentskog profila...
            </div>
          )}

        {(activeTab === 'battles' || activeTab === 'practice' || activeTab === 'profile') &&
          firebaseUser &&
          !profileLoading &&
          !profile && (
            <div className="max-w-lg mx-auto my-12 bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-8 text-center space-y-4 shadow-[0_6px_24px_rgba(42,29,18,0.1)]">
              <h2 className="text-xl font-bold text-[#2A1D12]">Studentski profil još nije završen</h2>
              <p className="text-sm text-[#5C442E]">
                Izaberi svoj fakultet, smer i korisničko ime da bi otključao profil, trening i bitke.
              </p>
              <button
                type="button"
                onClick={() => setNeedsOnboarding(true)}
                className="px-5 py-2.5 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-sm font-semibold transition-colors"
              >
                Podesi profil
              </button>
            </div>
          )}

        {activeTab === 'battles' && firebaseUser && profile && myClan && (
          <ClanBattlesAndPlayoffView
            profile={profile}
            myClan={myClan}
            allClans={clans}
            battles={battles}
            playoff={playoff}
            preselectedDefender={preselectedDefender}
            onClearPreselected={() => setPreselectedDefender(null)}
            onOpenCrestBuilder={() => setShowCrestModal(true)}
            onInspectClan={handleInspectClan}
            onSyncPlayoff={syncPlayoff}
            onRefreshAll={() => loadWorldData(profile)}
            onRefreshProfile={refreshMyProfile}
          />
        )}

        {activeTab === 'battles' && firebaseUser && profile && !myClan && (
          <div className="max-w-lg mx-auto my-12 bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-8 text-center space-y-4 shadow-[0_6px_24px_rgba(42,29,18,0.1)]">
            <h2 className="text-xl font-bold text-[#2A1D12]">Klan još nije povezan sa serverom</h2>
            <p className="text-sm text-[#5C442E]">
              {clanSyncError || 'Učitavanje ili završavanje članstva u klanu nije uspelo.'}
            </p>
            <button
              type="button"
              onClick={() => loadWorldData(profile)}
              className="px-5 py-2.5 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-sm font-semibold transition-colors"
            >
              Pokušaj ponovo
            </button>
          </div>
        )}

        {activeTab === 'practice' && firebaseUser && profile && (
          <PracticeArenaView
            profile={profile}
            onRefreshProfile={refreshMyProfile}
          />
        )}

        {activeTab === 'profile' && firebaseUser && profile && (myClan || fallbackProfileClan) && (
          <div className="space-y-4">
            {!myClan && clanSyncError && (
              <div className="px-4 py-3 rounded-xl bg-[#FBF3E4] border border-[#9E2A2B]/60 text-xs text-[#7F1D1D] flex flex-wrap items-center justify-between gap-3">
                <span>
                  Članstvo u klanu još nije potvrđeno na serveru: {clanSyncError}
                </span>
                <button
                  type="button"
                  onClick={() => loadWorldData(profile)}
                  className="px-3 py-1.5 rounded-lg bg-[#9E2A2B] text-[#FAF3E6] font-semibold hover:bg-[#822021] transition-colors"
                >
                  Poveži klan
                </button>
              </div>
            )}
            <ProfileAndFriendsView
              profile={profile}
              clan={(myClan ?? fallbackProfileClan)!}
              allClans={clans}
              friendships={friendships}
              friendlyDuels={friendlyDuels}
              duelRecords={duelRecords}
              onOpenDuel={(duel) => setActiveDuel(duel)}
              onRefreshFriends={async () => {
                const f = await fetchMyFriendships(profile.uid);
                setFriendships(f);
              }}
              onSaveAvatar={handleSaveAvatar}
            />
          </div>
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation (<= 15% cap) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#EFE2C8]/95 backdrop-blur-md border-t border-[#B99C72] grid grid-cols-5 items-center">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const badgeCount = item.id === 'profile' ? profileAlertCount : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative h-full flex flex-col items-center justify-center gap-0.5 ${
                active ? 'text-[#9E2A2B]' : 'text-[#6A5037]'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {badgeCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 px-1 min-w-[16px] h-4 rounded-full bg-[#9E2A2B] text-[#FAF3E6] text-[10px] font-mono-nums font-bold flex items-center justify-center leading-none">
                    {badgeCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-semibold whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Onboarding Modal */}
      {firebaseUser && needsOnboarding && (
        <OnboardingModal
          existingClans={clans}
          onComplete={handleCompleteOnboarding}
          onCancel={handleLogout}
        />
      )}

      {/* Captain Crest Builder Modal */}
      {showCrestModal && myClan && (
        <CrestBuilderModal
          clan={myClan}
          onSave={handleSaveCrest}
          onClose={() => setShowCrestModal(false)}
        />
      )}

      {inspectedClan && (
        <ClanDetailModal
          clan={inspectedClan}
          userProfile={profile}
          isAuthenticated={Boolean(firebaseUser)}
          onChallengeClan={handleChallengeFromMap}
          onClanSynced={(syncedClan) => {
            setClans((prev) =>
              prev.some((c) => c.id === syncedClan.id)
                ? prev.map((c) => (c.id === syncedClan.id ? syncedClan : c))
                : [syncedClan, ...prev],
            );
          }}
          onClose={() => setInspectedClan(null)}
        />
      )}

      {activeDuel && profile && (
        <FriendlyDuelModal
          initialDuel={activeDuel}
          profile={profile}
          duelRecords={duelRecords}
          onSwitchDuel={(nextDuel) => setActiveDuel(nextDuel)}
          onClose={() => setActiveDuel(null)}
        />
      )}

      {showInstallModal && (
        <InstallPromptModal onClose={handleCloseInstallModal} />
      )}

      <OfflineIndicator />
    </div>
  );
}
