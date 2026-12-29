'use client';

import { useEffect, useState, useCallback } from 'react';

export interface AlertDelivery {
  id: string;
  channel: string;
  status: 'queued' | 'sending' | 'sent' | 'failed';
  attempts: number;
  sent_at?: string | null;
  last_error?: string | null;
  created_at: string;
}

export interface AlertEvent {
  id: string;
  user_id: string;
  workspace_id?: string | null;
  kind: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  created_at: string;
  deliveries: AlertDelivery[];
}

export interface AlertHistoryResponse {
  events: AlertEvent[];
  total: number;
  limit: number;
  offset: number;
}

function formatKind(kind: string): string {
  switch (kind) {
    case 'risk_breach':
      return 'Risk Breach';
    case 'backtest_finished':
      return 'Backtest Finished';
    case 'paper_fill':
      return 'Paper Order Fill';
    case 'paper_rejection':
      return 'Paper Order Rejected';
    case 'paper_run_finished':
      return 'Paper Run Completed';
    default:
      return kind.replace(/_/g, ' ');
  }
}

function kindBadgeStyle(kind: string): string {
  switch (kind) {
    case 'risk_breach':
      return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
    case 'backtest_finished':
      return 'bg-sky-500/10 text-sky-400 border-sky-500/20';
    case 'paper_fill':
      return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
    default:
      return 'bg-violet-500/10 text-violet-400 border-violet-500/20';
  }
}

function statusBadgeStyle(status: string): string {
  switch (status) {
    case 'sent':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'failed':
      return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    case 'sending':
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    default:
      return 'bg-slate-500/15 text-slate-400 border-slate-500/30';
  }
}

export function AlertHistory() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const [total, setTotal] = useState(0);

  const loadHistory = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/engine/api/v1/me/alerts/history?limit=50&offset=0');
      if (res.ok) {
        const data: AlertHistoryResponse = await res.json();
        setEvents(data.events || []);
        setTotal(data.total || 0);
      } else {
        setError('Failed to load alert history.');
      }
    } catch {
      setError('Network error while loading alert history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/engine/api/v1/me/alerts/history?limit=50&offset=0')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AlertHistoryResponse | null) => {
        if (!active) return;
        if (data) {
          setEvents(data.events || []);
          setTotal(data.total || 0);
        } else {
          setError('Failed to load alert history.');
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError('Network error while loading alert history.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-white/5">
        <div>
          <h2 className="text-base font-semibold text-white">Alert Activity & History</h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Audit log of all triggered alerts and delivery outcomes across email and webhooks.
          </p>
        </div>
        <button
          onClick={() => loadHistory(true)}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#94A3B8] hover:text-white hover:border-white/20 transition-all disabled:opacity-50"
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-500/30 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          {error}
        </div>
      )}

      {loading && events.length === 0 ? (
        <div className="py-12 text-center text-xs text-[#64748B]">Loading alert history...</div>
      ) : events.length === 0 ? (
        <div className="py-12 text-center text-xs text-[#64748B] border border-dashed border-white/10 rounded-xl">
          No alert activity recorded yet.
        </div>
      ) : (
        <div className="space-y-3">
          {events.map((event) => (
            <div
              key={event.id}
              className="p-4 rounded-xl bg-white/[0.02] border border-white/5 hover:border-white/10 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium border uppercase tracking-wider ${kindBadgeStyle(
                      event.kind,
                    )}`}
                  >
                    {formatKind(event.kind)}
                  </span>
                  <span className="text-sm font-semibold text-white">{event.title}</span>
                </div>
                <span className="text-xs text-[#64748B] font-mono">
                  {new Date(event.created_at).toLocaleString('en-US')}
                </span>
              </div>

              <p className="text-xs text-[#94A3B8] mb-3 leading-relaxed">{event.body}</p>

              {event.deliveries && event.deliveries.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  <span className="text-[11px] font-mono font-medium text-[#64748B] uppercase tracking-wider">
                    Deliveries
                  </span>
                  {event.deliveries.map((delivery) => (
                    <div
                      key={delivery.id}
                      className="p-2.5 rounded-lg bg-black/30 border border-white/5 flex flex-col gap-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-white capitalize">{delivery.channel}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border uppercase tracking-wider ${statusBadgeStyle(
                              delivery.status,
                            )}`}
                          >
                            {delivery.status}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#64748B]">
                          {delivery.attempts} attempt{delivery.attempts === 1 ? '' : 's'}
                          {delivery.sent_at && ` · Sent ${new Date(delivery.sent_at).toLocaleTimeString()}`}
                        </span>
                      </div>

                      {delivery.status === 'failed' && (
                        <div className="mt-1 p-2 rounded bg-rose-950/40 border border-rose-500/20 text-rose-300 text-[11px]">
                          <span className="font-semibold text-rose-400">Delivery Failure Reason: </span>
                          <span className="font-mono">{delivery.last_error || 'Send failed permanently'}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-[#64748B] italic pt-1">
                  No channels were active when this alert triggered.
                </div>
              )}
            </div>
          ))}

          {total > events.length && (
            <div className="text-center text-xs text-[#64748B] pt-2">
              Showing {events.length} of {total} alerts
            </div>
          )}
        </div>
      )}
    </div>
  );
}
