'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check, CheckCheck, ChevronDown, ChevronRight, ExternalLink, Settings, X } from 'lucide-react';
import { useNotifications, type InboxNotification } from './NotificationContext';
import { StockNotificationPanel } from './StockNotificationPanel';
import { cn } from '@/lib/utils';

function formatKind(kind: string): string {
  switch (kind) {
    case 'risk_breach':
      return 'Risk Breach';
    case 'backtest_finished':
      return 'Backtest Completed';
    case 'paper_fill':
      return 'Paper Order Fill';
    case 'paper_rejection':
      return 'Paper Order Rejected';
    case 'paper_run_finished':
      return 'Paper Run Finished';
    case 'market_alert':
      return 'Market Alert';
    default:
      return kind.replace(/_/g, ' ');
  }
}

function kindBadgeStyle(kind: string): string {
  switch (kind) {
    case 'risk_breach':
      return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    case 'backtest_finished':
      return 'bg-sky-500/15 text-sky-400 border-sky-500/30';
    case 'paper_fill':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'paper_rejection':
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    default:
      return 'bg-violet-500/15 text-violet-400 border-violet-500/30';
  }
}

function timeAgo(dateString: string): string {
  const diffMs = Date.now() - new Date(dateString).getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(dateString).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function NotificationCard({ notification }: { notification: InboxNotification }) {
  const { markAsRead } = useNotifications();
  const [expanded, setExpanded] = useState(false);
  const isUnread = !notification.read_at;
  const hasPayload = notification.payload && Object.keys(notification.payload).length > 0;

  return (
    <div
      role={isUnread || hasPayload ? 'button' : undefined}
      tabIndex={isUnread || hasPayload ? 0 : undefined}
      onClick={() => {
        if (isUnread) markAsRead(notification.delivery_id);
        if (hasPayload) setExpanded((prev) => !prev);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (isUnread) markAsRead(notification.delivery_id);
          if (hasPayload) setExpanded((prev) => !prev);
        }
      }}
      className={cn(
        'group relative rounded-xl border p-4 transition-all duration-200',
        (isUnread || hasPayload) && 'cursor-pointer',
        isUnread
          ? 'border-emerald-900/25 bg-emerald-50/40 shadow-xs hover:border-emerald-900/40 dark:border-emerald-500/30 dark:bg-emerald-950/25'
          : 'border-ink/[0.08] bg-white shadow-xs opacity-85 hover:opacity-100 dark:bg-zinc-900',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          {isUnread && (
            <span
              className="h-2 w-2 rounded-full bg-emerald-700 dark:bg-emerald-400"
              title="Unread alert"
            />
          )}
          <span
            className={cn(
              'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
              kindBadgeStyle(notification.kind),
            )}
          >
            {formatKind(notification.kind)}
          </span>
          <span className="text-[11px] text-ink/40 font-mono">{timeAgo(notification.created_at)}</span>
        </div>

        {isUnread && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              markAsRead(notification.delivery_id);
            }}
            className="flex shrink-0 items-center gap-1 rounded-md border border-emerald-900/15 bg-white px-2 py-0.5 text-[11px] font-medium text-emerald-900 transition hover:border-emerald-900/35 hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-zinc-900 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
            title="Mark as read"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Mark read</span>
          </button>
        )}
      </div>

      <h4 className="mt-2 text-sm font-semibold text-ink leading-tight">{notification.title}</h4>
      <p className="mt-1 text-xs text-ink/70 leading-relaxed break-words">{notification.body}</p>

      {hasPayload && (
        <div className="mt-2.5 pt-2 border-t border-ink/[0.05]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(!expanded);
            }}
            className="flex items-center gap-1 text-[11px] text-ink/45 hover:text-ink/80 transition"
          >
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            <span>{expanded ? 'Hide details' : 'View payload'}</span>
          </button>
          {expanded && (
            <pre className="mt-1.5 max-h-40 overflow-auto rounded-lg bg-zinc-50 p-2 text-[10px] font-mono text-ink/80 border border-ink/10 dark:bg-zinc-800/80">
              {JSON.stringify(notification.payload, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

export function NotificationDrawer() {
  const { drawerOpen, closeDrawer, notifications, unreadCount, markAllAsRead, loading } = useNotifications();
  const [tab, setTab] = useState<'inbox' | 'stocks'>('inbox');

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, closeDrawer]);

  return (
    <AnimatePresence>
      {drawerOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeDrawer}
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
          />

          {/* Drawer Panel */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 350 }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-ink/10 bg-white shadow-2xl dark:bg-zinc-900"
          >
            {/* Header */}
            <div className="flex h-14 items-center justify-between border-b border-ink/[0.07] px-5 bg-zinc-50 dark:bg-zinc-800/60">
              <div className="flex items-center gap-2.5">
                <Bell className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
                <h2 className="text-sm font-semibold text-ink">Notifications</h2>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-emerald-50 border border-emerald-900/20 px-2 py-0.5 text-[11px] font-bold text-emerald-900 dark:bg-emerald-950/50 dark:border-emerald-500/30 dark:text-emerald-400">
                    {unreadCount}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => markAllAsRead()}
                    className="flex items-center gap-1.5 rounded-lg border border-ink/10 bg-white px-2.5 py-1 text-xs font-medium text-ink/70 transition hover:bg-zinc-50 hover:text-ink dark:bg-zinc-900 dark:hover:bg-zinc-800"
                    title="Mark all as read"
                  >
                    <CheckCheck className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" />
                    <span>Read all</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="rounded-lg p-1.5 text-ink/50 transition hover:bg-ink/5 hover:text-ink"
                  aria-label="Close notifications"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Drawer Sub-tabs */}
            <div className="flex gap-1 border-b border-ink/[0.07] px-5 py-2 bg-white dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => setTab('inbox')}
                className={cn(
                  'rounded-lg px-3 py-1 text-xs font-medium transition',
                  tab === 'inbox' ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700' : 'text-ink/60 hover:text-ink',
                )}
              >
                Inbox {unreadCount > 0 ? `(${unreadCount})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setTab('stocks')}
                className={cn(
                  'rounded-lg px-3 py-1 text-xs font-medium transition',
                  tab === 'stocks' ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700' : 'text-ink/60 hover:text-ink',
                )}
              >
                Track Stocks (Notify Me)
              </button>
            </div>

            {/* Content List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {tab === 'stocks' ? (
                <StockNotificationPanel />
              ) : loading && notifications.length === 0 ? (
                <div className="flex h-48 items-center justify-center text-xs text-ink/40">
                  Loading notifications...
                </div>
              ) : notifications.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center text-center p-6 text-ink/40">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-ink/10 bg-ink/[0.02]">
                    <Bell className="h-6 w-6 text-ink/30" />
                  </div>
                  <p className="mt-3 text-sm font-medium text-ink/70">No notifications yet</p>
                  <p className="mt-1 text-xs text-ink/40 max-w-[240px]">
                    Alerts for risk breaches, backtest runs, and execution fills will appear in your inbox.
                  </p>
                </div>
              ) : (
                notifications.map((n) => <NotificationCard key={n.delivery_id} notification={n} />)
              )}
            </div>

            {/* Footer */}
            <div className="border-t border-ink/[0.07] p-3 bg-zinc-50 dark:bg-zinc-800/60 flex items-center justify-between">
              <Link
                href="/settings/notifications"
                onClick={closeDrawer}
                className="flex items-center gap-1.5 text-xs font-medium text-ink/70 transition hover:text-emerald-900 dark:hover:text-emerald-400"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Alert & Channel Settings</span>
                <ExternalLink className="h-3 w-3 opacity-60" />
              </Link>
              <span className="text-[11px] text-ink/35 font-mono">MathVest Alerts</span>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
