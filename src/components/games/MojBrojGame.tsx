import { useEffect, useState } from 'react';
import { Check, Delete, RotateCcw } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import { soundFx } from '../../utils/soundFx';
import type { GameFinishResult } from './MiniGameArena';

interface Props {
  battleContext?: { battleId?: string; duelId?: string; boardNumber: number };
  onComplete: (result: GameFinishResult) => void;
}

type ExprToken =
  | { kind: 'num'; value: number; tileIdx: number }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' | '(' | ')' };

export function MojBrojGame({ battleContext, onComplete }: Props) {
  const [sessionId, setSessionId] = useState('');
  const [target, setTarget] = useState(0);
  const [numbers, setNumbers] = useState<number[]>([]);
  const [tokens, setTokens] = useState<ExprToken[]>([]);
  const [timeLeft, setTimeLeft] = useState(60);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [feedback, setFeedback] = useState<{
    valid: boolean;
    result?: number;
    diff?: number;
    points: number;
    reason?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ sessionId: string; target: number; numbers: number[]; durationSec: number }>(
      '/api/game/moj-broj/start',
      {
        method: 'POST',
        body: JSON.stringify(battleContext ?? {}),
      },
    )
      .then((data) => {
        if (!active) return;
        setSessionId(data.sessionId);
        setTarget(data.target);
        setNumbers(data.numbers);
        setTimeLeft(data.durationSec);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Greška pri pokretanju igre.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [battleContext]);

  useEffect(() => {
    if (loading || loadError || submitted) return;
    if (timeLeft <= 0) {
      handleSubmit();
      return;
    }
    const timer = setTimeout(() => {
      if (timeLeft <= 5) soundFx.playTick();
      setTimeLeft((t) => t - 1);
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, loadError, submitted, timeLeft]);

  const usedTileIndices = tokens
    .filter((t): t is Extract<ExprToken, { kind: 'num' }> => t.kind === 'num')
    .map((t) => t.tileIdx);

  const expressionString = tokens
    .map((t) => (t.kind === 'num' ? String(t.value) : t.value))
    .join(' ');

  function addNumberTile(tileIdx: number) {
    if (submitted || usedTileIndices.includes(tileIdx)) return;
    const last = tokens[tokens.length - 1];
    if (last && (last.kind === 'num' || (last.kind === 'op' && last.value === ')'))) return;
    soundFx.playClick();
    setTokens((prev) => [...prev, { kind: 'num', value: numbers[tileIdx], tileIdx }]);
  }

  function addOp(op: '+' | '-' | '*' | '/' | '(' | ')') {
    if (submitted) return;
    soundFx.playClick();
    setTokens((prev) => [...prev, { kind: 'op', value: op }]);
  }

  async function handleSubmit() {
    if (submitted || !sessionId) return;
    setSubmitted(true);
    try {
      const res = await apiFetch<{
        valid: boolean;
        result?: number;
        diff?: number;
        points: number;
        reason?: string;
        timeMs: number;
        sessionId: string;
      }>('/api/game/moj-broj/submit', {
        method: 'POST',
        body: JSON.stringify({ sessionId, expression: expressionString }),
      });

      if (res.points >= 20) soundFx.playVictory();
      else if (res.points > 0) soundFx.playCorrect();
      else soundFx.playWrong();

      setFeedback(res);
      setTimeout(() => {
        onComplete({
          sessionId: res.sessionId,
          points: res.points,
          timeMs: res.timeMs,
          summary: res.valid
            ? `Rezultat ${res.result} (traženo ${target}, odstupanje ${res.diff}) — ${res.points} poena`
            : res.reason || 'Neispravan izraz — 0 poena',
        });
      }, 1800);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Greška pri slanju izraza.');
    }
  }

  if (loading) {
    return <div className="py-16 text-center text-sm text-[#5C442E]">Generisanje brojeva...</div>;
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
            style={{ width: `${(timeLeft / 60) * 100}%` }}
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

      {/* Target Display */}
      <div className="flex items-center justify-center">
        <div className="px-8 py-4 rounded-2xl bg-[#FBF5E8] border-2 border-[#9E2A2B] text-center shadow-sm">
          <div className="text-xs font-semibold text-[#5C442E] mb-1 uppercase tracking-wider">Traženi broj</div>
          <div className="text-4xl font-mono-nums font-bold text-[#9E2A2B] tracking-wider">
            {target}
          </div>
        </div>
      </div>

      {/* Expression Box */}
      <div className="p-4 rounded-2xl bg-[#EAD9BC] border border-[#C7AE88] min-h-[64px] flex items-center justify-center text-center font-mono-nums text-xl font-bold text-[#2A1D12] break-all">
        {expressionString || (
          <span className="text-sm font-sans font-normal text-[#6A5037]">
            Sastavi matematički izraz koristeći ponuđene brojeve...
          </span>
        )}
      </div>

      {/* 6 Offered Numbers */}
      <div className="grid grid-cols-6 gap-2.5">
        {numbers.map((num, idx) => {
          const used = usedTileIndices.includes(idx);
          return (
            <button
              key={`${num}-${idx}`}
              type="button"
              disabled={used || submitted}
              onClick={() => addNumberTile(idx)}
              className={`h-14 rounded-xl font-mono-nums font-bold text-xl border transition-all ${
                used
                  ? 'bg-[#DFCCA8]/65 border-[#C7AE88] text-[#9A8164] cursor-not-allowed'
                  : 'bg-[#FBF5E8] border-[#B99C72] text-[#2A1D12] hover:border-[#9E2A2B] active:scale-95 shadow-sm'
              }`}
            >
              {num}
            </button>
          );
        })}
      </div>

      {/* Operators */}
      <div className="grid grid-cols-6 gap-2.5">
        {(['+', '-', '*', '/', '(', ')'] as const).map((op) => (
          <button
            key={op}
            type="button"
            disabled={submitted}
            onClick={() => addOp(op)}
            className="h-12 rounded-xl bg-[#EAD9BC] hover:bg-[#DFCCA8] text-[#9E2A2B] font-mono-nums font-bold text-xl border border-[#B99C72] transition-colors"
          >
            {op === '*' ? '×' : op === '/' ? '÷' : op}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm ${
            feedback.points > 0
              ? 'bg-[#3E6B48]/15 border-[#3E6B48]/45 text-[#285E3A]'
              : 'bg-[#9E2A2B]/12 border-[#9E2A2B]/40 text-[#7F1D1D]'
          }`}
        >
          {feedback.valid ? (
            <span className="font-bold">
              Izraz izračunat: {feedback.result} (odstupanje {feedback.diff}) · +{feedback.points} poena!
            </span>
          ) : (
            <span className="font-bold">{feedback.reason}</span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={submitted || tokens.length === 0}
            onClick={() => {
              soundFx.playClick();
              setTokens((p) => p.slice(0, -1));
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-sm font-semibold flex items-center gap-1.5 disabled:opacity-40 transition-colors"
          >
            <Delete className="w-4 h-4" /> Nazad
          </button>
          <button
            type="button"
            disabled={submitted || tokens.length === 0}
            onClick={() => {
              soundFx.playClick();
              setTokens([]);
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-sm font-semibold flex items-center gap-1.5 disabled:opacity-40 transition-colors"
          >
            <RotateCcw className="w-4 h-4" /> Očisti
          </button>
        </div>

        <button
          type="button"
          disabled={submitted}
          onClick={handleSubmit}
          className="min-h-[44px] px-6 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-sm flex items-center gap-2 disabled:opacity-40 transition-colors shadow-sm"
        >
          <Check className="w-4 h-4" /> Potvrdi izraz
        </button>
      </div>
    </div>
  );
}
