import { useState } from 'react';
import { Volume2, VolumeX, X, Trophy, Play } from 'lucide-react';
import { MINI_GAME_META } from '../../../shared/noviSadData';
import type { MiniGameType } from '../../../shared/types';
import { soundFx } from '../../utils/soundFx';
import { AsocijacijeGame } from './AsocijacijeGame';
import { MojBrojGame } from './MojBrojGame';
import { SkockoGame } from './SkockoGame';
import { SlagalicaGame } from './SlagalicaGame';
import { SpojniceGame } from './SpojniceGame';

export interface GameFinishResult {
  sessionId: string;
  points: number;
  timeMs: number;
  summary: string;
}

interface Props {
  gameType: MiniGameType;
  battleContext?: { battleId?: string; duelId?: string; boardNumber: number };
  contextTitle: string;
  onFinish: (result: GameFinishResult) => Promise<void> | void;
  onClose: () => void;
}

type ArenaPhase = 'TITLE_MENU' | 'PLAYING' | 'ROUND_SUMMARY';

export function MiniGameArena({
  gameType,
  battleContext,
  contextTitle,
  onFinish,
  onClose,
}: Props) {
  const [phase, setPhase] = useState<ArenaPhase>('TITLE_MENU');
  const [muted, setMuted] = useState(soundFx.muted);
  const [result, setResult] = useState<GameFinishResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const meta = MINI_GAME_META[gameType];

  function toggleMute() {
    soundFx.muted = !muted;
    setMuted(soundFx.muted);
  }

  async function handleGameComplete(res: GameFinishResult) {
    setResult(res);
    setPhase('ROUND_SUMMARY');
    setSaving(true);
    setSaveError('');
    try {
      await onFinish(res);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Greška pri upisu rezultata.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#1B120A]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-3xl bg-[#F5ECD9] border-2 border-[#B99C72] rounded-2xl overflow-hidden my-auto shadow-2xl">
        {/* Top Arena HUD */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#C7AE88] bg-[#EAD9BC]">
          <div>
            <div className="text-[11px] text-[#9E2A2B] font-semibold uppercase tracking-wider">{contextTitle}</div>
            <h2 className="font-display text-lg font-bold text-[#2A1D12]">{meta.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C442E] hover:text-[#2A1D12] hover:bg-[#DFCCA8] transition-colors"
              aria-label={muted ? 'Uključi zvuk' : 'Isključi zvuk'}
            >
              {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C442E] hover:text-[#2A1D12] hover:bg-[#DFCCA8] transition-colors"
              aria-label="Zatvori arenu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {phase === 'TITLE_MENU' && (
            <div className="py-8 text-center space-y-5 max-w-md mx-auto">
              <div className="space-y-2">
                <div className="text-xs font-mono-nums font-semibold text-[#6A5037]">
                  Trajanje: {meta.durationSec}s · Maksimum: {meta.maxPoints} poena
                </div>
                <h3 className="font-display text-2xl font-bold text-[#2A1D12]">{meta.title}</h3>
                <p className="text-sm text-[#4F3B27] leading-relaxed">{meta.subtitle}</p>
              </div>
              <p className="text-xs text-[#6A5037]">
                Vreme potvrde meri se u milisekundama na serveru radi rešavanja eventualnog izjednačenja.
              </p>
              <button
                type="button"
                onClick={() => {
                  soundFx.playClick();
                  setPhase('PLAYING');
                }}
                className="w-full py-3.5 px-6 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <Play className="w-4 h-4 fill-current" /> Pokreni Igru
              </button>
            </div>
          )}

          {phase === 'PLAYING' && (
            <>
              {gameType === 'slagalica' && (
                <SlagalicaGame battleContext={battleContext} onComplete={handleGameComplete} />
              )}
              {gameType === 'moj_broj' && (
                <MojBrojGame battleContext={battleContext} onComplete={handleGameComplete} />
              )}
              {gameType === 'spojnice' && (
                <SpojniceGame battleContext={battleContext} onComplete={handleGameComplete} />
              )}
              {gameType === 'skocko' && (
                <SkockoGame battleContext={battleContext} onComplete={handleGameComplete} />
              )}
              {gameType === 'asocijacije' && (
                <AsocijacijeGame battleContext={battleContext} onComplete={handleGameComplete} />
              )}
            </>
          )}

          {phase === 'ROUND_SUMMARY' && result && (
            <div className="py-8 text-center space-y-5 max-w-md mx-auto">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#D99B26]/20 border border-[#B87D14]/45 flex items-center justify-center text-[#9C6112]">
                <Trophy className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <div className="text-3xl font-mono-nums font-bold text-[#9E2A2B]">
                  {result.points} poena
                </div>
                <div className="text-xs font-mono-nums text-[#6A5037]">
                  Vreme potvrde: {(result.timeMs / 1000).toFixed(2)}s
                </div>
                <p className="text-sm text-[#4F3B27] pt-2">{result.summary}</p>
                {saveError && (
                  <p className="text-xs text-[#9E2A2B] font-semibold pt-2">{saveError}</p>
                )}
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="w-full py-3 px-6 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-sm transition-colors disabled:opacity-50 shadow-sm"
              >
                {saving ? 'Upisivanje rezultata...' : 'Nazad u Arenu'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
