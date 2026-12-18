'use client';

import { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Landmark,
  Network,
  Play,
  Scale,
  Server,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  checkMakerChecker,
  checkMandateCompliance,
  exportSiemCef,
  fetchEnterpriseRbac,
  generateBaselPack,
  reconcileCustody,
  runEodBatch,
  splitSleeveAllocations,
  stageFixOrders,
  validateModelCard,
  type AllocationSplitResult,
  type BaselPackResult,
  type CustodyReconcileResult,
  type EnterpriseRole,
  type EodBatchResult,
  type FixStageResult,
  type MakerCheckerResult,
  type MandateComplianceResult,
  type ModelCardValidationResult,
  type RbacRolesResponse,
  type SiemExportResult,
} from '@/lib/enterprise';
import { cn, formatCurrency } from '@/lib/utils';

type PhaseTab = 'phase1' | 'phase2' | 'phase3' | 'phase4';

export function EnterpriseSuite() {
  const [phase, setPhase] = useState<PhaseTab>('phase1');
  const [rbac, setRbac] = useState<RbacRolesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Phase 1: Maker-Checker & SIEM
  const [requesterId, setRequesterId] = useState('quant.alice@fund.com');
  const [approverId, setApproverId] = useState('pm.bob@fund.com');
  const [approverRole, setApproverRole] = useState<EnterpriseRole>('portfolio_manager');
  const [holdoutPassed, setHoldoutPassed] = useState(true);
  const [makerResult, setMakerResult] = useState<MakerCheckerResult | null>(null);
  const [siemResult, setSiemResult] = useState<SiemExportResult | null>(null);

  // Phase 2: Model Card & EOD Batch
  const [modelOwner, setModelOwner] = useState('quant.alice@fund.com');
  const [modelValidator, setModelValidator] = useState('risk.carol@fund.com');
  const [modelCardRes, setModelCardRes] = useState<ModelCardValidationResult | null>(null);
  const [varLimitUsd, setVarLimitUsd] = useState(12_000);
  const [eodResult, setEodResult] = useState<EodBatchResult | null>(null);

  // Phase 3: FIX Staging, Mandate & Sleeves
  const [fixVersion, setFixVersion] = useState<'4.2' | '4.4' | '5.0'>('4.4');
  const [fixResult, setFixResult] = useState<FixStageResult | null>(null);
  const [mandateSymbol, setMandateSymbol] = useState('AAPL');
  const [orderNotional, setOrderNotional] = useState(2_500_000);
  const [mandateResult, setMandateResult] = useState<MandateComplianceResult | null>(null);
  const [splitShares, setSplitShares] = useState(1000);
  const [splitResult, setSplitResult] = useState<AllocationSplitResult | null>(null);

  // Phase 4: Custody & Basel
  const [custodyFeed, setCustodyFeed] = useState('ISO_20022_camt053');
  const [custodyRes, setCustodyRes] = useState<CustodyReconcileResult | null>(null);
  const [baselRes, setBaselRes] = useState<BaselPackResult | null>(null);

  useEffect(() => {
    void fetchEnterpriseRbac()
      .then(setRbac)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load RBAC metadata.'));
  }, []);

  const handleMakerChecker = async () => {
    setError(null);
    try {
      setMakerResult(
        await checkMakerChecker({
          strategy_id: 'STRAT-MOMENTUM-01',
          strategy_name: 'Cross-Sectional Momentum V4',
          requester_id: requesterId,
          requester_role: 'quant_researcher',
          approver_id: approverId,
          approver_role: approverRole,
          holdout_passed: holdoutPassed,
          survival_checks_passed: 9,
          survival_checks_total: 9,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Maker-checker check failed.');
    }
  };

  const handleSiemExport = async () => {
    setError(null);
    try {
      setSiemResult(
        await exportSiemCef({
          destination: 'Splunk Enterprise SIEM',
          events: [
            {
              event_id: 'EVT-901',
              actor: requesterId,
              action: 'HOLDOUT_SEAL',
              resource: 'STRAT-MOMENTUM-01',
              severity: '5',
              timestamp: new Date().toISOString(),
            },
            {
              event_id: 'EVT-902',
              actor: approverId,
              action: 'STRATEGY_PROMOTE',
              resource: 'STRAT-MOMENTUM-01',
              severity: '7',
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'SIEM export failed.');
    }
  };

  const handleModelCard = async () => {
    setError(null);
    try {
      setModelCardRes(
        await validateModelCard({
          model_name: 'GARCH(1,1) + EVT Tail VaR',
          version: '2.1.0',
          owner_quant: modelOwner,
          validator_officer: modelValidator,
          assumptions: [
            'Stationary log-returns within 252-day estimation window',
            'Generalized Pareto Distribution tail above 95th percentile',
          ],
          parameter_bounds: ['alpha + beta < 1.0', 'xi in (-0.5, 0.5)'],
          oos_sharpe: 1.84,
          oos_passed: true,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Model card validation failed.');
    }
  };

  const handleEodBatch = async () => {
    setError(null);
    try {
      setEodResult(
        await runEodBatch({
          book_name: 'Flagship Multi-Strategy Book',
          positions: [
            { symbol: 'AAPL', quantity: 2500, price: 195.0 },
            { symbol: 'MSFT', quantity: 1200, price: 420.0 },
            { symbol: 'NVDA', quantity: 1800, price: 135.0 },
          ],
          var_limit_usd: varLimitUsd,
          simulations: 20_000,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'EOD batch risk run failed.');
    }
  };

  const handleStageFix = async () => {
    setError(null);
    try {
      setFixResult(
        await stageFixOrders({
          fix_version: fixVersion,
          sender_comp_id: 'SPECTRA_BUYSIDE',
          target_comp_id: 'BLOOMBERG_AIM',
          orders: [
            {
              cl_ord_id: `CL-${Date.now().toString().slice(-5)}`,
              symbol: 'AAPL',
              side: 'buy',
              quantity: 500,
              order_type: 'limit',
              limit_price: 195.5,
              account: 'FUND-ALPHA',
            },
          ],
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'FIX staging failed.');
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
          symbol: 'AAPL',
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

  const handleCustodyReconcile = async () => {
    setError(null);
    try {
      setCustodyRes(
        await reconcileCustody({
          feed_format: custodyFeed,
          internal_ledger: [
            { account: 'CUST-STATE-ST', symbol_or_ccy: 'USD', quantity_or_cash: 12_500_000 },
            { account: 'CUST-STATE-ST', symbol_or_ccy: 'AAPL', quantity_or_cash: 25_000 },
          ],
          custody_statement: [
            { account: 'CUST-STATE-ST', symbol_or_ccy: 'USD', quantity_or_cash: 12_485_000 },
            { account: 'CUST-STATE-ST', symbol_or_ccy: 'AAPL', quantity_or_cash: 25_000 },
          ],
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Custody reconciliation failed.');
    }
  };

  const handleBaselPack = async () => {
    setError(null);
    try {
      const losses = Array.from({ length: 252 }, (_, i) => (i % 65 === 0 ? 185_000 : 45_000 + (i % 15) * 3_000));
      const vars = Array.from({ length: 252 }, () => 150_000);
      setBaselRes(
        await generateBaselPack({
          book_name: 'Treasury & Fixed Income Book',
          realized_losses: losses,
          predicted_vars: vars,
          confidence: 0.99,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Basel pack generation failed.');
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.16em] text-accent">
              <Building2 className="h-3.5 w-3.5" />
              Enterprise Institutional Suite · Side-by-Side Quant &amp; Risk Stack
            </div>
            <h1 className="mt-1 text-xl font-semibold text-ink">
              Buy-Side, Sell-Side &amp; Bank / Treasury Readiness
            </h1>
            <p className="mt-1 max-w-3xl text-xs text-ink/60">
              Deploy in your private VPC via Helm (<code className="text-ink/80">deploy/helm/spectra-enterprise</code>), enforce SSO/RBAC &amp; Maker-Checker governance, run SR 11-7 Model Cards &amp; EOD batch VaR, stage FIX 4.2/4.4/5.0 orders, and reconcile read-only custody feeds.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] text-emerald-300">
            <Server className="h-3.5 w-3.5" />
            VPC / Helm Ready
          </span>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-ink/[0.07] pt-3">
          {(
            [
              { id: 'phase1', label: 'Phase 1: Security, RBAC & Maker-Checker' },
              { id: 'phase2', label: 'Phase 2: SR 11-7 Model Cards & EOD Batch' },
              { id: 'phase3', label: 'Phase 3: FIX Gateway, Mandate & Sleeves' },
              { id: 'phase4', label: 'Phase 4: Custody Recon & Basel Pack' },
            ] as { id: PhaseTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setPhase(t.id)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition',
                phase === t.id
                  ? 'bg-accent text-onaccent shadow-glow'
                  : 'text-ink/65 hover:bg-ink/[0.05] hover:text-ink',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* PHASE 1 */}
      {phase === 'phase1' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <KeyRound className="h-4 w-4 text-accent" />
              Granular Enterprise RBAC &amp; SSO / KMS
            </div>
            {rbac ? (
              <>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {rbac.roles.map((r) => (
                    <div key={r.role} className="rounded-xl border border-ink/[0.07] bg-canvas/50 p-3">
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
                <div className="rounded-xl border border-ink/[0.07] bg-canvas/40 p-3 text-[11px] text-ink/65 space-y-1">
                  <div><strong>SSO Protocols:</strong> {rbac.sso_protocols_supported.join(', ').toUpperCase()} ({rbac.idp_presets.join(', ')})</div>
                  <div><strong>KMS / Vault:</strong> {rbac.kms_providers.join(', ')}</div>
                </div>
              </>
            ) : (
              <div className="text-xs text-ink/50">Loading RBAC matrix...</div>
            )}
          </div>

          <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Maker-Checker Promotion &amp; SIEM Audit Export
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
              <label className="text-ink/70">
                Requester (Maker)
                <input value={requesterId} onChange={(e) => setRequesterId(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/70">
                Approver (Checker)
                <input value={approverId} onChange={(e) => setApproverId(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/70">
                Approver Role
                <select value={approverRole} onChange={(e) => setApproverRole(e.target.value as EnterpriseRole)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink">
                  <option value="portfolio_manager">Portfolio Manager</option>
                  <option value="risk_officer">Risk Officer</option>
                  <option value="quant_researcher">Quant Researcher (Blocked)</option>
                </select>
              </label>
              <label className="flex items-center gap-2 pt-5 text-xs text-ink/75">
                <input type="checkbox" checked={holdoutPassed} onChange={(e) => setHoldoutPassed(e.target.checked)} />
                Holdout Vault Passed
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void handleMakerChecker()} className="btn-primary px-3 py-1.5 text-xs">
                Evaluate Maker-Checker Gate
              </button>
              <button type="button" onClick={() => void handleSiemExport()} className="rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink hover:border-accent/40">
                Export Tamper-Evident SIEM (CEF)
              </button>
            </div>
            {makerResult && (
              <div className={cn('rounded-xl border p-3 text-xs', makerResult.approved ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-rose-500/30 bg-rose-500/10')}>
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  {makerResult.approved ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <XCircle className="h-4 w-4 text-rose-400" />}
                  {makerResult.status}
                </div>
                {makerResult.reasons.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 text-[11px] text-rose-200">
                    {makerResult.reasons.map((r) => <li key={r}>{r}</li>)}
                  </ul>
                )}
                <div className="mt-1 font-mono text-[10px] text-ink/55">SHA-256: {makerResult.attestation_sha256.slice(0, 32)}...</div>
              </div>
            )}
            {siemResult && (
              <pre className="max-h-32 overflow-auto rounded-xl border border-ink/10 bg-black/50 p-3 font-mono text-[10px] text-emerald-300">
                {siemResult.cef_records.join('\n')}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* PHASE 2 */}
      {phase === 'phase2' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <FileCheck2 className="h-4 w-4 text-accent" />
              SR 11-7 Model Risk Card Validator
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
              <label className="text-ink/70">
                Model Owner (Quant)
                <input value={modelOwner} onChange={(e) => setModelOwner(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
              <label className="text-ink/70">
                Independent Validator
                <input value={modelValidator} onChange={(e) => setModelValidator(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              </label>
            </div>
            <button type="button" onClick={() => void handleModelCard()} className="btn-primary px-3 py-1.5 text-xs">
              Validate SR 11-7 Model Card
            </button>
            {modelCardRes && (
              <div className={cn('rounded-xl border p-3 text-xs', modelCardRes.compliant_sr11_7 ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-rose-500/30 bg-rose-500/10')}>
                <div className="font-semibold text-ink">
                  {modelCardRes.compliant_sr11_7 ? 'SR 11-7 Compliant · Signed Off' : 'Validation Findings Detected'}
                </div>
                <div className="mt-1 text-[11px] text-ink/70">OOS Sharpe: {modelCardRes.oos_sharpe}</div>
                {modelCardRes.findings.map((f) => <div key={f} className="mt-1 text-[11px] text-rose-300">{f}</div>)}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Play className="h-4 w-4 text-sky-400" />
              Automated EOD Batch Risk &amp; Alert Dispatch
            </div>
            <label className="block text-xs text-ink/70">
              1D 99% VaR Limit (USD)
              <input type="number" value={varLimitUsd} onChange={(e) => setVarLimitUsd(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
            </label>
            <button type="button" onClick={() => void handleEodBatch()} className="btn-primary px-3 py-1.5 text-xs">
              Run Nightly EOD Risk Batch
            </button>
            {eodResult && (
              <div className="rounded-xl border border-ink/10 bg-canvas/50 p-3.5 text-xs space-y-1.5 font-mono">
                <div>NAV: {formatCurrency(eodResult.nav_usd)}</div>
                <div>1D 99% VaR: {formatCurrency(eodResult.var_99_1d_usd)} · CVaR: {formatCurrency(eodResult.cvar_99_1d_usd)}</div>
                <div className={eodResult.breached ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                  {eodResult.alert_payloads.slack_text}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PHASE 3 */}
      {phase === 'phase3' && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Network className="h-4 w-4 text-accent" />
              FIX Protocol Order Staging
            </div>
            <select value={fixVersion} onChange={(e) => setFixVersion(e.target.value as '4.2' | '4.4' | '5.0')} className="w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink">
              <option value="4.2">FIX 4.2</option>
              <option value="4.4">FIX 4.4</option>
              <option value="5.0">FIX 5.0 (FIXT.1.1)</option>
            </select>
            <button type="button" onClick={() => void handleStageFix()} className="btn-primary w-full py-1.5 text-xs">
              Generate FIX NewOrderSingle (35=D)
            </button>
            {fixResult && (
              <pre className="overflow-auto rounded-xl border border-ink/10 bg-black/50 p-2.5 font-mono text-[10px] text-sky-300">
                {fixResult.messages[0]?.fix_message_readable}
              </pre>
            )}
          </div>

          <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              Pre-Trade Mandate &amp; Restricted List
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <input value={mandateSymbol} onChange={(e) => setMandateSymbol(e.target.value.toUpperCase())} placeholder="Symbol" className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
              <input type="number" value={orderNotional} onChange={(e) => setOrderNotional(Number(e.target.value))} placeholder="Notional $" className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
            </div>
            <button type="button" onClick={() => void handleMandateCheck()} className="btn-primary w-full py-1.5 text-xs">
              Run Mandate Compliance Check
            </button>
            {mandateResult && (
              <div className={cn('rounded-xl border p-3 text-xs', mandateResult.verdict === 'APPROVED' ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-rose-500/30 bg-rose-500/10')}>
                <div className="font-semibold text-ink">{mandateResult.verdict}</div>
                {mandateResult.breaches.map((b) => <div key={b} className="mt-1 text-[11px] text-rose-300">{b}</div>)}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Scale className="h-4 w-4 text-emerald-400" />
              Multi-Sleeve Pro-Rata Allocator
            </div>
            <input type="number" value={splitShares} onChange={(e) => setSplitShares(Number(e.target.value))} className="w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink" />
            <button type="button" onClick={() => void handleSplitSleeves()} className="btn-primary w-full py-1.5 text-xs">
              Split Across Fund Sleeves
            </button>
            {splitResult && (
              <div className="space-y-1.5 font-mono text-[11px]">
                {splitResult.allocations.map((a) => (
                  <div key={a.account_id} className="flex justify-between rounded bg-canvas/50 px-2.5 py-1">
                    <span>{a.account_name}</span>
                    <span className="text-sky-300">{a.allocated_shares} sh ({a.weight_pct.toFixed(1)}%)</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PHASE 4 */}
      {phase === 'phase4' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Landmark className="h-4 w-4 text-accent" />
              Read-Only Custody &amp; Treasury Reconciliation
            </div>
            <select value={custodyFeed} onChange={(e) => setCustodyFeed(e.target.value)} className="w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink">
              <option value="ISO_20022_camt053">ISO 20022 (camt.053 Cash Statement)</option>
              <option value="SWIFT_MT940">SWIFT MT940 End-of-Day</option>
              <option value="FIX_DROP_COPY">FIX Drop-Copy Positions</option>
            </select>
            <button type="button" onClick={() => void handleCustodyReconcile()} className="btn-primary px-3 py-1.5 text-xs">
              Reconcile Custody Statement (Read-Only)
            </button>
            {custodyRes && (
              <div className="space-y-1.5 font-mono text-[11px]">
                <div className="text-ink/70">Feed: {custodyRes.feed_format} · Breaks: {custodyRes.break_count}</div>
                {custodyRes.rows.map((r) => (
                  <div key={`${r.account}-${r.symbol_or_ccy}`} className="flex justify-between rounded bg-canvas/50 px-3 py-1.5">
                    <span>{r.account} · {r.symbol_or_ccy}</span>
                    <span className={r.status === 'BREAK' ? 'text-rose-400' : 'text-emerald-400'}>
                      {r.status} (Δ {r.variance})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Basel Traffic-Light &amp; Kupiec / Christoffersen Pack
            </div>
            <button type="button" onClick={() => void handleBaselPack()} className="btn-primary px-3 py-1.5 text-xs">
              Generate 252-Day Basel Regulatory Pack
            </button>
            {baselRes && (
              <div className="rounded-xl border border-ink/10 bg-canvas/50 p-3.5 font-mono text-xs space-y-1">
                <div>Book: {baselRes.book_name}</div>
                <div>Basel Traffic Light: <span className="font-semibold text-emerald-400">{baselRes.basel_zone}</span></div>
                <div>Exceptions: {baselRes.exceptions} / {baselRes.observations} ({(baselRes.exception_rate * 100).toFixed(2)}%)</div>
                <div>Kupiec p-value: {baselRes.kupiec_p_value.toFixed(4)} · Christoffersen p-value: {baselRes.christoffersen_p_value.toFixed(4)}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
