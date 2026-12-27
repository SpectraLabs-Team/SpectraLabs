import type { AlpacaOrder, AlpacaPosition } from '@/lib/alpaca';
import type { StudioTab } from '../StudioShell';

// Default initial watchlist symbols
export const INITIAL_WATCHLIST = ['SOL/USD', 'AAPL', 'MSFT', 'NVDA', 'TSLA', 'SPY', 'AMZN', 'GOOGL', 'META'];

export interface SandboxState {
  cash: number;
  positions: AlpacaPosition[];
  orders: AlpacaOrder[];
}

export const DEFAULT_SANDBOX: SandboxState = {
  cash: 100_000,
  positions: [
    {
      asset_id: 'sb-pos-1',
      symbol: 'AAPL',
      exchange: 'NASDAQ',
      asset_class: 'us_equity',
      avg_entry_price: '182.50',
      qty: '50',
      side: 'long',
      market_value: '9250.00',
      cost_basis: '9125.00',
      unrealized_pl: '125.00',
      unrealized_plpc: '0.0137',
      current_price: '185.00',
    },
    {
      asset_id: 'sb-pos-2',
      symbol: 'NVDA',
      exchange: 'NASDAQ',
      asset_class: 'us_equity',
      avg_entry_price: '175.00',
      qty: '20',
      side: 'long',
      market_value: '3600.00',
      cost_basis: '3500.00',
      unrealized_pl: '100.00',
      unrealized_plpc: '0.0285',
      current_price: '180.00',
    },
  ],
  orders: [
    {
      id: 'sb-ord-1',
      client_order_id: 'sl-demo-initial',
      created_at: new Date(Date.now() - 3600_000 * 4).toISOString(),
      symbol: 'AAPL',
      qty: '50',
      filled_qty: '50',
      filled_avg_price: '182.50',
      type: 'market',
      side: 'buy',
      time_in_force: 'day',
      status: 'filled',
    },
    {
      id: 'sb-ord-2',
      client_order_id: 'sl-demo-nvda',
      created_at: new Date(Date.now() - 3600_000 * 2).toISOString(),
      symbol: 'NVDA',
      qty: '20',
      filled_qty: '20',
      filled_avg_price: '175.00',
      type: 'market',
      side: 'buy',
      time_in_force: 'day',
      status: 'filled',
    },
  ],
};

export type BottomTab = 'positions' | 'open-orders' | 'history' | 'performance' | 'gap';

export interface PaperLabProps {
  onNavigateTab?: (tab: StudioTab) => void;
}
