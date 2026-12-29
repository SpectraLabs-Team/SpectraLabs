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
        'relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-ink/10 bg-white text-ink/70 transition hover:border-emerald-900/40 hover:bg-emerald-50 hover:text-emerald-900 dark:bg-zinc-900 dark:hover:border-emerald-500/40 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400',
        className,
      )}
    >
      <Bell className="h-4 w-4" />
      {unreadCount > 0 && (
        <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-900 px-1 text-[9.5px] font-bold text-white shadow-sm animate-pulse dark:bg-emerald-700">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}
