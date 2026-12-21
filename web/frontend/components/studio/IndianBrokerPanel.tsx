'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Layers,
  Lock,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Unlink,
  X,
  Zap,
} from 'lucide-react';
import {
  connectIndianBroker,
  disconnectIndianBroker,
  executeIndianOrder,
  fetchIndianOptionChain,
  getIndianBrokerAccount,
  getIndianBrokerStatus,
  previewIndianOrder,
  triggerIndianKillSwitch,
  type IndianBrokerAccountSummary,
  type IndianBrokerId,
  type IndianBrokerStatus,
  type IndianOptionChainResponse,
  type IndianOrderPreviewResponse,
  type OptionLegSpec,
} from '@/lib/indianBroker';
import { GlassCard } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/StudioToast';
import { maskValue, usePrivacyMask } from '@/lib/usePrivacyMask';
import { cn } from '@/lib/utils';

const UNDERLYINGS: Array<{ id: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY' | 'SENSEX'; defaultSpot: number; lot: number }> = [
  { id: 'NIFTY', defaultSpot: 24250, lot: 50 },
  { id: 'BANKNIFTY', defaultSpot: 52100, lot: 15 },
  { id: 'FINNIFTY', defaultSpot: 23800, lot: 25 },
  { id: 'SENSEX', defaultSpot: 80100, lot: 10 },
];

export function IndianBrokerPanel() {
  const { success, error: toastError, info } = useToast();
  const { hidden: hideSensitive } = usePrivacyMask();
  const [status, setStatus] = useState<IndianBrokerStatus | null>(null);
  const [activeBroker, setActiveBroker] = useState<IndianBrokerId>('zerodha_kite');
  const [keyId, setKeyId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [connecting, setConnecting] = useState(false);

  // Live Margins, Risk Guards & Kill Switch state
  const [accounts, setAccounts] = useState<Partial<Record<IndianBrokerId, IndianBrokerAccountSummary>>>({});
  const [fetchingAccount, setFetchingAccount] = useState<IndianBrokerId | null>(null);
  const [killSwitchBusy, setKillSwitchBusy] = useState(false);
  const [killSwitchTriggered, setKillSwitchTriggered] = useState(false);
  const [maxOrderCap, setMaxOrderCap] = useState(200_000);

  // Option Chain & Greeks state
  const [underlying, setUnderlying] = useState<'NIFTY' | 'BANKNIFTY' | 'FINNIFTY' | 'SENSEX'>('NIFTY');
  const [spot, setSpot] = useState(24250);
  const [dte, setDte] = useState(4);
  const [ivPct, setIvPct] = useState(14.5);
  const [strategyPreset, setStrategyPreset] = useState<'straddle' | 'strangle' | 'iron_condor'>('straddle');
  const [hoveredPayoffIdx, setHoveredPayoffIdx] = useState<number | null>(null);
  const [chainData, setChainData] = useState<IndianOptionChainResponse | null>(null);
  const [loadingChain, setLoadingChain] = useState(false);

  // 1-Click SEBI Execution Modal state
  const [sebiModalOpen, setSebiModalOpen] = useState(false);
  const [previewData, setPreviewData] = useState<IndianOrderPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [sebiChecked, setSebiChecked] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [routeLive, setRouteLive] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const s = await getIndianBrokerStatus();
      setStatus(s);
    } catch {
      // ignore initial offline state
    }
  }, []);

  const buildPresetLegs = useCallback(
    (centerSpot: number, preset: 'straddle' | 'strangle' | 'iron_condor'): OptionLegSpec[] => {
      const u = UNDERLYINGS.find((x) => x.id === underlying)!;
      const step = underlying === 'BANKNIFTY' || underlying === 'SENSEX' ? 100 : 50;
      const atm = Math.round(centerSpot / step) * step;
      if (preset === 'straddle') {
        return [
          { right: 'call', side: 'sell', strike: atm, premium: 165, qty: u.lot },
          { right: 'put', side: 'sell', strike: atm, premium: 155, qty: u.lot },
        ];
      }
      if (preset === 'strangle') {
        return [
          { right: 'call', side: 'sell', strike: atm + 3 * step, premium: 75, qty: u.lot },
          { right: 'put', side: 'sell', strike: atm - 3 * step, premium: 70, qty: u.lot },
        ];
      }
      return [
        { right: 'call', side: 'sell', strike: atm + 2 * step, premium: 95, qty: u.lot },
        { right: 'call', side: 'buy', strike: atm + 5 * step, premium: 32, qty: u.lot },
        { right: 'put', side: 'sell', strike: atm - 2 * step, premium: 90, qty: u.lot },
        { right: 'put', side: 'buy', strike: atm - 5 * step, premium: 30, qty: u.lot },
      ];
    },
    [underlying],
  );

  const loadOptionChain = useCallback(async () => {
    setLoadingChain(true);
    try {
      const legs = buildPresetLegs(spot, strategyPreset);
      const data = await fetchIndianOptionChain({
        underlying,
        spot,
        days_to_expiry: dte,
        volatility: ivPct / 100,
        strikes_each_side: 4,
        legs,
      });
      setChainData(data);
    } catch (e) {
      toastError('Option chain error', e instanceof Error ? e.message : 'Could not compute option chain.');
    } finally {
      setLoadingChain(false);
    }
  }, [underlying, spot, dte, ivPct, strategyPreset, buildPresetLegs, toastError]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    void loadOptionChain();
  }, [loadOptionChain]);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnecting(true);
    try {
      const res = await connectIndianBroker(activeBroker, keyId, accessToken);
      success(
        'BYOK Broker Connected',
        `${activeBroker === 'zerodha_kite' ? 'Zerodha Kite Connect' : 'DhanHQ v2'} encrypted in vault (${res.hint}).`,
      );
      setKeyId('');
      setAccessToken('');
      await loadStatus();
    } catch (err) {
      toastError('Connection failed', err instanceof Error ? err.message : 'Could not store credentials.');
    } finally {
      setConnecting(false);
    }
  };

  const handleFetchAccount = async (broker: IndianBrokerId) => {
    setFetchingAccount(broker);
    try {
      const data = await getIndianBrokerAccount(broker);
      setAccounts((prev) => ({ ...prev, [broker]: data }));
      success(
        'Broker Account Synced',
        `${broker === 'zerodha_kite' ? 'Zerodha Kite' : 'DhanHQ'}: Available Cash ₹${data.available_cash.toLocaleString('en-IN')}, Utilised Margin ₹${data.utilised_margin.toLocaleString('en-IN')}`,
      );
    } catch (err) {
      toastError('Account Sync Failed', err instanceof Error ? err.message : 'Error communicating with broker.');
    } finally {
      setFetchingAccount(null);
    }
  };

  const handleKillSwitch = async () => {
    if (!window.confirm('WARNING: Are you sure you want to trigger the Emergency Kill Switch? All algorithmic order routing for Indian markets will be immediately disarmed.')) {
      return;
    }
    setKillSwitchBusy(true);
    try {
      const res = await triggerIndianKillSwitch(activeBroker);
      setKillSwitchTriggered(true);
      success('Kill Switch Engaged', res.message);
    } catch (err) {
      toastError('Kill Switch Error', err instanceof Error ? err.message : 'Failed to disarm routing.');
    } finally {
      setKillSwitchBusy(false);
    }
  };

  const handleDisconnect = async (broker: IndianBrokerId) => {
    try {
      await disconnectIndianBroker(broker);
      info('Disconnected', `${broker} BYOK keys removed.`);
      setAccounts((prev) => ({ ...prev, [broker]: undefined }));
      await loadStatus();
    } catch (err) {
      toastError('Disconnect failed', err instanceof Error ? err.message : 'Error removing credentials.');
    }
  };

  const openSebiModal = async (strike: number, right: 'CE' | 'PE', side: 'buy' | 'sell', price: number) => {
    const lot = UNDERLYINGS.find((x) => x.id === underlying)?.lot ?? 50;
    const symbol = `${underlying}26NOV${strike}${right}`;

    if (killSwitchTriggered) {
      toastError('Routing Disarmed', 'Emergency Kill Switch is currently active. Disconnect or reset broker connection to resume.');
      return;
    }

    if (price * lot > maxOrderCap) {
      toastError(
        'Pre-Trade Risk Limit Breached',
        `Estimated order value (₹${(price * lot).toLocaleString('en-IN')}) exceeds your configured Single Order Value Cap (₹${maxOrderCap.toLocaleString('en-IN')}). Adjust your risk cap or order quantity.`,
      );
      return;
    }

    setSebiChecked(false);
    setSebiModalOpen(true);
    setPreviewLoading(true);
    try {
      const p = await previewIndianOrder({
        broker: activeBroker,
        symbol,
        side,
        qty: lot,
        price: Math.max(0.05, price),
        spot,
        days_to_expiry: dte,
      });
      setPreviewData(p);
    } catch (err) {
      toastError('Preview failed', err instanceof Error ? err.message : 'Failed to preview order.');
      setSebiModalOpen(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmSebiOrder = async () => {
    if (!previewData || !sebiChecked) return;
    setSubmittingOrder(true);
    try {
      const res = await executeIndianOrder({
        broker: activeBroker,
        symbol: previewData.symbol,
        side: previewData.side as 'buy' | 'sell',
        qty: previewData.qty,
        price: previewData.limit_price,
        live: routeLive,
        sebi_confirmed: true,
      });
      success(
        '1-Click SEBI Order Routed',
        `${previewData.symbol} (${previewData.side.toUpperCase()} ${previewData.qty}) — ${res.status ?? res.order?.status ?? 'SUBMITTED'}`,
      );
      setSebiModalOpen(false);
    } catch (err) {
      toastError('Execution rejected', err instanceof Error ? err.message : 'Order execution failed.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const payoffBounds = useMemo(() => {
    const pts = chainData?.payoff ?? [];
    if (!pts.length) return { minPnl: -1000, maxPnl: 1000 };
    const pnls = pts.map((p) => p.pnl);
    return { minPnl: Math.min(...pnls, 0), maxPnl: Math.max(...pnls, 100) };
  }, [chainData]);

  return (
    <div className="space-y-6">
      {/* BYOK Broker Connection Header */}
      <GlassCard className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10/70 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
              <h2 className="text-lg font-semibold text-ink">Indian Markets BYOK Broker Routing</h2>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                AES-256-GCM Vault
              </span>
            </div>
            <p className="mt-1 text-xs text-ink/60">
              Connect your own Zerodha Kite Connect or DhanHQ v2 API keys. Zero exchange data royalties; 1-click SEBI safe-harbor execution.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-md border border-ink/15 bg-surface/70 px-2.5 py-1 text-ink/75">
              Engine Mode: <strong className="text-cyan-700 dark:text-cyan-300 uppercase">{status?.execution_mode ?? 'paper'}</strong>
            </span>
            <div className="flex items-center gap-1.5 rounded-md border border-ink/15 bg-surface/70 px-2.5 py-1 text-ink/75">
              <span>Risk Cap:</span>
              <select
                value={maxOrderCap}
                onChange={(e) => setMaxOrderCap(Number(e.target.value))}
                className="bg-transparent text-cyan-700 dark:text-cyan-300 font-semibold focus:outline-none"
              >
                <option value={50000} className="bg-surface text-ink">₹50,000</option>
                <option value={200000} className="bg-surface text-ink">₹2,00,000</option>
                <option value={500000} className="bg-surface text-ink">₹5,00,000</option>
                <option value={1000000} className="bg-surface text-ink">₹10,00,000</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleKillSwitch}
              disabled={killSwitchBusy}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold transition shadow-sm ${
                killSwitchTriggered
                  ? 'border border-red-500 bg-red-600 text-ink animate-pulse'
                  : 'border border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300 hover:bg-red-500/25'
              }`}
              title="Emergency Circuit Breaker: Cancel all orders and disarm routing"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{killSwitchTriggered ? 'ROUTING DISARMED' : 'Kill Switch (Disarm)'}</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {/* Broker Selector + Form */}
          <form onSubmit={handleConnect} className="space-y-3 rounded-xl border border-ink/10 bg-panel/50 p-4">
            <div className="flex gap-2">
              {(['zerodha_kite', 'dhan_hq'] as IndianBrokerId[]).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setActiveBroker(b)}
                  className={cn(
                    'flex-1 rounded-lg px-3 py-2 text-xs font-medium transition',
                    activeBroker === b
                      ? 'bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 ring-1 ring-cyan-400/50'
                      : 'bg-surface text-ink/60 hover:text-ink',
                  )}
                >
                  {b === 'zerodha_kite' ? 'Zerodha Kite Connect' : 'DhanHQ v2'}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-ink/60">
                {activeBroker === 'zerodha_kite' ? 'Kite API Key' : 'Dhan Client ID'}
              </label>
              <input
                type={hideSensitive ? 'password' : 'text'}
                name="byok-key-id"
                autoComplete="off"
                data-1p-ignore="true"
                value={keyId}
                onChange={(e) => setKeyId(e.target.value)}
                placeholder={activeBroker === 'zerodha_kite' ? 'e.g. kite_api_key_xxxx' : 'e.g. 1100xxxx'}
                className="mt-1 w-full rounded-lg border border-ink/10 bg-surface px-3 py-2 text-xs text-ink placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-ink/60">Access Token (BYOK)</label>
              <input
                type="password"
                name="byok-access-token"
                autoComplete="new-password"
                data-1p-ignore="true"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="Paste daily session access token"
                className="mt-1 w-full rounded-lg border border-ink/10 bg-surface px-3 py-2 text-xs text-ink placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                required
              />
            </div>

            <button
              type="submit"
              disabled={connecting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              {connecting ? 'Encrypting & Saving...' : 'Save BYOK Credentials to Vault'}
            </button>
          </form>

          {/* Connected Venues Status */}
          <div className="space-y-3">
            {[
              {
                id: 'zerodha_kite' as IndianBrokerId,
                label: 'Zerodha Kite Connect v3',
                info: status?.zerodha_kite,
              },
              {
                id: 'dhan_hq' as IndianBrokerId,
                label: 'DhanHQ v2 API',
                info: status?.dhan_hq,
              },
            ].map((v) => {
              const acc = accounts[v.id];
              const isFetching = fetchingAccount === v.id;
              return (
                <div
                  key={v.id}
                  className="rounded-xl border border-ink/10 bg-panel/50 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-ink">{v.label}</span>
                        {v.info?.connected ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" /> Connected ({maskValue(v.info.masked_id || '', hideSensitive)})
                          </span>
                        ) : (
                          <span className="whitespace-nowrap rounded-full bg-ink/[0.05] px-2 py-0.5 text-[10px] text-ink/60">
                            Not Connected (Paper Ready)
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-ink/60">Exchanges: {v.info?.exchange ?? 'NSE / NFO / BSE'}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleFetchAccount(v.id)}
                        disabled={isFetching}
                        className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-medium text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 transition disabled:opacity-50"
                        title="Fetch real-time margin balances from broker session"
                      >
                        <RefreshCw className={`h-3 w-3 ${isFetching ? 'animate-spin' : ''}`} />
                        <span>{isFetching ? 'Syncing...' : 'Sync Margins'}</span>
                      </button>
                      {v.info?.connected && (
                        <button
                          type="button"
                          onClick={() => handleDisconnect(v.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
                        >
                          <Unlink className="h-3 w-3" /> Disconnect
                        </button>
                      )}
                    </div>
                  </div>

                  {acc && (
                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-ink/10/80 bg-panel p-2.5 text-xs">
                      <div>
                        <span className="text-[10px] uppercase text-ink/60 font-semibold">Total Equity</span>
                        <p className="font-mono text-emerald-400 font-bold mt-0.5">{maskValue(`₹${acc.equity.toLocaleString('en-IN')}`, hideSensitive)}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-ink/60 font-semibold">Available Cash</span>
                        <p className="font-mono text-cyan-700 dark:text-cyan-300 font-bold mt-0.5">{maskValue(`₹${acc.available_cash.toLocaleString('en-IN')}`, hideSensitive)}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-ink/60 font-semibold">Margin Utilised</span>
                        <p className="font-mono text-amber-400 font-bold mt-0.5">{maskValue(`₹${acc.utilised_margin.toLocaleString('en-IN')}`, hideSensitive)}</p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </GlassCard>

      {/* NIFTY / BANKNIFTY Options Greeks & Realistic Slippage Chain */}
      <GlassCard className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10/70 pb-4">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
            <h3 className="text-base font-semibold text-ink">
              NSE Index Option Chain, Greeks & Realistic Slippage
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={underlying}
              onChange={(e) => {
                const next = e.target.value as 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY' | 'SENSEX';
                setUnderlying(next);
                const u = UNDERLYINGS.find((x) => x.id === next)!;
                setSpot(u.defaultSpot);
              }}
              className="rounded-lg border border-ink/15 bg-surface px-2.5 py-1.5 text-xs text-ink"
            >
              {UNDERLYINGS.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.id} (Lot {u.lot})
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-xs text-ink/75">
              Spot:
              <input
                type="number"
                value={spot}
                onChange={(e) => setSpot(Number(e.target.value) || 24000)}
                className="w-20 rounded border border-ink/15 bg-surface px-2 py-1 text-xs text-ink"
              />
            </label>
            <label className="flex items-center gap-1 text-xs text-ink/75">
              DTE:
              <input
                type="number"
                value={dte}
                min={0.1}
                step={1}
                onChange={(e) => setDte(Math.max(0.1, Number(e.target.value) || 1))}
                className="w-14 rounded border border-ink/15 bg-surface px-2 py-1 text-xs text-ink"
              />
            </label>
            <label className="flex items-center gap-1 text-xs text-ink/75">
              IV%:
              <input
                type="number"
                value={ivPct}
                min={5}
                step={0.5}
                onChange={(e) => setIvPct(Math.max(5, Number(e.target.value) || 14.5))}
                className="w-16 rounded border border-ink/15 bg-surface px-2 py-1 text-xs text-ink"
              />
            </label>
            <button
              type="button"
              onClick={() => void loadOptionChain()}
              disabled={loadingChain}
              className="inline-flex items-center gap-1 rounded-lg bg-ink/[0.05] px-3 py-1.5 text-xs text-cyan-700 dark:text-cyan-300 hover:bg-ink/10"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loadingChain && 'animate-spin')} /> Refresh
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-ink/10 text-[11px] text-ink/60">
                <th className="py-2 pr-2">CE Action</th>
                <th className="py-2 pr-2">CE Price</th>
                <th className="py-2 pr-2">CE Δ / Θ</th>
                <th className="bg-surface/80 px-3 py-2 text-center font-semibold text-cyan-700 dark:text-cyan-300">Strike</th>
                <th className="py-2 pl-2">Slippage</th>
                <th className="py-2 pl-2">PE Δ / Θ</th>
                <th className="py-2 pl-2">PE Price</th>
                <th className="py-2 pl-2 text-right">PE Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {(chainData?.chain ?? []).map((row) => (
                <tr key={row.strike} className="hover:bg-panel">
                  <td className="py-2 pr-2">
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => void openSebiModal(row.strike, 'CE', 'buy', row.call_price)}
                        className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/30"
                      >
                        B
                      </button>
                      <button
                        type="button"
                        onClick={() => void openSebiModal(row.strike, 'CE', 'sell', row.call_price)}
                        className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/30"
                      >
                        S
                      </button>
                    </div>
                  </td>
                  <td className="py-2 pr-2 font-mono text-ink">₹{row.call_price.toFixed(2)}</td>
                  <td className="py-2 pr-2 font-mono text-[11px] text-ink/60">
                    {row.call_delta.toFixed(2)} / {row.call_theta.toFixed(1)}
                  </td>
                  <td className="bg-surface/80 px-3 py-2 text-center font-mono font-semibold text-cyan-800 dark:text-cyan-200">
                    {row.strike}
                  </td>
                  <td className="py-2 pl-2 font-mono text-[11px] text-amber-700 dark:text-amber-300">{row.slippage_bps.toFixed(1)} bps</td>
                  <td className="py-2 pl-2 font-mono text-[11px] text-ink/60">
                    {row.put_delta.toFixed(2)} / {row.put_theta.toFixed(1)}
                  </td>
                  <td className="py-2 pl-2 font-mono text-ink">₹{row.put_price.toFixed(2)}</td>
                  <td className="py-2 pl-2 text-right">
                    <div className="inline-flex gap-1">
                      <button
                        type="button"
                        onClick={() => void openSebiModal(row.strike, 'PE', 'buy', row.put_price)}
                        className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/30"
                      >
                        B
                      </button>
                      <button
                        type="button"
                        onClick={() => void openSebiModal(row.strike, 'PE', 'sell', row.put_price)}
                        className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/30"
                      >
                        S
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Multi-leg Payoff Visualizer */}
        {chainData?.payoff && chainData.payoff.length > 0 && (
          <div className="mt-6 rounded-xl border border-ink/10 bg-panel p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                <span className="text-xs font-semibold text-ink">Multi-Leg Payoff at Expiry</span>
              </div>
              <div className="flex gap-1.5">
                {(
                  [
                    ['straddle', 'Short Straddle'],
                    ['strangle', 'Short Strangle'],
                    ['iron_condor', 'Iron Condor'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStrategyPreset(id)}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-[11px] font-medium',
                      strategyPreset === id
                        ? 'bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 ring-1 ring-cyan-500/40'
                        : 'bg-surface text-ink/60 hover:text-ink',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const pts = chainData.payoff;
              const W = 680;
              const H = 176;
              const padL = 56;
              const padR = 16;
              const padT = 14;
              const padB = 22;
              const plotW = W - padL - padR;
              const plotH = H - padT - padB;
              const minSpot = pts[0].spot;
              const maxSpot = pts[pts.length - 1].spot;
              const spotSpan = Math.max(1, maxSpot - minSpot);
              const minPnl = Math.min(0, payoffBounds.minPnl);
              const maxPnl = Math.max(0, payoffBounds.maxPnl);
              const hasBoth = maxPnl > 0 && minPnl < 0;
              const zeroY = hasBoth
                ? padT + plotH * 0.45
                : maxPnl > 0
                  ? padT + plotH
                  : padT;
              const xOf = (s: number) => padL + ((s - minSpot) / spotSpan) * plotW;
              const yOf = (p: number) => {
                if (hasBoth) {
                  return p >= 0
                    ? zeroY - (p / maxPnl) * (zeroY - padT)
                    : zeroY + (Math.abs(p) / Math.abs(minPnl)) * (padT + plotH - zeroY);
                }
                const span = Math.max(1, maxPnl - minPnl);
                return padT + ((maxPnl - p) / span) * plotH;
              };
              const coords = pts.map((pt) => ({ x: xOf(pt.spot), y: yOf(pt.pnl), spot: pt.spot, pnl: pt.pnl }));
              const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
              const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${zeroY.toFixed(1)} L${coords[0].x.toFixed(1)},${zeroY.toFixed(1)} Z`;

              const breakevens: number[] = [];
              for (let i = 1; i < pts.length; i++) {
                const a = pts[i - 1];
                const b = pts[i];
                if ((a.pnl < 0 && b.pnl >= 0) || (a.pnl >= 0 && b.pnl < 0)) {
                  const t = Math.abs(a.pnl) / Math.max(1e-6, Math.abs(a.pnl) + Math.abs(b.pnl));
                  breakevens.push(Math.round(a.spot + t * (b.spot - a.spot)));
                }
              }

              const activePt = hoveredPayoffIdx !== null ? coords[hoveredPayoffIdx] : null;
              const spotX = xOf(Math.min(maxSpot, Math.max(minSpot, spot)));
              const fmtInr = (v: number) => `${v >= 0 ? '+' : '-'}₹${Math.abs(Math.round(v)).toLocaleString('en-IN')}`;

              return (
                <>
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-ink/60">
                        Max Profit:{' '}
                        <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                          {fmtInr(payoffBounds.maxPnl)}
                        </strong>
                      </span>
                      <span className="text-ink/60">
                        Max Loss:{' '}
                        <strong className="font-mono text-rose-700 dark:text-rose-300">
                          {fmtInr(payoffBounds.minPnl)}
                        </strong>
                      </span>
                      {breakevens.length > 0 && (
                        <span className="text-ink/60">
                          Breakeven{breakevens.length > 1 ? 's' : ''}:{' '}
                          <strong className="font-mono text-ink">
                            {breakevens.map((b) => b.toLocaleString('en-IN')).join(' / ')}
                          </strong>
                        </span>
                      )}
                    </div>
                    {activePt && (
                      <div className="rounded-md border border-ink/10 bg-surface px-2 py-0.5 font-mono text-[11px]">
                        <span className="text-ink/60">Spot {activePt.spot.toLocaleString('en-IN')}: </span>
                        <span className={activePt.pnl >= 0 ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'font-semibold text-rose-700 dark:text-rose-300'}>
                          {fmtInr(activePt.pnl)}
                        </span>
                      </div>
                    )}
                  </div>

                  <svg
                    viewBox={`0 0 ${W} ${H}`}
                    className="h-44 w-full select-none overflow-visible"
                    onMouseLeave={() => setHoveredPayoffIdx(null)}
                    onMouseMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const relX = ((e.clientX - rect.left) / rect.width) * W;
                      let best = 0;
                      let bestDist = Infinity;
                      for (let i = 0; i < coords.length; i++) {
                        const d = Math.abs(coords[i].x - relX);
                        if (d < bestDist) {
                          bestDist = d;
                          best = i;
                        }
                      }
                      setHoveredPayoffIdx(best);
                    }}
                  >
                    <defs>
                      <clipPath id="payoff-profit-clip">
                        <rect x={padL} y={padT} width={plotW} height={Math.max(0, zeroY - padT)} />
                      </clipPath>
                      <clipPath id="payoff-loss-clip">
                        <rect x={padL} y={zeroY} width={plotW} height={Math.max(0, padT + plotH - zeroY)} />
                      </clipPath>
                    </defs>

                    {/* Y-axis labels */}
                    <text x={padL - 6} y={padT + 4} textAnchor="end" className="fill-ink/50 font-mono text-[9px]">
                      {fmtInr(maxPnl)}
                    </text>
                    <text x={padL - 6} y={zeroY + 3} textAnchor="end" className="fill-ink/60 font-mono text-[9px]">
                      ₹0
                    </text>
                    <text x={padL - 6} y={padT + plotH} textAnchor="end" className="fill-ink/50 font-mono text-[9px]">
                      {fmtInr(minPnl)}
                    </text>

                    {/* Zero breakeven baseline */}
                    <line
                      x1={padL}
                      y1={zeroY}
                      x2={padL + plotW}
                      y2={zeroY}
                      stroke="currentColor"
                      strokeOpacity={0.22}
                      strokeDasharray="4 3"
                    />

                    {/* Current Spot vertical marker */}
                    <line
                      x1={spotX}
                      y1={padT}
                      x2={spotX}
                      y2={padT + plotH}
                      stroke="#0891b2"
                      strokeOpacity={0.55}
                      strokeDasharray="3 3"
                    />

                    {/* Profit & Loss shaded areas */}
                    <path d={areaPath} fill="#10b981" fillOpacity={0.22} clipPath="url(#payoff-profit-clip)" />
                    <path d={areaPath} fill="#f43f5e" fillOpacity={0.2} clipPath="url(#payoff-loss-clip)" />

                    {/* Profit & Loss curve */}
                    <path d={linePath} fill="none" stroke="#10b981" strokeWidth={2} clipPath="url(#payoff-profit-clip)" />
                    <path d={linePath} fill="none" stroke="#f43f5e" strokeWidth={2} clipPath="url(#payoff-loss-clip)" />

                    {/* Breakeven dots */}
                    {breakevens.map((be) => (
                      <circle key={be} cx={xOf(be)} cy={zeroY} r={3.5} className="fill-surface stroke-ink/70" strokeWidth={1.5} />
                    ))}

                    {/* Hover crosshair */}
                    {activePt && (
                      <>
                        <line
                          x1={activePt.x}
                          y1={padT}
                          x2={activePt.x}
                          y2={padT + plotH}
                          stroke="currentColor"
                          strokeOpacity={0.25}
                        />
                        <circle
                          cx={activePt.x}
                          cy={activePt.y}
                          r={4}
                          fill={activePt.pnl >= 0 ? '#10b981' : '#f43f5e'}
                          stroke="#ffffff"
                          strokeWidth={1.5}
                        />
                      </>
                    )}

                    {/* X-axis labels */}
                    <text x={padL} y={H - 4} textAnchor="start" className="fill-ink/55 font-mono text-[9px]">
                      {minSpot.toLocaleString('en-IN')}
                    </text>
                    <text x={spotX} y={H - 4} textAnchor="middle" className="fill-cyan-700 dark:fill-cyan-300 font-mono text-[9px] font-semibold">
                      Spot {spot.toLocaleString('en-IN')}
                    </text>
                    <text x={padL + plotW} y={H - 4} textAnchor="end" className="fill-ink/55 font-mono text-[9px]">
                      {maxSpot.toLocaleString('en-IN')}
                    </text>
                  </svg>
                </>
              );
            })()}
          </div>
        )}
      </GlassCard>

      {/* 1-Click SEBI Safe-Harbor Execution Modal */}
      {sebiModalOpen && (
        <div role="dialog" aria-modal="true" aria-label="SEBI Safe-Harbor Execution Confirmation" className="fixed inset-0 z-50 flex items-center justify-center bg-panel/80 p-4 ">
          <div className="w-full max-w-lg rounded-2xl border border-ink/15 bg-surface p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-ink/10 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
                <div>
                  <h3 className="text-base font-semibold text-ink">1-Click SEBI Safe-Harbor Order Confirmation</h3>
                  <p className="text-[11px] text-ink/60">
                    Manual order confirmation required under SEBI algorithmic trading guidelines
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSebiModalOpen(false)}
                className="rounded-lg p-1 text-ink/60 hover:bg-ink/[0.05] hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {previewLoading || !previewData ? (
              <div className="py-10 text-center text-xs text-ink/60">Calculating Indian statutory taxes & slippage...</div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-ink/10 bg-panel p-3 text-xs">
                  <div>
                    <span className="text-ink/60">Contract</span>
                    <div className="font-mono font-semibold text-ink">{previewData.symbol}</div>
                  </div>
                  <div>
                    <span className="text-ink/60">Broker Route</span>
                    <div className="font-semibold text-cyan-700 dark:text-cyan-300">{previewData.broker}</div>
                  </div>
                  <div>
                    <span className="text-ink/60">Side & Qty</span>
                    <div className="font-semibold uppercase text-ink">
                      {previewData.side} × {previewData.qty}
                    </div>
                  </div>
                  <div>
                    <span className="text-ink/60">Limit Price</span>
                    <div className="font-mono font-semibold text-ink">₹{previewData.limit_price.toFixed(2)}</div>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border border-ink/10 bg-panel/40 p-3 text-xs">
                  <div className="flex justify-between text-ink/75">
                    <span>STT (Securities Transaction Tax)</span>
                    <span className="font-mono">₹{previewData.taxes.stt.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-ink/75">
                    <span>Exchange Turnover + SEBI Fee</span>
                    <span className="font-mono">
                      ₹{(previewData.taxes.exchange_turnover_charge + previewData.taxes.sebi_turnover_charge).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-ink/75">
                    <span>Stamp Duty + 18% GST</span>
                    <span className="font-mono">₹{(previewData.taxes.stamp_duty + previewData.taxes.gst).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700 dark:text-amber-300">
                    <span>Estimated Options Slippage ({previewData.slippage_bps.toFixed(1)} bps)</span>
                    <span className="font-mono">₹{previewData.estimated_slippage_inr.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between border-t border-ink/10 pt-1.5 font-semibold text-ink">
                    <span>Total Friction & Statutory Cost</span>
                    <span className="font-mono text-cyan-700 dark:text-cyan-300">₹{previewData.total_estimated_cost_inr.toFixed(2)}</span>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-ink/75">
                  <input
                    type="checkbox"
                    checked={routeLive}
                    onChange={(e) => setRouteLive(e.target.checked)}
                    className="rounded border-ink/15 bg-surface"
                  />
                  Route to Live BYOK Broker (requires <code className="text-cyan-700 dark:text-cyan-300">SPECTRA_EXECUTION_MODE=live</code>; unchecked = Paper)
                </label>

                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span>{previewData.sebi_disclosure}</span>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-ink/15 bg-ink/[0.03] p-3 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={sebiChecked}
                    onChange={(e) => setSebiChecked(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-surface text-cyan-500"
                  />
                  I confirm this order parameters, statutory taxes, and realistic slippage estimate (1-Click SEBI Safe Harbor).
                </label>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSebiModalOpen(false)}
                    className="rounded-lg border border-ink/15 px-4 py-2 text-xs text-ink/75 hover:bg-ink/[0.05]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!sebiChecked || submittingOrder}
                    onClick={() => void handleConfirmSebiOrder()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-40"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    {submittingOrder ? 'Routing Order...' : 'Confirm & Route 1-Click Order'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
