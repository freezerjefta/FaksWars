import { useState } from 'react';
import { Play } from 'lucide-react';
import { MINI_GAME_META } from '../../shared/noviSadData';
import type { MiniGameType, UserProfilePublic } from '../../shared/types';
import { MiniGameArena } from './games/MiniGameArena';

interface Props {
  profile: UserProfilePublic;
  onRecordPractice: (opts: {
    addXp: number;
    gameType: MiniGameType;
    score: number;
    won?: boolean;
  }) => Promise<void>;
}

const GAME_ORDER: MiniGameType[] = [
  'slagalica',
  'moj_broj',
  'spojnice',
  'skocko',
  'asocijacije',
];

export function PracticeArenaView({ profile, onRecordPractice }: Props) {
  const [activeGame, setActiveGame] = useState<{
    gameType: MiniGameType;
    seedKey: string;
  } | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-[#2A1D12]">Slagalica Trening Arena</h2>
        <p className="text-sm text-[#5C442E]">
          Odigraj bilo koju od 5 mini-igara sa server-side validacijom za lični XP i nove rekorde.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {GAME_ORDER.map((g, idx) => {
          const meta = MINI_GAME_META[g];
          const st = profile.gameStats[g];
          return (
            <div
              key={g}
              className="bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-[0_4px_14px_rgba(42,29,18,0.07)]"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#6A5037] font-mono-nums">
                  <span>0{idx + 1}. Mini-igra</span>
                  <span>{meta.durationSec}s · Max {meta.maxPoints} pts</span>
                </div>
                <h3 className="text-xl font-bold text-[#2A1D12]">{meta.title}</h3>
                <p className="text-xs text-[#5C442E] leading-relaxed">{meta.subtitle}</p>
              </div>

              <div className="space-y-3 pt-2 border-t border-[#D5C09D]">
                <div className="flex items-center justify-between text-xs font-mono-nums text-[#5C442E]">
                  <span>Lični rekord: <strong className="text-[#9E2A2B]">{st.bestScore}</strong></span>
                  <span>Odigrano: {st.played}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setActiveGame({
                      gameType: g,
                      seedKey: `practice_${g}_${Date.now()}`,
                    })
                  }
                  className="w-full py-2.5 px-4 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                >
                  <Play className="w-3.5 h-3.5 fill-current" /> Igraj {meta.title}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {activeGame && (
        <MiniGameArena
          gameType={activeGame.gameType}
          seedKey={activeGame.seedKey}
          contextTitle="Trening Arena · Server-verifikovana partija"
          onFinish={async (res) => {
            await onRecordPractice({
              addXp: 15 + res.points,
              gameType: activeGame.gameType,
              score: res.points,
              won: res.points > 0,
            });
          }}
          onClose={() => setActiveGame(null)}
        />
      )}
    </div>
  );
}
