'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';

export interface InboxNotification {
  delivery_id: string;
  event_id: string;
  kind: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
}

export interface ToastItem {
  id: string;
  title: string;
  body: string;
  kind: string;
  createdAt: number;
}

interface NotificationContextType {
  notifications: InboxNotification[];
  unreadCount: number;
  loading: boolean;
  drawerOpen: boolean;
  toasts: ToastItem[];
  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  markAsRead: (deliveryId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  refreshInbox: () => Promise<void>;
  dismissToast: (id: string) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [notifications, setNotifications] = useState<InboxNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const prevCountRef = useRef<number | null>(null);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const res = await fetch('/api/engine/api/v1/alerts/inbox/unread-count');
      if (res.ok) {
        const data = await res.json();
        const newCount = typeof data.unread_count === 'number' ? data.unread_count : 0;
        
        // If unread count increased, fetch latest notification and show toast
        if (prevCountRef.current !== null && newCount > prevCountRef.current) {
          try {
            const inboxRes = await fetch('/api/engine/api/v1/alerts/inbox?limit=1');
            if (inboxRes.ok) {
              const inboxData = await inboxRes.json();
              const latest = inboxData.notifications?.[0];
              if (latest && !latest.read_at) {
                setToasts((prev) => [
                  ...prev.slice(-4), // keep last 5 max
                  {
                    id: latest.delivery_id,
                    title: latest.title,
                    body: latest.body,
                    kind: latest.kind,
                    createdAt: Date.now(),
                  },
                ]);
              }
            }
          } catch {
            // ignore toast load error
          }
        }
        prevCountRef.current = newCount;
        setUnreadCount(newCount);
      }
    } catch {
      // offline or unauthenticated
    }
  }, []);

  const refreshInbox = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/engine/api/v1/alerts/inbox?limit=50');
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        if (typeof data.unread_count === 'number') {
          setUnreadCount(data.unread_count);
          prevCountRef.current = data.unread_count;
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  const markAsRead = useCallback(async (deliveryId: string) => {
    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) => (n.delivery_id === deliveryId ? { ...n, read_at: new Date().toISOString() } : n)),
    );
    setUnreadCount((c) => Math.max(0, c - 1));

    try {
      await fetch(`/api/engine/api/v1/alerts/inbox/${deliveryId}/read`, { method: 'POST' });
    } catch {
      // revert or ignore
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })),
    );
    setUnreadCount(0);

    try {
      await fetch('/api/engine/api/v1/alerts/inbox/read-all', { method: 'POST' });
    } catch {
      // ignore
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Poll unread count every 20 seconds
  useEffect(() => {
    let active = true;
    const tick = () => {
      if (!active) return;
      void refreshUnreadCount();
    };
    const t = setTimeout(tick, 0);
    const interval = setInterval(tick, 20_000);
    return () => {
      active = false;
      clearTimeout(t);
      clearInterval(interval);
    };
  }, [refreshUnreadCount]);

  // When drawer opens, fetch full inbox
  useEffect(() => {
    if (drawerOpen) {
      const t = setTimeout(() => {
        void refreshInbox();
      }, 0);
      return () => clearTimeout(t);
    }
  }, [drawerOpen, refreshInbox]);

  const openDrawer = () => setDrawerOpen(true);
  const closeDrawer = () => setDrawerOpen(false);
  const toggleDrawer = () => setDrawerOpen((prev) => !prev);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        drawerOpen,
        toasts,
        openDrawer,
        closeDrawer,
        toggleDrawer,
        markAsRead,
        markAllAsRead,
        refreshInbox,
        dismissToast,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}
