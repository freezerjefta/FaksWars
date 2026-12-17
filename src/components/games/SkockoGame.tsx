import { useEffect, useState } from 'react';
import { Check, Delete } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import { soundFx } from '../../utils/soundFx';
import type { GameFinishResult } from './MiniGameArena';

type SkockoSymbol = 'skocko' | 'tref' | 'pik' | 'herc' | 'karo' | 'zvezda';

interface Props {
  battleContext?: { battleId?: string; duelId?: string; boardNumber: number };
  onComplete: (result: GameFinishResult) => void;
}

const SYMBOL_META: Record<SkockoSymbol, { label: string; color: string; glyph: string }> = {
  skocko: { label: 'Skočko', color: '#F59E0B', glyph: '☺' },
  tref: { label: 'Tref', color: '#10B981', glyph: '♣' },
  pik: { label: 'Pik', color: '#38BDF8', glyph: '♠' },
  herc: { label: 'Herc', color: '#EF4444', glyph: '♥' },
  karo: { label: 'Karo', color: '#FB923C', glyph: '♦' },
  zvezda: { label: 'Zvezda', color: '#FACC15', glyph: '★' },
};

interface AttemptRow {
  guess: SkockoSymbol[];
  exact: number;
  misplaced: number;
}

export function SkockoGame({ battleContext, onComplete }: Props) {
  const [sessionId, setSessionId] = useState('');
  const [symbols, setSymbols] = useState<SkockoSymbol[]>([]);
  const [rows, setRows] = useState<AttemptRow[]>([]);
  const [currentGuess, setCurrentGuess] = useState<SkockoSymbol[]>([]);
  const [timeLeft, setTimeLeft] = useState(75);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [finished, setFinished] = useState(false);
  const [solution, setSolution] = useState<SkockoSymbol[] | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ sessionId: string; symbols: SkockoSymbol[]; durationSec: number }>(
      '/api/game/skocko/start',
      {
        method: 'POST',
        body: JSON.stringify(battleContext ?? {}),
      },
    )
      .then((data) => {
        if (!active) return;
        setSessionId(data.sessionId);
        setSymbols(data.symbols);
        setTimeLeft(data.durationSec);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Greška pri pokretanju Skočka.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [battleContext]);

  useEffect(() => {
    if (loading || loadError || finished) return;
    if (timeLeft <= 0) {
      handleTimeoutFinish();
      return;
    }
    const timer = setTimeout(() => {
      if (timeLeft <= 5) soundFx.playTick();
      setTimeLeft((t) => t - 1);
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, loadError, finished, timeLeft]);

  async function handleTimeoutFinish() {
    if (finished || !sessionId) return;
    setFinished(true);
    soundFx.playWrong();
    try {
      const res = await apiFetch<{
        points: number;
        timeMs: number;
        solution?: SkockoSymbol[];
        sessionId: string;
      }>('/api/game/skocko/finish', {
        method: 'POST',
        body: JSON.stringify({ sessionId }),
      });
      if (res.solution) setSolution(res.solution);
      setTimeout(() => {
        onComplete({
          sessionId: res.sessionId,
          points: res.points,
          timeMs: res.timeMs,
          summary: 'Vreme je isteklo u igri Skočko — 0 poena',
        });
      }, 1200);
    } catch {
      setTimeout(() => {
        onComplete({
          sessionId,
          points: 0,
          timeMs: 75000,
          summary: 'Vreme je isteklo u igri Skočko — 0 poena',
        });
      }, 1200);
    }
  }

  function addSymbol(sym: SkockoSymbol) {
    if (finished || currentGuess.length >= 4) return;
    soundFx.playClick();
    setCurrentGuess((prev) => [...prev, sym]);
  }

  async function submitRow() {
    if (finished || !sessionId || currentGuess.length !== 4) return;

    const res = await apiFetch<{
      exact: number;
      misplaced: number;
      attemptNumber: number;
      won: boolean;
      finished: boolean;
      points: number;
      timeMs: number;
      sessionId: string;
      solution?: SkockoSymbol[];
    }>('/api/game/skocko/guess', {
      method: 'POST',
      body: JSON.stringify({
        sessionId,
        guess: currentGuess,
      }),
    });

    setRows((prev) => [...prev, { guess: currentGuess, exact: res.exact, misplaced: res.misplaced }]);
    setCurrentGuess([]);

    if (res.finished) {
      setFinished(true);
      if (res.solution) setSolution(res.solution);
      if (res.won) soundFx.playVictory();
      else soundFx.playWrong();

      setTimeout(() => {
        onComplete({
          sessionId: res.sessionId,
          points: res.points,
          timeMs: res.timeMs,
          summary: res.won
            ? `Pogođeno u ${res.attemptNumber}. redu — ${res.points} poena`
            : 'Kombinacija nije pogođena u 6 pokušaja — 0 poena',
        });
      }, 1700);
    } else {
      soundFx.playClick();
    }
  }

  if (loading) {
    return <div className="py-16 text-center text-sm text-[#5C442E]">Mešanje kombinacije...</div>;
  }

  if (loadError) {
    return <div className="py-16 text-center text-sm font-semibold text-[#9E2A2B]">{loadError}</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1 h-2.5 bg-[#EAD9BC] rounded-full overflow-hidden border border-[#B99C72]">
          <div
            className={`h-full transition-all duration-1000 ${
              timeLeft <= 10 ? 'bg-[#9E2A2B]' : 'bg-[#9C6112]'
            }`}
            style={{ width: `${(timeLeft / 75) * 100}%` }}
          />
        </div>
        <span
          className={`font-mono-nums text-lg font-bold w-12 text-right ${
            timeLeft <= 10 ? 'text-[#9E2A2B]' : 'text-[#2A1D12]'
          }`}
        >
          {timeLeft}s
        </span>
      </div>

      {/* 6 Attempt Rows */}
      <div className="space-y-2">
        {Array.from({ length: 6 }, (_, rowIdx) => {
          const past = rows[rowIdx];
          const isCurrent = rowIdx === rows.length && !finished;
          const rowSymbols: Array<SkockoSymbol | null> = past
            ? past.guess
            : isCurrent
              ? [0, 1, 2, 3].map((i) => currentGuess[i] ?? null)
              : [null, null, null, null];

          return (
            <div
              key={rowIdx}
              className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl border ${
                isCurrent
                  ? 'bg-[#FBF5E8] border-[#9E2A2B] shadow-sm'
                  : 'bg-[#EAD9BC] border-[#C7AE88]'
              }`}
            >
              <span className="font-mono-nums text-xs font-semibold text-[#6A5037] w-4">{rowIdx + 1}.</span>
              <div className="grid grid-cols-4 gap-2 flex-1 max-w-[240px]">
                {rowSymbols.map((sym, slotIdx) => (
                  <div
                    key={slotIdx}
                    className={`h-11 rounded-lg border flex items-center justify-center text-xl font-bold ${
                      sym
                        ? 'bg-[#23180F] border-[#7C5D3E]'
                        : 'bg-[#DFCCA8] border-[#B99C72]'
                    }`}
                    style={{ color: sym ? SYMBOL_META[sym].color : '#8A7154' }}
                  >
                    {sym ? SYMBOL_META[sym].glyph : '·'}
                  </div>
                ))}
              </div>

              {/* Feedback Pegs (Red = Exact, Gold = Misplaced) */}
              <div className="grid grid-cols-4 gap-1.5 w-24 justify-items-center">
                {past
                  ? Array.from({ length: 4 }, (_, pegIdx) => {
                      const isExact = pegIdx < past.exact;
                      const isMisplaced =
                        pegIdx >= past.exact && pegIdx < past.exact + past.misplaced;
                      return (
                        <span
                          key={pegIdx}
                          className={`w-4 h-4 rounded-full border ${
                            isExact
                              ? 'bg-[#9E2A2B] border-[#7F1D1D]'
                              : isMisplaced
                                ? 'bg-[#D99B26] border-[#9C6112]'
                                : 'bg-[#DFCCA8] border-[#B99C72]'
                          }`}
                          title={
                            isExact
                              ? 'Tačno mesto'
                              : isMisplaced
                                ? 'Pogrešno mesto'
                                : 'Nije u kombinaciji'
                          }
                        />
                      );
                    })
                  : Array.from({ length: 4 }, (_, pegIdx) => (
                      <span
                        key={pegIdx}
                        className="w-4 h-4 rounded-full bg-[#DFCCA8] border border-[#B99C72]"
                      />
                    ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Solution Reveal on Finish */}
      {solution && (
        <div className="p-3 rounded-xl bg-[#EAD9BC] border border-[#9E2A2B]/60 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#2A1D12]">Tražena kombinacija:</span>
          <div className="flex items-center gap-2">
            {solution.map((s, i) => (
              <span
                key={i}
                className="w-9 h-9 rounded-lg bg-[#23180F] border border-[#7C5D3E] flex items-center justify-center text-lg font-bold"
                style={{ color: SYMBOL_META[s].color }}
              >
                {SYMBOL_META[s].glyph}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Symbol Picker */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {symbols.map((sym) => (
          <button
            key={sym}
            type="button"
            disabled={finished || currentGuess.length >= 4}
            onClick={() => addSymbol(sym)}
            className="min-h-[54px] px-2 py-2 rounded-xl bg-[#FBF5E8] border border-[#B99C72] hover:border-[#9E2A2B] flex flex-col items-center justify-center gap-1 disabled:opacity-40 shadow-sm transition-colors"
          >
            <span
              className="w-7 h-7 rounded-md bg-[#23180F] border border-[#7C5D3E] flex items-center justify-center text-base font-bold"
              style={{ color: SYMBOL_META[sym].color }}
            >
              {SYMBOL_META[sym].glyph}
            </span>
            <span className="text-[11px] font-semibold text-[#2A1D12]">{SYMBOL_META[sym].label}</span>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={finished || currentGuess.length === 0}
          onClick={() => {
            soundFx.playClick();
            setCurrentGuess((p) => p.slice(0, -1));
          }}
          className="min-h-[44px] px-4 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-sm font-semibold flex items-center gap-1.5 disabled:opacity-40 transition-colors"
        >
          <Delete className="w-4 h-4" /> Obriši
        </button>
        <button
          type="button"
          disabled={finished || currentGuess.length !== 4}
          onClick={submitRow}
          className="min-h-[44px] px-6 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-sm flex items-center gap-2 disabled:opacity-40 transition-colors shadow-sm"
        >
          <Check className="w-4 h-4" /> Proveri red
        </button>
      </div>
    </div>
  );
}
