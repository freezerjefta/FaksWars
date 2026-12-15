import { useState } from 'react';
import { Crown, Trophy, Building2, Shield } from 'lucide-react';
import {
  DEFAULT_CREST_CONFIG,
  formatClanSubtitle,
  NOVI_SAD_FACULTIES,
} from '../../shared/noviSadData';
import type { ClanDoc, FacultyFirestoreState, UserProfilePublic } from '../../shared/types';
import { ClanCrestSvg } from './ClanCrestSvg';

interface Props {
  clans: ClanDoc[];
  facultyStates: FacultyFirestoreState[];
  userProfile: UserProfilePublic | null;
  onInspectClan: (clan: ClanDoc) => void;
}

export function LeaderboardsView({ clans, facultyStates, userProfile, onInspectClan }: Props) {
  const [mode, setMode] = useState<'faculty' | 'city' | 'faculties_agg'>('faculty');
  const [selectedFacId, setSelectedFacId] = useState<string>(
    userProfile?.facultyId || NOVI_SAD_FACULTIES[0].id,
  );

  const sortedCityClans = [...clans].sort((a, b) => b.points - a.points);
  const facultyClans = sortedCityClans.filter((c) => c.facultyId === selectedFacId);

  const facultyAggregates = NOVI_SAD_FACULTIES.map((fac) => {
    const fClans = sortedCityClans.filter((c) => c.facultyId === fac.id);
    const totalPoints = fClans.reduce((acc, c) => acc + c.points, 0);
    const totalWins = fClans.reduce((acc, c) => acc + c.wins, 0);
    const st = facultyStates.find((s) => s.id === fac.id);
    const hasCrown = st?.currentCrownUntil
      ? new Date(st.currentCrownUntil).getTime() > Date.now()
      : false;
    return {
      faculty: fac,
      topClan: fClans[0],
      clanCount: fClans.length,
      totalPoints,
      totalWins,
      hasCrown,
    };
  }).sort((a, b) => b.totalPoints - a.totalPoints);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="text-center sm:text-left">
          <h2 className="text-2xl font-bold text-[#2A1D12]">Rang Liste Novog Sada</h2>
          <p className="text-sm text-[#5C442E] mt-0.5">
            Prvoplasirani klan svakog fakulteta predstavlja svoj faks na subotnjem Playoff turniru.
          </p>
        </div>

        <div className="w-full lg:w-auto grid grid-cols-3 sm:inline-flex items-stretch gap-1 p-1 bg-[#EAD9BC] border border-[#B99C72] rounded-xl">
          <button
            type="button"
            onClick={() => setMode('faculty')}
            className={`px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors text-center flex items-center justify-center leading-tight sm:whitespace-nowrap ${
              mode === 'faculty'
                ? 'bg-[#9E2A2B] text-[#FAF3E6]'
                : 'text-[#4F3B27] hover:text-[#2A1D12]'
            }`}
          >
            Interni Fakultetski
          </button>
          <button
            type="button"
            onClick={() => setMode('city')}
            className={`px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors text-center flex items-center justify-center leading-tight sm:whitespace-nowrap ${
              mode === 'city'
                ? 'bg-[#9E2A2B] text-[#FAF3E6]'
                : 'text-[#4F3B27] hover:text-[#2A1D12]'
            }`}
          >
            Globalni Klanovi NS
          </button>
          <button
            type="button"
            onClick={() => setMode('faculties_agg')}
            className={`px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors text-center flex items-center justify-center leading-tight sm:whitespace-nowrap ${
              mode === 'faculties_agg'
                ? 'bg-[#9E2A2B] text-[#FAF3E6]'
                : 'text-[#4F3B27] hover:text-[#2A1D12]'
            }`}
          >
            Zbirna Tabela Fakulteta
          </button>
        </div>
      </div>

      {mode === 'faculty' && (
        <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_4px_16px_rgba(42,29,18,0.08)]">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center justify-center sm:justify-start gap-2 text-sm font-semibold text-[#2A1D12]">
              <Building2 className="w-4 h-4 text-[#9E2A2B] shrink-0" />
              <span>Izaberi fakultet:</span>
            </div>
            <select
              value={selectedFacId}
              onChange={(e) => setSelectedFacId(e.target.value)}
              className="w-full sm:w-auto sm:min-w-[280px] max-w-full px-3.5 py-2.5 rounded-xl bg-[#FBF5E8] border border-[#B99C72] text-sm text-[#2A1D12] text-center sm:text-left truncate focus:outline-none focus:border-[#9E2A2B]"
            >
              {NOVI_SAD_FACULTIES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.shortName} — {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-[#D5C09D]">
            {facultyClans.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#5C442E]">
                Na ovom fakultetu još uvek nije osnovan nijedan klan.
              </div>
            ) : facultyClans.map((clan, idx) => (
              <button
                key={clan.id}
                type="button"
                onClick={() => onInspectClan(clan)}
                className={`w-full text-left py-3.5 px-3 flex items-center justify-between gap-4 rounded-xl transition-colors hover:bg-[#EAD9BC]/70 ${
                  userProfile?.clanId === clan.id ? 'bg-[#B47B2B]/14' : ''
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span
                    className={`w-7 text-center font-mono-nums font-bold text-sm ${
                      idx === 0 ? 'text-[#9E2A2B]' : 'text-[#6A5037]'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <ClanCrestSvg config={clan.crestConfig} size={42} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#2A1D12] truncate">{clan.name}</span>
                      {idx === 0 && (
                        <span className="text-[11px] font-semibold text-[#9C6112] flex items-center gap-1 whitespace-nowrap">
                          <Crown className="w-3.5 h-3.5 fill-[#D99B26]" /> Playoff nosilac
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#5C442E] truncate">
                      {formatClanSubtitle(clan.departmentName, clan.studyYear)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-6 shrink-0 text-right font-mono-nums">
                  <div className="hidden sm:block text-xs text-[#6A5037]">
                    {clan.wins}W · {clan.losses}L
                  </div>
                  <div className="text-base font-bold text-[#9E2A2B]">{clan.points} pts</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === 'city' && (
        <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-5 shadow-[0_4px_16px_rgba(42,29,18,0.08)]">
          <div className="divide-y divide-[#D5C09D]">
            {sortedCityClans.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#5C442E]">
                Još uvek nema kreiranih klanova u Novom Sadu. Registruj svoj profil da osnuješ prvi klan!
              </div>
            ) : sortedCityClans.map((clan, idx) => {
              const fac = NOVI_SAD_FACULTIES.find((f) => f.id === clan.facultyId);
              return (
                <button
                  key={clan.id}
                  type="button"
                  onClick={() => onInspectClan(clan)}
                  className={`w-full text-left py-3.5 px-3 flex items-center justify-between gap-4 rounded-xl transition-colors hover:bg-[#EAD9BC]/70 ${
                    userProfile?.clanId === clan.id ? 'bg-[#B47B2B]/14' : ''
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`w-7 text-center font-mono-nums font-bold text-sm ${
                        idx < 3 ? 'text-[#9E2A2B]' : 'text-[#6A5037]'
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <ClanCrestSvg config={clan.crestConfig} size={42} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#2A1D12] truncate">{clan.name}</span>
                        <span className="text-xs text-[#6A5037] whitespace-nowrap">
                          · {fac?.shortName}
                        </span>
                      </div>
                      <p className="text-xs text-[#5C442E] truncate">
                        {formatClanSubtitle(clan.departmentName, clan.studyYear)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 shrink-0 text-right font-mono-nums">
                    <div className="hidden sm:block text-xs text-[#6A5037]">
                      {clan.wins}W · {clan.losses}L · {clan.memberCount} članova
                    </div>
                    <div className="text-base font-bold text-[#9E2A2B]">{clan.points} pts</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mode === 'faculties_agg' && (
        <div className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-5 shadow-[0_4px_16px_rgba(42,29,18,0.08)]">
          <div className="divide-y divide-[#D5C09D]">
            {facultyAggregates.map((item, idx) => (
              <div key={item.faculty.id} className="py-4 px-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <span
                    className={`w-7 text-center font-mono-nums font-bold text-sm ${
                      idx === 0 ? 'text-[#9E2A2B]' : 'text-[#6A5037]'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <ClanCrestSvg
                    config={item.topClan?.crestConfig ?? DEFAULT_CREST_CONFIG}
                    size={42}
                    className="shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#2A1D12] truncate">
                        {item.faculty.name}
                      </span>
                      {item.hasCrown && (
                        <Crown className="w-4 h-4 text-[#B47B2B] fill-[#D99B26] shrink-0" />
                      )}
                    </div>
                    <div className="text-xs text-[#5C442E] flex items-center gap-2 truncate">
                      <span>{item.faculty.shortName}</span>
                      <span>·</span>
                      {item.topClan ? (
                        <button
                          type="button"
                          onClick={() => onInspectClan(item.topClan!)}
                          className="inline-flex items-center gap-1 hover:text-[#9E2A2B] underline decoration-[#B99C72] underline-offset-2"
                        >
                          <Shield className="w-3 h-3" /> Vodeći: {item.topClan.name}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Shield className="w-3 h-3" /> Vodeći: Nema
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-5 shrink-0 font-mono-nums text-right">
                  <div className="hidden sm:block text-xs text-[#6A5037]">
                    {item.clanCount} klanova · {item.totalWins} pobeda
                  </div>
                  <div className="text-base font-bold text-[#9E2A2B] flex items-center gap-1.5">
                    <Trophy className="w-4 h-4 text-[#B47B2B]" />
                    {item.totalPoints} pts
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
