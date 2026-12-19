'use client';

import { useCallback, useState } from 'react';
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
import { CreditRiskLab } from './CreditRiskLab';
import { CounterpartyRiskLab } from './CounterpartyRiskLab';
import { CreditSpreadRiskLab } from './CreditSpreadRiskLab';
import { StrategyStudio } from './StrategyStudio';
import { EnterpriseSuite } from './EnterpriseSuite';
import { MarketIntelligence } from './MarketIntelligence';
import { OnboardingProvider } from '@/components/onboarding/OnboardingTour';
import { StudioShell, TABS, type StudioTab } from './StudioShell';
import { ProfileCompletionGate } from '@/components/auth/ProfileCompletionGate';

const TAB_IDS = TABS.map((t) => t.id);

export function StudioApp() {
  const [profileComplete, setProfileComplete] = useState(false);
  const markProfileComplete = useCallback(() => setProfileComplete(true), []);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = params.get('tab');
  const tab: StudioTab = TABS.some((t) => t.id === raw) ? (raw as StudioTab) : 'overview';

  const setTab = useCallback((t: StudioTab) => router.replace(`${pathname}?tab=${t}`, { scroll: false }), [router, pathname]);
  const selectRun = useCallback((runId: string) => router.replace(`${pathname}?tab=backtests&run=${encodeURIComponent(runId)}`, { scroll: false }), [router, pathname]);

  return (
    <>
    <ProfileCompletionGate onComplete={markProfileComplete} />
    <PortfolioProvider>
      <OnboardingProvider tab={tab} tabs={TAB_IDS} onTab={setTab} enabled={profileComplete}>
      <StudioShell tab={tab} onTab={setTab}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
            {tab === 'overview' && <OverviewDashboard onTab={setTab} onSelectRun={selectRun} />}
            {tab === 'intelligence' && <MarketIntelligence onNavigateTab={setTab} />}
            {tab === 'alpha' && <AlphaWorkbench />}
            {tab === 'risk' && <RiskLab />}
            {tab === 'risk-center' && <RiskCenter />}
            {tab === 'credit-risk' && <CreditRiskLab onNavigateTab={setTab} />}
            {tab === 'counterparty-risk' && <CounterpartyRiskLab onNavigateTab={setTab} />}
            {tab === 'credit-spread-risk' && <CreditSpreadRiskLab onNavigateTab={setTab} />}
            {tab === 'paper' && <PaperLab onNavigateTab={setTab} />}
            {tab === 'screener' && <ScreenerLab onNavigateTab={setTab} />}
            {tab === 'research' && <CompanyResearch />}
            {tab === 'portfolio' && <PortfolioWorkspace />}
            {tab === 'data' && <DataLab />}
            {tab === 'strategies' && <StrategyStudio />}
            {tab === 'backtests' && <BacktestLab />}
            {tab === 'optimization' && <OptimizationLab />}
            {tab === 'benchmark' && <BenchmarkLab />}
            {tab === 'registry' && <ExperimentRegistry />}
            {tab === 'enterprise' && <EnterpriseSuite />}
            {tab === 'settings' && <MarketSettings />}
          </motion.div>
        </AnimatePresence>
      </StudioShell>
      </OnboardingProvider>
    </PortfolioProvider>
    </>
  );
}
