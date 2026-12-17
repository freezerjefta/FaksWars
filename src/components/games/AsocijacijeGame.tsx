import { useEffect, useState } from 'react';
import { Check, Lock, Send } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import { soundFx } from '../../utils/soundFx';
import type { GameFinishResult } from './MiniGameArena';

interface Props {
  battleContext?: { battleId?: string; duelId?: string; boardNumber: number };
  onComplete: (result: GameFinishResult) => void;
}

type ColKey = 'A' | 'B' | 'V' | 'G';
type GuessTarget = ColKey | 'FINAL';
const COLS: ColKey[] = ['A', 'B', 'V', 'G'];
const DEFAULT_MAX_WRONG = 3;

export function AsocijacijeGame({ battleContext, onComplete }: Props) {
  const [sessionId, setSessionId] = useState('');
  const [title, setTitle] = useState('');
  const [openedClues, setOpenedClues] = useState<Record<ColKey, Record<number, string>>>({
    A: {},
    B: {},
    V: {},
    G: {},
  });
  const [solvedCols, setSolvedCols] = useState<Record<ColKey, string | null>>({
    A: null,
    B: null,
    V: null,
    G: null,
  });
  const [wrongGuesses, setWrongGuesses] = useState<Record<GuessTarget, number>>({
    A: 0,
    B: 0,
    V: 0,
    G: 0,
    FINAL: 0,
  });
  const [maxWrongAttempts, setMaxWrongAttempts] = useState(DEFAULT_MAX_WRONG);
  const [colInputs, setColInputs] = useState<Record<ColKey, string>>({
    A: '',
    B: '',
    V: '',
    G: '',
  });
  const [finalInput, setFinalInput] = useState('');
  const [finalSolutionText, setFinalSolutionText] = useState<string | null>(null);
  const [fullSolution, setFullSolution] = useState<{
    A: string;
    B: string;
    V: string;
    G: string;
    FINAL: string;
  } | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [timeLeft, setTimeLeft] = useState(90);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{
      sessionId: string;
      title: string;
      durationSec: number;
      maxWrongAttempts?: number;
      wrongGuesses?: Record<GuessTarget, number>;
    }>('/api/game/asocijacije/start', {
      method: 'POST',
      body: JSON.stringify(battleContext ?? {}),
    })
      .then((data) => {
        if (!active) return;
        setSessionId(data.sessionId);
        setTitle(data.title);
        setTimeLeft(data.durationSec);
        if (typeof data.maxWrongAttempts === 'number') {
          setMaxWrongAttempts(data.maxWrongAttempts);
        }
        if (data.wrongGuesses) {
          setWrongGuesses(data.wrongGuesses);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Greška pri pokretanju Asocijacija.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [battleContext]);

  useEffect(() => {
    if (loading || loadError || finished) return;
    if (timeLeft <= 0) {
      finalizeGame();
      return;
    }
    const timer = setTimeout(() => {
      if (timeLeft <= 5) soundFx.playTick();
      setTimeLeft((t) => t - 1);
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, loadError, finished, timeLeft]);

  async function finalizeGame() {
    if (finished || !sessionId) return;
    setFinished(true);
    try {
      const res = await apiFetch<{
        points: number;
        timeMs: number;
        sessionId: string;
        fullSolution?: { A: string; B: string; V: string; G: string; FINAL: string } | null;
      }>('/api/game/asocijacije/finish', {
        method: 'POST',
        body: JSON.stringify({ sessionId }),
      });

      if (res.fullSolution) {
        setFullSolution(res.fullSolution);
        setFinalSolutionText(res.fullSolution.FINAL);
      }
      if (res.points >= 20) soundFx.playVictory();
      else if (res.points > 0) soundFx.playCorrect();
      else soundFx.playWrong();

      setTimeout(() => {
        onComplete({
          sessionId: res.sessionId,
          points: res.points,
          timeMs: res.timeMs,
          summary: res.fullSolution
            ? `Konačno rešenje: ${res.fullSolution.FINAL} — ${res.points} poena`
            : `Asocijacije završene — ${res.points} poena`,
        });
      }, 2200);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Greška pri završetku Asocijacija.');
    }
  }

  async function handleOpenClue(col: ColKey, rowIdx: number) {
    if (finished || !sessionId || solvedCols[col] || openedClues[col][rowIdx]) return;
    const res = await apiFetch<{ col: ColKey; rowIdx: number; clue: string }>(
      '/api/game/asocijacije/clue',
      {
        method: 'POST',
        body: JSON.stringify({ sessionId, col, rowIdx }),
      },
    );
    soundFx.playClick();
    setOpenedClues((prev) => ({
      ...prev,
      [col]: { ...prev[col], [rowIdx]: res.clue },
    }));
  }

  async function handleGuessColumn(col: ColKey) {
    const val = colInputs[col].trim();
    if (!val || finished || !sessionId || solvedCols[col]) return;
    if ((wrongGuesses[col] ?? 0) >= maxWrongAttempts) return;

    try {
      const res = await apiFetch<{
        correct: boolean;
        canonicalAnswer?: string;
        remainingAttempts: number;
        locked: boolean;
        wrongGuesses?: Record<GuessTarget, number>;
      }>('/api/game/asocijacije/guess', {
        method: 'POST',
        body: JSON.stringify({ sessionId, target: col, guess: val }),
      });

      if (res.wrongGuesses) {
        setWrongGuesses(res.wrongGuesses);
      }

      if (res.correct) {
        soundFx.playCorrect();
        setSolvedCols((prev) => ({ ...prev, [col]: res.canonicalAnswer || val }));
        setFeedbackMsg(`Kolona ${col} pogođena!`);
      } else {
        soundFx.playWrong();
        setColInputs((prev) => ({ ...prev, [col]: '' }));
        setFeedbackMsg(
          res.locked
            ? `Kolona ${col} je zaključana nakon ${maxWrongAttempts} netačna pokušaja.`
            : `Nije tačno za kolonu ${col}. Preostalo pokušaja: ${res.remainingAttempts}/${maxWrongAttempts}.`,
        );
      }
    } catch (err) {
      setFeedbackMsg(err instanceof Error ? err.message : 'Greška pri proveri kolone.');
    }
  }

  async function handleGuessFinal() {
    const val = finalInput.trim();
    if (!val || finished || !sessionId) return;
    if ((wrongGuesses.FINAL ?? 0) >= maxWrongAttempts) return;

    try {
      const res = await apiFetch<{
        correct: boolean;
        canonicalAnswer?: string;
        remainingAttempts: number;
        locked: boolean;
        wrongGuesses?: Record<GuessTarget, number>;
      }>('/api/game/asocijacije/guess', {
        method: 'POST',
        body: JSON.stringify({ sessionId, target: 'FINAL', guess: val }),
      });

      if (res.wrongGuesses) {
        setWrongGuesses(res.wrongGuesses);
      }

      if (res.correct) {
        setFinalSolutionText(res.canonicalAnswer || val);
        setFeedbackMsg('Tačno konačno rešenje!');
        await finalizeGame();
      } else {
        soundFx.playWrong();
        setFinalInput('');
        setFeedbackMsg(
          res.locked
            ? `Konačno rešenje je zaključano nakon ${maxWrongAttempts} netačna pokušaja.`
            : `Nije tačno konačno rešenje. Preostalo pokušaja: ${res.remainingAttempts}/${maxWrongAttempts}.`,
        );
      }
    } catch (err) {
      setFeedbackMsg(err instanceof Error ? err.message : 'Greška pri proveri konačnog rešenja.');
    }
  }

  if (loading) {
    return <div className="py-16 text-center text-sm text-[#5C442E]">Otvaranje asocijacija...</div>;
  }

  if (loadError) {
    return <div className="py-16 text-center text-sm font-semibold text-[#9E2A2B]">{loadError}</div>;
  }

  const finalRemaining = Math.max(0, maxWrongAttempts - (wrongGuesses.FINAL ?? 0));
  const finalLocked = finalRemaining === 0 && !finalSolutionText;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#6A5037]">Tema asocijacije</div>
          <div className="font-display text-base font-bold text-[#2A1D12]">{title}</div>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-28 h-2.5 bg-[#EAD9BC] rounded-full overflow-hidden border border-[#B99C72]">
            <div
              className={`h-full transition-all duration-1000 ${
                timeLeft <= 12 ? 'bg-[#9E2A2B]' : 'bg-[#9C6112]'
              }`}
              style={{ width: `${(timeLeft / 90) * 100}%` }}
            />
          </div>
          <span
            className={`font-mono-nums text-lg font-bold w-10 text-right ${
              timeLeft <= 12 ? 'text-[#9E2A2B]' : 'text-[#2A1D12]'
            }`}
          >
            {timeLeft}s
          </span>
        </div>
      </div>

      {/* 4 Columns */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {COLS.map((col) => {
          const solvedAns = solvedCols[col] ?? (fullSolution ? fullSolution[col] : null);
          const colRemaining = Math.max(0, maxWrongAttempts - (wrongGuesses[col] ?? 0));
          const colLocked = colRemaining === 0 && !solvedAns;
          return (
            <div
              key={col}
              className="p-2.5 rounded-xl bg-[#EAD9BC] border border-[#B99C72] space-y-2"
            >
              <div className="flex items-center justify-between text-xs font-bold text-[#9E2A2B]">
                <span>Kolona {col}</span>
                {!solvedAns && (
                  <span
                    className={`font-mono-nums text-[11px] ${
                      colLocked ? 'text-[#7F1D1D]' : 'text-[#6A5037]'
                    }`}
                  >
                    {colLocked ? 'Zaključano (0/3)' : `${colRemaining}/${maxWrongAttempts}`}
                  </span>
                )}
              </div>

              {[0, 1, 2, 3].map((rowIdx) => {
                const text = openedClues[col][rowIdx];
                return (
                  <button
                    key={rowIdx}
                    type="button"
                    disabled={Boolean(text) || Boolean(solvedAns) || finished}
                    onClick={() => handleOpenClue(col, rowIdx)}
                    className={`w-full min-h-[38px] px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                      text
                        ? 'bg-[#2A1D12] border-[#1B120A] text-[#FAF3E6]'
                        : 'bg-[#FBF5E8] border-[#B99C72] text-[#5C442E] hover:border-[#9E2A2B] hover:text-[#2A1D12]'
                    }`}
                  >
                    {text || `${col}${rowIdx + 1}`}
                  </button>
                );
              })}

              {solvedAns ? (
                <div className="min-h-[38px] px-2.5 rounded-lg bg-[#3E6B48]/15 border border-[#3E6B48]/50 text-[#285E3A] text-xs font-bold flex items-center justify-center uppercase">
                  {solvedAns}
                </div>
              ) : colLocked ? (
                <div className="min-h-[38px] px-2.5 rounded-lg bg-[#9E2A2B]/12 border border-[#9E2A2B]/40 text-[#7F1D1D] text-xs font-semibold flex items-center justify-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" /> Zaključana kolona
                </div>
              ) : (
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={colInputs[col]}
                    disabled={finished}
                    onChange={(e) =>
                      setColInputs((prev) => ({ ...prev, [col]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleGuessColumn(col);
                    }}
                    placeholder={`Rešenje ${col}`}
                    className="w-full min-w-0 px-2.5 py-2 rounded-lg bg-[#FBF5E8] border border-[#B99C72] text-xs text-[#2A1D12] placeholder-[#8A7154] focus:outline-none focus:border-[#9E2A2B]"
                  />
                  <button
                    type="button"
                    disabled={finished}
                    onClick={() => handleGuessColumn(col)}
                    className="px-2.5 rounded-lg bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#9E2A2B] shrink-0"
                    aria-label={`Potvrdi kolonu ${col}`}
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Final Solution Bar */}
      <div className="p-4 rounded-xl bg-[#EAD9BC] border border-[#9E2A2B]/60 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#6A5037]">
          <span>Konačno rešenje asocijacije</span>
          {!finalSolutionText && (
            <span className={`font-mono-nums ${finalLocked ? 'text-[#9E2A2B]' : 'text-[#5C442E]'}`}>
              Preostalo pokušaja: {finalRemaining}/{maxWrongAttempts}
            </span>
          )}
        </div>
        {finalSolutionText ? (
          <div className="py-2.5 px-4 rounded-xl bg-[#3E6B48]/15 border border-[#3E6B48]/50 text-[#285E3A] font-display font-bold text-center text-lg uppercase">
            {finalSolutionText}
          </div>
        ) : finalLocked ? (
          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 px-4 rounded-xl bg-[#9E2A2B]/12 border border-[#9E2A2B]/40 text-[#7F1D1D] text-xs font-semibold">
            <span className="flex items-center gap-1.5">
              <Lock className="w-4 h-4" /> Potrošena su sva {maxWrongAttempts} pokušaja za konačno rešenje.
            </span>
            <button
              type="button"
              disabled={finished}
              onClick={finalizeGame}
              className="px-4 py-1.5 rounded-lg bg-[#9E2A2B] text-[#FAF3E6] font-semibold"
            >
              Završi rundu
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <input
              type="text"
              value={finalInput}
              disabled={finished}
              onChange={(e) => setFinalInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleGuessFinal();
              }}
              placeholder="Unesi konačno rešenje..."
              className="flex-1 min-w-[180px] px-3.5 py-2.5 rounded-xl bg-[#FBF5E8] border border-[#B99C72] text-sm text-[#2A1D12] placeholder-[#8A7154] focus:outline-none focus:border-[#9E2A2B]"
            />
            <button
              type="button"
              disabled={finished}
              onClick={handleGuessFinal}
              className="min-h-[44px] px-5 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-sm flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Check className="w-4 h-4" /> Konačno
            </button>
            <button
              type="button"
              disabled={finished}
              onClick={finalizeGame}
              className="min-h-[44px] px-4 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-xs font-semibold transition-colors"
            >
              Završi rundu
            </button>
          </div>
        )}
        {feedbackMsg && <div className="text-xs font-medium text-[#9E2A2B]">{feedbackMsg}</div>}
      </div>
    </div>
  );
}
