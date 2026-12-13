import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import { soundFx } from '../../utils/soundFx';
import type { GameFinishResult } from './MiniGameArena';

interface Props {
  battleContext?: { battleId: string; boardNumber: number };
  onComplete: (result: GameFinishResult) => void;
}

interface LeftRowState {
  text: string;
  status: 'pending' | 'correct' | 'missed';
  matchedRight?: string;
}

export function SpojniceGame({ battleContext, onComplete }: Props) {
  const [sessionId, setSessionId] = useState('');
  const [title, setTitle] = useState('');
  const [leftRows, setLeftRows] = useState<LeftRowState[]>([]);
  const [rightItems, setRightItems] = useState<string[]>([]);
  const [usedRight, setUsedRight] = useState<string[]>([]);
  const [activeLeftIdx, setActiveLeftIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(60);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{
      sessionId: string;
      title: string;
      leftItems: string[];
      rightItems: string[];
      durationSec: number;
    }>('/api/game/spojnice/start', {
      method: 'POST',
      body: JSON.stringify(battleContext ?? { mode: 'practice' }),
    })
      .then((data) => {
        if (!active) return;
        setSessionId(data.sessionId);
        setTitle(data.title);
        setLeftRows(data.leftItems.map((text) => ({ text, status: 'pending' })));
        setRightItems(data.rightItems);
        setTimeLeft(data.durationSec);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Greška pri pokretanju Spojnica.');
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
        correctCount: number;
        timeMs: number;
        sessionId: string;
      }>('/api/game/spojnice/finish', {
        method: 'POST',
        body: JSON.stringify({ sessionId }),
      });
      if (res.points >= 20) soundFx.playVictory();
      setTimeout(() => {
        onComplete({
          sessionId: res.sessionId,
          points: res.points,
          timeMs: res.timeMs,
          summary: `Povezano ${res.correctCount} / 8 parova — ${res.points} poena`,
        });
      }, 1200);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Greška pri završetku Spojnica.');
    }
  }

  async function handlePickRight(rightText: string) {
    if (finished || !sessionId || usedRight.includes(rightText) || activeLeftIdx >= leftRows.length) return;
    const currentLeft = leftRows[activeLeftIdx];
    if (!currentLeft || currentLeft.status !== 'pending') return;

    const check = await apiFetch<{ correct: boolean }>('/api/game/spojnice/step', {
      method: 'POST',
      body: JSON.stringify({ sessionId, leftText: currentLeft.text, rightText }),
    });

    if (check.correct) {
      soundFx.playCorrect();
      setUsedRight((prev) => [...prev, rightText]);
    } else {
      soundFx.playWrong();
    }

    const updatedRows = leftRows.map((row, idx) =>
      idx === activeLeftIdx
        ? {
            ...row,
            status: (check.correct ? 'correct' : 'missed') as 'correct' | 'missed',
            ...(check.correct ? { matchedRight: rightText } : {}),
          }
        : row,
    );
    setLeftRows(updatedRows);

    const nextPending = updatedRows.findIndex((r, idx) => idx > activeLeftIdx && r.status === 'pending');
    if (nextPending !== -1) {
      setActiveLeftIdx(nextPending);
    } else {
      const anyPending = updatedRows.findIndex((r) => r.status === 'pending');
      if (anyPending !== -1) {
        setActiveLeftIdx(anyPending);
      } else {
        finalizeGame();
      }
    }
  }

  if (loading) {
    return <div className="py-16 text-center text-sm text-[#5C442E]">Priprema spojnica...</div>;
  }

  if (loadError) {
    return <div className="py-16 text-center text-sm font-semibold text-[#9E2A2B]">{loadError}</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#6A5037]">Tema runde</div>
          <div className="font-display text-base font-bold text-[#2A1D12]">{title}</div>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-28 h-2.5 bg-[#EAD9BC] rounded-full overflow-hidden border border-[#B99C72]">
            <div
              className={`h-full transition-all duration-1000 ${
                timeLeft <= 10 ? 'bg-[#9E2A2B]' : 'bg-[#9C6112]'
              }`}
              style={{ width: `${(timeLeft / 60) * 100}%` }}
            />
          </div>
          <span
            className={`font-mono-nums text-lg font-bold w-10 text-right ${
              timeLeft <= 10 ? 'text-[#9E2A2B]' : 'text-[#2A1D12]'
            }`}
          >
            {timeLeft}s
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Left Column */}
        <div className="space-y-2">
          {leftRows.map((row, idx) => {
            const isActive = idx === activeLeftIdx && row.status === 'pending' && !finished;
            return (
              <div
                key={row.text}
                className={`min-h-[46px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors ${
                  row.status === 'correct'
                    ? 'bg-[#3E6B48]/15 border-[#3E6B48]/50 text-[#285E3A]'
                    : row.status === 'missed'
                      ? 'bg-[#9E2A2B]/12 border-[#9E2A2B]/45 text-[#7F1D1D]'
                      : isActive
                        ? 'bg-[#D99B26]/20 border-[#9E2A2B] text-[#2A1D12] font-bold'
                        : 'bg-[#EAD9BC] border-[#C7AE88] text-[#4F3B27]'
                }`}
              >
                <span className="truncate">{row.text}</span>
                {row.status === 'correct' && <Check className="w-4 h-4 text-[#285E3A] shrink-0" />}
                {row.status === 'missed' && <X className="w-4 h-4 text-[#9E2A2B] shrink-0" />}
              </div>
            );
          })}
        </div>

        {/* Right Column */}
        <div className="space-y-2">
          {rightItems.map((rightText) => {
            const isUsed = usedRight.includes(rightText);
            return (
              <button
                key={rightText}
                type="button"
                disabled={isUsed || finished}
                onClick={() => handlePickRight(rightText)}
                className={`w-full min-h-[46px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium text-left transition-all ${
                  isUsed
                    ? 'bg-[#DFCCA8]/65 border-[#C7AE88] text-[#9A8164] line-through cursor-not-allowed'
                    : 'bg-[#FBF5E8] border-[#B99C72] text-[#2A1D12] hover:border-[#9E2A2B] active:scale-[0.98] shadow-sm'
                }`}
              >
                {rightText}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
