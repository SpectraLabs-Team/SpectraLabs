import { request } from './api';

export type EnterpriseRole =
  | 'quant_researcher'
  | 'portfolio_manager'
  | 'risk_officer'
  | 'compliance_auditor';

export interface RbacRolesResponse {
  roles: {
    role: EnterpriseRole;
    display_name: string;
    permissions: string[];
  }[];
  sso_protocols_supported: string[];
  idp_presets: string[];
  kms_providers: string[];
}

export interface MakerCheckerResult {
  approved: boolean;
  status: string;
  strategy_id: string;
  strategy_name: string;
  reasons: string[];
  attestation_sha256: string;
  evaluated_at: string;
}

export interface SiemExportResult {
  destination: string;
  format: string;
  event_count: number;
  head_chain_sha256: string;
  cef_records: string[];
}

export interface ModelCardValidationResult {
  compliant_sr11_7: boolean;
  model_name: string;
  version: string;
  oos_sharpe: number;
  findings: string[];
  signed_off_at: string;
}

export interface EodBatchResult {
  book_name: string;
  run_at: string;
  nav_usd: number;
  var_99_1d_usd: number;
  cvar_99_1d_usd: number;
  var_limit_usd: number;
  breached: boolean;
  alert_payloads: {
    slack_text: string;
    pagerduty_severity: string;
  };
}

export interface FixStageResult {
  staged_count: number;
  messages: {
    cl_ord_id: string;
    symbol: string;
    fix_version: string;
    checksum: string;
    fix_message_readable: string;
  }[];
}

export interface MandateComplianceResult {
  verdict: 'APPROVED' | 'REJECTED';
  breaches: string[];
  metrics: {
    post_single_name_pct: number;
    post_sector_pct: number;
    post_gross_leverage: number;
    adv_participation_pct: number;
  };
}

export interface AllocationSplitResult {
  symbol: string;
  total_shares: number;
  reconciled_sum: number;
  allocations: {
    account_id: string;
    account_name: string;
    nav_usd: number;
    weight_pct: number;
    allocated_shares: number;
  }[];
}

export interface CustodyReconcileResult {
  feed_format: string;
  read_only: boolean;
  total_items: number;
  break_count: number;
  rows: {
    account: string;
    symbol_or_ccy: string;
    internal_value: number;
    custody_value: number;
    variance: number;
    status: 'MATCHED' | 'BREAK';
  }[];
}

export interface BaselPackResult {
  book_name: string;
  generated_at: string;
  observations: number;
  exceptions: number;
  exception_rate: number;
  expected_rate: number;
  basel_zone: string;
  kupiec_p_value: number;
  christoffersen_p_value: number;
}

export interface EnterpriseIntegrationStatus {
  status: 'configured' | 'not_configured' | 'export_only' | 'staging_only' | 'manual_import';
  detail: string;
}

export interface EnterpriseStatusResponse {
  evaluated_at: string;
  integrations: {
    database: EnterpriseIntegrationStatus;
    sso: EnterpriseIntegrationStatus;
    kms: EnterpriseIntegrationStatus;
    siem: EnterpriseIntegrationStatus;
    fix_gateway: EnterpriseIntegrationStatus;
    custody_feed: EnterpriseIntegrationStatus;
  };
}

export type ApprovalStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'executed'
  | 'failed';

export interface ApprovalRequestRecord {
  id: string;
  category: string;
  title: string;
  resource_id: string;
  summary: string;
  maker_email: string;
  maker_role: EnterpriseRole;
  status: ApprovalStatus;
  created_at: string;
  checker_email: string | null;
  checker_role: EnterpriseRole | null;
  decision_note: string | null;
  decided_at: string | null;
  executed_at: string | null;
  attestation_sha256: string;
}

export async function fetchEnterpriseStatus(): Promise<EnterpriseStatusResponse> {
  return request<EnterpriseStatusResponse>('/api/v1/enterprise/status');
}

export async function fetchEnterpriseApprovals(): Promise<{ requests: ApprovalRequestRecord[] }> {
  return request<{ requests: ApprovalRequestRecord[] }>('/api/v1/enterprise/approvals');
}

export async function createEnterpriseApproval(payload: {
  category: string;
  title: string;
  resource_id: string;
  summary: string;
  maker_email: string;
  maker_role: EnterpriseRole;
  submit_immediately: boolean;
}): Promise<{ request: ApprovalRequestRecord }> {
  return request<{ request: ApprovalRequestRecord }>('/api/v1/enterprise/approvals', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function decideEnterpriseApproval(
  id: string,
  payload: {
    checker_email: string;
    checker_role: EnterpriseRole;
    decision: 'approve' | 'reject';
    note?: string;
  },
): Promise<{ request: ApprovalRequestRecord }> {
  return request<{ request: ApprovalRequestRecord }>(`/api/v1/enterprise/approvals/${id}/decision`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitEnterpriseApproval(id: string): Promise<{ request: ApprovalRequestRecord }> {
  return request<{ request: ApprovalRequestRecord }>(`/api/v1/enterprise/approvals/${id}/submit`, {
    method: 'POST',
  });
}

export async function executeEnterpriseApproval(id: string): Promise<{ request: ApprovalRequestRecord }> {
  return request<{ request: ApprovalRequestRecord }>(`/api/v1/enterprise/approvals/${id}/execute`, {
    method: 'POST',
  });
}

export async function fetchEnterpriseRbac(): Promise<RbacRolesResponse> {
  return request<RbacRolesResponse>('/api/v1/enterprise/rbac/roles');
}

export async function checkMakerChecker(payload: Record<string, unknown>): Promise<MakerCheckerResult> {
  return request<MakerCheckerResult>('/api/v1/enterprise/approvals/check', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function exportSiemCef(payload: Record<string, unknown>): Promise<SiemExportResult> {
  return request<SiemExportResult>('/api/v1/enterprise/audit/siem', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function validateModelCard(payload: Record<string, unknown>): Promise<ModelCardValidationResult> {
  return request<ModelCardValidationResult>('/api/v1/enterprise/model-cards/validate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function runEodBatch(payload: Record<string, unknown>): Promise<EodBatchResult> {
  return request<EodBatchResult>('/api/v1/enterprise/eod-batch/run', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function stageFixOrders(payload: Record<string, unknown>): Promise<FixStageResult> {
  return request<FixStageResult>('/api/v1/enterprise/fix/stage', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function checkMandateCompliance(payload: Record<string, unknown>): Promise<MandateComplianceResult> {
  return request<MandateComplianceResult>('/api/v1/enterprise/compliance/check', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function splitSleeveAllocations(payload: Record<string, unknown>): Promise<AllocationSplitResult> {
  return request<AllocationSplitResult>('/api/v1/enterprise/allocations/split', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function reconcileCustody(payload: Record<string, unknown>): Promise<CustodyReconcileResult> {
  return request<CustodyReconcileResult>('/api/v1/enterprise/reconcile/custody', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function generateBaselPack(payload: Record<string, unknown>): Promise<BaselPackResult> {
  return request<BaselPackResult>('/api/v1/enterprise/regulatory/basel-pack', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
