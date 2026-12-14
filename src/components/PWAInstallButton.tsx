import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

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
