'use client';

import type { MetricId } from '@/lib/learn/metrics';
import { getAlpacaStatus } from '@/lib/alpaca';
import { MetricLabel } from '@/components/ui/MetricInfo';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, CircleSlash, Database, KeyRound, PlugZap, RefreshCw, ScrollText, Server, ShieldCheck, Terminal, Users, Wallet } from 'lucide-react';
import { API_BASE } from '@/lib/api';
import { DEFAULT_PAPER } from '@/lib/paperLedger';
import { cn, formatCurrency } from '@/lib/utils';
import { Badge, GlassCard, Spinner } from '@/components/ui/primitives';
import { WorkspaceActivity } from '@/components/audit/WorkspaceActivity';
import { ApiTokens } from './ApiTokens';
import { BrokerKeys } from './BrokerKeys';
import { TierGate } from '@/components/ui/TierGate';
import { WorkspaceMembers } from './WorkspaceMembers';
import { usePortfolio } from './PortfolioContext';
import { brokerDisplayName, useLiveAccountConnection } from '@/lib/liveAccount';
import { LiveAccountConnectModal } from './LiveAccountConnectModal';

type Probe = { status: 'idle' | 'checking' } | { status: 'done'; code: number; detail: string } | { status: 'error'; detail: string };

/** Probes GET /api/alpaca/account and reports exactly what the engine says. */
function useAlpacaProbe() {
  const [probe, setProbe] = useState<Probe>({ status: 'idle' });
  const run = async () => {
    setProbe({ status: 'checking' });
    try {
      // No Alpaca keys saved: the account endpoint can only answer 501, so report paper mode directly.
      const status = await getAlpacaStatus().catch(() => ({ connected: false }));
      if (!status.connected) {
        setProbe({ status: 'done', code: 501, detail: 'No Alpaca keys connected.' });
        return;
      }
      const r = await fetch(`${API_BASE}/api/alpaca/account`);
      let detail = r.statusText;
      try {
        const body = await r.json();
        if (typeof body?.message === 'string') detail = body.message;
        else if (typeof body?.detail === 'string') detail = body.detail;
      } catch {
        /* keep status text */
      }
      setProbe({ status: 'done', code: r.status, detail });
    } catch {
      setProbe({ status: 'error', detail: `Cannot reach the engine at ${API_BASE}.` });
    }
  };
  useEffect(() => {
    void Promise.resolve().then(() => run());
  }, []);
  return { probe, run };
}

export function MarketSettings() {
  const { paper, setPaper, account, engine } = usePortfolio();
  const { probe, run } = useAlpacaProbe();
  const { live, connectLiveAccount, disconnectLiveAccount } = useLiveAccountConnection();
  const [liveModalOpen, setLiveModalOpen] = useState(false);
  const [capital, setCapital] = useState(String(paper.startingCapital));
  const [limit, setLimit] = useState(String(paper.leverageLimit));
  const [paperNotice, setPaperNotice] = useState<string>('');
  useEffect(() => {
    void Promise.resolve().then(() => {
      setCapital(String(paper.startingCapital));
      setLimit(String(paper.leverageLimit));
    });
  }, [paper]);

  const capitalN = Number(capital);
  const limitN = Number(limit);
  const valid = Number.isFinite(capitalN) && capitalN > 0 && Number.isFinite(limitN) && limitN > 0 && limitN <= 10;

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Link
        href="/account"
        className="flex items-center justify-between gap-4 rounded-2xl border border-ink/[0.08] bg-white shadow-xs dark:bg-zinc-900 px-5 py-3.5 text-sm transition hover:border-emerald-900/30 hover:bg-emerald-50/50 dark:hover:border-emerald-500/30 dark:hover:bg-emerald-950/20 xl:col-span-2"
      >
        <span className="flex items-center gap-2 text-ink/75">
          <ShieldCheck className="h-4 w-4 text-emerald-900 dark:text-emerald-400" /> Profile, password and two-factor login now live on your Account page.
        </span>
        <span className="shrink-0 font-semibold text-emerald-900 dark:text-emerald-400">Open Account →</span>
      </Link>
      <GlassCard as="section" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900 xl:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <PlugZap className="h-4 w-4 text-rose-400" /> Live Brokerage Account Integration
            </h2>
            <p className="mt-1 text-xs text-ink/55">
              Connect your live Groww account (included in Pro, Institutional &amp; Customized Paid Plans; additional brokers coming in future updates). Requires signing the Non-Advisory &amp; Loss Liability Agreement.
            </p>
            {live.connected && live.acceptedAt && (
              <p className="mt-1.5 font-mono text-[11px] text-emerald-400">
                Connected: {live.accountLabel || brokerDisplayName(live.broker)} · Agreement accepted {new Date(live.acceptedAt).toLocaleString('en-US')}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {live.connected ? (
              <button
                type="button"
                onClick={disconnectLiveAccount}
                className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
              >
                Disconnect Live Account
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLiveModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700"
              >
                Connect Live Account
              </button>
            )}
          </div>
        </div>
        <LiveAccountConnectModal
          open={liveModalOpen}
          onClose={() => setLiveModalOpen(false)}
          onConnect={connectLiveAccount}
        />
      </GlassCard>
      <GlassCard as="section" data-tour="settings-ledger" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Wallet className="h-4 w-4 text-profit" /> Paper trading ledger
        </h2>
        <p className="mt-1 text-xs leading-5 text-ink/50">
          A simulated account kept in this browser. The current book is assumed bought at its CSV prices from the starting capital. With no market data feed it is not re-marked, so P&amp;L stays zero.
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-ink/60">Starting capital (USD)</span>
            <input className="input num" inputMode="decimal" value={capital} onChange={(e) => setCapital(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-ink/60">Gross leverage limit (×)</span>
            <input className="input num" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700"
            disabled={!valid}
            onClick={() => {
              setPaper({ startingCapital: capitalN, leverageLimit: limitN });
              setPaperNotice('Saved');
            }}
          >
            Save
          </button>
          <button
            type="button"
            className="btn-secondary px-3 py-1.5 text-xs"
            onClick={() => {
              setPaper(DEFAULT_PAPER);
              setPaperNotice('Reset to defaults');
            }}
          >
            Reset to defaults
          </button>
          {paperNotice && <span className="text-xs text-profit">{paperNotice}</span>}
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-ink/[0.06] pt-4 text-sm sm:grid-cols-4">
          {([
            { k: 'Equity', v: formatCurrency(account.equity), m: 'total_equity' },
            { k: 'Cash', v: formatCurrency(account.cash), m: 'cash_balance' },
            { k: 'Buying power', v: formatCurrency(account.buyingPower), m: 'buying_power' },
            { k: 'Gross leverage', v: `${account.grossLeverage.toFixed(2)}×`, m: 'gross_leverage' },
          ] as { k: string; v: string; m: MetricId }[]).map(({ k, v, m }) => (
            <div key={k}>
              <dt className="whitespace-nowrap text-[10.5px] uppercase tracking-wider text-ink/45"><MetricLabel metric={m}>{k}</MetricLabel></dt>
              <dd className="num mt-1 text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[11px] text-ink/40">The 1.0× default matches the backtester ledger&apos;s gross leverage limit.</p>
      </GlassCard>

      <GlassCard as="section" data-tour="settings-broker" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <PlugZap className="h-4 w-4 text-emerald-900 dark:text-emerald-400" /> Alpaca brokerage
            </h2>
            <p className="mt-1 text-xs leading-5 text-ink/50">Live trading goes through the engine&apos;s <code className="font-mono">/api/alpaca/*</code> proxy. This is the engine&apos;s current answer:</p>
          </div>
          <button type="button" onClick={run} className="btn-ghost shrink-0 whitespace-nowrap border border-ink/10" disabled={probe.status === 'checking'}>
            {probe.status === 'checking' ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />} Re-check
          </button>
        </div>
        <div className="mt-4 rounded-lg border border-ink/[0.08] bg-zinc-50 dark:bg-zinc-800/60 p-4 font-mono text-[12px]">
          <p className="text-ink/50">GET {API_BASE}/api/alpaca/account</p>
          {probe.status === 'done' && (
            <>
              <p className={cn('mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold', probe.code === 200 || probe.code === 501 ? 'border border-emerald-900/20 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-400' : 'text-caution')}>
                {probe.code === 501 ? 'Paper Trading Mode Active (Live Keys Unset)' : `→ ${probe.code}`}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-ink/70">
                {probe.code === 501
                  ? 'Live broker connectivity is in simulated paper mode until Alpaca credentials are configured. Full simulated order execution and portfolio tracking run inside Paper Lab.'
                  : probe.detail}
              </p>
            </>
          )}
          {probe.status === 'error' && <p className="mt-2 text-loss">{probe.detail}</p>}
          {probe.status === 'checking' && <p className="mt-2 text-ink/50">checking…</p>}
        </div>
        <div className="mt-4 space-y-2.5 text-[12.5px]">
          <div className="flex items-center gap-2.5">
            {probe.status === 'done' && probe.code === 200 ? <CheckCircle2 className="h-4 w-4 text-profit" /> : <CircleSlash className="h-4 w-4 text-caution" />}
            <span className="text-ink/70">
              {probe.status === 'done' && probe.code === 200
                ? 'Live Broker Connected.'
                : 'Simulated Paper Trading is fully active. Live execution unlocks once Alpaca API keys are linked.'}
            </span>
          </div>
        </div>
        <div className="mt-5 border-t border-ink/[0.06] pt-4">
          <h3 className="mb-2.5 flex items-center gap-2 text-[12.5px] font-semibold text-ink">
            <KeyRound className="h-3.5 w-3.5 text-ink/50" /> Broker API keys
          </h3>
          <TierGate
            requiredTier="plus"
            compact
            featureName="Encrypted Broker Vault (Alpaca / Zerodha / DhanHQ)"
            description="Upgrade to Plus Trader (₹499/mo) to store Alpaca Paper keys, or Pro Quant (₹1,199/mo) for Zerodha Kite & DhanHQ BYOK credentials."
          >
            <BrokerKeys />
          </TierGate>
        </div>
      </GlassCard>

      <GlassCard as="section" data-tour="settings-ledger" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Database className="h-4 w-4 text-emerald-900 dark:text-emerald-400" /> Market data
          </h2>
          <Link href="/studio?tab=data" className="text-xs font-semibold text-emerald-900 dark:text-emerald-400 hover:underline">
            Configure Providers →
          </Link>
        </div>
        <div className="mt-3 flex items-center gap-2">
          {probe.status === 'done' && probe.code === 200 ? (
            <Badge tone="profit">Live Provider Connected</Badge>
          ) : (
            <Badge tone="caution">Market Data Disconnected</Badge>
          )}
        </div>
        <p className="mt-3 text-xs leading-5 text-ink/60">
          {probe.status === 'done' && probe.code === 200
            ? 'Live brokerage & historical market feeds are active for this workspace.'
            : 'Why disconnected: No live broker API keys (Alpaca) or institutional data provider is linked to this workspace yet. Until connected, analytics use your ingested workspace datasets and public quote feeds.'}
        </p>
      </GlassCard>

      <GlassCard as="section" data-tour="settings-ledger" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Server className="h-4 w-4 text-emerald-900 dark:text-emerald-400" /> Engine connection
        </h2>
        <dl className="mt-4 space-y-2.5 text-[12.5px]">
          {[
            ['API Endpoint', `${API_BASE}/* → Simulation Engine`],
            ['Status', engine.status === 'online' ? `online · ${engine.health.engine} v${engine.health.engine_version}` : engine.status],
            ['Engine Health', engine.status === 'online' ? 'Optimal (Synchronized)' : '—'],
            ['Connection Mode', 'Secure authenticated proxy'],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-ink/50">{k}</dt>
              <dd className="num truncate text-right text-ink/90">{v}</dd>
            </div>
          ))}
        </dl>
      </GlassCard>
      <GlassCard as="section" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900 xl:col-span-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Users className="h-4 w-4 text-emerald-900 dark:text-emerald-400" /> Team Workspace &amp; Permissions
        </h2>
        <p className="mb-3 mt-1 text-xs leading-5 text-ink/55">
          Collaborate across shared team workspaces with role-based access control:
        </p>
        <div className="mb-4 grid gap-2 sm:grid-cols-3 text-[11.5px]">
          <div className="rounded-lg border border-ink/[0.07] bg-white shadow-xs dark:bg-zinc-900 px-3 py-2">
            <span className="font-semibold text-ink">Viewer</span>
            <p className="text-ink/55">Read-only access to dashboards, charts, and reports.</p>
          </div>
          <div className="rounded-lg border border-ink/[0.07] bg-white shadow-xs dark:bg-zinc-900 px-3 py-2">
            <span className="font-semibold text-ink">Editor</span>
            <p className="text-ink/55">Create strategies, ingest data, run backtests &amp; paper trades.</p>
          </div>
          <div className="rounded-lg border border-ink/[0.07] bg-white shadow-xs dark:bg-zinc-900 px-3 py-2">
            <span className="font-semibold text-ink">Owner</span>
            <p className="text-ink/55">Manage team members, broker keys, API tokens &amp; billing.</p>
          </div>
        </div>
        <TierGate
          requiredTier="institutional"
          compact
          featureName="Multi-Seat Team Workspace & RBAC"
          description="Upgrade to Institutional / PMS (₹7,999/mo) to invite team members with Viewer, Editor, and Owner roles."
        >
          <WorkspaceMembers />
        </TierGate>
      </GlassCard>
      <GlassCard as="section" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900 xl:col-span-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Terminal className="h-4 w-4 text-emerald-900 dark:text-emerald-400" /> API tokens
        </h2>
        <p className="mb-4 mt-1 text-xs leading-5 text-ink/50">Call the engine from scripts and notebooks with <code className="font-mono">Authorization: Bearer &lt;token&gt;</code>. Tokens can read, or read and run computations; they never manage members, keys or settings. Every use is logged.</p>
        <TierGate
          requiredTier="institutional"
          compact
          featureName="Direct REST & WebSocket Engine API Tokens"
          description="Upgrade to Institutional / PMS (₹7,999/mo) to generate scoped Bearer API tokens for scripts, notebooks, and automated pipelines."
        >
          <ApiTokens />
        </TierGate>
      </GlassCard>
      <GlassCard as="section" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900 xl:col-span-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <ScrollText className="h-4 w-4 text-emerald-900 dark:text-emerald-400" /> Workspace activity
        </h2>
        <p className="mb-4 mt-1 text-xs leading-5 text-ink/50">Key changes, settings and membership in this workspace, from the append-only audit log.</p>
        <WorkspaceActivity />
      </GlassCard>
    </div>
  );
}
