import { useState } from 'react';
import { X, Check } from 'lucide-react';
import { formatClanSubtitle } from '../../shared/noviSadData';
import type { ClanDoc, CrestConfig } from '../../shared/types';
import { ClanCrestSvg } from './ClanCrestSvg';
import { CrestCustomizer } from './CrestCustomizer';

interface Props {
  clan: ClanDoc;
  onSave: (name: string, crestConfig: CrestConfig) => Promise<void>;
  onClose: () => void;
}

export function CrestBuilderModal({ clan, onSave, onClose }: Props) {
  const [name, setName] = useState(clan.name);
  const [config, setConfig] = useState<CrestConfig>(clan.crestConfig);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 3 || name.trim().length > 48) {
      setError('Ime klana mora imati između 3 i 48 karaktera.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(name.trim(), config);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri čuvanju grba.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#1B120A]/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-[#F5ECD9] border-2 border-[#B99C72] rounded-2xl overflow-hidden my-4 max-h-[92vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#C7AE88] bg-[#EAD9BC] shrink-0">
          <div>
            <h2 className="font-display text-lg font-bold text-[#2A1D12]">Editor Grba i Imena Klana</h2>
            <p className="text-xs text-[#5C442E]">
              {formatClanSubtitle(clan.departmentName, clan.studyYear)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C442E] hover:text-[#2A1D12] hover:bg-[#DFCCA8] transition-colors"
            aria-label="Zatvori"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6 overflow-y-auto">
          {/* Live Crest Preview */}
          <div className="md:col-span-5 flex flex-col items-center justify-center bg-[#EAD9BC] border border-[#C7AE88] rounded-2xl p-6 text-center space-y-4">
            <ClanCrestSvg config={config} size={148} />
            <div className="space-y-1">
              <div className="font-display text-xl font-bold text-[#2A1D12] break-words">
                {name.trim() || clan.name}
              </div>
              <div className="text-xs text-[#5C442E] leading-snug">
                {formatClanSubtitle(clan.departmentName, clan.studyYear)}
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="md:col-span-7 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#4F3B27] mb-1.5">
                Custom ime klana
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={48}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FBF5E8] border border-[#B99C72] text-[#2A1D12] placeholder-[#8A7154] text-sm focus:outline-none focus:border-[#9E2A2B]"
                placeholder="npr. Bajtovi sa Limana"
              />
            </div>

            <CrestCustomizer config={config} onChange={setConfig} />

            {error && <p className="text-xs font-medium text-[#9E2A2B]">{error}</p>}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-sm font-semibold transition-colors"
              >
                Otkaži
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-sm font-semibold transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                {saving ? 'Čuvanje...' : 'Sačuvaj Grb'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
