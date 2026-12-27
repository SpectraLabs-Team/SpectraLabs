'use client';

import { useCallback, useEffect, useState } from 'react';

export type LiveBrokerProvider = 'groww' | 'alpaca' | 'zerodha' | 'dhan';

export function isLiveProviderAvailable(broker: LiveBrokerProvider): boolean {
  return broker === 'groww';
}

export interface LiveAccountState {
  connected: boolean;
  tradingMode: 'paper' | 'live';
  broker: LiveBrokerProvider;
  accountLabel: string;
  agreementAccepted: boolean;
  agreementVersion: string;
  acceptedAt: string | null;
  acknowledgedNoAdvice: boolean;
  acknowledgedNoLossLiability: boolean;
}

export const LIVE_AGREEMENT_VERSION = '2026-12-15-v1';

export const LIVE_AGREEMENT_CLAUSES = [
  {
    title: '1. No Trading or Investment Advice',
    body: 'MathVest is a quantitative research and self-directed execution-routing software platform. Nothing in this platform—including backtests, signals, risk metrics, or AI summaries—constitutes investment, financial, legal, or tax advice, nor a recommendation to buy or sell any security.',
  },
  {
    title: '2. No Responsibility or Liability for Any Loss',
    body: 'MathVest Technologies Private Limited and MathVest are NOT responsible or liable for any trading losses, lost profits, slippage, partial fills, margin calls, broker API outages, network latency, or adverse market movements resulting from live account integration or order execution.',
  },
  {
    title: '3. Sole User Responsibility',
    body: 'You confirm that you are connecting your own brokerage account at your sole risk and discretion, and you assume full legal and financial responsibility for all orders, position sizes, and capital deployed in live trading.',
  },
];

const STORAGE_KEY = 'spectra_live_account_v1';
const EVENT_NAME = 'spectra:live-account-updated';

const DEFAULT_STATE: LiveAccountState = {
  connected: false,
  tradingMode: 'paper',
  broker: 'groww',
  accountLabel: '',
  agreementAccepted: false,
  agreementVersion: LIVE_AGREEMENT_VERSION,
  acceptedAt: null,
  acknowledgedNoAdvice: false,
  acknowledgedNoLossLiability: false,
};

function readStored(): LiveAccountState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<LiveAccountState>;
    return {
      ...DEFAULT_STATE,
      ...parsed,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function writeStored(next: LiveAccountState) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  } catch {
    // ignore storage errors
  }
}

export function brokerDisplayName(broker: LiveBrokerProvider): string {
  switch (broker) {
    case 'groww':
      return 'Groww Live';
    case 'alpaca':
      return 'Alpaca Live';
    case 'zerodha':
      return 'Zerodha Kite Live';
    case 'dhan':
      return 'DhanHQ Live';
  }
}

export function useLiveAccountConnection() {
  const [state, setState] = useState<LiveAccountState>(DEFAULT_STATE);

  useEffect(() => {
    queueMicrotask(() => setState(readStored()));
    const onUpdate = () => setState(readStored());
    window.addEventListener(EVENT_NAME, onUpdate);
    window.addEventListener('storage', onUpdate);
    return () => {
      window.removeEventListener(EVENT_NAME, onUpdate);
      window.removeEventListener('storage', onUpdate);
    };
  }, []);

  const connectLiveAccount = useCallback(
    (params: {
      broker: LiveBrokerProvider;
      accountLabel: string;
      acknowledgedNoAdvice: boolean;
      acknowledgedNoLossLiability: boolean;
    }) => {
      if (!params.acknowledgedNoAdvice || !params.acknowledgedNoLossLiability) {
        throw new Error('You must accept both the No Trading Advice and No Loss Liability clauses.');
      }
      const next: LiveAccountState = {
        connected: true,
        tradingMode: 'live',
        broker: params.broker,
        accountLabel: params.accountLabel.trim() || brokerDisplayName(params.broker),
        agreementAccepted: true,
        agreementVersion: LIVE_AGREEMENT_VERSION,
        acceptedAt: new Date().toISOString(),
        acknowledgedNoAdvice: true,
        acknowledgedNoLossLiability: true,
      };
      setState(next);
      writeStored(next);
    },
    [],
  );

  const setTradingMode = useCallback((mode: 'paper' | 'live') => {
    const cur = readStored();
    if (mode === 'live' && (!cur.connected || !cur.agreementAccepted)) {
      return false;
    }
    const next: LiveAccountState = { ...cur, tradingMode: mode };
    setState(next);
    writeStored(next);
    return true;
  }, []);

  const disconnectLiveAccount = useCallback(() => {
    const next: LiveAccountState = { ...DEFAULT_STATE };
    setState(next);
    writeStored(next);
  }, []);

  return {
    live: state,
    connectLiveAccount,
    setTradingMode,
    disconnectLiveAccount,
  };
}
