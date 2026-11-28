'use client';

import React, { memo, useEffect, useRef } from 'react';

export interface TradingViewWidgetProps {
  symbol: string;
  theme?: 'dark' | 'light';
  interval?: string;
  className?: string;
  height?: number | string;
  hideSideToolbar?: boolean;
}

export function toTradingViewSymbol(symbol: string): string {
  const s = symbol.toUpperCase().trim();

  // Crypto pairs (Coinbase / Binance live feed)
  if (s.includes('SOL')) return 'COINBASE:SOLUSD';
  if (s.includes('BTC')) return 'COINBASE:BTCUSD';
  if (s.includes('ETH')) return 'COINBASE:ETHUSD';
  if (s.includes('DOGE')) return 'COINBASE:DOGEUSD';
  if (s.includes('AVAX')) return 'COINBASE:AVAXUSD';
  if (s.includes('LINK')) return 'COINBASE:LINKUSD';
  if (s.includes('LTC')) return 'COINBASE:LTCUSD';
  if (s.includes('ADA')) return 'COINBASE:ADAUSD';

  // Specific NYSE Stocks
  if (
    [
      'ORCL',
      'IBM',
      'DIS',
      'JNJ',
      'JPM',
      'V',
      'PG',
      'UNH',
      'HD',
      'BAC',
      'XOM',
      'CVX',
      'WMT',
      'KO',
      'PEP',
      'PFE',
      'ABT',
      'NKE',
      'MCD',
      'CRM',
      'BA',
      'GE',
      'GS',
      'MS',
      'C',
      'BMY',
      'T',
      'VZ',
      'UBER',
    ].includes(s)
  ) {
    return `NYSE:${s}`;
  }

  // Specific AMEX / Arca ETFs
  if (['SPY', 'IWM', 'GLD', 'VXX', 'DIA', 'XLF', 'XLE', 'XLK'].includes(s)) {
    return `AMEX:${s}`;
  }

  // Specific NASDAQ Stocks & ETFs
  if (
    [
      'AAPL',
      'MSFT',
      'NVDA',
      'TSLA',
      'AMZN',
      'GOOGL',
      'GOOG',
      'META',
      'QQQ',
      'AMD',
      'ARM',
      'COIN',
      'MSTR',
      'SMCI',
      'PLTR',
      'NFLX',
      'INTC',
    ].includes(s)
  ) {
    return `NASDAQ:${s}`;
  }

  // If already formatted with exchange prefix (e.g. "NASDAQ:AAPL")
  if (s.includes(':')) return s;

  // Default to NASDAQ
  return `NASDAQ:${s}`;
}

export const TradingViewWidget = memo(function TradingViewWidget({
  symbol,
  theme = 'dark',
  interval = 'D',
  className = '',
  height = 620,
  hideSideToolbar = false,
}: TradingViewWidgetProps) {
  const tvSymbol = toTradingViewSymbol(symbol);
  const tvInterval =
    interval === '1Min'
      ? '1'
      : interval === '5Min'
      ? '5'
      : interval === '15Min'
      ? '15'
      : interval === '1Hour'
      ? '60'
      : interval === '1Week'
      ? 'W'
      : interval === '1Month'
      ? 'M'
      : 'D';

  const configJson = JSON.stringify({
    autosize: true,
    symbol: tvSymbol,
    interval: tvInterval,
    timezone: 'exchange',
    theme: theme === 'dark' ? 'dark' : 'light',
    style: '1',
    locale: 'en',
    enable_publishing: false,
    allow_symbol_change: true,
    calendar: false,
    hide_top_toolbar: false,
    hide_legend: false,
    hide_side_toolbar: hideSideToolbar,
    save_image: true,
    withdateranges: true,
    hide_volume: false,
    backgroundColor: theme === 'dark' ? '#0b0f19' : '#ffffff',
    gridColor: theme === 'dark' ? 'rgba(242, 242, 242, 0.06)' : 'rgba(0, 0, 0, 0.06)',
    studies: ['STD;SMA'],
    support_host: 'https://www.tradingview.com',
  });

  const iframeRef = useRef<HTMLIFrameElement>(null);

  const srcDoc = `<!DOCTYPE html><html><head><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:${theme === 'dark' ? '#0b0f19' : '#ffffff'};}</style></head><body></body></html>`;

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    const mountWidget = () => {
      const doc = iframe.contentDocument;
      if (!doc || !doc.body) return;
      doc.body.innerHTML = '';

      const container = doc.createElement('div');
      container.className = 'tradingview-widget-container';
      container.style.width = '100%';
      container.style.height = '100%';

      const widgetHolder = doc.createElement('div');
      widgetHolder.className = 'tradingview-widget-container__widget';
      widgetHolder.style.width = '100%';
      widgetHolder.style.height = '100%';
      container.appendChild(widgetHolder);

      const script = doc.createElement('script');
      script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
      script.type = 'text/javascript';
      script.async = true;
      script.text = configJson;
      container.appendChild(script);

      doc.body.appendChild(container);
    };

    iframe.addEventListener('load', mountWidget);
    if (iframe.contentDocument?.readyState === 'complete') {
      mountWidget();
    }
    return () => {
      iframe.removeEventListener('load', mountWidget);
    };
  }, [configJson, theme]);

  return (
    <div
      className={`tradingview-widget-container relative w-full rounded-2xl overflow-hidden border border-ink/10 shadow-sm ${className}`}
      style={{
        height: typeof height === 'number' ? `${height}px` : height,
        minHeight: '520px',
        width: '100%',
      }}
    >
      <iframe
        ref={iframeRef}
        title={`TradingView advanced chart for ${tvSymbol}`}
        srcDoc={srcDoc}
        sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        className="h-full w-full border-0"
      />
    </div>
  );
});
