'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { QuickTipBanner } from './risk/InstitutionalRiskShared';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  Info,
  KeyRound,
  Landmark,
  Network,
  Play,
  Plus,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import {
  checkMandateCompliance,
  createEnterpriseApproval,
  decideEnterpriseApproval,
  executeEnterpriseApproval,
  exportSiemCef,
  fetchEnterpriseApprovals,
  fetchEnterpriseRbac,
  fetchEnterpriseStatus,
  generateBaselPack,
  reconcileCustody,
  runEodBatch,
  splitSleeveAllocations,
  stageFixOrders,
  validateModelCard,
  type AllocationSplitResult,
  type ApprovalRequestRecord,
  type ApprovalStatus,
  type BaselPackResult,
  type CustodyReconcileResult,
  type EnterpriseRole,
  type EnterpriseStatusResponse,
  type EodBatchResult,
  type FixStageResult,
  type MandateComplianceResult,
  type ModelCardValidationResult,
  type RbacRolesResponse,
  type SiemExportResult,
} from '@/lib/enterprise';
import { cn, formatCurrency } from '@/lib/utils';

type EnterpriseArea =
  | 'security'
  | 'risk'
  | 'governance'
  | 'execution'
  | 'treasury'
  | 'regulatory';

interface LedgerRowInput {
  account: string;
  symbol_or_ccy: string;
  quantity_or_cash: number;
}

interface EodPosInput {
  symbol: string;
  quantity: number;
  price: number;
}

const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; badge: string }
> = {
  draft: { label: 'Draft', badge: 'border-ink/20 bg-ink/5 text-ink/70' },
  pending_approval: { label: 'Pending Approval', badge: 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300' },
  approved: { label: 'Approved', badge: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' },
  rejected: { label: 'Rejected', badge: 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-300' },
  executed: { label: 'Executed', badge: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  failed: { label: 'Failed', badge: 'border-rose-500/40 bg-rose-500/15 text-rose-800 dark:text-rose-300' },
};

function StatusPill({ status, label }: { status: 'configured' | 'not_configured' | 'export_only' | 'staging_only' | 'manual_import'; label: string }) {
  const style =
    status === 'configured'
      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
      : status === 'staging_only' || status === 'export_only' || status === 'manual_import'
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
        : 'border-ink/20 bg-ink/[0.04] text-ink/60';
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10.5px]', style)}>
      {label}
    </span>
  );
}

export function EnterpriseSuite() {
  const { user } = useAuth();
  const [area, setArea] = useState<EnterpriseArea>('security');
  const [executiveView, setExecutiveView] = useState(true);
  const [moduleSearch, setModuleSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && executiveView && document.activeElement !== searchRef.current) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key !== 'Escape') return;
      if (!executiveView) {
        setExecutiveView(true);
      } else if (moduleSearch) {
        setModuleSearch('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [executiveView, moduleSearch]);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Backend metadata & stateful queue
  const [entStatus, setEntStatus] = useState<EnterpriseStatusResponse | null>(null);
  const [rbac, setRbac] = useState<RbacRolesResponse | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRequestRecord[]>([]);

  // Area 1: Security & Maker-Checker
  const [reqTitle, setReqTitle] = useState('Promote Momentum V4 Strategy to Execution');
  const [reqCategory, setReqCategory] = useState('strategy_promotion');
  const [reqResourceId, setReqResourceId] = useState('STRAT-MOMENTUM-01');
  const [reqSummary, setReqSummary] = useState('9/9 Survival Lab checks and blind Holdout Vault review.');
  const [makerEmail, setMakerEmail] = useState(user?.email || '');
  const [makerRole, setMakerRole] = useState<EnterpriseRole>('quant_researcher');
  const [checkerEmail, setCheckerEmail] = useState('');
  const [checkerRole, setCheckerRole] = useState<EnterpriseRole>('portfolio_manager');
  const [decisionNote, setDecisionNote] = useState('');
  const [siemResult, setSiemResult] = useState<SiemExportResult | null>(null);

  // Area 2: Portfolio & EOD Risk
  const [eodBook, setEodBook] = useState('Flagship Multi-Strategy Book');
  const [eodDate, setEodDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eodMethodology, setEodMethodology] = useState('Historical Simulation & Monte Carlo (99% 1D)');
  const [eodPositions, setEodPositions] = useState<EodPosInput[]>([]);
  const [eodUsingDemo, setEodUsingDemo] = useState(false);
  const [varLimitUsd, setVarLimitUsd] = useState(12_000);
  const [eodResult, setEodResult] = useState<EodBatchResult | null>(null);

  // Area 3: Model Governance
  const [modelName, setModelName] = useState('GARCH(1,1) + EVT Tail VaR');
  const [modelVersion, setModelVersion] = useState('2.1.0');
  const [modelOwner, setModelOwner] = useState('');
  const [modelValidator, setModelValidator] = useState('');
  const [modelAssumptions, setModelAssumptions] = useState(
    'Stationary log-returns within 252-day estimation window\nGeneralized Pareto Distribution tail above 95th percentile',
  );
  const [modelBounds, setModelBounds] = useState('alpha + beta < 1.0\nxi in (-0.5, 0.5)');
  const [modelOosSharpe, setModelOosSharpe] = useState(1.84);
  const [modelOosPassed, setModelOosPassed] = useState(true);
  const [modelCardRes, setModelCardRes] = useState<ModelCardValidationResult | null>(null);

  // Area 4: Trading & Execution Infrastructure
  const [fixVersion, setFixVersion] = useState<'4.2' | '4.4' | '5.0'>('4.4');
  const [senderCompId, setSenderCompId] = useState('MATHVEST_BUYSIDE');
  const [targetCompId, setTargetCompId] = useState('VENUE_OMS_SIM');
  const [fixSymbol, setFixSymbol] = useState('AAPL');
  const [fixQty, setFixQty] = useState(500);
  const [fixLimitPrice, setFixLimitPrice] = useState(195.5);
  const [fixResult, setFixResult] = useState<FixStageResult | null>(null);
  const [mandateSymbol, setMandateSymbol] = useState('AAPL');
  const [orderNotional, setOrderNotional] = useState(2_500_000);
  const [mandateResult, setMandateResult] = useState<MandateComplianceResult | null>(null);
  const [splitShares, setSplitShares] = useState(1000);
  const [splitResult, setSplitResult] = useState<AllocationSplitResult | null>(null);

  // Area 5: Treasury & Reconciliation
  const [custodyBook, setCustodyBook] = useState('CUST-STATE-ST');
  const [custodyFeed, setCustodyFeed] = useState('ISO_20022_camt053');
  const [internalLedger, setInternalLedger] = useState<LedgerRowInput[]>([]);
  const [custodyStatement, setCustodyStatement] = useState<LedgerRowInput[]>([]);
  const [custodyUsingDemo, setCustodyUsingDemo] = useState(false);
  const [custodyRes, setCustodyRes] = useState<CustodyReconcileResult | null>(null);
  const [breakNotes, setBreakNotes] = useState<Record<string, string>>({});

  // Area 6: Regulatory Reporting (Basel)
  const [baselBook, setBaselBook] = useState('Treasury & Fixed Income Book');
  const [baselPeriod, setBaselPeriod] = useState('Trailing 252 Trading Days');
  const [baselConfidence, setBaselConfidence] = useState(0.99);
  const [baselLossesCsv, setBaselLossesCsv] = useState('');
  const [baselVarsCsv, setBaselVarsCsv] = useState('');
  const [baselUsingDemo, setBaselUsingDemo] = useState(false);
  const [baselRes, setBaselRes] = useState<BaselPackResult | null>(null);

  const loadInitial = useCallback(async () => {
    try {
      const [statusRes, rbacRes, approvalsRes] = await Promise.all([
        fetchEnterpriseStatus(),
        fetchEnterpriseRbac(),
        fetchEnterpriseApprovals(),
      ]);
      setEntStatus(statusRes);
      setRbac(rbacRes);
      setApprovals(approvalsRes.requests);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load Enterprise metadata.');
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadInitial();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadInitial]);

  useEffect(() => {
    if (user?.email && !makerEmail) {
      const email = user.email;
      const id = window.setTimeout(() => setMakerEmail(email), 0);
      return () => window.clearTimeout(id);
    }
  }, [user?.email, makerEmail]);

  const handleCreateApproval = async (submitImmediately: boolean) => {
    setError(null);
    setStatusNotice(null);
    if (!makerEmail.trim() || !makerEmail.includes('@')) {
      setError('Enter a valid authenticated requester email before creating an approval request.');
      return;
    }
    try {
      const res = await createEnterpriseApproval({
        category: reqCategory,
        title: reqTitle,
        resource_id: reqResourceId,
        summary: reqSummary,
        maker_email: makerEmail.trim(),
        maker_role: makerRole,
        submit_immediately: submitImmediately,
      });
      setApprovals((prev) => [res.request, ...prev]);
      setStatusNotice(`Created ${res.request.id} (${APPROVAL_STATUS_META[res.request.status].label}).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create approval request.');
    }
  };

  const handleDecideApproval = async (id: string, decision: 'approve' | 'reject') => {
    setError(null);
    setStatusNotice(null);
    if (!checkerEmail.trim() || !checkerEmail.includes('@')) {
      setError('Enter an independent reviewer (Checker) email to record a decision.');
      return;
    }
    try {
      const res = await decideEnterpriseApproval(id, {
        checker_email: checkerEmail.trim(),
        checker_role: checkerRole,
        decision,
        note: decisionNote,
      });
      setApprovals((prev) => prev.map((r) => (r.id === id ? res.request : r)));
      setStatusNotice(`Request ${id} marked ${APPROVAL_STATUS_META[res.request.status].label}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Approval decision failed.');
    }
  };

  const handleExecuteApproval = async (id: string) => {
    setError(null);
    setStatusNotice(null);
    try {
      const res = await executeEnterpriseApproval(id);
      setApprovals((prev) => prev.map((r) => (r.id === id ? res.request : r)));
      setStatusNotice(`Executed approved request ${id}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Execution failed.');
    }
  };

  const handleSiemExport = async () => {
    setError(null);
    const events = approvals.slice(0, 5).map((a) => ({
      event_id: a.id,
      actor: a.checker_email || a.maker_email,
      action: `APPROVAL_${a.status.toUpperCase()}`,
      resource: a.resource_id,
      severity: a.status === 'rejected' ? '7' : '5',
      timestamp: a.decided_at || a.created_at,
    }));
    if (events.length === 0) {
      setError('Create at least one governance request before exporting audit events.');
      return;
    }
    try {
      setSiemResult(
        await exportSiemCef({
          destination: 'External SIEM (Manual CEF Export)',
          events,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'SIEM export failed.');
    }
  };

  const loadDemoEodBook = () => {
    setEodPositions([
      { symbol: 'AAPL', quantity: 2500, price: 195.0 },
      { symbol: 'MSFT', quantity: 1200, price: 420.0 },
      { symbol: 'NVDA', quantity: 1800, price: 135.0 },
    ]);
    setEodUsingDemo(true);
    setEodResult(null);
  };

  const handleEodBatch = async () => {
    setError(null);
    if (eodPositions.length === 0) {
      setError('Add at least one position (or load the illustrative demo book) before running EOD risk.');
      return;
    }
    try {
      setEodResult(
        await runEodBatch({
          book_name: eodBook,
          positions: eodPositions,
          var_limit_usd: varLimitUsd,
          simulations: 20_000,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'EOD batch risk run failed.');
    }
  };

  const handleModelCard = async () => {
    setError(null);
    try {
      setModelCardRes(
        await validateModelCard({
          model_name: modelName,
          version: modelVersion,
          owner_quant: modelOwner || 'unassigned-owner',
          validator_officer: modelValidator || 'unassigned-validator',
          assumptions: modelAssumptions.split('\n').map((s) => s.trim()).filter(Boolean),
          parameter_bounds: modelBounds.split('\n').map((s) => s.trim()).filter(Boolean),
          oos_sharpe: modelOosSharpe,
          oos_passed: modelOosPassed,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Model card validation failed.');
    }
  };

  const handleStageFix = async () => {
    setError(null);
    try {
      setFixResult(
        await stageFixOrders({
          fix_version: fixVersion,
          sender_comp_id: senderCompId,
          target_comp_id: targetCompId,
          orders: [
            {
              cl_ord_id: `CL-${Date.now().toString().slice(-5)}`,
              symbol: fixSymbol,
              side: 'buy',
              quantity: fixQty,
              order_type: 'limit',
              limit_price: fixLimitPrice,
              account: 'FUND-ALPHA',
            },
          ],
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Order staging failed.');
    }
  };

  const handleMandateCheck = async () => {
    setError(null);
    try {
      setMandateResult(
        await checkMandateCompliance({
          symbol: mandateSymbol,
          sector: 'Technology',
          order_notional_usd: orderNotional,
          portfolio_nav_usd: 50_000_000,
          current_symbol_notional_usd: 2_000_000,
          current_sector_notional_usd: 11_000_000,
          current_gross_exposure_usd: 55_000_000,
          symbol_adv_usd: 500_000_000,
          max_single_name_pct: 10,
          max_sector_pct: 30,
          max_gross_leverage: 1.5,
          max_adv_participation_pct: 5,
          restricted_symbols: ['RESTRICTED_CORP', 'SANCTIONED_CO'],
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Mandate compliance check failed.');
    }
  };

  const handleSplitSleeves = async () => {
    setError(null);
    try {
      setSplitResult(
        await splitSleeveAllocations({
          symbol: fixSymbol,
          total_shares: splitShares,
          sleeves: [
            { account_id: 'SL-ONSHORE', account_name: 'Onshore Flagship LP', nav_usd: 60_000_000 },
            { account_id: 'SL-OFFSHORE', account_name: 'Cayman Master Fund', nav_usd: 25_000_000 },
            { account_id: 'SL-UCITS', account_name: 'UCITS Liquid Sleeve', nav_usd: 15_000_000 },
          ],
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sleeve allocation failed.');
    }
  };

  const loadDemoCustodyStatement = () => {
    setInternalLedger([
      { account: custodyBook, symbol_or_ccy: 'USD', quantity_or_cash: 12_500_000 },
      { account: custodyBook, symbol_or_ccy: 'AAPL', quantity_or_cash: 25_000 },
    ]);
    setCustodyStatement([
      { account: custodyBook, symbol_or_ccy: 'USD', quantity_or_cash: 12_485_000 },
      { account: custodyBook, symbol_or_ccy: 'AAPL', quantity_or_cash: 25_000 },
    ]);
    setCustodyUsingDemo(true);
    setCustodyRes(null);
  };

  const handleCustodyReconcile = async () => {
    setError(null);
    if (internalLedger.length === 0 || custodyStatement.length === 0) {
      setError('Provide both internal ledger entries and custodian statement entries (or load the illustrative demo statement).');
      return;
    }
    try {
      setCustodyRes(
        await reconcileCustody({
          feed_format: custodyFeed,
          internal_ledger: internalLedger,
          custody_statement: custodyStatement,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Custody reconciliation failed.');
    }
  };

  const submitBreakResolution = async (rowKey: string, variance: number) => {
    const note = breakNotes[rowKey]?.trim();
    if (!note) {
      setError(`Record an investigation explanation for ${rowKey} before submitting for approval.`);
      return;
    }
    setError(null);
    try {
      const res = await createEnterpriseApproval({
        category: 'reconciliation_resolution',
        title: `Custody Break Resolution: ${rowKey}`,
        resource_id: rowKey,
        summary: `Variance ${variance.toLocaleString()} (${custodyFeed}). Explanation: ${note}`,
        maker_email: makerEmail || user?.email || 'ops@mathvest.local',
        maker_role: 'compliance_auditor',
        submit_immediately: true,
      });
      setApprovals((prev) => [res.request, ...prev]);
      setStatusNotice(`Break resolution ${res.request.id} submitted to Maker-Checker approval queue.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not submit break resolution.');
    }
  };

  const loadDemoBaselSeries = () => {
    const losses = Array.from({ length: 252 }, (_, i) => (i % 65 === 0 ? 185_000 : 45_000 + (i % 15) * 3_000));
    const vars = Array.from({ length: 252 }, () => 150_000);
    setBaselLossesCsv(losses.join(', '));
    setBaselVarsCsv(vars.join(', '));
    setBaselUsingDemo(true);
    setBaselRes(null);
  };

  const handleBaselPack = async () => {
    setError(null);
    const losses = baselLossesCsv
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    const vars = baselVarsCsv
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (losses.length < 30 || losses.length !== vars.length) {
      setError(
        `Provide matching realized loss and predicted VaR series (at least 30 observations; got ${losses.length} losses and ${vars.length} VaR forecasts).`,
      );
      return;
    }
    try {
      setBaselRes(
        await generateBaselPack({
          book_name: baselBook,
          realized_losses: losses,
          predicted_vars: vars,
          confidence: baselConfidence,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Basel backtest report generation failed.');
    }
  };

  const areas: { id: EnterpriseArea; label: string; desc: string; tag: string }[] = [
    { id: 'security', label: 'Security & Access', desc: 'Identity, RBAC, dual-control approvals & audit', tag: 'Compliance · Role Matrix' },
    { id: 'risk', label: 'Portfolio & Risk', desc: 'EOD VaR/CVaR batch & risk limits', tag: 'Risk Desk · Daily VaR' },
    { id: 'governance', label: 'Model Governance', desc: 'Model cards, validation & sign-off', tag: 'Quant · Model Sign-Off' },
    { id: 'execution', label: 'Trading & Execution', desc: 'Order connectivity, mandates & sleeves', tag: 'Desk · Order Routing' },
    { id: 'treasury', label: 'Treasury & Reconciliation', desc: 'Statement import, breaks & resolutions', tag: 'Ops · Break Resolution' },
    { id: 'regulatory', label: 'Regulatory Reporting', desc: 'Basel VaR backtesting & exception tests', tag: 'Regulators · Basel Backtest' },
  ];

  return (
    <div className="space-y-6 pb-12">
      <QuickTipBanner tip="Switch operational tabs below to inspect Governance, End-of-Day Risk, Order Connectivity, Reconciliation, or Regulatory Backtesting." />
      <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/10 border-l-4 border-l-sky-500 bg-surface px-4 py-2.5 text-xs text-ink/80 shadow-sm">
        <span>
          <strong className="font-semibold text-ink">Bottom Line:</strong>{' '}
          Centralized institutional controls for Risk, Compliance &amp; Operations—unconfigured external feeds are flagged honestly per module.{' '}
          <span className="text-ink/55">(Green = Active · Amber = Needs Feed Setup)</span>{' '}
          <Link href="/learn/metrics" className="font-medium text-sky-700 hover:underline dark:text-sky-300">
            Learn more →
          </Link>
        </span>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-ink/15 bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink/70">
            6 Operational Modules
          </span>
          <button
          type="button"
          onClick={() => setExecutiveView((v) => !v)}
          className={cn(
            'rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
            executiveView
              ? 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300'
              : 'border-ink/15 text-ink/60 hover:border-ink/30 hover:text-ink',
          )}
        >
          {executiveView ? (
            'Open Active Module'
          ) : (
            <span className="inline-flex items-center gap-1.5">
              ← Back to Hub
              <kbd className="rounded border border-ink/20 bg-canvas px-1 py-0.5 font-mono text-[9px] text-ink/60">
                Esc
              </kbd>
            </span>
          )}
        </button>
        </div>
      </div>
      {/* Header & Honest Readiness Strip */}
      <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-sky-600 dark:text-sky-400">
              <Building2 className="h-3.5 w-3.5" />
              Institutional Controls &amp; Operations
            </div>
            <h1 className="mt-1 text-xl font-semibold text-ink">Enterprise Suite</h1>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-ink/65">
              Governance, end-of-day risk, order connectivity, statement reconciliation, and regulatory backtesting organized by operational function. Unconfigured external feeds are marked honestly below.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {entStatus && (
              <>
                <StatusPill
                  status={entStatus.integrations.sso.status}
                  label={entStatus.integrations.sso.status === 'configured' ? 'SSO Configured' : 'SSO: Not Configured'}
                />
                <StatusPill
                  status={entStatus.integrations.fix_gateway.status}
                  label={entStatus.integrations.fix_gateway.status === 'configured' ? 'Order Feed Live' : 'Order Feed: Staging Only'}
                />
              </>
            )}
          </div>
        </div>

        {/* 6 Functional Area Tabs */}
        <div className="mt-4 grid gap-1.5 border-t border-ink/[0.07] pt-3 sm:grid-cols-2 lg:grid-cols-6" role="tablist" aria-label="Enterprise functional areas">
          {areas.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={area === t.id}
              onClick={() => setArea(t.id)}
              className={cn(
                'rounded-xl border px-3 py-2 text-left transition',
                area === t.id
                  ? 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-ink/[0.06] bg-canvas/30 text-ink/70 hover:border-ink/20 hover:text-ink',
              )}
            >
              <div className="text-xs font-semibold">{t.label}</div>
              <div className="mt-0.5 truncate text-[10.5px] text-ink/50">{t.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-300">
          {error}
        </div>
      )}
      {statusNotice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300">
          {statusNotice}
        </div>
      )}

      {executiveView ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex w-full max-w-sm items-center gap-2">
              <input
                ref={searchRef}
                value={moduleSearch}
                onChange={(e) => setModuleSearch(e.target.value)}
                placeholder="Filter enterprise modules (e.g. audit, risk, rbac)..."
                className="w-full rounded-lg border border-ink/15 bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-ink/40 focus:border-sky-500 focus:outline-none"
              />
              <kbd className="rounded border border-ink/15 bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink/50">
                /
              </kbd>
            </div>
            <span className="text-[11px] text-ink/55">
              Showing{' '}
              {
                areas.filter((t) => {
                  const q = moduleSearch.trim().toLowerCase();
                  return !q || t.label.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q);
                }).length
              }{' '}
              of {areas.length} modules
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {areas
              .filter((t) => {
                const q = moduleSearch.trim().toLowerCase();
                return !q || t.label.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q);
              })
              .map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setExecutiveView(false);
                setArea(t.id);
              }}
              title={`${t.label}: ${t.desc}`}
              className="rounded-2xl border border-ink/[0.08] bg-surface/80 p-4 text-left transition hover:border-ink/25 hover:bg-surface hover:shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {t.label}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-300">
                  ⓘ Open →
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-ink/60">{t.desc}</p>
              <div className="mt-2 font-mono text-[10px] text-ink/45">{t.tag}</div>
            </button>
          ))}
          {areas.filter((t) => {
            const q = moduleSearch.trim().toLowerCase();
            return !q || t.label.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q);
          }).length === 0 && (
            <div className="col-span-full flex items-center justify-between rounded-xl border border-ink/[0.08] bg-surface/60 px-4 py-3 text-xs text-ink/65">
              <span>No enterprise modules match &ldquo;{moduleSearch}&rdquo;.</span>
              <button
                type="button"
                onClick={() => setModuleSearch('')}
                className="rounded-md border border-ink/15 px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-ink/5"
              >
                Clear filter
              </button>
            </div>
          )}
          </div>
        </div>
      ) : (
        <>
          {(() => {
            const activeArea = areas.find((a) => a.id === area);
            return activeArea ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm px-4 py-2 text-xs text-ink/75">
                <span>
                  <strong className="font-semibold text-ink">{activeArea.label}:</strong> {activeArea.desc}
                </span>
                <span className="font-mono text-[10px] text-ink/50">{activeArea.tag}</span>
              </div>
            ) : null;
          })()}

      {/* AREA 1: SECURITY & ACCESS MANAGEMENT */}
      {area === 'security' && (
        <div className="space-y-5">
          {/* Authenticated Session + Infrastructure Configuration Status */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <KeyRound className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  Authenticated Identity &amp; Role Matrix
                </div>
                <span className="rounded-full border border-ink/15 px-2.5 py-0.5 font-mono text-[10px] text-ink/70">
                  {user ? `Signed in: ${user.email}` : 'No active user session'}
                </span>
              </div>

              <div className="rounded-xl border border-ink/[0.07] bg-canvas/50 p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-ink/60">Email Ownership Verification</span>
                  <span className={cn('font-mono text-[11px]', user ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-300')}>
                    {user ? 'Verified via OTP / Session' : 'Unauthenticated — Sign in required'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink/60">Platform Access Role</span>
                  <span className="font-mono text-[11px] uppercase text-ink/75">
                    {user ? user.role : 'unauthenticated'}
                  </span>
                </div>
              </div>

              {rbac && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {rbac.roles.map((r) => (
                    <div key={r.role} className="rounded-xl border border-ink/[0.07] bg-canvas/40 p-3">
                      <div className="text-xs font-semibold text-ink">{r.display_name}</div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {r.permissions.map((p) => (
                          <span key={p} className="rounded bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-ink/70">
                            {p}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                Infrastructure Integration Status
              </div>
              <p className="text-xs text-ink/60">
                Reflects live environment configuration on this server. Unconfigured integrations require deployment credentials before live use.
              </p>
              {entStatus ? (
                <div className="space-y-2">
                  {Object.entries(entStatus.integrations).map(([key, info]) => (
                    <div key={key} className="flex items-start justify-between gap-3 rounded-xl border border-ink/[0.07] bg-canvas/40 px-3 py-2.5 text-xs">
                      <div>
                        <div className="font-medium capitalize text-ink">{key.replace('_', ' ')}</div>
                        <div className="text-[11px] text-ink/55">{info.detail}</div>
                      </div>
                      <StatusPill status={info.status} label={info.status.replace('_', ' ')} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-ink/50">Checking server integration status…</div>
              )}
            </div>
          </div>

          {/* Genuine Stateful Maker-Checker Workflow */}
          <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <ClipboardCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  Maker-Checker Dual-Control Approvals
                </div>
                <p className="mt-0.5 text-xs text-ink/60">
                  Requests progress from Draft → Pending Approval → Approved / Rejected → Executed. The requester cannot approve their own request.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSiemExport()}
                className="rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink hover:border-emerald-900/40 dark:hover:border-emerald-400/40"
              >
                Export Audit Trail (CEF)
              </button>
            </div>

            <div className="grid gap-3 rounded-xl border border-ink/[0.07] bg-canvas/40 p-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <label className="text-ink/75">
                Request Title
                <input value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink" />
              </label>
              <label className="text-ink/75">
                Category
                <select value={reqCategory} onChange={(e) => setReqCategory(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink">
                  <option value="strategy_promotion">Strategy Promotion</option>
                  <option value="model_sign_off">Model Validation Sign-Off</option>
                  <option value="risk_limit_change">Risk Limit Change</option>
                  <option value="reconciliation_resolution">Reconciliation Break Resolution</option>
                </select>
              </label>
              <label className="text-ink/75">
                Requester Email (Maker)
                <input value={makerEmail} onChange={(e) => setMakerEmail(e.target.value)} placeholder="you@company.com" className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/75">
                Requester Role
                <select value={makerRole} onChange={(e) => setMakerRole(e.target.value as EnterpriseRole)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink">
                  <option value="quant_researcher">Quant Researcher</option>
                  <option value="portfolio_manager">Portfolio Manager</option>
                  <option value="risk_officer">Risk Officer</option>
                  <option value="compliance_auditor">Compliance Auditor</option>
                </select>
              </label>
              <label className="sm:col-span-2 lg:col-span-3 text-ink/75">
                Supporting Summary / Evidence
                <input value={reqSummary} onChange={(e) => setReqSummary(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink" />
              </label>
              <div className="flex items-end gap-2">
                <button type="button" onClick={() => void handleCreateApproval(false)} className="rounded-lg border border-ink/20 px-3 py-1.5 text-xs text-ink hover:bg-ink/5">
                  Save Draft
                </button>
                <button type="button" onClick={() => void handleCreateApproval(true)} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 px-3 py-1.5 text-xs">
                  Submit for Approval
                </button>
              </div>
            </div>

            {/* Reviewer Controls */}
            <div className="grid gap-3 rounded-xl border border-ink/[0.07] bg-canvas/30 p-3 sm:grid-cols-3 text-xs">
              <label className="text-ink/70">
                Reviewer Email (Checker — must differ from Maker)
                <input value={checkerEmail} onChange={(e) => setCheckerEmail(e.target.value)} placeholder="reviewer@company.com" className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/70">
                Reviewer Role
                <select value={checkerRole} onChange={(e) => setCheckerRole(e.target.value as EnterpriseRole)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink">
                  <option value="portfolio_manager">Portfolio Manager</option>
                  <option value="risk_officer">Risk Officer</option>
                  <option value="quant_researcher">Quant Researcher (Blocked)</option>
                </select>
              </label>
              <label className="text-ink/70">
                Review Note (optional)
                <input value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} placeholder="Decision rationale..." className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink" />
              </label>
            </div>

            {approvals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-ink/15 p-6 text-center text-xs text-ink/55">
                No approval requests yet. Create a Draft or submit a request above to start a dual-control workflow.
              </div>
            ) : (
              <div className="space-y-2.5">
                {approvals.map((req) => {
                  const meta = APPROVAL_STATUS_META[req.status];
                  return (
                    <div key={req.id} className="rounded-xl border border-ink/[0.08] bg-canvas/50 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{req.id}</span>
                          <span className="font-semibold text-ink">{req.title}</span>
                          <span className={cn('rounded-full border px-2 py-0.5 font-mono text-[10px]', meta.badge)}>
                            {meta.label}
                          </span>
                        </div>
                        <span className="font-mono text-[10.5px] text-ink/45">{new Date(req.created_at).toLocaleString()}</span>
                      </div>
                      <p className="mt-1.5 text-ink/70">{req.summary}</p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink/55">
                        <div>
                          Maker: <span className="font-mono text-ink/80">{req.maker_email}</span> ({req.maker_role})
                          {req.checker_email && (
                            <> · Checker: <span className="font-mono text-ink/80">{req.checker_email}</span> ({req.checker_role})</>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {(req.status === 'pending_approval' || req.status === 'draft') && (
                            <>
                              <button type="button" onClick={() => void handleDecideApproval(req.id, 'approve')} className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20">
                                Approve
                              </button>
                              <button type="button" onClick={() => void handleDecideApproval(req.id, 'reject')} className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-800 dark:text-rose-300 hover:bg-rose-500/20">
                                Reject
                              </button>
                            </>
                          )}
                          {req.status === 'approved' && (
                            <button type="button" onClick={() => void handleExecuteApproval(req.id)} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 px-2.5 py-1 text-[11px]">
                              Execute Approved Action
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {siemResult && (
              <div className="rounded-xl border border-ink/10 bg-canvas/70 p-3 text-xs">
                <div className="font-semibold text-ink">CEF Export ({siemResult.event_count} events) · Head Hash: <span className="font-mono text-emerald-700 dark:text-emerald-400">{siemResult.head_chain_sha256.slice(0, 16)}…</span></div>
                <pre className="mt-1.5 overflow-x-auto font-mono text-[10px] text-ink/70">{siemResult.cef_records.join('\n')}</pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* AREA 2: PORTFOLIO & EOD RISK MANAGEMENT */}
      {area === 'risk' && (
        <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Activity className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                End-of-Day Portfolio Risk Batch
              </div>
              <p className="mt-0.5 text-xs text-ink/60">
                Select a book, valuation date, and positions to compute 1-Day 99% VaR and CVaR in the Rust risk engine.
              </p>
            </div>
            <button type="button" onClick={loadDemoEodBook} className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-500/20">
              Load Illustrative Demo Book
            </button>
          </div>

          {eodUsingDemo && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span><strong>SYNTHETIC DEMO DATA:</strong> Positions below are illustrative sample holdings, not a live custody book.</span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <label className="text-ink/75">
              Book / Portfolio
              <input value={eodBook} onChange={(e) => setEodBook(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink" />
            </label>
            <label className="text-ink/75">
              Valuation Date
              <input type="date" value={eodDate} onChange={(e) => setEodDate(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink" />
            </label>
            <label className="text-ink/75">
              Methodology
              <input value={eodMethodology} onChange={(e) => setEodMethodology(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink" />
            </label>
            <label className="text-ink/75">
              Daily VaR Limit (USD)
              <input type="number" value={varLimitUsd} onChange={(e) => setVarLimitUsd(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink">Positions ({eodPositions.length})</span>
              <button
                type="button"
                onClick={() => {
                  setEodPositions((p) => [...p, { symbol: 'SPY', quantity: 100, price: 500 }]);
                  setEodUsingDemo(false);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-ink/15 px-2.5 py-1 text-[11px] text-ink hover:border-emerald-900/40 dark:hover:border-emerald-400/40"
              >
                <Plus className="h-3 w-3" /> Add Position
              </button>
            </div>
            {eodPositions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-ink/15 p-5 text-center text-xs text-ink/55">
                No positions loaded. Add positions manually or click &ldquo;Load Illustrative Demo Book&rdquo;.
              </div>
            ) : (
              <div className="space-y-1.5">
                {eodPositions.map((pos, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 items-center">
                    <input value={pos.symbol} onChange={(e) => setEodPositions((prev) => prev.map((r, i) => (i === idx ? { ...r, symbol: e.target.value.toUpperCase() } : r)))} className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" placeholder="Symbol" />
                    <input type="number" value={pos.quantity} onChange={(e) => setEodPositions((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: Number(e.target.value) } : r)))} className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" placeholder="Quantity" />
                    <input type="number" value={pos.price} onChange={(e) => setEodPositions((prev) => prev.map((r, i) => (i === idx ? { ...r, price: Number(e.target.value) } : r)))} className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" placeholder="Price" />
                    <button type="button" onClick={() => setEodPositions((prev) => prev.filter((_, i) => i !== idx))} aria-label="Remove position" className="rounded p-1.5 text-ink/45 hover:text-rose-700 dark:text-rose-400">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button type="button" onClick={() => void handleEodBatch()} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 px-4 py-2 text-xs">
            <Play className="h-3.5 w-3.5" /> Run EOD Risk Calculation
          </button>

          {eodResult && (
            <div className="space-y-3 rounded-xl border border-ink/10 bg-canvas/60 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink/55">
                <span>Book: <strong className="text-ink">{eodResult.book_name}</strong> · Valuation Date: {eodDate} · {eodMethodology}</span>
                <span>Calculated at: {new Date(eodResult.run_at).toLocaleString()}</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Portfolio NAV</div><div className="font-mono font-semibold text-ink">{formatCurrency(eodResult.nav_usd)}</div></div>
                <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">1D 99% VaR</div><div className="font-mono font-semibold text-ink">{formatCurrency(eodResult.var_99_1d_usd)}</div></div>
                <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">1D 99% CVaR</div><div className="font-mono font-semibold text-ink">{formatCurrency(eodResult.cvar_99_1d_usd)}</div></div>
                <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Limit Check</div><div className={cn('font-mono font-semibold', eodResult.breached ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400')}>{eodResult.breached ? 'LIMIT BREACHED' : 'WITHIN LIMIT'}</div></div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* AREA 3: MODEL GOVERNANCE */}
      {area === 'governance' && (
        <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <FileCheck2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              Model Governance &amp; Validation
            </div>
            <p className="mt-0.5 text-xs text-ink/60">
              Document model assumptions, parameter bounds, and out-of-sample evidence. Enforces independent model owner and validator separation (aligned with SR 11-7 model risk governance principles).
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <label className="text-ink/75">
              Model Name
              <input value={modelName} onChange={(e) => setModelName(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink" />
            </label>
            <label className="text-ink/75">
              Version
              <input value={modelVersion} onChange={(e) => setModelVersion(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
            </label>
            <label className="text-ink/75">
              Model Owner (Quant)
              <input value={modelOwner} onChange={(e) => setModelOwner(e.target.value)} placeholder="owner@company.com" className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
            </label>
            <label className="text-ink/75">
              Independent Validator
              <input value={modelValidator} onChange={(e) => setModelValidator(e.target.value)} placeholder="validator@company.com" className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
            </label>
            <label className="sm:col-span-2 text-ink/75">
              Documented Assumptions (one per line)
              <textarea rows={3} value={modelAssumptions} onChange={(e) => setModelAssumptions(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink" />
            </label>
            <label className="text-ink/75">
              Parameter Bounds (one per line)
              <textarea rows={3} value={modelBounds} onChange={(e) => setModelBounds(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
            </label>
            <div className="space-y-2 text-ink/75">
              <label className="block">
                OOS Sharpe Ratio
                <input type="number" step="0.01" value={modelOosSharpe} onChange={(e) => setModelOosSharpe(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="flex items-center gap-2 pt-1">
                <input type="checkbox" checked={modelOosPassed} onChange={(e) => setModelOosPassed(e.target.checked)} />
                OOS Validation Passed
              </label>
            </div>
          </div>
          <button type="button" onClick={() => void handleModelCard()} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 px-4 py-2 text-xs">
            Validate Model Card
          </button>
          {modelCardRes && (
            <div className={cn('rounded-xl border p-4 text-xs', modelCardRes.compliant_sr11_7 ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-rose-500/30 bg-rose-500/10')}>
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                {modelCardRes.compliant_sr11_7 ? <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /> : <XCircle className="h-4 w-4 text-rose-700 dark:text-rose-400" />}
                {modelCardRes.compliant_sr11_7 ? 'Model Card Complete & Independent' : 'Validation Findings Raised'}
              </div>
              {modelCardRes.findings.length > 0 && (
                <ul className="mt-1.5 list-disc pl-5 text-rose-700 dark:text-rose-200">
                  {modelCardRes.findings.map((f) => <li key={f}>{f}</li>)}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* AREA 4: TRADING & EXECUTION INFRASTRUCTURE */}
      {area === 'execution' && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Network className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                Order Connectivity
              </div>
              <StatusPill status="staging_only" label="Staging Only" />
            </div>
            <p className="text-xs text-ink/60">
              Configure execution venue routing and build compliant FIX order payloads for OMS handoff. No live counterparty session is connected in this environment.
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="text-ink/70">
                FIX Protocol Version
                <select value={fixVersion} onChange={(e) => setFixVersion(e.target.value as '4.2' | '4.4' | '5.0')} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink">
                  <option value="4.2">FIX 4.2</option>
                  <option value="4.4">FIX 4.4</option>
                  <option value="5.0">FIX 5.0 (FIXT 1.1)</option>
                </select>
              </label>
              <label className="text-ink/70">
                Symbol
                <input value={fixSymbol} onChange={(e) => setFixSymbol(e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/70">
                SenderCompID
                <input value={senderCompId} onChange={(e) => setSenderCompId(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/70">
                TargetCompID
                <input value={targetCompId} onChange={(e) => setTargetCompId(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/70">
                Quantity
                <input type="number" value={fixQty} onChange={(e) => setFixQty(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/70">
                Limit Price
                <input type="number" step="0.01" value={fixLimitPrice} onChange={(e) => setFixLimitPrice(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
            </div>
            <button type="button" onClick={() => void handleStageFix()} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 w-full justify-center py-2 text-xs">
              Stage Order Message
            </button>
            {fixResult && (
              <pre className="overflow-x-auto rounded-lg border border-ink/10 bg-canvas p-2.5 font-mono text-[10px] text-ink/80">
                {fixResult.messages[0]?.fix_message_readable}
              </pre>
            )}
          </div>

          <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldAlert className="h-4 w-4 text-amber-700 dark:text-amber-400" />
              Pre-Trade Mandate Check
            </div>
            <p className="text-xs text-ink/60">
              Verify single-name concentration, sector caps, gross leverage, liquidity participation, and restricted list before staging orders.
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="text-ink/70">
                Symbol
                <input value={mandateSymbol} onChange={(e) => setMandateSymbol(e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/70">
                Order Notional (USD)
                <input type="number" value={orderNotional} onChange={(e) => setOrderNotional(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
            </div>
            <button type="button" onClick={() => void handleMandateCheck()} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 w-full justify-center py-2 text-xs">
              Evaluate Mandate Rules
            </button>
            {mandateResult && (
              <div className={cn('rounded-xl border p-3 text-xs', mandateResult.verdict === 'APPROVED' ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-rose-500/30 bg-rose-500/10')}>
                <div className="font-semibold text-ink">{mandateResult.verdict}</div>
                <div className="mt-1 font-mono text-[10.5px] text-ink/75">
                  Name: {mandateResult.metrics.post_single_name_pct.toFixed(2)}% · Sector: {mandateResult.metrics.post_sector_pct.toFixed(2)}% · Lev: {mandateResult.metrics.post_gross_leverage.toFixed(2)}x
                </div>
                {mandateResult.breaches.length > 0 && (
                  <ul className="mt-1 list-disc pl-4 text-[11px] text-rose-700 dark:text-rose-200">
                    {mandateResult.breaches.map((b) => <li key={b}>{b}</li>)}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Scale className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              Multi-Sleeve Allocation
            </div>
            <p className="text-xs text-ink/60">
              Pro-rata NAV share allocation with deterministic largest-remainder rounding across fund sleeves.
            </p>
            <label className="block text-xs text-ink/70">
              Total Order Shares
              <input type="number" value={splitShares} onChange={(e) => setSplitShares(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
            </label>
            <button type="button" onClick={() => void handleSplitSleeves()} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 w-full justify-center py-2 text-xs">
              Split Pro-Rata
            </button>
            {splitResult && (
              <div className="space-y-1.5 rounded-xl border border-ink/10 bg-canvas/50 p-3 text-xs">
                {splitResult.allocations.map((a) => (
                  <div key={a.account_id} className="flex justify-between font-mono text-[11px]">
                    <span className="text-ink/75">{a.account_name} ({a.weight_pct.toFixed(0)}%)</span>
                    <span className="font-semibold text-ink">{a.allocated_shares} sh</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* AREA 5: TREASURY & RECONCILIATION */}
      {area === 'treasury' && (
        <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Landmark className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                Statement Import &amp; Reconciliation
              </div>
              <p className="mt-0.5 text-xs text-ink/60">
                Compare internal ledger positions and cash against custodian statements (ISO 20022 camt.053, SWIFT MT940, or CSV). Custody access is strictly read-only; break resolutions require dual-control approval.
              </p>
            </div>
            <button type="button" onClick={loadDemoCustodyStatement} className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-500/20">
              Load Illustrative Demo Statement
            </button>
          </div>

          {custodyUsingDemo && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span><strong>SYNTHETIC DEMO DATA:</strong> Statement rows below are illustrative examples with an intentional $15,000 USD break for workflow testing.</span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <label className="text-ink/75">
              Custody Book / Account
              <input value={custodyBook} onChange={(e) => setCustodyBook(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
            </label>
            <label className="text-ink/75">
              Statement Format
              <select value={custodyFeed} onChange={(e) => setCustodyFeed(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink">
                <option value="ISO_20022_camt053">ISO 20022 camt.053 (XML Cash Statement)</option>
                <option value="SWIFT_MT940">SWIFT MT940 (EOD Cash Statement)</option>
                <option value="CSV_CUSTODY">CSV Position &amp; Cash Statement</option>
              </select>
            </label>
          </div>

          <button type="button" onClick={() => void handleCustodyReconcile()} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 px-4 py-2 text-xs">
            Run Read-Only Reconciliation
          </button>

          {custodyRes && (
            <div className="space-y-3 rounded-xl border border-ink/10 bg-canvas/50 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-ink">
                  {custodyRes.total_items} items · {custodyRes.break_count} break(s) · Format: {custodyRes.feed_format}
                </span>
                <span className="rounded-full border border-ink/15 px-2.5 py-0.5 font-mono text-[10px] text-ink/65">
                  Read-Only Custody Mode
                </span>
              </div>
              {custodyRes.rows.map((r) => {
                const rowKey = `${r.account}:${r.symbol_or_ccy}`;
                return (
                  <div key={rowKey} className="space-y-2 rounded-lg border border-ink/10 bg-canvas/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="font-semibold text-ink">{r.account} · {r.symbol_or_ccy}</span>
                      <span>Internal: {r.internal_value.toLocaleString()} | Custody: {r.custody_value.toLocaleString()}</span>
                      <span className={r.status === 'BREAK' ? 'font-semibold text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                        {r.status} ({r.variance.toLocaleString()})
                      </span>
                    </div>
                    {r.status === 'BREAK' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          value={breakNotes[rowKey] || ''}
                          onChange={(e) => setBreakNotes((prev) => ({ ...prev, [rowKey]: e.target.value }))}
                          placeholder="Investigate & record break explanation (e.g., pending wire / fee accrual)..."
                          className="min-w-[260px] flex-1 rounded-lg border border-ink/15 bg-canvas px-2.5 py-1 text-xs text-ink"
                        />
                        <button
                          type="button"
                          onClick={() => void submitBreakResolution(rowKey, r.variance)}
                          className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-500/20 dark:text-sky-300"
                        >
                          Submit Resolution for Approval
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* AREA 6: REGULATORY REPORTING */}
      {area === 'regulatory' && (
        <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                Market Risk VaR Backtesting &amp; Regulatory Reporting
              </div>
              <p className="mt-0.5 text-xs text-ink/60">
                Evaluate realized daily losses against predicted VaR using the Basel Traffic Light framework, Kupiec proportion-of-failures test, and Christoffersen independence test.
              </p>
            </div>
            <button type="button" onClick={loadDemoBaselSeries} className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-500/20">
              Load Illustrative 252-Day Series
            </button>
          </div>

          {baselUsingDemo && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span><strong>SYNTHETIC DEMO DATA:</strong> The 252-day loss and VaR series below is illustrative only and does not represent audited trading P&amp;L.</span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <label className="text-ink/75">
              Book / Portfolio
              <input value={baselBook} onChange={(e) => setBaselBook(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink" />
            </label>
            <label className="text-ink/75">
              Reporting Period
              <input value={baselPeriod} onChange={(e) => setBaselPeriod(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink" />
            </label>
            <label className="text-ink/75">
              VaR Confidence Level
              <select value={baselConfidence} onChange={(e) => setBaselConfidence(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink">
                <option value={0.99}>99% (Basel Standard)</option>
                <option value={0.95}>95%</option>
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <label className="text-ink/75">
              Realized Daily Losses (comma-separated)
              <textarea rows={3} value={baselLossesCsv} onChange={(e) => { setBaselLossesCsv(e.target.value); setBaselUsingDemo(false); }} placeholder="45000, 51000, 185000, ..." className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-ink" />
            </label>
            <label className="text-ink/75">
              Predicted Daily VaR Thresholds (comma-separated)
              <textarea rows={3} value={baselVarsCsv} onChange={(e) => { setBaselVarsCsv(e.target.value); setBaselUsingDemo(false); }} placeholder="150000, 150000, 150000, ..." className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-ink" />
            </label>
          </div>

          <button type="button" onClick={() => void handleBaselPack()} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 px-4 py-2 text-xs">
            Generate VaR Backtest Report
          </button>

          {baselRes && (
            <div className="space-y-3 rounded-xl border border-ink/10 bg-canvas/50 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink/55">
                <span>Book: <strong className="text-ink">{baselRes.book_name}</strong> · Period: {baselPeriod}</span>
                <span>Generated: {new Date(baselRes.generated_at).toLocaleString()}</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Basel Traffic Light</div><div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{baselRes.basel_zone}</div></div>
                <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Exceptions</div><div className="font-mono font-semibold text-ink">{baselRes.exceptions} / {baselRes.observations}</div></div>
                <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Kupiec POF p-val</div><div className="font-mono font-semibold text-ink">{baselRes.kupiec_p_value.toFixed(4)}</div></div>
                <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Christoffersen p-val</div><div className="font-mono font-semibold text-ink">{baselRes.christoffersen_p_value.toFixed(4)}</div></div>
              </div>
              <div className="flex items-start gap-2 rounded-lg border border-ink/10 bg-ink/[0.03] px-3 py-2 text-[11px] text-ink/60">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                <span>Generating a backtest report does not by itself constitute regulatory compliance certification or supervisory sign-off.</span>
              </div>
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
}
