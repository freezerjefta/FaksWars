import { useEffect, useState } from 'react';
import { Check, Flag } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import { soundFx } from '../../utils/soundFx';
import type { GameFinishResult } from './MiniGameArena';

type ColKey = 'A' | 'B' | 'V' | 'G';
const COLS: ColKey[] = ['A', 'B', 'V', 'G'];

interface Props {
  battleContext?: { battleId: string; boardNumber: number };
  onComplete: (result: GameFinishResult) => void;
}

export function AsocijacijeGame({ battleContext, onComplete }: Props) {
  const [sessionId, setSessionId] = useState('');
  const [clues, setClues] = useState<Record<ColKey, Array<string | null>>>({
    A: [null, null, null, null],
    B: [null, null, null, null],
    V: [null, null, null, null],
    G: [null, null, null, null],
  });
  const [colInputs, setColInputs] = useState<Record<ColKey, string>>({
    A: '',
    B: '',
    V: '',
    G: '',
  });
  const [solvedCols, setSolvedCols] = useState<Record<ColKey, string | null>>({
    A: null,
    B: null,
    V: null,
    G: null,
  });
  const [finalInput, setFinalInput] = useState('');
  const [finalAnswer, setFinalAnswer] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState(90);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [finished, setFinished] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    let active = true;
    apiFetch<{ sessionId: string; durationSec: number }>('/api/game/asocijacije/start', {
      method: 'POST',
      body: JSON.stringify(battleContext ?? { mode: 'practice' }),
    })
      .then((data) => {
        if (!active) return;
        setSessionId(data.sessionId);
        setTimeLeft(data.durationSec);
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
      finishGame(false);
      return;
    }
    const timer = setTimeout(() => {
      if (timeLeft <= 5) soundFx.playTick();
      setTimeLeft((t) => t - 1);
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, loadError, finished, timeLeft]);

  async function handleOpenTile(col: ColKey, rowIdx: number) {
    if (finished || !sessionId || clues[col][rowIdx] !== null || solvedCols[col]) return;
    soundFx.playClick();
    const res = await apiFetch<{ clue: string }>('/api/game/asocijacije/clue', {
      method: 'POST',
      body: JSON.stringify({ sessionId, col, rowIdx }),
    });
    setClues((prev) => ({
      ...prev,
      [col]: prev[col].map((c, idx) => (idx === rowIdx ? res.clue : c)),
    }));
  }

  async function handleGuessCol(col: ColKey, e: React.FormEvent) {
    e.preventDefault();
    if (finished || !sessionId || solvedCols[col] || !colInputs[col].trim()) return;
    const res = await apiFetch<{ correct: boolean; canonicalAnswer?: string }>(
      '/api/game/asocijacije/guess',
      {
        method: 'POST',
        body: JSON.stringify({ sessionId, target: col, guess: colInputs[col] }),
      },
    );
    if (res.correct && res.canonicalAnswer) {
      soundFx.playCorrect();
      setSolvedCols((prev) => ({ ...prev, [col]: res.canonicalAnswer! }));
      setStatusMsg(`Kolona ${col} rešena: ${res.canonicalAnswer}`);
    } else {
      soundFx.playWrong();
      setStatusMsg(`Netačan pokušaj za kolonu ${col}.`);
    }
  }

  async function handleGuessFinal(e: React.FormEvent) {
    e.preventDefault();
    if (finished || !sessionId || !finalInput.trim()) return;
    const res = await apiFetch<{
      correct: boolean;
      canonicalAnswer?: string;
    }>('/api/game/asocijacije/guess', {
      method: 'POST',
      body: JSON.stringify({ sessionId, target: 'FINAL', guess: finalInput }),
    });
    if (res.correct && res.canonicalAnswer) {
      setFinalAnswer(res.canonicalAnswer);
      await finishGame(true);
    } else {
      soundFx.playWrong();
      setStatusMsg('Netačno konačno rešenje. Pokušaj ponovo!');
    }
  }

  async function finishGame(wasFinalSolved: boolean) {
    if (finished || !sessionId) return;
    setFinished(true);
    try {
      const res = await apiFetch<{
        points: number;
        timeMs: number;
        sessionId: string;
        fullSolution: {
          A: string;
          B: string;
          V: string;
          G: string;
          FINAL: string;
          clues: Record<ColKey, string[]>;
        };
      }>('/api/game/asocijacije/finish', {
        method: 'POST',
        body: JSON.stringify({ sessionId }),
      });

      if (wasFinalSolved) soundFx.playVictory();
      setClues(res.fullSolution.clues);
      setSolvedCols({
        A: res.fullSolution.A,
        B: res.fullSolution.B,
        V: res.fullSolution.V,
        G: res.fullSolution.G,
      });
      setFinalAnswer(res.fullSolution.FINAL);

      setTimeout(() => {
        onComplete({
          sessionId: res.sessionId,
          points: res.points,
          timeMs: res.timeMs,
          summary: `Konačno: "${res.fullSolution.FINAL}" — ${res.points} poena`,
        });
      }, 1800);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Greška pri završetku Asocijacija.');
    }
  }

  if (loading) {
    return <div className="py-16 text-center text-sm text-[#5C442E]">Priprema asocijacija...</div>;
  }

  if (loadError) {
    return <div className="py-16 text-center text-sm font-semibold text-[#9E2A2B]">{loadError}</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1 h-2.5 bg-[#EAD9BC] rounded-full overflow-hidden border border-[#B99C72]">
          <div
            className={`h-full transition-all duration-1000 ${
              timeLeft <= 15 ? 'bg-[#9E2A2B]' : 'bg-[#9C6112]'
            }`}
            style={{ width: `${(timeLeft / 90) * 100}%` }}
          />
        </div>
        <span
          className={`font-mono-nums text-lg font-bold w-12 text-right ${
            timeLeft <= 15 ? 'text-[#9E2A2B]' : 'text-[#2A1D12]'
          }`}
        >
          {timeLeft}s
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {COLS.map((col) => {
          const solved = solvedCols[col];
          return (
            <div
              key={col}
              className="p-2.5 rounded-xl bg-[#EAD9BC] border border-[#C7AE88] space-y-2"
            >
              <div className="font-display text-center text-xs font-bold text-[#9E2A2B]">Kolona {col}</div>
              {[0, 1, 2, 3].map((rowIdx) => {
                const revealed = clues[col][rowIdx];
                return (
                  <button
                    key={rowIdx}
                    type="button"
                    disabled={revealed !== null || Boolean(solved) || finished}
                    onClick={() => handleOpenTile(col, rowIdx)}
                    className={`w-full min-h-[40px] px-2 rounded-lg text-xs font-semibold border transition-colors ${
                      revealed
                        ? 'bg-[#FBF5E8] border-[#B99C72] text-[#2A1D12]'
                        : 'bg-[#DFCCA8] border-[#B99C72] text-[#4F3B27] hover:border-[#9E2A2B] hover:text-[#9E2A2B]'
                    }`}
                  >
                    {revealed ?? `${col}${rowIdx + 1}`}
                  </button>
                );
              })}

              {solved ? (
                <div className="min-h-[40px] px-2 rounded-lg bg-[#3E6B48]/15 border border-[#3E6B48]/50 text-[#285E3A] text-xs font-bold flex items-center justify-center gap-1">
                  <Check className="w-3.5 h-3.5" /> {solved}
                </div>
              ) : (
                <form onSubmit={(e) => handleGuessCol(col, e)} className="flex gap-1">
                  <input
                    type="text"
                    value={colInputs[col]}
                    onChange={(e) =>
                      setColInputs((prev) => ({ ...prev, [col]: e.target.value }))
                    }
                    placeholder={`Rešenje ${col}...`}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#FBF5E8] border border-[#B99C72] text-xs text-[#2A1D12] placeholder-[#8A7154] focus:outline-none focus:border-[#9E2A2B]"
                  />
                  <button
                    type="submit"
                    className="px-2.5 rounded-lg bg-[#DFCCA8] hover:bg-[#9E2A2B] hover:text-[#FAF3E6] border border-[#B59A73] text-xs font-bold text-[#2A1D12] transition-colors"
                  >
                    OK
                  </button>
                </form>
              )}
            </div>
          );
        })}
      </div>

      {statusMsg && (
        <div className="text-xs text-center text-[#9E2A2B] font-semibold">{statusMsg}</div>
      )}

      {/* Final Answer */}
      <div className="p-3.5 rounded-xl bg-[#EAD9BC] border border-[#C7AE88]">
        {finalAnswer ? (
          <div className="font-display text-center text-base font-bold text-[#285E3A]">
            Konačno rešenje: {finalAnswer}
          </div>
        ) : (
          <form onSubmit={handleGuessFinal} className="flex flex-wrap sm:flex-nowrap gap-2.5">
            <input
              type="text"
              value={finalInput}
              onChange={(e) => setFinalInput(e.target.value)}
              placeholder="Unesi KONAČNO REŠENJE..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#FBF5E8] border border-[#B99C72] text-sm text-[#2A1D12] placeholder-[#8A7154] focus:outline-none focus:border-[#9E2A2B]"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-sm font-semibold transition-colors shadow-sm"
            >
              Pogodi Konačno
            </button>
            <button
              type="button"
              onClick={() => finishGame(false)}
              className="px-4 py-2.5 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Flag className="w-3.5 h-3.5" /> Završi
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
