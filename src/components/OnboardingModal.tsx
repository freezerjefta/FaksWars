import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, Shield, Sparkles, X } from 'lucide-react';
import {
  DEFAULT_CREST_CONFIG,
  formatClanSubtitle,
  getDeterministicClanId,
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
  STUDY_YEAR_LABELS,
} from '../../shared/noviSadData';
import type { ClanDoc, CrestConfig, StudyYear } from '../../shared/types';
import {
  hasOnboardingInput,
  INITIAL_ONBOARDING_DEPARTMENT_ID,
  INITIAL_ONBOARDING_FACULTY_ID,
  INITIAL_ONBOARDING_STUDY_YEAR,
} from '../utils/onboardingCancel';
import { ClanCrestSvg } from './ClanCrestSvg';
import { CrestCustomizer } from './CrestCustomizer';

interface Props {
  existingClans: ClanDoc[];
  onComplete: (input: {
    username: string;
    facultyId: string;
    departmentId: string;
    studyYear: StudyYear;
    customClanName?: string;
    customCrestConfig?: CrestConfig;
  }) => Promise<void>;
  onCancel: () => Promise<void> | void;
}

export function OnboardingModal({ existingClans, onComplete, onCancel }: Props) {
  const [username, setUsername] = useState('');
  const [facultyId, setFacultyId] = useState(INITIAL_ONBOARDING_FACULTY_ID);
  const [studyYear, setStudyYear] = useState<StudyYear>(INITIAL_ONBOARDING_STUDY_YEAR);
  const [customClanName, setCustomClanName] = useState('');
  const [crestConfig, setCrestConfig] = useState<CrestConfig>(DEFAULT_CREST_CONFIG);
  const [submitting, setSubmitting] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [error, setError] = useState('');

  const departments = useMemo(
    () => NOVI_SAD_DEPARTMENTS.filter((d) => d.facultyId === facultyId),
    [facultyId],
  );
  const [departmentId, setDepartmentId] = useState(INITIAL_ONBOARDING_DEPARTMENT_ID);

  const activeDept =
    departments.find((d) => d.id === departmentId) ?? departments[0];

  const targetClanId = activeDept
    ? getDeterministicClanId(activeDept.id, studyYear)
    : '';
  const targetExistingClan = existingClans.find(
    (c) => c.id === targetClanId && !c.isStarterRival,
  );
  const willBecomeCaptain = !targetExistingClan;

  const isDirty = useMemo(
    () =>
      hasOnboardingInput({
        username,
        facultyId,
        departmentId: activeDept?.id ?? departmentId,
        studyYear,
        customClanName,
        crestConfig,
      }),
    [username, facultyId, activeDept?.id, departmentId, studyYear, customClanName, crestConfig],
  );

  const performCancel = useCallback(async () => {
    if (submitting || canceling) return;
    setCanceling(true);
    setError('');
    try {
      await onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Odjava nije uspela.');
      setCanceling(false);
      setShowCancelConfirm(false);
    }
  }, [submitting, canceling, onCancel]);

  const handleRequestCancel = useCallback(() => {
    if (submitting || canceling) return;
    if (isDirty) {
      setShowCancelConfirm(true);
    } else {
      void performCancel();
    }
  }, [submitting, canceling, isDirty, performCancel]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (submitting || canceling) return;
      e.preventDefault();
      if (showCancelConfirm) {
        setShowCancelConfirm(false);
      } else {
        handleRequestCancel();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [submitting, canceling, showCancelConfirm, handleRequestCancel]);

  function handleFacultyChange(nextFacId: string) {
    setFacultyId(nextFacId);
    const firstDept = NOVI_SAD_DEPARTMENTS.find((d) => d.facultyId === nextFacId);
    if (firstDept) setDepartmentId(firstDept.id);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (canceling) return;
    const clean = username.trim();
    if (!/^[a-zA-Z0-9_čćšđžČĆŠĐŽ]{3,24}$/.test(clean)) {
      setError('Username mora imati 3–24 karaktera (slova, brojevi ili _).');
      return;
    }
    if (!activeDept) {
      setError('Izaberi smer.');
      return;
    }

    setShowCancelConfirm(false);
    setSubmitting(true);
    setError('');
    try {
      await onComplete({
        username: clean,
        facultyId,
        departmentId: activeDept.id,
        studyYear,
        customClanName: willBecomeCaptain ? customClanName : undefined,
        customCrestConfig: willBecomeCaptain ? crestConfig : undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri registraciji profila.');
      setSubmitting(false);
    }
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleRequestCancel();
        }
      }}
      className="fixed inset-0 z-50 bg-[#1B120A]/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl bg-[#F5ECD9] border-2 border-[#B99C72] rounded-2xl p-6 space-y-5 my-4 max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#9E2A2B] uppercase tracking-wider">
              Studentski identitet · Univerzitet u Novom Sadu
            </p>
            <h2 className="font-display text-2xl font-bold text-[#2A1D12] mt-1">
              Zaključaj svoj fakultet i klan
            </h2>
            <p className="text-xs text-[#5C442E] mt-1 leading-relaxed">
              Po pravilu <strong className="text-[#2A1D12]">1 smer + 1 godina = 1 klan</strong>, tvoj izbor određuje klan kome pripadaš i zaključava se do kraja semestra.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRequestCancel}
            disabled={submitting || canceling}
            aria-label="Odustani od registracije"
            title="Zatvori"
            className="p-2 rounded-lg text-[#5C442E] hover:text-[#2A1D12] hover:bg-[#EAD9BC] transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#4F3B27] mb-1.5">
              Korisničko ime (username)
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              maxLength={24}
              required
              placeholder="npr. marko_siit"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FBF5E8] border border-[#B99C72] text-[#2A1D12] placeholder-[#8A7154] text-sm focus:outline-none focus:border-[#9E2A2B]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#4F3B27] mb-1.5">
                Fakultet
              </label>
              <select
                value={facultyId}
                onChange={(e) => handleFacultyChange(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#FBF5E8] border border-[#B99C72] text-[#2A1D12] text-sm focus:outline-none focus:border-[#9E2A2B]"
              >
                {NOVI_SAD_FACULTIES.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName} — {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4F3B27] mb-1.5">
                Godina studija
              </label>
              <select
                value={studyYear}
                onChange={(e) => setStudyYear(Number(e.target.value) as StudyYear)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#FBF5E8] border border-[#B99C72] text-[#2A1D12] text-sm focus:outline-none focus:border-[#9E2A2B]"
              >
                {([1, 2, 3, 4, 5] as StudyYear[]).map((yr) => (
                  <option key={yr} value={yr}>
                    {STUDY_YEAR_LABELS[yr]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4F3B27] mb-1.5">
              Studijski smer
            </label>
            <select
              value={activeDept?.id ?? ''}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FBF5E8] border border-[#B99C72] text-[#2A1D12] text-sm focus:outline-none focus:border-[#9E2A2B]"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.shortCode})
                </option>
              ))}
            </select>
          </div>

          {/* Clan Assignment & Crest Creation Preview */}
          <div className="p-4 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#5C442E] flex items-center gap-1.5 font-medium">
                <Shield className="w-3.5 h-3.5 text-[#9E2A2B]" />
                Status klana za smer i godinu
              </span>
              <span className="text-[#9E2A2B] font-semibold flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                {willBecomeCaptain ? 'Osnivaš klan i postaješ Lider' : 'Pridružuješ se postojećem klanu'}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <ClanCrestSvg
                config={targetExistingClan ? targetExistingClan.crestConfig : crestConfig}
                size={68}
                className="shrink-0"
              />
              <div className="min-w-0">
                <div className="font-display text-sm font-bold text-[#2A1D12] truncate">
                  {targetExistingClan
                    ? targetExistingClan.name
                    : customClanName.trim() || `${activeDept?.shortCode ?? 'NS'} Legija`}
                </div>
                <div className="text-xs text-[#5C442E]">
                  {activeDept ? formatClanSubtitle(activeDept.name, studyYear) : ''}
                </div>
                {!targetExistingClan && (
                  <div className="text-[11px] text-[#9E2A2B] font-medium mt-0.5">
                    Klan još nije kreiran — ti ga prvi pokrećeš i dizajniraš grb
                  </div>
                )}
              </div>
            </div>

            {willBecomeCaptain && (
              <div className="pt-3 border-t border-[#C7AE88] space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4F3B27] mb-1.5">
                    Ime novog klana (kao lider možeš ga menjati i kasnije)
                  </label>
                  <input
                    type="text"
                    value={customClanName}
                    onChange={(e) => setCustomClanName(e.target.value)}
                    maxLength={48}
                    placeholder={`npr. ${activeDept?.shortCode ?? 'NS'} Legija`}
                    className="w-full px-3 py-2 rounded-lg bg-[#FBF5E8] border border-[#B99C72] text-[#2A1D12] placeholder-[#8A7154] text-sm focus:outline-none focus:border-[#9E2A2B]"
                  />
                </div>

                <CrestCustomizer
                  config={crestConfig}
                  onChange={setCrestConfig}
                  compact
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-[#5C442E] bg-[#EAD9BC]/70 border border-[#C7AE88] rounded-xl px-3.5 py-2.5">
            <Lock className="w-4 h-4 text-[#9E2A2B] shrink-0" />
            <span>
              Fakultet, smer i godina se zaključavaju do kraja semestra radi sprečavanja lažnih naloga.
            </span>
          </div>

          {error && <p className="text-xs font-medium text-[#9E2A2B]">{error}</p>}

          <button
            type="submit"
            disabled={submitting || canceling}
            className="w-full py-3 px-4 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-sm transition-colors disabled:opacity-50 shadow-sm"
          >
            {submitting ? 'Kreiranje profila i klana...' : 'Potvrdi i uđi u FaksWars'}
          </button>
        </form>
      </div>

      {showCancelConfirm && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !canceling) {
              setShowCancelConfirm(false);
            }
          }}
          className="fixed inset-0 z-[60] bg-[#1B120A]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="onboarding-cancel-title"
            className="w-full max-w-sm bg-[#FBF5E8] border-2 border-[#B99C72] rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <p
              id="onboarding-cancel-title"
              className="text-sm font-semibold text-[#2A1D12] leading-relaxed"
            >
              Odustaješ od registracije? Uneti podaci neće biti sačuvani.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={canceling || submitting}
                onClick={() => void performCancel()}
                className="flex-1 py-2.5 px-3.5 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {canceling ? 'Odjavljivanje...' : 'Odustani od registracije'}
              </button>
              <button
                type="button"
                disabled={canceling}
                onClick={() => setShowCancelConfirm(false)}
                className="flex-1 py-2.5 px-3.5 rounded-xl bg-[#EAD9BC] hover:bg-[#DFCCA8] border border-[#B59A73] text-[#2A1D12] text-xs font-semibold transition-colors disabled:opacity-50"
              >
                Nastavi popunjavanje
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
