import { useState } from 'react';
import { Shield } from 'lucide-react';
import { AVATAR_BACKGROUNDS, AVATAR_FRAMES, AVATAR_GALLERY } from '../../shared/noviSadData';
import type { AvatarConfig } from '../../shared/types';

interface Props {
  config: AvatarConfig;
  username: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASSES = {
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
  xl: 'w-24 h-24',
};

export function AvatarBadge({ config, username, size = 'md' }: Props) {
  const [imgError, setImgError] = useState(false);
  const preset = AVATAR_GALLERY.find((a) => a.id === config.avatarId) || AVATAR_GALLERY[0];
  const frame = AVATAR_FRAMES.find((f) => f.id === config.frameId) || AVATAR_FRAMES[0];
  const bg = AVATAR_BACKGROUNDS.find((b) => b.id === config.bgId) || AVATAR_BACKGROUNDS[0];

  const src =
    config.avatarId === 'uploaded' && config.customDataUrl
      ? config.customDataUrl
      : preset.imageUrl;

  return (
    <div
      className={`relative rounded-xl overflow-hidden shrink-0 ring-2 ${frame.ringClass} ${bg.className} ${SIZE_CLASSES[size]} flex items-center justify-center`}
    >
      {!imgError && src ? (
        <img
          src={src}
          alt={`Avatar igrača ${username}`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center text-[#D99B26]">
          <Shield className="w-5 h-5" />
        </div>
      )}
    </div>
  );
}
