async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data && (data.error || data.message)) || `Request failed (${res.status})`);
  }
  return data as T;
}

export type IndianBrokerId = 'zerodha_kite' | 'dhan_hq';

export interface IndianBrokerStatus {
  execution_mode: 'paper' | 'live';
  zerodha_kite: {
    connected: boolean;
    masked_id: string | null;
    exchange: string;
  };
  dhan_hq: {
    connected: boolean;
    masked_id: string | null;
    exchange: string;
  };
  sebi_disclosure: string;
}

export interface IndianTaxBreakdown {
  stt: number;
  exchange_turnover_charge: number;
  sebi_turnover_charge: number;
  stamp_duty: number;
  gst: number;
  total_regulatory_costs: number;
}

export interface IndianOrderPreviewResponse {
  broker: string;
  symbol: string;
  side: string;
  qty: number;
  limit_price: number;
  turnover_inr: number;
  is_option: boolean;
  taxes: IndianTaxBreakdown;
  brokerage_inr: number;
  slippage_bps: number;
  estimated_slippage_inr: number;
  total_estimated_cost_inr: number;
  lot_size: number;
  sebi_disclosure: string;
}

export interface IndianOrderExecuteResponse {
  order_id?: string;
  client_order_id?: string;
  broker: string;
  status?: string;
  sebi_confirmed: boolean;
  taxes?: IndianTaxBreakdown;
  order?: {
    venue_order_id: string;
    status: string;
    avg_fill_price: number;
  };
}

export interface OptionChainStrike {
  strike: number;
  call_price: number;
  call_delta: number;
  call_gamma: number;
  call_theta: number;
  call_vega: number;
  put_price: number;
  put_delta: number;
  put_gamma: number;
  put_theta: number;
  put_vega: number;
  slippage_bps: number;
}

export interface OptionLegSpec {
  right: 'call' | 'put';
  side: 'buy' | 'sell';
  strike: number;
  premium: number;
  qty: number;
}

export interface MultiLegPayoffPoint {
  spot: number;
  pnl: number;
}

export interface IndianOptionChainResponse {
  underlying: string;
  spot: number;
  days_to_expiry: number;
  rate: number;
  volatility: number;
  chain: OptionChainStrike[];
  payoff: MultiLegPayoffPoint[] | null;
}

export interface IndianBrokerAccountSummary {
  broker: IndianBrokerId;
  connected: boolean;
  execution_mode: 'paper' | 'live';
  equity: number;
  available_cash: number;
  utilised_margin: number;
  currency: string;
  status: string;
  message: string;
}

export async function getIndianBrokerStatus(): Promise<IndianBrokerStatus> {
  return apiFetch<IndianBrokerStatus>('/api/engine/api/v1/broker/indian/status');
}

export async function getIndianBrokerAccount(broker: IndianBrokerId): Promise<IndianBrokerAccountSummary> {
  return apiFetch<IndianBrokerAccountSummary>(`/api/engine/api/v1/broker/indian/account?broker=${encodeURIComponent(broker)}`);
}

export async function triggerIndianKillSwitch(broker?: IndianBrokerId): Promise<{ ok: boolean; status: string; cancelled_orders: number; message: string }> {
  return apiFetch('/api/engine/api/v1/broker/indian/kill-switch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ broker }),
  });
}

export async function connectIndianBroker(
  broker: IndianBrokerId,
  keyId: string,
  accessToken: string,
): Promise<{ ok: boolean; broker: IndianBrokerId; hint: string }> {
  const res = await fetch('/api/paper/indian/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ broker, keyId, accessToken }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to connect BYOK broker.');
  }
  return data;
}

export async function disconnectIndianBroker(broker: IndianBrokerId): Promise<void> {
  const res = await fetch(`/api/paper/indian/connect?broker=${encodeURIComponent(broker)}`, {
    method: 'DELETE',
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to disconnect BYOK broker.');
  }
}

export async function previewIndianOrder(req: {
  broker: IndianBrokerId;
  symbol: string;
  side: 'buy' | 'sell';
  qty: number;
  price: number;
  spot?: number;
  days_to_expiry?: number;
}): Promise<IndianOrderPreviewResponse> {
  return apiFetch<IndianOrderPreviewResponse>('/api/engine/api/v1/broker/indian/order/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
}

export async function executeIndianOrder(req: {
  broker: IndianBrokerId;
  symbol: string;
  side: 'buy' | 'sell';
  qty: number;
  price: number;
  live: boolean;
  sebi_confirmed: boolean;
}): Promise<IndianOrderExecuteResponse> {
  return apiFetch<IndianOrderExecuteResponse>('/api/engine/api/v1/broker/indian/order/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
}

export async function fetchIndianOptionChain(req: {
  underlying: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY' | 'SENSEX';
  spot: number;
  days_to_expiry: number;
  volatility: number;
  strikes_each_side?: number;
  legs?: OptionLegSpec[];
}): Promise<IndianOptionChainResponse> {
  return apiFetch<IndianOptionChainResponse>('/api/engine/api/v1/broker/indian/options/chain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
}
