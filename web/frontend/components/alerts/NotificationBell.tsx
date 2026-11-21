'use client';

import React from 'react';
import { Bell } from 'lucide-react';
import { useNotifications } from './NotificationContext';
import { cn } from '@/lib/utils';

export function NotificationBell({ className }: { className?: string }) {
  const { unreadCount, toggleDrawer } = useNotifications();

  return (
    <button
      type="button"
      onClick={toggleDrawer}
      aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
      title={unreadCount > 0 ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}` : 'Notifications'}
      className={cn(
        'relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-ink/10 bg-ink/[0.02] text-ink/70 transition hover:border-accent/40 hover:bg-accent/[0.05] hover:text-accent',
        className,
      )}
    >
      <Bell className="h-4 w-4" />
      {unreadCount > 0 && (
        <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9.5px] font-bold text-onaccent shadow-glow animate-pulse">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}
