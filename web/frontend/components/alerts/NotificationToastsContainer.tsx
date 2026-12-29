'use client';

import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useNotifications, type ToastItem } from './NotificationContext';
import { cn } from '@/lib/utils';

function ToastCard({ toast, onDismiss, onOpen }: { toast: ToastItem; onDismiss: () => void; onOpen: () => void }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onDismiss();
    }, 6000);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  const isRisk = toast.kind === 'risk_breach';
  const isFill = toast.kind === 'paper_fill';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.9 }}
      transition={{ duration: 0.2 }}
      className={cn(
        'pointer-events-auto flex w-80 items-start gap-3 rounded-xl border p-3.5 shadow-xl backdrop-blur-xl transition-all cursor-pointer',
        isRisk
          ? 'border-rose-500/40 bg-rose-50/95 text-rose-900 hover:border-rose-500/60 dark:bg-rose-950/90 dark:text-rose-100'
          : isFill
            ? 'border-emerald-500/40 bg-emerald-50/95 text-emerald-900 hover:border-emerald-500/60 dark:bg-emerald-950/90 dark:text-emerald-100'
            : 'border-emerald-900/25 bg-white/95 text-ink hover:border-emerald-900/45 dark:border-emerald-500/35 dark:bg-zinc-900/95',
      )}
      onClick={onOpen}
    >
      <div className="mt-0.5 shrink-0">
        {isRisk ? (
          <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
        ) : isFill ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
        ) : (
          <Info className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <h5 className="text-xs font-semibold leading-tight line-clamp-1">{toast.title}</h5>
        <p className="mt-0.5 text-[11px] opacity-80 leading-snug line-clamp-2">{toast.body}</p>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
        className="shrink-0 rounded-md p-1 opacity-60 hover:opacity-100 transition"
        aria-label="Dismiss toast"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </motion.div>
  );
}

export function NotificationToastsContainer() {
  const { toasts, dismissToast, openDrawer } = useNotifications();

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2.5">
      <AnimatePresence>
        {toasts.map((toast) => (
          <ToastCard
            key={toast.id}
            toast={toast}
            onDismiss={() => dismissToast(toast.id)}
            onOpen={() => {
              dismissToast(toast.id);
              openDrawer();
            }}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}
