import { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface InstallPromptModalProps {
  onClose: () => void;
}

export function InstallPromptModal({ onClose }: InstallPromptModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  async function handleInstallClick() {
    if (installing) return;
    setInstalling(true);
    try {
      const accepted = await install();
      if (accepted) {
        setJustInstalled(true);
      }
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B120A]/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fakswars-install-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#F5ECD9] border-2 border-[#B99C72] p-6 shadow-2xl space-y-4 text-[#2A1D12]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icon-192.png"
              alt="FaksWars"
              className="w-12 h-12 rounded-xl border border-[#B99C72] shadow-sm shrink-0 bg-[#EFE2C8]"
            />
            <div className="min-w-0">
              <h2 id="fakswars-install-title" className="font-display text-lg font-bold leading-tight">
                Instaliraj FaksWars
              </h2>
              <p className="text-xs text-[#6A5037] mt-0.5">
                Novi Sad · Studentska arena na tvom uređaju
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5C442E] hover:text-[#2A1D12] hover:bg-[#DFCCA8] transition-colors shrink-0"
            aria-label="Zatvori prozor za instalaciju"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isInstalled || justInstalled ? (
          <div className="rounded-xl bg-[#E8F2E2] border border-[#749B63] p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#2E6B24] shrink-0 mt-0.5" />
            <div className="text-xs text-[#1F4A18] space-y-1">
              <p className="font-bold">FaksWars je instaliran!</p>
              <p>Aplikaciju možeš pokretati direktno sa početnog ekrana ili nastaviti ovde.</p>
            </div>
          </div>
        ) : isInstallable ? (
          <div className="space-y-3">
            <p className="text-xs text-[#5C442E] leading-relaxed">
              Instaliraj FaksWars kao samostalnu aplikaciju za brže otvaranje, pun ekran i podršku za offline režim.
            </p>
            <button
              type="button"
              disabled={installing}
              onClick={handleInstallClick}
              className="w-full py-3 px-4 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm disabled:opacity-60"
            >
              <Download className="w-4 h-4 shrink-0" />
              {installing ? 'Pokretanje instalacije...' : 'Instaliraj aplikaciju'}
            </button>
          </div>
        ) : isIOS ? (
          <div className="rounded-xl bg-[#EFE2C8] border border-[#C7AE88] p-4 space-y-2.5 text-xs text-[#4F3B27]">
            <div className="flex items-center gap-2 font-bold text-[#2A1D12]">
              <Smartphone className="w-4 h-4 text-[#9E2A2B] shrink-0" />
              <span>Instalacija na iPhone / iPad (Safari)</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
              <li>
                Dodirni dugme <strong className="inline-flex items-center gap-1">Share <Share className="w-3 h-3 inline" /></strong> u donjoj traci Safari pregledača.
              </li>
              <li>
                Skroluj naniže i izaberi <strong>Add to Home Screen</strong>.
              </li>
              <li>Potvrdi klikom na <strong>Add</strong> u gornjem desnom uglu.</li>
            </ol>
          </div>
        ) : (
          <div className="rounded-xl bg-[#EFE2C8] border border-[#C7AE88] p-4 space-y-2 text-xs text-[#4F3B27] leading-relaxed">
            <p className="font-bold text-[#2A1D12]">Ručna instalacija iz pregledača</p>
            <p>
              Otvori meni pregledača (<strong>⋮</strong> u gornjem desnom uglu u Chrome/Edge) i izaberi{' '}
              <strong>Instaliraj aplikaciju</strong> ili <strong>Dodaj na početni ekran</strong>.
            </p>
            <p className="text-[11px] text-[#6A5037]">
              Napomena: Ako si link otvorio unutar Instagrama, Messengera ili Preview prozora, prvo izaberi opciju za otvaranje u Chrome ili Safari pregledaču.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 px-4 rounded-xl bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-xs font-semibold transition-colors"
        >
          {isInstalled || justInstalled ? 'Nastavi u aplikaciji' : 'Zatvori i nastavi u pregledaču'}
        </button>
      </div>
    </div>
  );
}
