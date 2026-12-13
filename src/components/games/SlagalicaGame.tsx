import { useEffect, useState } from 'react';
import { Check, Delete, RotateCcw } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import { soundFx } from '../../utils/soundFx';
import type { GameFinishResult } from './MiniGameArena';

interface Props {
  battleContext?: { battleId: string; boardNumber: number };
  onComplete: (result: GameFinishResult) => void;
}

export function SlagalicaGame({ battleContext, onComplete }: Props) {
  const [sessionId, setSessionId] = useState('');
  const [letters, setLetters] = useState<string[]>([]);
  const [usedIndices, setUsedIndices] = useState<number[]>([]);
  const [timeLeft, setTimeLeft] = useState(60);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [feedback, setFeedback] = useState<{
    valid: boolean;
    points: number;
    reason?: string;
    bestWord?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ sessionId: string; letters: string[]; durationSec: number }>(
      '/api/game/slagalica/start',
      {
        method: 'POST',
        body: JSON.stringify(battleContext ?? { mode: 'practice' }),
      },
    )
      .then((data) => {
        if (!active) return;
        setSessionId(data.sessionId);
        setLetters(data.letters);
        setTimeLeft(data.durationSec);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Greška pri pokretanju runde.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [battleContext]);

  useEffect(() => {
    if (loading || loadError || submitted) return;
    if (timeLeft <= 0) {
      handleSubmitWord();
      return;
    }
    const timer = setTimeout(() => {
      if (timeLeft <= 5) soundFx.playTick();
      setTimeLeft((t) => t - 1);
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, loadError, submitted, timeLeft]);

  const assembledWord = usedIndices.map((i) => letters[i]).join('');

  function handlePickLetter(idx: number) {
    if (submitted || usedIndices.includes(idx)) return;
    soundFx.playClick();
    setUsedIndices((prev) => [...prev, idx]);
  }

  function handleBackspace() {
    if (submitted || usedIndices.length === 0) return;
    soundFx.playClick();
    setUsedIndices((prev) => prev.slice(0, -1));
  }

  function handleClear() {
    if (submitted) return;
    soundFx.playClick();
    setUsedIndices([]);
  }

  async function handleSubmitWord() {
    if (submitted || !sessionId) return;
    setSubmitted(true);
    try {
      const res = await apiFetch<{
        valid: boolean;
        points: number;
        reason?: string;
        bestWord?: string;
        timeMs: number;
        sessionId: string;
      }>('/api/game/slagalica/submit', {
        method: 'POST',
        body: JSON.stringify({ sessionId, word: assembledWord }),
      });

      if (res.points > 0) soundFx.playVictory();
      else soundFx.playWrong();

      setFeedback(res);
      setTimeout(() => {
        onComplete({
          sessionId: res.sessionId,
          points: res.points,
          timeMs: res.timeMs,
          summary: res.valid
            ? `Reč "${assembledWord.toUpperCase()}" — ${res.points} poena (najduža: ${res.bestWord?.toUpperCase()})`
            : `${res.reason || 'Bez validne reči'} (najduža: ${res.bestWord?.toUpperCase()})`,
        });
      }, 1800);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Greška pri slanju reči.');
    }
  }

  if (loading) {
    return <div className="py-16 text-center text-sm text-[#5C442E]">Učitavanje slova...</div>;
  }

  if (loadError) {
    return <div className="py-16 text-center text-sm font-semibold text-[#9E2A2B]">{loadError}</div>;
  }

  return (
    <div className="space-y-6">
      {/* Timer Bar */}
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

      {/* Assembled Word Slot */}
      <div className="p-5 rounded-2xl bg-[#EAD9BC] border border-[#C7AE88] min-h-[84px] flex flex-wrap items-center justify-center gap-2">
        {usedIndices.length === 0 ? (
          <span className="text-sm text-[#6A5037]">
            Klikni na pločice ispod da sastaviš najdužu srpsku reč...
          </span>
        ) : (
          usedIndices.map((tileIdx, pos) => (
            <span
              key={`${tileIdx}-${pos}`}
              className="min-w-[44px] h-12 px-2.5 rounded-xl bg-[#2A1D12] border border-[#1B120A] text-[#FAF3E6] font-display font-bold text-xl flex items-center justify-center uppercase shadow-sm"
            >
              {letters[tileIdx]}
            </span>
          ))
        )}
      </div>

      {/* 12 Letter Tiles */}
      <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
        {letters.map((letter, idx) => {
          const used = usedIndices.includes(idx);
          return (
            <button
              key={`${letter}-${idx}`}
              type="button"
              disabled={used || submitted}
              onClick={() => handlePickLetter(idx)}
              className={`h-14 rounded-xl font-display font-bold text-2xl uppercase border transition-transform duration-150 ${
                used
                  ? 'bg-[#DFCCA8]/65 border-[#C7AE88] text-[#9A8164] scale-95 cursor-not-allowed'
                  : 'bg-[#FBF5E8] border-[#B99C72] text-[#2A1D12] hover:border-[#9E2A2B] hover:-translate-y-0.5 active:scale-95 shadow-sm'
              }`}
            >
              {letter}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm ${
            feedback.valid
              ? 'bg-[#3E6B48]/15 border-[#3E6B48]/45 text-[#285E3A]'
              : 'bg-[#9E2A2B]/12 border-[#9E2A2B]/40 text-[#7F1D1D]'
          }`}
        >
          <div className="font-bold">
            {feedback.valid ? `Prihvaćeno! +${feedback.points} poena` : feedback.reason}
          </div>
          {feedback.bestWord && (
            <div className="text-xs opacity-90 mt-1">
              Reč računara: <strong className="uppercase">{feedback.bestWord}</strong>
            </div>
          )}
        </div>
      )}

      {/* Action Controls */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={submitted || usedIndices.length === 0}
            onClick={handleBackspace}
            className="min-h-[44px] px-4 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-sm font-semibold flex items-center gap-1.5 disabled:opacity-40 transition-colors"
          >
            <Delete className="w-4 h-4" /> Obriši
          </button>
          <button
            type="button"
            disabled={submitted || usedIndices.length === 0}
            onClick={handleClear}
            className="min-h-[44px] px-4 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-sm font-semibold flex items-center gap-1.5 disabled:opacity-40 transition-colors"
          >
            <RotateCcw className="w-4 h-4" /> Isprazni
          </button>
        </div>

        <button
          type="button"
          disabled={submitted}
          onClick={handleSubmitWord}
          className="min-h-[44px] px-6 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-sm flex items-center gap-2 disabled:opacity-40 transition-colors shadow-sm"
        >
          <Check className="w-4 h-4" /> Potvrdi reč
        </button>
      </div>
    </div>
  );
}
