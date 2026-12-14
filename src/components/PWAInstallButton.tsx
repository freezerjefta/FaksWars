import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="Instaliraj aplikaciju"
        className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
      >
        <Download className="w-3.5 h-3.5 text-[#9E2A2B] shrink-0" />
        <span>
          Instaliraj<span className="hidden lg:inline"> aplikaciju</span>
        </span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Dodaj na ekran"
          className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#DFCCA8] hover:bg-[#D2BC92] border border-[#B59A73] text-[#2A1D12] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#9E2A2B] shrink-0" />
          <span>
            Dodaj<span className="hidden sm:inline"> na ekran</span>
          </span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 bg-[#1B120A]/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#F5ECD9] border-2 border-[#B99C72] p-5 shadow-2xl space-y-3 text-[#2A1D12]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold">Instaliraj FaksWars na iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-lg hover:bg-[#DFCCA8]"
                  aria-label="Zatvori"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#5C442E] leading-relaxed">
                1. Dodirni dugme <strong>Share</strong> (kvadrat sa strelicom nagore) u Safari traci.
                <br />
                2. Skroluj naniže i izaberi <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-xl bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-semibold transition-colors"
              >
                Razumem
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-16 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-[#9E2A2B] border border-[#6E1A1B] px-3 py-2 text-xs font-semibold text-[#FAF3E6] shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Nema internet veze — offline režim</span>
    </div>
  );
}
