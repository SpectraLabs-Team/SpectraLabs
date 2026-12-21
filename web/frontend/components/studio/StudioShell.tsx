'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, Bot, Briefcase, Building2, ChevronDown, ChevronsLeft, ChevronsRight, Compass, Cpu, CreditCard, Database, Eye, EyeOff, FileCode2, FlaskConical, GitCompareArrows, LayoutDashboard, LineChart, Lock, LogOut, Menu, Network, Newspaper, PlugZap, RotateCcw, Scale, ShieldAlert, ShieldCheck, Sliders, Sparkles, TrendingUp, X } from 'lucide-react';
import { RolePill } from '@/components/landing/Header';
import { HelpMenu } from '@/components/onboarding/HelpMenu';
import { useTour } from '@/components/onboarding/OnboardingTour';
import { SignOutConfirmModal } from '@/components/auth/SignOutConfirmModal';
import { MetricLabel } from '@/components/ui/MetricInfo';
import { Logo } from '@/components/ui/primitives';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { displayName, initials, useAuth } from '@/lib/auth';
import { cn, formatCompactCurrency, formatCurrency } from '@/lib/utils';
import { usePortfolio } from './PortfolioContext';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { WorkspaceGuide } from './WorkspaceGuide';
import { NotificationProvider } from '@/components/alerts/NotificationContext';
import { NotificationBell } from '@/components/alerts/NotificationBell';
import { NotificationDrawer } from '@/components/alerts/NotificationDrawer';
import { NotificationToastsContainer } from '@/components/alerts/NotificationToastsContainer';
import { MacroIndicatorsBar } from './macro/MacroIndicatorsBar';
import { GlobalMacroMatrix } from './macro/GlobalMacroMatrix';
import { Footer } from '@/components/landing/Footer';
import { AskSpectraWidget } from './AskSpectraWidget';
import { FreeTierWelcomeModal } from '@/components/ui/FreeTierWelcomeModal';
import { TIER_META, useSubscriptionTier } from '@/lib/useSubscriptionTier';
import { maskValue, usePrivacyMask } from '@/lib/usePrivacyMask';
import { brokerDisplayName, useLiveAccountConnection } from '@/lib/liveAccount';
import { LiveAccountConnectModal } from './LiveAccountConnectModal';
import {
  PERSONA_PRESETS,
  loadWorkspacePrefs,
  saveWorkspacePrefs,
  type PersonaId,
  type StudioTabId,
  type WorkspacePrefs,
} from '@/lib/workspacePersona';

export type StudioTab = 'overview' | 'intelligence' | 'alpha' | 'risk' | 'risk-center' | 'credit-risk' | 'counterparty-risk' | 'credit-spread-risk' | 'paper' | 'screener' | 'research' | 'portfolio' | 'data' | 'strategies' | 'backtests' | 'optimization' | 'benchmark' | 'registry' | 'enterprise' | 'settings';

export type TabGroup = 'Research & Discovery' | 'Strategy & Validation' | 'Portfolio & Risk' | 'Execution & Infrastructure';

export const TABS: { id: StudioTab; label: string; short: string; group: TabGroup; summary: string; icon: typeof Cpu }[] = [
  { id: 'overview', label: 'Workspace Overview', short: 'Overview', group: 'Research & Discovery', summary: 'Portfolio health, recent runs, and quick workspace actions.', icon: LayoutDashboard },
  { id: 'intelligence', label: 'Market Intelligence & News', short: 'Intelligence', group: 'Research & Discovery', summary: 'Real-time financial news, Stocks in News, sentiment, and SEC events.', icon: Newspaper },
  { id: 'research', label: 'Company Research', short: 'Research', group: 'Research & Discovery', summary: 'SEC EDGAR fundamentals, valuation history, and peer comparisons.', icon: Building2 },
  { id: 'screener', label: 'Watchlists & Screener', short: 'Screener', group: 'Research & Discovery', summary: 'Filter stocks by technical and fundamental criteria.', icon: Compass },
  { id: 'strategies', label: 'Strategy Studio', short: 'Strategies', group: 'Strategy & Validation', summary: 'Author and validate Python Safe-AST and DSL strategies.', icon: FileCode2 },
  { id: 'alpha', label: 'Alpha Workbench', short: 'Alpha', group: 'Research & Discovery', summary: 'Evaluate signal IC, decay curves, and quantile spreads.', icon: FlaskConical },
  { id: 'backtests', label: 'Backtests', short: 'Backtests', group: 'Strategy & Validation', summary: 'Zero-lookahead historical simulation and trade attribution.', icon: LineChart },
  { id: 'optimization', label: 'Optimization Lab', short: 'Optimization', group: 'Strategy & Validation', summary: 'Parameter sweeps, walk-forward, DSR/PBO, and Holdout Vault.', icon: Sliders },
  { id: 'registry', label: 'Experiment Registry', short: 'Experiments', group: 'Strategy & Validation', summary: 'Track hypotheses, experiment lineage, and run comparisons.', icon: Database },
  { id: 'portfolio', label: 'Portfolio Studio', short: 'Portfolio', group: 'Portfolio & Risk', summary: 'Manage holdings, concentration (HHI), and volatility.', icon: Briefcase },
  { id: 'risk', label: 'Risk & Stress Lab', short: 'Risk', group: 'Portfolio & Risk', summary: 'Monte Carlo VaR/CVaR, tail risk, and stress scenarios.', icon: ShieldAlert },
  { id: 'risk-center', label: 'Risk Center & Controls', short: 'Risk Center', group: 'Portfolio & Risk', summary: 'Exposure limits, kill switches, and pre-trade risk audits.', icon: ShieldCheck },
  { id: 'credit-risk', label: 'Credit Risk Analytics', short: 'Credit Risk', group: 'Portfolio & Risk', summary: 'PD, LGD, EAD, 12m/Lifetime ECL, rating migrations, and stress tests.', icon: Scale },
  { id: 'counterparty-risk', label: 'Counterparty Credit Risk', short: 'Counterparty', group: 'Portfolio & Risk', summary: 'Current exposure, PFE, EPE, collateral, netting, and wrong-way risk.', icon: Network },
  { id: 'credit-spread-risk', label: 'Credit Spread Risk', short: 'Credit Spread', group: 'Portfolio & Risk', summary: 'Spread duration, CS01, credit spread VaR/CVaR, and shock valuation.', icon: GitCompareArrows },
  { id: 'paper', label: 'Paper Trading & Execution', short: 'Paper Trading', group: 'Execution & Infrastructure', summary: 'Live market charts, simulated orders, and gap analysis.', icon: TrendingUp },
  { id: 'data', label: 'Data & Instruments', short: 'Data', group: 'Execution & Infrastructure', summary: 'Datasets, ingest pipelines, options, futures, and bonds.', icon: Database },
  { id: 'benchmark', label: 'Hardware Benchmarks', short: 'Benchmarks', group: 'Execution & Infrastructure', summary: 'Rust vs. NumPy Monte Carlo throughput and latency benchmarks.', icon: Cpu },
  { id: 'enterprise', label: 'Enterprise Suite (VPC / FIX)', short: 'Enterprise', group: 'Execution & Infrastructure', summary: 'VPC Helm, RBAC, Maker-Checker, SR 11-7, FIX, Custody, and Basel.', icon: Building2 },
  { id: 'settings', label: 'Market Data & Alpaca Settings', short: 'Settings', group: 'Execution & Infrastructure', summary: 'Broker keys, market data feeds, and workspace preferences.', icon: PlugZap },
];

const TAB_GROUPS: TabGroup[] = ['Research & Discovery', 'Strategy & Validation', 'Portfolio & Risk', 'Execution & Infrastructure'];

const COLLAPSE_KEY = 'spectra-sidebar-collapsed';

function Sidebar({ tab, onTab, collapsed, onCollapse, onNavigate, visibleTabs, showAllTabs, onToggleShowAll, onOpenCustomize, personaLabel }: { tab: StudioTab; onTab: (t: StudioTab) => void; collapsed: boolean; onCollapse?: () => void; onNavigate?: () => void; visibleTabs: StudioTab[]; showAllTabs: boolean; onToggleShowAll: () => void; onOpenCustomize: () => void; personaLabel?: string }) {
  const { account, paper, engine } = usePortfolio();
  const { user } = useAuth();
  const { startTour } = useTour();
  const { tier, isTierAllowed, loading: tierLoading, trialEligible } = useSubscriptionTier();
  const { hidden: hidePnl, toggle: toggleHidePnl } = usePrivacyMask();
  const { live, connectLiveAccount, setTradingMode } = useLiveAccountConnection();
  const [liveModalOpen, setLiveModalOpen] = useState(false);
  const tierMeta = TIER_META[tier];
  const levPct = Math.min(1, account.grossLeverage / Math.max(paper.leverageLimit, 1e-9));
  const online = engine.status === 'online';

  return (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-14 items-center border-b border-[#DDE5DF] dark:border-ink/[0.06] px-3', collapsed ? 'justify-center' : 'justify-between')}>
        <Link href="/" aria-label="MathVest home" onClick={onNavigate} className="flex items-center text-left transition hover:opacity-85">
          <Logo compact={collapsed} />
        </Link>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-3 pb-6">
        {/* Profile → Account page */}
        <Link
          href="/account"
          data-tour="account-link"
          onClick={onNavigate}
          className={cn('flex items-center gap-3 rounded-xl border border-[#DDE5DF] dark:border-ink/[0.07] bg-ink/[0.02] p-2.5 transition hover:border-emerald-900/25 hover:bg-emerald-900/[0.03]', collapsed && 'justify-center p-2')}
          title={user ? `${displayName(user)} · ${user.email} · Account settings` : 'Account settings'}
        >
          <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-900 font-mono text-xs font-bold text-white shadow-xs">
            {user ? initials(user) : 'SL'}
          </span>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{user ? displayName(user) : 'Research Workspace'}</p>
              <span className="mt-0.5 inline-flex items-center rounded-full border border-ink/15 bg-ink/[0.05] px-1.5 py-px text-[10px] font-medium text-ink/75">
                {user?.role === 'admin' ? `${personaLabel ?? tierMeta.label} · Admin` : (personaLabel ?? tierMeta.label)}
              </span>
            </div>
          )}
        </Link>

        {/* Compact Portfolio Account & Execution Mode Summary */}
        {!collapsed ? (
          <div>
            <p className="mb-2 px-1 font-mono text-xs font-bold uppercase tracking-[0.12em] text-ink">Trading mode</p>
            <div className="space-y-1.5" role="radiogroup" aria-label="Trading mode">
              <button
                type="button"
                role="radio"
                aria-checked={live.tradingMode === 'paper'}
                onClick={() => setTradingMode('paper')}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition',
                  live.tradingMode === 'paper'
                    ? 'border-profit/40 bg-profit/10'
                    : 'border-[#DDE5DF] dark:border-ink/[0.07] opacity-75 hover:border-ink/20 hover:opacity-100',
                )}
              >
                <span className={cn('h-2 w-2 rounded-full', live.tradingMode === 'paper' ? 'bg-profit shadow-[0_0_8px_rgb(var(--profit))]' : 'bg-ink/35')} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium text-ink">Alpaca Paper Trading</span>
                  <span className="block text-[10.5px] text-ink/50">Broker execution & real market data</span>
                </span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={live.tradingMode === 'live'}
                onClick={() => {
                  if (live.connected && live.agreementAccepted) {
                    setTradingMode('live');
                  } else {
                    setLiveModalOpen(true);
                  }
                }}
                title={
                  live.connected
                    ? `Live Trading connected via ${brokerDisplayName(live.broker)}`
                    : 'Connect your live brokerage account (requires signed non-advisory & loss-liability agreement)'
                }
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition',
                  live.tradingMode === 'live'
                    ? 'border-rose-500/50 bg-rose-500/15'
                    : 'border-[#DDE5DF] dark:border-ink/[0.07] hover:border-rose-500/30 hover:bg-rose-500/[0.05]',
                )}
              >
                <span className={cn('h-2 w-2 rounded-full', live.tradingMode === 'live' ? 'bg-rose-500 shadow-[0_0_8px_#f43f5e]' : 'bg-loss/60')} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-ink">Live Trading</span>
                  <span className="block truncate text-[10.5px] text-ink/50">
                    {live.connected ? `${live.accountLabel || brokerDisplayName(live.broker)} · Agreed` : 'Connect live account'}
                  </span>
                </span>
                {!live.connected && <Lock className="h-3.5 w-3.5 text-ink/40" />}
              </button>
            </div>
            <LiveAccountConnectModal
              open={liveModalOpen}
              onClose={() => setLiveModalOpen(false)}
              onConnect={connectLiveAccount}
            />
          </div>
        ) : (
          <div className="flex justify-center" title="Paper trading (simulated) · Engine online">
            <span className="h-2.5 w-2.5 rounded-full bg-profit shadow-[0_0_8px_rgb(var(--profit))]" />
          </div>
        )}

        {/* Account health */}
        {!collapsed && (
          <div className="rounded-xl border border-[#DDE5DF] dark:border-ink/[0.07] bg-ink/[0.02] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-profit" aria-hidden />
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/55">Paper · Alpaca <span className="ml-1 rounded bg-emerald-50 px-1 py-0.5 text-[9px] font-semibold normal-case tracking-normal text-emerald-900">Simulated</span></span>
              </div>
              <button
                type="button"
                onClick={toggleHidePnl}
                title={hidePnl ? 'Show balances' : 'Hide balances'}
                aria-label={hidePnl ? 'Show balances' : 'Hide balances'}
                className="rounded p-0.5 text-ink/45 transition hover:bg-ink/5 hover:text-ink"
              >
                {hidePnl ? <EyeOff className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <dl className="mt-2.5 space-y-1.5 text-[12px]">
              <div className="flex justify-between gap-2">
                <dt className="text-ink/55">Equity</dt>
                <dd className="num font-medium text-ink">{maskValue(formatCompactCurrency(account.equity), hidePnl)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink/55"><MetricLabel metric="cash_balance" className="text-ink/55">Cash</MetricLabel></dt>
                <dd className={cn('num', !hidePnl && account.cash < 0 ? 'text-loss' : 'text-ink')}>{maskValue(formatCurrency(account.cash), hidePnl)}</dd>
              </div>
              <div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink/55">
                    <MetricLabel metric="gross_leverage">Leverage</MetricLabel>
                  </dt>
                  <dd className={cn('num', account.withinLimit ? 'text-profit' : 'text-loss')}>
                    {account.grossLeverage.toFixed(2)}× <span className="text-ink/40">/ {paper.leverageLimit.toFixed(1)}×</span>
                  </dd>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink/[0.07]">
                  <motion.div className={cn('h-full rounded-full', account.withinLimit ? 'bg-profit' : 'bg-loss')} animate={{ width: `${levPct * 100}%` }} />
                </div>
              </div>
            </dl>
          </div>
        )}

        {/* Grouped Workspace Navigation */}
        <nav aria-label="Studio" className="space-y-4">
          {TAB_GROUPS.map((group) => {
            const groupTabs = TABS.filter(
              (t) => t.group === group && (showAllTabs || visibleTabs.includes(t.id) || t.id === 'settings'),
            );
            if (groupTabs.length === 0) return null;
            return (
              <div key={group} className="space-y-0.5">
                {!collapsed && (
                  <p className="mb-1.5 px-2 font-mono text-xs font-bold uppercase tracking-[0.12em] text-ink">
                    {group}
                  </p>
                )}
                {groupTabs.map((t) => {
                  const active = t.id === tab;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onTab(t.id);
                        onNavigate?.();
                      }}
                      aria-current={active ? 'page' : undefined}
                      data-tour={`nav-${t.id}`}
                      title={collapsed ? `${t.label} — ${t.summary}` : undefined}
                      className={cn(
                        'relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] transition-colors',
                        collapsed && 'justify-center px-0',
                        active ? 'bg-emerald-500/12 font-medium text-ink' : 'text-ink/60 hover:bg-ink/[0.04] hover:text-ink',
                      )}
                    >
                      {active && <motion.span layoutId="studio-nav" className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-emerald-900" />}
                      <t.icon className={cn('h-4 w-4 shrink-0', active && 'text-emerald-900 dark:text-emerald-400')} />
                      {!collapsed && <span className="truncate leading-tight">{t.label}</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
          <Link
            href="/learn"
            onClick={onNavigate}
            data-tour="nav-learn"
            title={collapsed ? 'Learning Center' : undefined}
            className={cn('mt-2 flex w-full items-center gap-3 rounded-lg border border-dashed border-ink/[0.09] px-3 py-2 text-left text-[13px] text-ink/60 transition-colors hover:border-emerald-900/25 hover:bg-emerald-900/[0.04] hover:text-ink', collapsed && 'justify-center px-0')}
          >
            <BookOpen className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="leading-tight">Learning Center</span>}
          </Link>
          <div className={cn('mt-2 flex gap-1.5', collapsed && 'flex-col')}>
            <button
              type="button"
              onClick={onToggleShowAll}
              title={showAllTabs ? 'Show preset tabs only' : `Show all ${TABS.length} tabs`}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-ink/10 bg-ink/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-ink/65 transition hover:border-emerald-900/25 hover:text-ink',
                collapsed && 'px-0'
              )}
            >
              {showAllTabs ? <EyeOff className="h-3.5 w-3.5 shrink-0" /> : <Eye className="h-3.5 w-3.5 shrink-0" />}
              {!collapsed && <span>{showAllTabs ? 'Preset' : `All (${TABS.length})`}</span>}
            </button>
            <button
              type="button"
              onClick={onOpenCustomize}
              title="Customize visible sections"
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-ink/10 bg-ink/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-ink/65 transition hover:border-emerald-900/25 hover:text-ink',
                collapsed && 'px-0'
              )}
            >
              <Sliders className="h-3.5 w-3.5 shrink-0" />
              {!collapsed && <span>Customize</span>}
            </button>
          </div>
          <Link
            href="/settings/billing"
            onClick={onNavigate}
            title={collapsed ? 'Subscription & Billing' : undefined}
            className={cn('mt-1.5 flex w-full items-center gap-3 rounded-lg border border-dashed border-ink/[0.09] px-3 py-2 text-left text-[13px] text-ink/60 transition-colors hover:border-emerald-900/25 hover:bg-emerald-900/[0.04] hover:text-ink', collapsed && 'justify-center px-0')}
          >
            <CreditCard className="h-4 w-4 shrink-0 text-emerald-900 dark:text-emerald-400/80" />
            {!collapsed && (
              <span className="flex flex-1 items-center justify-between gap-1.5 leading-tight">
                <span>Billing & Plans</span>
                {!tierLoading && tier === 'free' && trialEligible && (
                  <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-emerald-400">
                    7d Trial
                  </span>
                )}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              startTour(true);
            }}
            data-tour="nav-tour"
            title={collapsed ? 'Guided Tour' : undefined}
            className={cn('mt-1.5 flex w-full items-center gap-3 rounded-lg border border-dashed border-emerald-500/20 bg-emerald-900/[0.02] px-3 py-2 text-left text-[13px] text-emerald-900 dark:text-emerald-400/80 transition-colors hover:border-emerald-900/40 hover:bg-emerald-900/[0.06] hover:text-emerald-900 dark:text-emerald-400', collapsed && 'justify-center px-0')}
          >
            <Compass className="h-4 w-4 shrink-0 text-emerald-900 dark:text-emerald-400" />
            {!collapsed && <span className="leading-tight">Guided Tour</span>}
          </button>
        </nav>
      </div>

      <div className={cn('flex items-center gap-2 border-t border-[#DDE5DF] dark:border-ink/[0.06] p-3', collapsed ? 'flex-col' : 'justify-between')}>
        <span data-tour="engine-status" className="flex items-center gap-2 text-[11px] text-ink/50" title={online ? 'System online' : 'System offline'}>
          <span className={cn('h-2 w-2 rounded-full', online ? 'bg-profit' : engine.status === 'offline' ? 'bg-loss' : 'bg-ink/30')} />
          {!collapsed && (online ? 'Engine online' : engine.status === 'offline' ? 'Engine offline' : 'Connecting…')}
        </span>
        <div className={cn('flex items-center gap-1.5', collapsed && 'flex-col')}>
          <ThemeToggle className="h-8 w-8" />
        </div>
      </div>
    </div>
  );
}

export function StudioShell({ tab, onTab, children }: { tab: StudioTab; onTab: (t: StudioTab) => void; children: ReactNode }) {
  const { stats, positions, engine } = usePortfolio();
  const { user, logout } = useAuth();
  const { isTierAllowed } = useSubscriptionTier();
  const signOut = () => {
    try {
      if (user?.email) sessionStorage.removeItem(`spectra_free_tier_popup_shown_${user.email}`);
    } catch {}
    return logout('/');
  };
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [macroMatrixOpen, setMacroMatrixOpen] = useState(false);
  const [askSpectraOpen, setAskSpectraOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  useEffect(() => {
    if (!customizeOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCustomizeOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [customizeOpen]);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [prefs, setPrefs] = useState<WorkspacePrefs>(() => loadWorkspacePrefs());
  const { hidden: hidePnl, toggle: toggleHidePnl } = usePrivacyMask();
  const current = TABS.find((t) => t.id === tab)!;

  useEffect(() => {
    const onPrefsChanged = (e: Event) => {
      const detail = (e as CustomEvent<WorkspacePrefs>).detail;
      if (detail) setPrefs(detail);
      else setPrefs(loadWorkspacePrefs());
    };
    window.addEventListener('spectra:workspace-prefs-changed', onPrefsChanged);
    return () => window.removeEventListener('spectra:workspace-prefs-changed', onPrefsChanged);
  }, []);

  const updatePrefs = (next: WorkspacePrefs) => {
    setPrefs(next);
    saveWorkspacePrefs(next);
    if (!next.showAllTabs && !next.visibleTabs.includes(tab as StudioTabId) && tab !== 'settings') {
      const first = next.visibleTabs[0] || 'overview';
      onTab(first as StudioTab);
    }
  };

  const toggleTabVisibility = (id: StudioTabId) => {
    if (id === 'settings') return;
    const exists = prefs.visibleTabs.includes(id);
    const nextTabs = exists
      ? prefs.visibleTabs.filter((t) => t !== id)
      : [...prefs.visibleTabs, id];
    updatePrefs({ ...prefs, visibleTabs: nextTabs.length > 0 ? nextTabs : ['settings'] });
  };

  const applyPersona = (persona: PersonaId) => {
    updatePrefs({
      persona,
      visibleTabs: [...PERSONA_PRESETS[persona].defaultTabs],
      showAllTabs: false,
    });
  };

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1');
    } catch {
      /* default expanded */
    }
  }, []);
  const toggleCollapse = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {
        /* not persisted */
      }
      return !c;
    });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      e.preventDefault();
      toggleCollapse();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [tab]);

  return (
    <NotificationProvider>
      <div className="relative min-h-screen">
        <div className="bg-dot-grid pointer-events-none fixed inset-0 opacity-60" />

      {/* Desktop sidebar */}
      <aside className={cn('fixed inset-y-0 left-0 z-30 hidden border-r border-[#DDE5DF] dark:border-ink/[0.07] bg-white dark:bg-panel transition-[width] duration-300 lg:block', collapsed ? 'w-[68px]' : 'w-[264px]')}>
        <Sidebar
          tab={tab}
          onTab={onTab}
          collapsed={collapsed}
          onCollapse={toggleCollapse}
          visibleTabs={prefs.visibleTabs as StudioTab[]}
          showAllTabs={prefs.showAllTabs}
          onToggleShowAll={() => updatePrefs({ ...prefs, showAllTabs: !prefs.showAllTabs })}
          onOpenCustomize={() => setCustomizeOpen(true)}
          personaLabel={PERSONA_PRESETS[prefs.persona].label}
        />
        <button
          type="button"
          onClick={toggleCollapse}
          title={collapsed ? 'Expand sidebar ([)' : 'Collapse sidebar ([)'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="absolute -right-3.5 top-1/2 z-40 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-ink/25 bg-white dark:bg-panel text-ink/75 shadow-lg transition hover:border-emerald-900 hover:bg-emerald-900 hover:text-white"
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
        </button>
      </aside>

      {/* Mobile sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileOpen(false)} />
            <motion.aside className="fixed inset-y-0 left-0 z-50 w-[280px] border-r border-ink/10 bg-white dark:bg-panel lg:hidden" initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', stiffness: 380, damping: 40 }}>
              <button type="button" onClick={() => setMobileOpen(false)} className="absolute right-3 top-3.5 rounded-md p-1 text-ink/50" aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
              <Sidebar
                tab={tab}
                onTab={onTab}
                collapsed={false}
                onNavigate={() => setMobileOpen(false)}
                visibleTabs={prefs.visibleTabs as StudioTab[]}
                showAllTabs={prefs.showAllTabs}
                onToggleShowAll={() => updatePrefs({ ...prefs, showAllTabs: !prefs.showAllTabs })}
                onOpenCustomize={() => {
                  setMobileOpen(false);
                  setCustomizeOpen(true);
                }}
                personaLabel={PERSONA_PRESETS[prefs.persona].label}
              />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className={cn('relative min-w-0 overflow-x-hidden transition-[padding] duration-300', collapsed ? 'lg:pl-[68px]' : 'lg:pl-[264px]')}>
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2.5 border-b border-[#DDE5DF] dark:border-ink/[0.06] bg-canvas px-4 sm:px-6">
          <button type="button" data-tour="mobile-menu" onClick={() => setMobileOpen(true)} className="-ml-1 shrink-0 rounded-md p-1.5 text-ink/60 lg:hidden" aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <WorkspaceSwitcher className="shrink-0" />
          <span aria-hidden className="hidden h-5 w-px shrink-0 bg-ink/10 sm:block" />
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <current.icon className="hidden h-4 w-4 shrink-0 text-emerald-900 dark:text-emerald-400 sm:block" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="hidden font-mono text-[10px] uppercase tracking-wider text-ink/45 xl:inline">
                  {current.group} /
                </span>
                <h1 className="hidden whitespace-nowrap text-sm font-semibold text-ink sm:block xl:hidden">{current.short}</h1>
                <h1 className="hidden truncate text-sm font-semibold text-ink xl:block">{current.label}</h1>
              </div>
              <p className="hidden truncate text-[11px] text-ink/45 2xl:block">{current.summary}</p>
            </div>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <span className="hidden shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-ink/10 bg-ink/[0.03] px-3 py-1 text-xs text-ink/60 2xl:inline-flex">
              <Briefcase className="h-3.5 w-3.5 text-ink/40" />
              <span className="num text-ink/90">{formatCompactCurrency(stats.netValue)}</span>· {positions.length} positions
            </span>
            <NotificationBell />
            <button
              type="button"
              onClick={() => setAskSpectraOpen((o) => !o)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition',
                askSpectraOpen
                  ? 'border-emerald-500/50 bg-emerald-900/15 text-emerald-900 dark:text-emerald-400'
                  : 'border-ink/15 bg-ink/[0.03] text-ink/75 hover:border-emerald-900/40 hover:text-emerald-900 dark:text-emerald-400'
              )}
              title="Ask MathVest AI Copilot"
              aria-label="Toggle Ask MathVest AI Copilot"
              aria-expanded={askSpectraOpen}
            >
              <Bot className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ask MathVest</span>
            </button>
            <ThemeToggle className="hidden md:flex" />
            <HelpMenu tab={tab} />
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="inline-flex shrink-0 items-center gap-2 rounded-full border border-ink/15 bg-ink/[0.03] py-1 pl-3 pr-2 text-xs transition hover:border-ink/25"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
              >
                <span className="font-semibold text-ink">{user?.name || user?.email || 'Account'}</span>
                {user?.role === 'admin' && (
                  <span className="rounded-full bg-emerald-900/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-900 dark:text-emerald-400">
                    Admin
                  </span>
                )}
                <ChevronDown className={cn('h-3.5 w-3.5 text-ink/55 transition-transform', accountMenuOpen && 'rotate-180')} />
              </button>
              {accountMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAccountMenuOpen(false)} />
                  <div
                    role="menu"
                    className="absolute right-0 z-50 mt-2 w-52 rounded-xl border border-ink/15 bg-white dark:bg-panel p-1.5 shadow-xl"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setCustomizeOpen(true);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-ink/80 transition hover:bg-ink/[0.06] hover:text-ink"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Sparkles className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" /> {PERSONA_PRESETS[prefs.persona].label}
                      </span>
                      <span className="font-mono text-[10px] text-ink/45">Edit</span>
                    </button>
                    <div className="my-1 border-t border-ink/10" />
                    <Link
                      href="/settings"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-ink/80 transition hover:bg-ink/[0.06] hover:text-ink"
                    >
                      <Sliders className="h-3.5 w-3.5 text-ink/55" /> Settings
                    </Link>
                    <Link
                      href="/settings/billing"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-ink/80 transition hover:bg-ink/[0.06] hover:text-ink"
                    >
                      <CreditCard className="h-3.5 w-3.5 text-ink/55" /> Billing
                    </Link>
                    {user?.role === 'admin' && (
                      <Link
                        href="/admin"
                        data-tour="admin-link"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-ink/80 transition hover:bg-ink/[0.06] hover:text-ink"
                      >
                        <LayoutDashboard className="h-3.5 w-3.5 text-ink/55" /> Admin
                      </Link>
                    )}
                    <div className="my-1 border-t border-ink/10" />
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setShowSignOutConfirm(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-loss transition hover:bg-loss/10"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Sign Out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {isTierAllowed('pro') && (
          <MacroIndicatorsBar
            onOpenMatrix={() => setMacroMatrixOpen(true)}
            onSelectTicker={(symbol) => {
              if (typeof window !== 'undefined') {
                const url = new URL(window.location.href);
                url.searchParams.set('tab', 'paper');
                url.searchParams.set('symbol', symbol);
                window.history.replaceState({}, '', url.toString());
                window.dispatchEvent(new CustomEvent('spectra-paper-select-symbol', { detail: symbol }));
              }
              onTab('paper');
            }}
          />
        )}

        <AnimatePresence>
          {customizeOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
              <div role="dialog" aria-modal="true" tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape') setCustomizeOpen(false); }} className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-ink">Customize Workspace</h2>
                    <p className="mt-0.5 text-xs text-ink/60">Pick a profile preset or toggle individual sections on/off anytime.</p>
                  </div>
                  <button type="button" onClick={() => setCustomizeOpen(false)} className="rounded-lg p-1 text-ink/50 hover:bg-ink/5 hover:text-ink">
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4">
                  <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-ink/50">Profile Tag</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(Object.keys(PERSONA_PRESETS) as PersonaId[]).map((pid) => {
                      const p = PERSONA_PRESETS[pid];
                      const active = prefs.persona === pid;
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => applyPersona(pid)}
                          className={cn(
                            'rounded-xl border p-2.5 text-left transition',
                            active ? 'border-emerald-500 bg-emerald-900/10' : 'border-ink/10 bg-ink/[0.02] hover:border-ink/25'
                          )}
                        >
                          <div className="text-xs font-bold text-ink">{p.label}</div>
                          <div className="mt-0.5 text-[10px] text-ink/55">{p.defaultTabs.filter((id) => TABS.some((t) => t.id === id)).length} tabs</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-5">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-ink/50">Visible Sections</p>
                    <button
                      type="button"
                      onClick={() => applyPersona(prefs.persona)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-900 dark:text-emerald-400 hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset to {PERSONA_PRESETS[prefs.persona].label}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {TABS.map((t) => {
                      const checked = prefs.visibleTabs.includes(t.id as StudioTabId) || t.id === 'settings';
                      const locked = t.id === 'settings';
                      return (
                        <label
                          key={t.id}
                          className={cn(
                            'flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition',
                            checked ? 'border-emerald-500/30 bg-emerald-900/[0.06] text-ink' : 'border-ink/10 text-ink/60 hover:bg-ink/[0.03]',
                            locked && 'cursor-not-allowed opacity-75'
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={locked}
                              onChange={() => toggleTabVisibility(t.id as StudioTabId)}
                              className="rounded border-ink/30 accent-emerald-900 text-emerald-900 dark:text-emerald-400 focus:ring-emerald-900"
                            />
                            <t.icon className="h-3.5 w-3.5 text-ink/60" />
                            <span className="font-medium">{t.label}</span>
                          </span>
                          {locked && <span className="text-[10px] text-ink/45">Required</span>}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setCustomizeOpen(false)}
                    className="rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:brightness-110"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}
        </AnimatePresence>

        <SignOutConfirmModal
          isOpen={showSignOutConfirm}
          onClose={() => setShowSignOutConfirm(false)}
          onConfirm={signOut}
        />

        {engine.status === 'offline' && (
          <div className="px-4 pt-4 sm:px-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-caution/25 bg-caution/[0.06] px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200/90">
              <span className="font-medium">Engine offline.</span>
              <span className="text-amber-700 dark:text-amber-200/70">Running in preview mode. High-throughput simulations will resume when the engine connects.</span>
            </div>
          </div>
        )}

        <a
          href="#studio-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-emerald-900 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-canvas"
        >
          Skip to main content
        </a>
        <main id="studio-main" data-tour="studio-main" className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8">
          <WorkspaceGuide tab={tab} />
          {children}
        </main>
        <Footer />
      </div>
      </div>
      <NotificationDrawer />
      <NotificationToastsContainer />
      <FreeTierWelcomeModal />
      <AskSpectraWidget
        open={askSpectraOpen}
        onClose={() => setAskSpectraOpen(false)}
        onNavigateTab={onTab}
      />
      {isTierAllowed('pro') && <GlobalMacroMatrix isOpen={macroMatrixOpen} onClose={() => setMacroMatrixOpen(false)} />}
    </NotificationProvider>
  );
}
