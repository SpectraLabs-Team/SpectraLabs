'use client';

import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { AlphaWorkbench } from './AlphaWorkbench';
import { BacktestLab } from './BacktestLab';
import { BenchmarkLab } from './BenchmarkLab';
import { ExperimentRegistry } from './ExperimentRegistry';
import { DataLab } from './DataLab';
import { MarketSettings } from './MarketSettings';
import { OptimizationLab } from './OptimizationLab';
import { OverviewDashboard } from './OverviewDashboard';
import { PaperLab } from './PaperLab';
import { ScreenerLab } from './ScreenerLab';
import { CompanyResearch } from './CompanyResearch';
import { PortfolioProvider } from './PortfolioContext';
import { PortfolioWorkspace } from './PortfolioWorkspace';
import { RiskCenter } from './RiskCenter';
import { RiskLab } from './RiskLab';
import { StrategyStudio } from './StrategyStudio';
import { OnboardingProvider } from '@/components/onboarding/OnboardingTour';
import { TierGate } from '@/components/ui/TierGate';
import { StudioShell, TABS, type StudioTab } from './StudioShell';

const TAB_IDS = TABS.map((t) => t.id);

export function StudioApp() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = params.get('tab');
  const tab: StudioTab = TABS.some((t) => t.id === raw) ? (raw as StudioTab) : 'overview';

  const setTab = useCallback((t: StudioTab) => router.replace(`${pathname}?tab=${t}`, { scroll: false }), [router, pathname]);
  const selectRun = useCallback((runId: string) => router.replace(`${pathname}?tab=backtests&run=${encodeURIComponent(runId)}`, { scroll: false }), [router, pathname]);

  return (
    <PortfolioProvider>
      <OnboardingProvider tab={tab} tabs={TAB_IDS} onTab={setTab}>
      <StudioShell tab={tab} onTab={setTab}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
            {tab === 'overview' && <OverviewDashboard onTab={setTab} onSelectRun={selectRun} />}
            {tab === 'alpha' && (
              <TierGate
                requiredTier="pro"
                featureName="Alpha Workbench (M12)"
                description="Evaluate historical factor predictive power via Information Coefficients (IC), quantile spreads, decay half-life, and feature orthogonalization."
                highlights={[
                  'Cross-sectional Information Coefficient (IC / Rank IC)',
                  'Factor Decay Half-Life & Turnover Analysis',
                  'Multi-Factor Orthogonalization Matrix',
                  'Unlimited Backtests & 1-Minute Bars',
                ]}
              >
                <AlphaWorkbench />
              </TierGate>
            )}
            {tab === 'risk' && (
              <TierGate
                requiredTier="plus"
                featureName="Risk & Stress Lab"
                description="Analyze portfolio tail risk using Monte Carlo VaR, Conditional VaR, scenario stress testing, and survival analysis."
                highlights={[
                  '1,000+ Monte Carlo VaR Simulation Paths (up to 1M on Inst)',
                  'Historical Crisis & Custom Shock Stress Testing',
                  'Strategy Survival & Fragility Diagnostics',
                  'HMM Regimes & GARCH Volatility (Pro+)',
                ]}
              >
                <RiskLab />
              </TierGate>
            )}
            {tab === 'risk-center' && (
              <TierGate
                requiredTier="pro"
                featureName="Risk Center & Pre-Trade Controls"
                description="Enforce automated circuit breakers, daily drawdown limits, gross leverage caps, and 1-click emergency kill-switches across live & paper routing."
                highlights={[
                  'Automated Portfolio Kill Switch',
                  'Max Drawdown & Leverage Guardrails',
                  'Per-Order Notional & Order-Rate Caps',
                  'Real-Time Breach Telemetry & Alerts',
                ]}
              >
                <RiskCenter />
              </TierGate>
            )}
            {tab === 'paper' && (
              <TierGate
                requiredTier="plus"
                featureName="Paper Trading & Broker Execution"
                description="Deploy strategies into live-quote paper execution via Alpaca, and unlock Zerodha Kite / DhanHQ BYOK routing with Backtest-to-Paper Gap verification on Pro."
                highlights={[
                  'Live-Quote Alpaca Paper Execution',
                  'Real-Time Order Book & Position Tracking',
                  'Zerodha Kite & DhanHQ 1-Click SEBI Routing (Pro+)',
                  'Backtest-to-Paper Gap Parity Scorecard (Pro+)',
                ]}
              >
                <PaperLab onNavigateTab={setTab} />
              </TierGate>
            )}
            {tab === 'screener' && <ScreenerLab onNavigateTab={setTab} />}
            {tab === 'research' && (
              <TierGate
                requiredTier="plus"
                featureName="Company Research & Filings"
                description="Inspect point-in-time financial statements, tie-out accounting checks, valuation ratios, peer comparisons, and health scorecards."
                highlights={[
                  'Point-in-Time Financial Statements (IS / BS / CF)',
                  'Automated Accounting Tie-Out Checks',
                  'Valuation Multiples & Peer Benchmarking',
                  'Fundamental Health Scorecard',
                ]}
              >
                <CompanyResearch />
              </TierGate>
            )}
            {tab === 'portfolio' && (
              <TierGate
                requiredTier="institutional"
                featureName="Institutional Portfolio Studio"
                description="Construct multi-asset baskets with Mean-Variance Optimization, Hierarchical Risk Parity, Dividend Corporate Actions Calendar, and TDS Cashflow Projections."
                highlights={[
                  'Mean-Variance & Risk Parity Optimization',
                  'Multi-Asset Basket Rebalancing',
                  'Dividend Calendar & TDS Cashflow Projections',
                  'White-Labeled Client Performance Tear-Sheets',
                ]}
              >
                <PortfolioWorkspace />
              </TierGate>
            )}
            {tab === 'data' && <DataLab />}
            {tab === 'strategies' && <StrategyStudio />}
            {tab === 'backtests' && <BacktestLab />}
            {tab === 'optimization' && (
              <TierGate
                requiredTier="pro"
                featureName="Optimization Lab (WFO & Bayesian)"
                description="Run automated Grid, Random, Bayesian, and Walk-Forward parameter optimizations across multi-year historical market lakes."
                highlights={[
                  'Walk-Forward Out-of-Sample Optimization',
                  'Bayesian & Grid Parameter Sweeps',
                  'Overfitting & Parameter Stability Heatmaps',
                  '5 Concurrent Engine Execution Slots',
                ]}
              >
                <OptimizationLab />
              </TierGate>
            )}
            {tab === 'benchmark' && (
              <TierGate
                requiredTier="institutional"
                featureName="Hardware & CUDA GPU Benchmarks"
                description="Benchmark CPU SIMD vs CUDA GPU acceleration throughput for Monte Carlo VaR, factor matrices, and high-frequency parameter sweeps."
                highlights={[
                  'CUDA GPU vs Multi-Core CPU Throughput',
                  '10M+ Bars/Sec Engine Telemetry',
                  '1,000,000-Path Monte Carlo GPU Acceleration',
                  'Dedicated Cluster Diagnostics',
                ]}
              >
                <BenchmarkLab />
              </TierGate>
            )}
            {tab === 'registry' && (
              <TierGate
                requiredTier="institutional"
                featureName="Experiment Registry & Model Governance"
                description="Track, version, compare, and audit quantitative strategy experiments across multi-seat institutional research teams."
                highlights={[
                  'Immutable Experiment & Config Versioning',
                  'Cross-Run Artifact & Checksum Lineage',
                  'Multi-Seat Team Audit Trail',
                  'Production Promotion Workflow',
                ]}
              >
                <ExperimentRegistry />
              </TierGate>
            )}
            {tab === 'settings' && <MarketSettings />}
          </motion.div>
        </AnimatePresence>
      </StudioShell>
      </OnboardingProvider>
    </PortfolioProvider>
  );
}
