'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, BarChart3, ChevronLeft, ChevronRight, LayoutGrid, ScrollText, Server, Users } from 'lucide-react';
import { AuditLog } from '@/components/audit/AuditLog';
import { AdminUserPanel } from './AdminUserPanel';
import { getCpuTelemetry } from '@/lib/api';
import type { CpuTelemetry } from '@/lib/types';
import { displayName, useAuth } from '@/lib/auth';
import { useEngineHealth } from '@/lib/useEngineHealth';
import { cn } from '@/lib/utils';
import type { AdminOverview, AdminAnalytics, DirectoryRow } from '@/lib/adminTypes';

// ── Data hooks ──

/** GET a JSON endpoint; re-reads every `intervalMs` (if set) and whenever `url` changes. */
function useJson<T>(url: string | null, intervalMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const load = () =>
      fetch(url, { cache: 'no-store', credentials: 'same-origin' })
        .then(async (res) => {
          const body = await res.json().catch(() => ({}));
          if (cancelled) return;
          if (!res.ok || body.ok === false) setError(body.error || `Could not load (${res.status}).`);
          else {
            setError('');
            setData(body as T);
          }
        })
        .catch(() => !cancelled && setError('Could not reach the server.'));
    void load();
    const timer = intervalMs ? window.setInterval(load, intervalMs) : undefined;
    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [url, intervalMs, tick]);
  return { data, error, reload: () => setTick((t) => t + 1) };
}

function useHostTelemetry(intervalMs = 5_000) {
  const [host, setHost] = useState<CpuTelemetry | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const tick = () =>
      getCpuTelemetry()
        .then((t) => alive && (setHost(t), setFailed(false)))
        .catch(() => alive && setFailed(true));
    tick();
    const id = window.setInterval(tick, intervalMs);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [intervalMs]);
  return { host, failed };
}

// ── Small pieces ──

const utcDay = (d: Date) => d.toISOString().slice(0, 10);
const shortDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const shortDateTime = (ms: number) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes || 0));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h` : `${h}h ${String(rem).padStart(2, '0')}m`;
}

function timeAgo(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return shortDate(ms);
}

function Kpi({ label, value, sub, badge, tone }: { label: string; value: ReactNode; sub?: string; badge?: string; tone?: 'loss' | 'profit' | 'emerald' }) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-black/10 bg-white p-4 shadow-sm transition hover:border-emerald-700/35 dark:border-white/10 dark:bg-[#101015]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-black/60 dark:text-white/60">{label}</p>
        {badge && (
          <span className="shrink-0 rounded-md border border-emerald-600/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
            {badge}
          </span>
        )}
      </div>
      <p
        className={cn(
          'mt-2.5 font-mono text-2xl font-bold tabular-nums text-black dark:text-white',
          tone === 'loss' && 'text-rose-600 dark:text-rose-400',
          (tone === 'profit' || tone === 'emerald') && 'text-emerald-700 dark:text-emerald-400',
        )}
      >
        {value}
      </p>
      {sub && (
        <p className="mt-2.5 border-t border-black/[0.08] pt-2 text-[11.5px] text-black/60 dark:border-white/10 dark:text-white/55">
          {sub}
        </p>
      )}
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-black/10 bg-white p-4 text-[13px] leading-6 text-black/70 shadow-sm dark:border-white/10 dark:bg-[#101015] dark:text-white/70">
      {children}
    </p>
  );
}

// ── Overview ──

function OverviewPanel() {
  const { data, error, reload } = useJson<AdminOverview>('/api/admin/overview', 15_000);
  if (error) return <Notice>{error}</Notice>;
  if (!data) return <Notice>Loading the overview…</Notice>;
  const workersOnline = data.workers?.filter((w) => w.online).length ?? null;
  return (
    <div className="space-y-5">
      <section aria-labelledby="kpi-accounts" className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#101015]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="kpi-accounts" className="text-base font-semibold text-black dark:text-white">Accounts &amp; Engagement</h2>
            <span className="rounded-full bg-[#064E3B] px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
              Live UTC
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-[11.5px] text-black/60 dark:text-white/60">
            <span>Updated {timeAgo(data.generatedAt)}</span>
            <button
              type="button"
              onClick={reload}
              className="rounded-lg border border-black/15 bg-white px-3 py-1.5 text-[12px] font-medium text-black transition hover:border-emerald-700/40 hover:bg-black/[0.02] dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Refresh
            </button>
          </div>
        </div>
        <div className="mt-4 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Registered accounts" value={data.users.total.toLocaleString()} badge="All Time" sub={`${data.users.admins} admin · ${data.users.disabled} disabled`} />
          <Kpi label="New sign-ups" value={data.users.registeredLast30Days.toLocaleString()} badge="30d" tone="emerald" sub="Accounts created in last 30 days" />
          <Kpi label="Active today (UTC)" value={data.activity.activeToday.toLocaleString()} badge={data.activity.activeToday > 0 ? 'Active' : 'Idle'} tone={data.activity.activeToday > 0 ? 'profit' : undefined} sub="Distinct accounts with active time" />
          <Kpi label="Active 7d / 30d" value={`${data.activity.activeLast7Days} / ${data.activity.activeLast30Days}`} sub="Weekly / monthly active accounts" />
        </div>
      </section>

      <section aria-labelledby="kpi-engine" className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#101015]">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 id="kpi-engine" className="text-base font-semibold text-black dark:text-white">Simulations &amp; Trading</h2>
          <span className="rounded-full bg-[#064E3B] px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
            Last 24h
          </span>
        </div>
        <div className="mt-4 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {data.simulations ? (
            <>
              <Kpi label="Backtests started" value={data.simulations.runsLast24h.toLocaleString()} sub="Engine simulation runs" />
              <Kpi label="Backtests failed" value={data.simulations.runsFailedLast24h.toLocaleString()} tone={data.simulations.runsFailedLast24h > 0 ? 'loss' : undefined} sub="Failed run count (24h)" />
              <Kpi label="Background jobs failed" value={data.simulations.jobsFailedLast24h.toLocaleString()} tone={data.simulations.jobsFailedLast24h > 0 ? 'loss' : undefined} sub="Worker queue failures (24h)" />
            </>
          ) : (
            <Notice>Simulation counts need the engine tables. They are not in this database yet.</Notice>
          )}
          {data.paperOrders ? (
            <Kpi label="Paper orders" value={data.paperOrders.placedLast24h.toLocaleString()} sub={`${data.paperOrders.rejectedLast24h} rejected`} />
          ) : null}
        </div>
      </section>

      <section aria-labelledby="kpi-security" className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#101015]">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 id="kpi-security" className="text-base font-semibold text-black dark:text-white">Security &amp; Workers</h2>
          <span className="rounded-full border border-emerald-600/20 bg-emerald-500/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
            {workersOnline !== null && workersOnline > 0 ? 'Workers Active' : 'Status'}
          </span>
        </div>
        <div className="mt-4 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Failed sign-ins (24h)" value={data.security.failedLoginsLast24h.toLocaleString()} tone={data.security.failedLoginsLast24h > 0 ? 'loss' : undefined} sub="Auth failure audit events" />
          <Kpi label="Security alerts (24h)" value={data.security.alertsLast24h.toLocaleString()} tone={data.security.alertsLast24h > 0 ? 'loss' : undefined} sub="Triggered spike / threat alerts" />
          <Kpi label="Workers online" value={workersOnline === null ? '—' : `${workersOnline} / ${data.workers?.length ?? 0}`} tone={workersOnline && workersOnline > 0 ? 'profit' : undefined} sub="Active background runners" />
          <Kpi label="Queue status" value={data.engine ? `${data.engine.runningJobs} / ${data.engine.queuedJobs}` : '—'} sub={data.engine ? 'Running / waiting jobs' : 'Engine tables unavailable'} />
        </div>
      </section>
    </div>
  );
}

// ── Users ──

const PAGE_SIZE = 25;

function UsersPanel() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [role, setRole] = useState<'all' | 'admin' | 'user'>('all');
  const [status, setStatus] = useState<'all' | 'active' | 'disabled'>('all');
  const [sort, setSort] = useState('email');
  const [dir, setDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<{ id: string; email: string } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const params = new URLSearchParams({ q, role, status, sort, dir, page: String(page), pageSize: String(PAGE_SIZE) });
  const { data, error, reload } = useJson<{ items: DirectoryRow[]; total: number; page: number; pageSize: number }>(`/api/admin/users?${params}`);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const th = (key: string, label: string) => (
    <th scope="col" className="px-3 py-2 text-left font-medium" aria-sort={sort === key ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => {
          if (sort === key) setDir(dir === 'asc' ? 'desc' : 'asc');
          else {
            setSort(key);
            setDir('asc');
          }
          setPage(1);
        }}
        className="inline-flex items-center gap-1 hover:text-ink"
      >
        {label}
        {sort === key && <span aria-hidden>{dir === 'asc' ? '▲' : '▼'}</span>}
      </button>
    </th>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-2.5 md:grid-cols-[1fr_auto_auto]">
        <label className="sr-only" htmlFor="user-search">Search accounts</label>
        <input
          id="user-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by email or name"
          className="input h-10"
        />
        <label className="sr-only" htmlFor="user-role">Role</label>
        <select id="user-role" value={role} onChange={(e) => { setRole(e.target.value as typeof role); setPage(1); }} className="input h-10">
          <option value="all">All roles</option>
          <option value="admin">Admins</option>
          <option value="user">Users</option>
        </select>
        <label className="sr-only" htmlFor="user-status">Status</label>
        <select id="user-status" value={status} onChange={(e) => { setStatus(e.target.value as typeof status); setPage(1); }} className="input h-10">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>
      </div>

      {error && <Notice>{error}</Notice>}
      {!data && !error && <Notice>Loading accounts…</Notice>}

      {data && (
        <>
          <p className="text-[12.5px] text-ink/55" aria-live="polite">
            {data.total} {data.total === 1 ? 'account' : 'accounts'}
            {q || role !== 'all' || status !== 'all' ? ' match these filters' : ''}
          </p>
          <div className="overflow-x-auto rounded-2xl border border-black/10 bg-white shadow-sm dark:border-white/10 dark:bg-[#101015]">
            <table className="w-full min-w-[760px] text-[13px] text-black dark:text-white">
              <thead className="bg-black/[0.02] text-[11.5px] uppercase tracking-wide text-black/60 dark:bg-white/[0.03] dark:text-white/60">
                <tr>
                  {th('email', 'Email')}
                  {th('name', 'Name')}
                  {th('role', 'Role')}
                  {th('status', 'Status')}
                  {th('created', 'Joined')}
                  {th('active', 'Active, 30 days')}
                  {th('lastSeen', 'Last seen')}
                </tr>
              </thead>
              <tbody>
                {data.items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-ink/55">No accounts match.</td>
                  </tr>
                )}
                {data.items.map((u) => (
                  <tr key={u.id} className={cn('border-t border-ink/[0.06]', open?.id === u.id && 'bg-accent/[0.05]')}>
                    <td className="px-3 py-2.5">
                      <button type="button" onClick={() => setOpen(open?.id === u.id ? null : { id: u.id, email: u.email })} className="text-left font-medium text-ink hover:text-accent" aria-expanded={open?.id === u.id}>
                        {u.email}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-ink/75">{u.name || '—'}</td>
                    <td className="px-3 py-2.5 text-ink/75">{u.role === 'admin' ? 'Admin' : 'User'}</td>
                    <td className="px-3 py-2.5">
                      <span className={cn('rounded-full px-2 py-0.5 text-[11.5px]', u.status === 'active' ? 'bg-profit/10 text-profit' : 'bg-loss/10 text-loss')}>
                        {u.status === 'active' ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-ink/65">{shortDate(u.createdAt)}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-ink font-medium" title={`${u.activeMinutes30d} min`}>{formatDuration(u.activeMinutes30d)}</td>
                    <td className="px-3 py-2.5 text-ink/65" title={u.lastSeenAt ? shortDateTime(u.lastSeenAt) : undefined}>{u.lastSeenAt ? timeAgo(u.lastSeenAt) : 'Never'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <nav className="flex items-center justify-between text-[12.5px] text-ink/65" aria-label="Pagination">
            <button type="button" className="btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft className="h-4 w-4" /> Previous
            </button>
            <span>Page {page} of {pages}</span>
            <button type="button" className="btn-ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </nav>
        </>
      )}

      {open && (
        <div className="rounded-xl border border-ink/[0.08] p-4">
          <AdminUserPanel userId={open.id} self={open.email === user?.email} onChanged={reload} />
        </div>
      )}
    </div>
  );
}

// ── Analytics ──

function AnalyticsPanel() {
  const [today] = useState(() => utcDay(new Date()));
  const [from, setFrom] = useState(() => utcDay(new Date(Date.now() - 29 * 86_400_000)));
  const [to, setTo] = useState(today);
  const [activePreset, setActivePreset] = useState<number | null>(30);
  const url = `/api/admin/analytics?from=${from}&to=${to}`;
  const { data, error } = useJson<AdminAnalytics>(url);

  const preset = useCallback((days: number) => {
    const end = utcDay(new Date());
    setTo(end);
    setFrom(utcDay(new Date(Date.parse(`${end}T00:00:00Z`) - (days - 1) * 86_400_000)));
    setActivePreset(days);
  }, []);
  const maxMinutes = Math.max(1, ...(data?.series.map((d) => d.activeMinutes) ?? [1]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Date range presets" className="flex gap-1.5">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => preset(d)}
              className={cn(
                'rounded-lg border px-3 py-1.5 text-[12px] font-medium transition',
                activePreset === d
                  ? 'border-[#064E3B] bg-[#064E3B] text-white'
                  : 'border-ink/12 bg-surface text-ink/75 hover:border-emerald-700/40 hover:text-ink',
              )}
            >
              Last {d} days
            </button>
          ))}
        </div>
        <label className="text-[12.5px] text-ink/65">
          From
          <input type="date" value={from} max={to} onChange={(e) => { if (e.target.value) { setFrom(e.target.value); setActivePreset(null); } }} className="input ml-2 h-9" />
        </label>
        <label className="text-[12.5px] text-ink/65">
          To
          <input type="date" value={to} min={from} max={today} onChange={(e) => { if (e.target.value) { setTo(e.target.value); setActivePreset(null); } }} className="input ml-2 h-9" />
        </label>
        <p className="text-[11.5px] text-ink/50">UTC days, inclusive. Up to one year.</p>
      </div>

      {error && <Notice>{error}</Notice>}
      {!data && !error && <Notice>Loading analytics…</Notice>}

      {data && (
        <>
          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Active time" value={formatDuration(data.totals.activeMinutes)} badge={`${data.range.days}d`} sub={`${data.totals.activeMinutes.toLocaleString()} min total`} tone="emerald" />
            <Kpi label="Peak daily active accounts" value={data.totals.activeUsers.toLocaleString()} sub="Highest single-day DAU" />
            <Kpi label="New accounts" value={data.totals.signups.toLocaleString()} sub="Registered in selected range" />
            <Kpi label="Sign-ins" value={data.totals.logins.toLocaleString()} sub={`${data.totals.loginFailures} failed`} tone={data.totals.loginFailures > 0 ? 'loss' : undefined} />
            <Kpi label="Backtests" value={data.totals.runs.toLocaleString()} sub={`${data.totals.runsFailed} failed`} tone={data.totals.runsFailed > 0 ? 'loss' : undefined} />
            <Kpi label="Paper orders" value={data.totals.paperOrders.toLocaleString()} sub={`${data.totals.paperRejected} rejected`} />
            <Kpi label="Background jobs failed" value={data.totals.jobsFailed.toLocaleString()} tone={data.totals.jobsFailed > 0 ? 'loss' : undefined} sub="Failed worker jobs" />
          </div>

          <figure className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#101015]">
            <figcaption className="mb-3 flex items-center justify-between text-[12px] text-black/65 dark:text-white/60">
              <span className="font-semibold uppercase tracking-[0.08em]">Active Time per Day</span>
              <span className="rounded-md border border-emerald-600/20 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Peak: {formatDuration(maxMinutes)}</span>
            </figcaption>
            <div className="flex h-36 items-end gap-[3px]" aria-hidden>
              {data.series.map((d) => (
                <div
                  key={d.day}
                  className="flex-1 rounded-t bg-[#064E3B]/75 transition hover:bg-[#064E3B]"
                  style={{ height: `${(d.activeMinutes / maxMinutes) * 100}%`, minHeight: d.activeMinutes > 0 ? 3 : 0 }}
                  title={`${d.day}: ${formatDuration(d.activeMinutes)} (${d.activeMinutes} min)`}
                />
              ))}
            </div>
            <p className="mt-2 flex justify-between font-mono text-[10.5px] text-ink/45">
              <span>{data.range.from}</span>
              <span>{data.range.to}</span>
            </p>
          </figure>

          <div className="max-h-[480px] overflow-auto rounded-2xl border border-black/10 bg-white shadow-sm dark:border-white/10 dark:bg-[#101015]">
            <table className="w-full min-w-[860px] text-[12.5px] text-black dark:text-white">
              <caption className="sr-only">Daily figures for the selected range</caption>
              <thead className="sticky top-0 bg-white/95 text-[11px] uppercase tracking-wide text-black/60 backdrop-blur dark:bg-[#101015]/95 dark:text-white/60">
                <tr>
                  {['Day', 'Active min', 'Active accounts', 'New', 'Sign-ins', 'Failed sign-ins', 'Backtests', 'Failed', 'Paper orders', 'Rejected', 'Jobs failed'].map((h) => (
                    <th key={h} scope="col" className="px-2.5 py-2 text-left font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...data.series].reverse().map((d) => (
                  <tr key={d.day} className="border-t border-ink/[0.06] font-mono tabular-nums">
                    <td className="px-2.5 py-1.5 text-ink/80">{d.day}</td>
                    <td className="px-2.5 py-1.5">{d.activeMinutes}</td>
                    <td className="px-2.5 py-1.5">{d.activeUsers}</td>
                    <td className="px-2.5 py-1.5">{d.signups}</td>
                    <td className="px-2.5 py-1.5">{d.logins}</td>
                    <td className={cn('px-2.5 py-1.5', d.loginFailures > 0 && 'text-loss')}>{d.loginFailures}</td>
                    <td className="px-2.5 py-1.5">{d.runs}</td>
                    <td className={cn('px-2.5 py-1.5', d.runsFailed > 0 && 'text-loss')}>{d.runsFailed}</td>
                    <td className="px-2.5 py-1.5">{d.paperOrders}</td>
                    <td className={cn('px-2.5 py-1.5', d.paperRejected > 0 && 'text-loss')}>{d.paperRejected}</td>
                    <td className={cn('px-2.5 py-1.5', d.jobsFailed > 0 && 'text-loss')}>{d.jobsFailed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11.5px] leading-5 text-ink/45">
            Active time comes from browser heartbeats: about one minute per heartbeat while the page is visible and used in the last five minutes. Daily totals are kept for 400 days.
          </p>
        </>
      )}
    </div>
  );
}

// ── Engine ──

function EnginePanel() {
  const health = useEngineHealth();
  const { host, failed } = useHostTelemetry();
  const { data, error } = useJson<AdminOverview>('/api/admin/overview', 15_000);
  const online = health.status === 'online';
  const pct = (n: number) => `${n.toFixed(n < 10 ? 1 : 0)}%`;
  const hasMemory = Boolean(host && host.memory_total_gb > 0);
  const isHostUnavailable = failed || (host && host.source === 'unavailable');
  const formatMemory = (usedGb: number, totalGb: number) => {
    if (totalGb < 1) {
      return `${Math.round(usedGb * 1024)} / ${Math.round(totalGb * 1024)} MB`;
    }
    return `${usedGb.toFixed(1)} / ${totalGb.toFixed(totalGb < 10 ? 1 : 0)} GB`;
  };
  const memPct = hasMemory ? (host!.memory_used_gb / host!.memory_total_gb) * 100 : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-3">
        <Kpi label="Rust engine" value={online ? 'Online' : health.status === 'checking' ? 'Checking…' : 'Offline'} tone={online ? 'profit' : 'loss'} />
        <Kpi
          label="CPU"
          value={host && !isHostUnavailable ? pct(host.cpu_utilization) : host ? 'Active' : '—'}
          sub={host ? `${host.cpu_cores} cores · ${host.cpu_threads} threads` : failed ? 'Unavailable on this host' : undefined}
        />
        <Kpi
          label="Memory"
          value={hasMemory ? formatMemory(host!.memory_used_gb, host!.memory_total_gb) : isHostUnavailable ? 'Host metric unavailable' : '—'}
          sub={
            hasMemory && memPct !== null
              ? `${pct(memPct)} utilized`
              : !hasMemory && host
                ? 'Requires Linux /proc/meminfo'
                : undefined
          }
        />
      </div>

      <section aria-labelledby="workers-h">
        <h2 id="workers-h" className="text-sm font-semibold text-ink">Simulation workers</h2>
        <div className="mt-3">
          {error && <Notice>{error}</Notice>}
          {!error && !data && <Notice>Loading workers…</Notice>}
          {data && data.workers === null && <Notice>Worker status needs the engine tables. Run the database migrations (npm run db:migrate) and start a worker.</Notice>}
          {data && data.workers && data.workers.length === 0 && <Notice>No workers have registered yet. Start one with the engine worker binary.</Notice>}
          {data && data.workers && data.workers.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-black/10 bg-white shadow-sm dark:border-white/10 dark:bg-[#101015]">
              <table className="w-full min-w-[640px] text-[13px] text-black dark:text-white">
                <thead className="bg-black/[0.02] text-[11.5px] uppercase tracking-wide text-black/60 dark:bg-white/[0.03] dark:text-white/60">
                  <tr>
                    {['Worker', 'Host', 'Version', 'Job kinds', 'Concurrency', 'Running', 'Status', 'Last heartbeat'].map((h) => (
                      <th key={h} scope="col" className="px-3 py-2 text-left font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.workers.map((w) => (
                    <tr key={w.id} className="border-t border-ink/[0.06]">
                      <td className="px-3 py-2.5 font-mono text-accent">{w.id}</td>
                      <td className="px-3 py-2.5 text-ink/75">{w.hostname || '—'}</td>
                      <td className="px-3 py-2.5 font-mono text-ink/65">{w.version || '—'}</td>
                      <td className="px-3 py-2.5 text-ink/65">{w.kinds.join(', ') || '—'}</td>
                      <td className="px-3 py-2.5 tabular-nums">{w.concurrency}</td>
                      <td className="px-3 py-2.5 tabular-nums">{w.runningJobs}</td>
                      <td className="px-3 py-2.5">
                        <span className={cn('rounded-full px-2 py-0.5 text-[11.5px]', w.online ? 'bg-profit/10 text-profit' : 'bg-ink/[0.06] text-ink/60')}>
                          {w.online ? 'Online' : 'Offline'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-ink/65" title={shortDateTime(w.heartbeatAt)}>{timeAgo(w.heartbeatAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data && data.engine && (
            <p className="mt-3 text-[12.5px] text-ink/60">
              Queue: {data.engine.runningJobs} running, {data.engine.queuedJobs} waiting.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

// ── Failures (M27 Task 13) ──

interface FailedDeliveriesResponse {
  ok: boolean;
  failed: Array<{
    id: string;
    event_id: string;
    user_id: string;
    user_email: string;
    channel: string;
    status: string;
    attempts: number;
    kind: string;
    title: string;
    last_error: string | null;
    created_at: string;
    sent_at: string | null;
  }>;
  total: number;
}

function FailuresPanel() {
  const { data, error } = useJson<FailedDeliveriesResponse>('/api/admin/alerts/failed', 15_000);
  if (error) return <Notice>{error}</Notice>;
  if (!data) return <Notice>Loading failed alert deliveries…</Notice>;

  return (
    <div className="space-y-6">
      <section aria-labelledby="failed-alerts-h" className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#101015]">
        <div className="flex items-center justify-between">
          <div>
            <h2 id="failed-alerts-h" className="text-sm font-semibold text-ink">
              Failed alert deliveries
            </h2>
            <p className="mt-1 text-[12.5px] text-ink/60">
              Deliveries that stopped after reaching max retry attempts or encountered permanent bounces.
            </p>
          </div>
          <span className="rounded-full bg-loss/10 px-2.5 py-1 text-xs font-semibold text-loss">
            {data.total} failed
          </span>
        </div>

        <div className="mt-4">
          {data.failed.length === 0 ? (
            <p className="rounded-xl border border-ink/[0.08] bg-ink/[0.02] p-4 text-[13px] text-ink/60">
              No failed alert deliveries recorded. All delivery queues healthy.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-ink/[0.08]">
              <table className="w-full min-w-[700px] text-[13px]">
                <thead className="bg-ink/[0.03] text-[11.5px] uppercase tracking-wide text-ink/55">
                  <tr>
                    {['Timestamp', 'Recipient', 'Channel', 'Event kind', 'Attempts', 'Reason'].map((h) => (
                      <th key={h} scope="col" className="px-3 py-2 text-left font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.failed.map((f) => (
                    <tr key={f.id} className="border-t border-ink/[0.06]">
                      <td className="px-3 py-2.5 text-ink/65 whitespace-nowrap">
                        {shortDateTime(new Date(f.created_at).getTime())}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-ink/80">{f.user_email}</td>
                      <td className="px-3 py-2.5 uppercase text-xs font-semibold text-ink/65">{f.channel}</td>
                      <td className="px-3 py-2.5 font-medium text-ink">{f.kind}</td>
                      <td className="px-3 py-2.5 tabular-nums text-ink/70">{f.attempts}</td>
                      <td className="px-3 py-2.5 font-mono text-xs text-loss max-w-[320px] truncate" title={f.last_error || ''}>
                        {f.last_error || 'Unknown failure'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

// ── Shell ──

const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'engine', label: 'Engine & workers', icon: Server },
  { id: 'failures', label: 'Alert failures', icon: AlertTriangle },
  { id: 'audit', label: 'Audit log', icon: ScrollText },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

export function AdminDashboard() {
  const { user } = useAuth();
  const [section, setSection] = useState<SectionId>('overview');

  return (
    <>
      <div className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm sm:p-6 dark:border-white/10 dark:bg-[#101015]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-black sm:text-[1.75rem] dark:text-white">Admin Console</h1>
              <span className="rounded-full bg-[#064E3B] px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-white">
                Platform Ops
              </span>
              <span className="rounded-full border border-black/10 bg-black/[0.03] px-2.5 py-0.5 text-[11px] font-medium text-black/75 dark:border-white/10 dark:bg-white/5 dark:text-white/75">
                {user ? displayName(user) : 'Admin'}
              </span>
            </div>
            <p className="mt-1.5 text-sm text-black/65 dark:text-white/65">
              Every figure is read live from the database. Views of the directory, analytics, and individual accounts are audit-logged.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/background-checks"
              className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 bg-white px-3.5 py-2 text-xs font-medium text-black transition hover:border-emerald-700/40 hover:bg-black/[0.02] dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Background Checks
            </Link>
            <Link
              href="/studio"
              className="inline-flex items-center gap-1.5 rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-black"
            >
              Open Quant Studio <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div role="tablist" aria-label="Admin sections" className="mt-5 flex gap-1.5 overflow-x-auto border-t border-black/[0.08] pt-4 dark:border-white/10">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              id={`admin-tab-${s.id}`}
              aria-selected={section === s.id}
              aria-controls="admin-panel"
              onClick={() => setSection(s.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-2 rounded-lg border px-3.5 py-2 text-[12.5px] font-medium transition',
                section === s.id
                  ? 'border-[#064E3B] bg-[#064E3B] text-white'
                  : 'border-black/12 bg-white text-black/80 hover:border-emerald-700/40 hover:text-black dark:border-white/10 dark:bg-white/5 dark:text-white/75 dark:hover:text-white',
              )}
            >
              <s.icon className="h-3.5 w-3.5" /> {s.label}
            </button>
          ))}
        </div>
      </div>

      <div id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${section}`} className="mt-6 min-w-0">
        {section === 'overview' && <OverviewPanel />}
        {section === 'users' && <UsersPanel />}
        {section === 'analytics' && <AnalyticsPanel />}
        {section === 'engine' && <EnginePanel />}
        {section === 'failures' && <FailuresPanel />}
        {section === 'audit' && (
          <section aria-labelledby="audit-h" className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#101015]">
            <h2 id="audit-h" className="mb-4 text-sm font-semibold text-black dark:text-white">Audit log</h2>
            <AuditLog endpoint="/api/admin/audit" admin />
          </section>
        )}
      </div>
    </>
  );
}
