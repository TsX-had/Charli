import React, { useState, useEffect } from 'react';

interface UserAvatarProps {
  avatarUrl?: string;
  tgUsername?: string;
  fullName?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export default function UserAvatar({
  avatarUrl,
  tgUsername,
  fullName = 'User',
  size = 'md',
  className = ''
}: UserAvatarProps) {
  const [imgError, setImgError] = useState(false);
  const [triedFallback, setTriedFallback] = useState(false);

  // Reset error state if props change
  useEffect(() => {
    setImgError(false);
    setTriedFallback(false);
  }, [avatarUrl, tgUsername]);

  const cleanUsername = tgUsername ? tgUsername.replace(/^@/, '').trim() : '';
  
  // Prefer explicit avatarUrl or localStorage Telegram avatar
  let primarySrc = avatarUrl && avatarUrl.trim() ? avatarUrl.trim() : null;
  if (!primarySrc && typeof window !== 'undefined') {
    const cachedTgPhoto = localStorage.getItem('telegram_photo_url');
    if (cachedTgPhoto && cachedTgPhoto.trim()) {
      primarySrc = cachedTgPhoto.trim();
    }
  }

  const fallbackTgSrc = cleanUsername ? `https://t.me/i/userpic/320/${cleanUsername}.jpg` : null;

  // Decide current source based on error states
  let currentSrc: string | null = null;
  if (!imgError) {
    currentSrc = primarySrc || fallbackTgSrc;
  } else if (!triedFallback && fallbackTgSrc && primarySrc !== fallbackTgSrc) {
    currentSrc = fallbackTgSrc;
  }

  const sizeClasses = {
    xs: 'w-5 h-5 text-[9px]',
    sm: 'w-6 h-6 text-[10px]',
    md: 'w-8 h-8 text-xs',
    lg: 'w-10 h-10 text-sm',
    xl: 'w-12 h-12 text-base',
  }[size];

  const getInitials = (name: string) => {
    if (!name || name.trim() === '') return '?';
    const parts = name.trim().split(' ').filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  if (currentSrc) {
    return (
      <img
        src={currentSrc}
        alt={fullName}
        className={`${sizeClasses} rounded-full object-cover border border-zinc-800/80 shrink-0 ${className}`}
        referrerPolicy="no-referrer"
        crossOrigin="anonymous"
        onError={() => {
          if (!triedFallback && fallbackTgSrc && currentSrc !== fallbackTgSrc) {
            setTriedFallback(true);
          } else {
            setImgError(true);
          }
        }}
      />
    );
  }

  return (
    <div className={`${sizeClasses} rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 border border-emerald-500/30 flex items-center justify-center font-bold text-white shadow-inner shrink-0 select-none ${className}`}>
      {getInitials(fullName)}
    </div>
  );
}
