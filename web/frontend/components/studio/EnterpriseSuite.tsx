'use client';

import { useCallback, useEffect, useState } from 'react';
import { EnterpriseExecutionPanel } from './enterprise/EnterpriseExecutionPanel';
import {
  EnterpriseModelGovernancePanel,
  EnterpriseRiskBatchPanel,
} from './enterprise/EnterpriseGovernancePanels';
import { EnterpriseTreasuryPanel } from './enterprise/EnterpriseTreasuryPanel';
import { EnterpriseRegulatoryPanel } from './enterprise/EnterpriseRegulatoryPanel';
import {
  Activity,
  Building2,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  KeyRound,
  Landmark,
  Network,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import {
  checkMandateCompliance,
  createEnterpriseApproval,
  decideEnterpriseApproval,
  submitEnterpriseApproval,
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
import { cn } from '@/lib/utils';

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
      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
      : status === 'staging_only' || status === 'export_only' || status === 'manual_import'
        ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
        : 'border-neutral-300 bg-neutral-100 text-neutral-700 dark:border-ink/20 dark:bg-ink/[0.06] dark:text-ink/70';
  return (
    <span className={cn('inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2.5 py-0.5 font-mono text-[10.5px]', style)}>
      {label}
    </span>
  );
}

export function EnterpriseSuite() {
  const { user } = useAuth();
  const [area, setArea] = useState<EnterpriseArea>('security');

  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Backend metadata & stateful queue
  const [entStatus, setEntStatus] = useState<EnterpriseStatusResponse | null>(null);
  const [rbac, setRbac] = useState<RbacRolesResponse | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRequestRecord[]>([]);
  const [loadingApprovals, setLoadingApprovals] = useState(true);
  const [submittingApproval, setSubmittingApproval] = useState(false);
  const [approvalsPage, setApprovalsPage] = useState(1);
  const [approvalsPageSize, setApprovalsPageSize] = useState<10 | 20>(10);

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
  const [eodMethodology, setEodMethodology] = useState('Historical Simulation (99% 1D)');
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
    } finally {
      setLoadingApprovals(false);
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
    setSubmittingApproval(true);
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
    } finally {
      setSubmittingApproval(false);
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

  const handleSubmitApproval = async (id: string) => {
    setError(null);
    setStatusNotice(null);
    try {
      const res = await submitEnterpriseApproval(id);
      setApprovals((prev) => prev.map((r) => (r.id === id ? res.request : r)));
      setStatusNotice(`Submitted ${id} for dual-control approval.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit draft for approval.');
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
      const res = await exportSiemCef({
        destination: 'External SIEM (Manual CEF Export)',
        events,
      });
      setSiemResult(res);
      if (res.cef_records?.length) {
        const blob = new Blob([res.cef_records.join('\n')], { type: 'text/plain;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'enterprise-audit-trail.cef';
        a.click();
        URL.revokeObjectURL(url);
      }
      setStatusNotice(`Exported ${res.event_count} audit event(s) to enterprise-audit-trail.cef.`);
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
          methodology: eodMethodology,
          valuation_date: eodDate,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'EOD batch risk run failed.');
    }
  };

  const handleModelCard = async () => {
    setError(null);
    setModelCardRes(null);
    const owner = modelOwner.trim();
    const validator = modelValidator.trim();
    if (!owner || !validator) {
      setError('Both Model Owner (Quant) and Independent Validator are required for SR 11-7 validation.');
      return;
    }
    try {
      setModelCardRes(
        await validateModelCard({
          model_name: modelName,
          version: modelVersion,
          owner_quant: owner,
          validator_officer: validator,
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
    setError(null);
    setStatusNotice(null);
  };

  const handleCustodyReconcile = async () => {
    setError(null);
    if (internalLedger.length === 0 || custodyStatement.length === 0) {
      setCustodyRes(null);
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
      .filter(Boolean)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    const vars = baselVarsCsv
      .split(/[\s,]+/)
      .filter(Boolean)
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
          reporting_period: baselPeriod,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Basel backtest report generation failed.');
    }
  };

  const areas: { id: EnterpriseArea; label: string; desc: string; tag: string; icon: typeof ShieldCheck }[] = [
    { id: 'security', label: 'Security & Access', desc: 'Identity, RBAC, dual-control approvals & audit', tag: 'Compliance · Role Matrix', icon: ShieldCheck },
    { id: 'risk', label: 'Portfolio & Risk', desc: 'EOD VaR/CVaR batch & risk limits', tag: 'Risk Desk · Daily VaR', icon: Activity },
    { id: 'governance', label: 'Model Governance', desc: 'Model cards, validation & sign-off', tag: 'Quant · Model Sign-Off', icon: FileCheck2 },
    { id: 'execution', label: 'Trading & Execution', desc: 'Order connectivity, mandates & sleeves', tag: 'Desk · Order Routing', icon: Network },
    { id: 'treasury', label: 'Treasury & Reconciliation', desc: 'Statement import, breaks & resolutions', tag: 'Ops · Break Resolution', icon: Landmark },
    { id: 'regulatory', label: 'Regulatory Reporting', desc: 'Basel VaR backtesting & exception tests', tag: 'Regulators · Basel Backtest', icon: FileSpreadsheet },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Honest Readiness Strip */}
      <div data-tour="enterprise-header" className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">
              <Building2 className="h-3.5 w-3.5" />
              Institutional Controls &amp; Operations
            </div>
            <h2 className="mt-1 text-xl font-semibold text-ink">Enterprise Suite</h2>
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
        <div
          data-tour="enterprise-tabs"
          className="mt-4 flex gap-0.5 overflow-x-auto border-t border-ink/[0.07] pt-2"
          role="tablist"
          aria-label="Enterprise functional areas"
          onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            const idx = areas.findIndex((a) => a.id === area);
            const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + areas.length) % areas.length;
            setArea(areas[nextIdx].id);
            setError(null);
            setStatusNotice(null);
          }}
        >
          {areas.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={area === t.id}
              onClick={() => { setArea(t.id); setError(null); setStatusNotice(null); }}
              className={cn(
                'inline-flex shrink-0 items-center gap-1 whitespace-nowrap border-b-2 px-2 py-2 text-[11.5px] font-medium transition',
                area === t.id
                  ? 'border-emerald-900 font-semibold text-ink dark:border-emerald-400'
                  : 'border-transparent text-ink/55 hover:border-ink/20 hover:text-ink',
              )}
            >
              <t.icon className="h-3.5 w-3.5 shrink-0" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="sticky top-4 z-30 rounded-xl border border-rose-500/30 bg-rose-50 px-4 py-3 text-xs text-rose-800 shadow-sm dark:bg-rose-950/90 dark:text-rose-200">
          {error}
        </div>
      )}
      {statusNotice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300">
          {statusNotice}
        </div>
      )}

      {area === 'security' && (
        <div className="space-y-5">
          {/* Authenticated Session + Infrastructure Configuration Status */}
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <KeyRound className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  Authenticated Identity &amp; Role Matrix
                </div>
                <span className="shrink-0 whitespace-nowrap rounded-full border border-ink/15 px-2.5 py-0.5 font-mono text-[10px] text-ink/70">
                  {user ? `Signed in: ${user.email}` : 'No active user session'}
                </span>
              </div>

              <div className="rounded-xl border border-ink/[0.07] bg-canvas/40 p-3 text-xs space-y-1.5">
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
                        <div className="font-medium text-ink">{{ custody_feed: 'Custody Feed', database: 'Database', fix_gateway: 'FIX Gateway', kms: 'KMS', siem: 'SIEM', sso: 'SSO' }[key] ?? key.replace(/_/g, ' ')}</div>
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
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <ClipboardCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  Maker-Checker Dual-Control Approvals
                </div>
                <p className="mt-0.5 text-xs text-ink/60">
                  Requests progress from Draft → Pending Approval → Approved / Rejected → Executed. The requester cannot approve their own request.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSiemExport()}
                className="shrink-0 whitespace-nowrap rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink hover:border-emerald-900/40 dark:hover:border-emerald-400/40"
              >
                Export Audit Trail (CEF)
              </button>
            </div>

            <div className="grid gap-3 rounded-xl border border-ink/[0.07] bg-canvas/40 p-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <label className="sm:col-span-2 text-ink/75">
                Request Title
                <input value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink" />
              </label>
              <label className="text-ink/75">
                Category
                <select value={reqCategory} onChange={(e) => setReqCategory(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink">
                  <option value="strategy_promotion">Strategy Promotion</option>
                  <option value="model_sign_off">Model Validation Sign-Off</option>
                  <option value="risk_limit_change">Risk Limit Change</option>
                  <option value="reconciliation_resolution">Reconciliation Break Resolution</option>
                </select>
              </label>
              <label className="text-ink/75">
                Requester Email (Maker)
                <input value={makerEmail} onChange={(e) => setMakerEmail(e.target.value)} placeholder="you@company.com" className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/75">
                Requester Role
                <select value={makerRole} onChange={(e) => setMakerRole(e.target.value as EnterpriseRole)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink">
                  <option value="quant_researcher">Quant Researcher</option>
                  <option value="portfolio_manager">Portfolio Manager</option>
                  <option value="risk_officer">Risk Officer</option>
                  <option value="compliance_auditor">Compliance Auditor</option>
                </select>
              </label>
              <label className="sm:col-span-2 lg:col-span-4 text-ink/75">
                Supporting Summary / Evidence
                <input value={reqSummary} onChange={(e) => setReqSummary(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink" />
              </label>
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ink/[0.07] pt-3 sm:col-span-2 lg:col-span-4">
                <button type="button" disabled={submittingApproval} onClick={() => void handleCreateApproval(false)} className="inline-flex h-8 shrink-0 whitespace-nowrap items-center rounded-lg border border-ink/20 px-3 text-xs text-ink hover:bg-ink/5 disabled:opacity-50">
                  Save Draft
                </button>
                <button type="button" disabled={submittingApproval} onClick={() => void handleCreateApproval(true)} className="inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 px-3 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-700 dark:hover:bg-emerald-600">
                  Submit for Approval
                </button>
              </div>
            </div>

            {/* Reviewer Controls */}
            <div className="grid gap-3 rounded-xl border border-ink/[0.07] bg-canvas/30 p-3 sm:grid-cols-3 text-xs">
              <label className="text-ink/70">
                Reviewer Email (Checker — must differ from Maker)
                <input value={checkerEmail} onChange={(e) => setCheckerEmail(e.target.value)} placeholder="reviewer@company.com" className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/70">
                Reviewer Role
                <select value={checkerRole} onChange={(e) => setCheckerRole(e.target.value as EnterpriseRole)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink">
                  <option value="portfolio_manager">Portfolio Manager</option>
                  <option value="risk_officer">Risk Officer</option>
                  <option value="quant_researcher">Quant Researcher (Blocked)</option>
                </select>
              </label>
              <label className="text-ink/70">
                Review Note (optional)
                <input value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} placeholder="Decision rationale..." className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink" />
              </label>
            </div>

            {loadingApprovals ? (
              <div role="status" aria-label="Loading approval requests" className="space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-20 animate-pulse rounded-xl border border-neutral-200/80 bg-ink/[0.04] dark:border-ink/15 dark:bg-canvas/50" />
                ))}
              </div>
            ) : approvals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-ink/15 p-6 text-center text-xs text-ink/55">
                No approval requests yet. Create a Draft or submit a request above to start a dual-control workflow.
              </div>
            ) : (
              <>
              <div className="space-y-2.5">
                {approvals
                  .slice((approvalsPage - 1) * approvalsPageSize, approvalsPage * approvalsPageSize)
                  .map((req) => {
                  const meta = APPROVAL_STATUS_META[req.status];
                  return (
                    <div key={req.id} className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-canvas/50 p-4 text-xs shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{req.id}</span>
                          <span className="font-semibold text-ink">{req.title}</span>
                          <span className={cn('shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[10px]', meta.badge)}>
                            {meta.label}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[10.5px] text-ink/45">{new Date(req.created_at).toLocaleString()}</span>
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
                          {req.status === 'draft' && (
                            <button type="button" onClick={() => void handleSubmitApproval(req.id)} className="shrink-0 whitespace-nowrap rounded-lg bg-emerald-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600">
                              Submit for Approval
                            </button>
                          )}
                          {req.status === 'pending_approval' && (
                            <>
                              <button type="button" onClick={() => void handleDecideApproval(req.id, 'approve')} className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20">
                                Approve
                              </button>
                              <button type="button" onClick={() => void handleDecideApproval(req.id, 'reject')} className="shrink-0 whitespace-nowrap rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-800 dark:text-rose-300 hover:bg-rose-500/20">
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

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-3 text-xs text-ink/60">
                <span>
                  {`Showing ${(approvalsPage - 1) * approvalsPageSize + 1}–${Math.min(approvalsPage * approvalsPageSize, approvals.length)} of ${approvals.length.toLocaleString()}`}
                </span>
                <div className="flex items-center gap-2">
                  <div className="inline-flex overflow-hidden rounded-lg border border-ink/15">
                    {([10, 20] as const).map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => {
                          setApprovalsPageSize(size);
                          setApprovalsPage(1);
                        }}
                        className={cn(
                          'px-2 py-1 text-[11px] font-medium transition',
                          approvalsPageSize === size
                            ? 'bg-emerald-900 text-white dark:bg-emerald-700'
                            : 'bg-white text-ink/70 hover:bg-ink/5 dark:bg-panel',
                        )}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={approvalsPage <= 1}
                    onClick={() => setApprovalsPage((p) => Math.max(1, p - 1))}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-ink/15 bg-white px-2.5 py-1 text-[11px] font-medium text-ink/70 hover:bg-ink/5 disabled:opacity-40 dark:bg-panel"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={approvalsPage * approvalsPageSize >= approvals.length}
                    onClick={() => setApprovalsPage((p) => p + 1)}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-ink/15 bg-white px-2.5 py-1 text-[11px] font-medium text-ink/70 hover:bg-ink/5 disabled:opacity-40 dark:bg-panel"
                  >
                    Next
                  </button>
                </div>
              </div>
              </>
            )}

            {siemResult && (
              <div className="rounded-xl border border-ink/10 bg-canvas/40 p-3 text-xs">
                <div className="font-semibold text-ink">CEF Export ({siemResult.event_count} events) · Head Hash: <span className="font-mono text-emerald-700 dark:text-emerald-400">{siemResult.head_chain_sha256.slice(0, 16)}…</span></div>
                <pre className="mt-1.5 overflow-x-auto font-mono text-[10px] text-ink/70">{siemResult.cef_records.join('\n')}</pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* AREA 2: PORTFOLIO & EOD RISK MANAGEMENT */}
      {area === 'risk' && (
        <EnterpriseRiskBatchPanel
          eodUsingDemo={eodUsingDemo}
          onLoadDemo={loadDemoEodBook}
          eodBook={eodBook}
          onEodBookChange={setEodBook}
          eodDate={eodDate}
          onEodDateChange={setEodDate}
          eodMethodology={eodMethodology}
          onEodMethodologyChange={setEodMethodology}
          varLimitUsd={varLimitUsd}
          onVarLimitUsdChange={setVarLimitUsd}
          eodPositions={eodPositions}
          onAddPosition={(sym) => {
            setEodPositions((p) => [...p, { symbol: sym ?? 'SPY', quantity: 100, price: 500 }]);
            setEodUsingDemo(false);
          }}
          onUpdatePosition={(idx, patch) =>
            setEodPositions((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)))
          }
          onRemovePosition={(idx) => setEodPositions((prev) => prev.filter((_, i) => i !== idx))}
          onRunBatch={() => void handleEodBatch()}
          eodResult={eodResult}
        />
      )}

      {/* AREA 3: MODEL GOVERNANCE */}
      {area === 'governance' && (
        <EnterpriseModelGovernancePanel
          modelName={modelName}
          onModelNameChange={setModelName}
          modelVersion={modelVersion}
          onModelVersionChange={setModelVersion}
          modelOwner={modelOwner}
          onModelOwnerChange={setModelOwner}
          modelValidator={modelValidator}
          onModelValidatorChange={setModelValidator}
          modelAssumptions={modelAssumptions}
          onModelAssumptionsChange={setModelAssumptions}
          modelBounds={modelBounds}
          onModelBoundsChange={setModelBounds}
          modelOosSharpe={modelOosSharpe}
          onModelOosSharpeChange={setModelOosSharpe}
          modelOosPassed={modelOosPassed}
          onModelOosPassedChange={setModelOosPassed}
          onValidate={() => void handleModelCard()}
          modelCardRes={modelCardRes}
        />
      )}

      {/* AREA 4: TRADING & EXECUTION INFRASTRUCTURE */}
      {area === 'execution' && (
        <EnterpriseExecutionPanel
          stagingPillNode={<StatusPill status="staging_only" label="Staging Only" />}
          fixVersion={fixVersion}
          onFixVersionChange={setFixVersion}
          fixSymbol={fixSymbol}
          onFixSymbolChange={setFixSymbol}
          senderCompId={senderCompId}
          onSenderCompIdChange={setSenderCompId}
          targetCompId={targetCompId}
          onTargetCompIdChange={setTargetCompId}
          fixQty={fixQty}
          onFixQtyChange={setFixQty}
          fixLimitPrice={fixLimitPrice}
          onFixLimitPriceChange={setFixLimitPrice}
          onStageFix={() => void handleStageFix()}
          fixResult={fixResult}
          mandateSymbol={mandateSymbol}
          onMandateSymbolChange={setMandateSymbol}
          orderNotional={orderNotional}
          onOrderNotionalChange={setOrderNotional}
          onMandateCheck={() => void handleMandateCheck()}
          mandateResult={mandateResult}
          splitShares={splitShares}
          onSplitSharesChange={setSplitShares}
          onSplitSleeves={() => void handleSplitSleeves()}
          splitResult={splitResult}
        />
      )}

      {/* AREA 5: TREASURY & RECONCILIATION */}
      {area === 'treasury' && (
        <EnterpriseTreasuryPanel
          custodyUsingDemo={custodyUsingDemo}
          hasCustomEntries={internalLedger.length > 0 && custodyStatement.length > 0}
          onLoadDemo={loadDemoCustodyStatement}
          onLoadCsv={(csvText) => {
            const lines = csvText
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean);
            const internal: { account: string; symbol_or_ccy: string; quantity_or_cash: number }[] = [];
            const custody: { account: string; symbol_or_ccy: string; quantity_or_cash: number }[] = [];
            const acct = custodyBook.trim() || 'CUST-MANUAL';
            for (const line of lines) {
              const parts = line.split(',').map((p) => p.trim());
              if (parts.length < 3) continue;
              const intVal = Number(parts[1]);
              const custVal = Number(parts[2]);
              if (!Number.isFinite(intVal) || !Number.isFinite(custVal)) continue;
              internal.push({ account: acct, symbol_or_ccy: parts[0], quantity_or_cash: intVal });
              custody.push({ account: acct, symbol_or_ccy: parts[0], quantity_or_cash: custVal });
            }
            setInternalLedger(internal);
            setCustodyStatement(custody);
            setCustodyUsingDemo(false);
            setCustodyRes(null);
            if (internal.length > 0) {
              setCustodyFeed('CSV_CUSTODY');
              setStatusNotice(`Loaded ${internal.length} row(s) from CSV statement.`);
            }
          }}
          custodyBook={custodyBook}
          onCustodyBookChange={setCustodyBook}
          custodyFeed={custodyFeed}
          onCustodyFeedChange={setCustodyFeed}
          onRunReconcile={() => void handleCustodyReconcile()}
          custodyRes={custodyRes}
          breakNotes={breakNotes}
          onBreakNoteChange={(rowKey, value) => setBreakNotes((prev) => ({ ...prev, [rowKey]: value }))}
          onSubmitBreakResolution={(rowKey, variance) => void submitBreakResolution(rowKey, variance)}
        />
      )}

      {/* AREA 6: REGULATORY REPORTING */}
      {area === 'regulatory' && (
        <EnterpriseRegulatoryPanel
          baselUsingDemo={baselUsingDemo}
          onLoadDemo={loadDemoBaselSeries}
          baselBook={baselBook}
          onBaselBookChange={setBaselBook}
          baselPeriod={baselPeriod}
          onBaselPeriodChange={setBaselPeriod}
          baselConfidence={baselConfidence}
          onBaselConfidenceChange={setBaselConfidence}
          baselLossesCsv={baselLossesCsv}
          onBaselLossesCsvChange={(v) => { setBaselLossesCsv(v); setBaselUsingDemo(false); }}
          baselVarsCsv={baselVarsCsv}
          onBaselVarsCsvChange={(v) => { setBaselVarsCsv(v); setBaselUsingDemo(false); }}
          onGenerateReport={() => void handleBaselPack()}
          baselRes={baselRes}
        />
      )}
    </div>
  );
}
