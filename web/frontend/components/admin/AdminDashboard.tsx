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

function Kpi({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: string; tone?: 'loss' | 'profit' | 'gold' }) {
  return (
    <div className="rounded-xl border border-[#F4F0E8]/10 bg-[#101015] p-4 transition hover:border-[#C8A96E]/35">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#A1A1AA]">{label}</p>
      <p
        className={cn(
          'mt-2 font-mono text-2xl font-semibold tabular-nums text-[#F4F0E8]',
          tone === 'loss' && 'text-rose-400',
          tone === 'profit' && 'text-emerald-400',
          tone === 'gold' && 'text-[#C8A96E]',
        )}
      >
        {value}
      </p>
      {sub && <p className="mt-1 text-[11.5px] text-[#71717A]">{sub}</p>}
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-[#F4F0E8]/10 bg-[#101015] p-4 text-[13px] leading-6 text-[#A1A1AA]">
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#71717A]">
        <span className="font-mono">Updated {timeAgo(data.generatedAt)} · auto-refreshes every 15s</span>
        <button
          type="button"
          onClick={reload}
          className="rounded-lg border border-[#F4F0E8]/12 bg-[#101015] px-2.5 py-1 text-[11.5px] font-medium text-[#D4D4D8] transition hover:border-[#C8A96E]/45 hover:text-[#F4F0E8]"
        >
          Refresh
        </button>
      </div>
      <section aria-labelledby="kpi-accounts">
        <h2 id="kpi-accounts" className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C8A96E]">Accounts</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Registered accounts" value={data.users.total.toLocaleString()} sub={`${data.users.admins} admin · ${data.users.disabled} disabled`} />
          <Kpi label="New in last 30 days" value={data.users.registeredLast30Days.toLocaleString()} tone="gold" />
          <Kpi label="Active today (UTC)" value={data.activity.activeToday.toLocaleString()} sub="Distinct accounts with active time" tone={data.activity.activeToday > 0 ? 'profit' : undefined} />
          <Kpi label="Active 7d / 30d" value={`${data.activity.activeLast7Days} / ${data.activity.activeLast30Days}`} sub="Weekly / monthly active accounts" />
        </div>
      </section>
      <section aria-labelledby="kpi-engine">
        <h2 id="kpi-engine" className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C8A96E]">Simulations &amp; Trading (24h)</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {data.simulations ? (
            <>
              <Kpi label="Backtests started" value={data.simulations.runsLast24h.toLocaleString()} />
              <Kpi label="Backtests failed" value={data.simulations.runsFailedLast24h.toLocaleString()} tone={data.simulations.runsFailedLast24h > 0 ? 'loss' : undefined} />
              <Kpi label="Background jobs failed" value={data.simulations.jobsFailedLast24h.toLocaleString()} tone={data.simulations.jobsFailedLast24h > 0 ? 'loss' : undefined} />
            </>
          ) : (
            <Notice>Simulation counts need the engine tables. They are not in this database yet.</Notice>
          )}
          {data.paperOrders ? (
            <Kpi label="Paper orders" value={data.paperOrders.placedLast24h.toLocaleString()} sub={`${data.paperOrders.rejectedLast24h} rejected`} />
          ) : null}
        </div>
      </section>
      <section aria-labelledby="kpi-security">
        <h2 id="kpi-security" className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C8A96E]">Security &amp; Workers (24h)</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Failed sign-ins" value={data.security.failedLoginsLast24h.toLocaleString()} tone={data.security.failedLoginsLast24h > 0 ? 'loss' : undefined} />
          <Kpi label="Security alerts" value={data.security.alertsLast24h.toLocaleString()} tone={data.security.alertsLast24h > 0 ? 'loss' : undefined} />
          <Kpi label="Workers online" value={workersOnline === null ? '—' : `${workersOnline} / ${data.workers?.length ?? 0}`} tone={workersOnline && workersOnline > 0 ? 'profit' : undefined} />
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
          <div className="overflow-x-auto rounded-xl border border-ink/[0.08]">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead className="bg-ink/[0.03] text-[11.5px] uppercase tracking-wide text-ink/55">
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
                    <td className="px-3 py-2.5 text-[#A1A1AA]">{shortDate(u.createdAt)}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-[#F4F0E8]" title={`${u.activeMinutes30d} min`}>{formatDuration(u.activeMinutes30d)}</td>
                    <td className="px-3 py-2.5 text-[#A1A1AA]" title={u.lastSeenAt ? shortDateTime(u.lastSeenAt) : undefined}>{u.lastSeenAt ? timeAgo(u.lastSeenAt) : 'Never'}</td>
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
                  ? 'border-[#C8A96E] bg-[#C8A96E] text-[#09090C]'
                  : 'border-[#F4F0E8]/12 bg-[#101015] text-[#D4D4D8] hover:border-[#C8A96E]/45 hover:text-[#F4F0E8]',
              )}
            >
              Last {d} days
            </button>
          ))}
        </div>
        <label className="text-[12.5px] text-[#A1A1AA]">
          From
          <input type="date" value={from} max={to} onChange={(e) => { if (e.target.value) { setFrom(e.target.value); setActivePreset(null); } }} className="input ml-2 h-9 border-[#F4F0E8]/15 bg-[#101015] text-[#F4F0E8]" />
        </label>
        <label className="text-[12.5px] text-[#A1A1AA]">
          To
          <input type="date" value={to} min={from} max={today} onChange={(e) => { if (e.target.value) { setTo(e.target.value); setActivePreset(null); } }} className="input ml-2 h-9 border-[#F4F0E8]/15 bg-[#101015] text-[#F4F0E8]" />
        </label>
        <p className="text-[11.5px] text-[#71717A]">UTC days, inclusive. Up to one year.</p>
      </div>

      {error && <Notice>{error}</Notice>}
      {!data && !error && <Notice>Loading analytics…</Notice>}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Active time" value={formatDuration(data.totals.activeMinutes)} sub={`${data.totals.activeMinutes.toLocaleString()} min across ${data.range.days}d`} tone="gold" />
            <Kpi label="Peak daily active accounts" value={data.totals.activeUsers.toLocaleString()} />
            <Kpi label="New accounts" value={data.totals.signups.toLocaleString()} />
            <Kpi label="Sign-ins" value={data.totals.logins.toLocaleString()} sub={`${data.totals.loginFailures} failed`} tone={data.totals.loginFailures > 0 ? 'loss' : undefined} />
            <Kpi label="Backtests" value={data.totals.runs.toLocaleString()} sub={`${data.totals.runsFailed} failed`} tone={data.totals.runsFailed > 0 ? 'loss' : undefined} />
            <Kpi label="Paper orders" value={data.totals.paperOrders.toLocaleString()} sub={`${data.totals.paperRejected} rejected`} />
            <Kpi label="Background jobs failed" value={data.totals.jobsFailed.toLocaleString()} tone={data.totals.jobsFailed > 0 ? 'loss' : undefined} />
          </div>

          <figure className="rounded-xl border border-[#F4F0E8]/10 bg-[#101015] p-4">
            <figcaption className="mb-3 flex items-center justify-between text-[12px] text-[#A1A1AA]">
              <span className="font-mono uppercase tracking-[0.14em]">Active Time per Day</span>
              <span className="font-mono text-[#C8A96E]">Peak: {formatDuration(maxMinutes)}</span>
            </figcaption>
            <div className="flex h-36 items-end gap-[3px]" aria-hidden>
              {data.series.map((d) => (
                <div
                  key={d.day}
                  className="flex-1 rounded-t bg-[#C8A96E]/65 transition hover:bg-[#C8A96E]"
                  style={{ height: `${(d.activeMinutes / maxMinutes) * 100}%`, minHeight: d.activeMinutes > 0 ? 3 : 0 }}
                  title={`${d.day}: ${formatDuration(d.activeMinutes)} (${d.activeMinutes} min)`}
                />
              ))}
            </div>
            <p className="mt-2 flex justify-between font-mono text-[10.5px] text-[#71717A]">
              <span>{data.range.from}</span>
              <span>{data.range.to}</span>
            </p>
          </figure>

          <div className="max-h-[480px] overflow-auto rounded-xl border border-ink/[0.08]">
            <table className="w-full min-w-[860px] text-[12.5px]">
              <caption className="sr-only">Daily figures for the selected range</caption>
              <thead className="sticky top-0 bg-panel/95 text-[11px] uppercase tracking-wide text-ink/55 backdrop-blur">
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
          value={hasMemory ? `${host!.memory_used_gb.toFixed(1)} / ${host!.memory_total_gb.toFixed(0)} GB` : isHostUnavailable ? 'Host metric unavailable' : '—'}
          sub={!hasMemory && host ? 'Requires Linux /proc/meminfo' : undefined}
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
            <div className="overflow-x-auto rounded-xl border border-ink/[0.08]">
              <table className="w-full min-w-[640px] text-[13px]">
                <thead className="bg-ink/[0.03] text-[11.5px] uppercase tracking-wide text-ink/55">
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
                      <td className="px-3 py-2.5 text-[#A1A1AA]" title={shortDateTime(w.heartbeatAt)}>{timeAgo(w.heartbeatAt)}</td>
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
      <section aria-labelledby="failed-alerts-h" className="glass p-5">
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.24em] text-[#C8A96E]">Admin Console</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.025em] text-[#F4F0E8] sm:text-[2.25rem]">
            Platform{' '}
            <span className="font-[family-name:var(--font-editorial)] font-normal italic text-[#C8A96E]">
              operations
            </span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/admin/background-checks"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#F4F0E8]/15 bg-[#101015] px-4 py-2 text-xs font-medium text-[#D4D4D8] transition hover:border-[#C8A96E]/45 hover:text-[#F4F0E8]"
          >
            Background Checks
          </Link>
          <Link
            href="/studio"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F0E8] px-5 py-2 text-xs font-semibold text-[#09090C] transition hover:bg-[#C8A96E]"
          >
            Open Quant Studio <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
      <p className="mt-3 text-sm text-[#A1A1AA]">
        Signed in as <span className="font-medium text-[#F4F0E8]">{user ? displayName(user) : ''}</span>. Every figure is read from the database. Views of the directory, analytics and individual accounts are recorded in the audit log.
      </p>

      <div role="tablist" aria-label="Admin sections" className="mt-7 flex gap-1 overflow-x-auto border-b border-[#F4F0E8]/10">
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
              '-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-[13px] font-medium transition',
              section === s.id ? 'border-[#C8A96E] text-[#F4F0E8]' : 'border-transparent text-[#A1A1AA] hover:text-[#F4F0E8]',
            )}
          >
            <s.icon className={cn('h-4 w-4', section === s.id && 'text-[#C8A96E]')} /> {s.label}
          </button>
        ))}
      </div>

      <div id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${section}`} className="mt-6 min-w-0">
        {section === 'overview' && <OverviewPanel />}
        {section === 'users' && <UsersPanel />}
        {section === 'analytics' && <AnalyticsPanel />}
        {section === 'engine' && <EnginePanel />}
        {section === 'failures' && <FailuresPanel />}
        {section === 'audit' && (
          <section aria-labelledby="audit-h" className="glass p-5">
            <h2 id="audit-h" className="mb-4 text-sm font-semibold text-ink">Audit log</h2>
            <AuditLog endpoint="/api/admin/audit" admin />
          </section>
        )}
      </div>
    </>
  );
}
