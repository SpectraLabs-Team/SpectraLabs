'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { SpreadPositionInput } from '@/lib/creditSpreadRisk';

interface CreditSpreadAddBondModalProps {
  open: boolean;
  onClose: () => void;
  nextIndex: number;
  onSubmit: (position: SpreadPositionInput) => void;
}

const RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC'];

export function CreditSpreadAddBondModal({
  open,
  onClose,
  nextIndex,
  onSubmit,
}: CreditSpreadAddBondModalProps) {
  const [issuer, setIssuer] = useState(`Corporate Issuer ${nextIndex}`);
  const [sector, setSector] = useState('Technology');
  const [rating, setRating] = useState('BBB');
  const [marketValueM, setMarketValueM] = useState('5.0');
  const [oasBps, setOasBps] = useState('145');
  const [spreadDuration, setSpreadDuration] = useState('4.5');
  const [maturityYears, setMaturityYears] = useState('5.0');
  const [convexity, setConvexity] = useState('22');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const idNum = nextIndex;
    const mv = Math.max(0.1, Number(marketValueM) || 5) * 1e6;
    const oas = Math.max(0, Number(oasBps) || 145);
    const dur = Math.max(0.1, Number(spreadDuration) || 4.5);
    const mat = Math.max(0.25, Number(maturityYears) || 5);
    const conv = Math.max(0, Number(convexity) || 0);

    onSubmit({
      instrument_id: `BOND-${idNum}`,
      issuer: issuer.trim() || `Corporate Issuer ${idNum}`,
      sector: sector.trim() || 'Technology',
      rating,
      market_value: mv,
      notional: mv,
      current_oas_bps: oas,
      spread_duration: dur,
      maturity_years: mat,
      spread_convexity: conv,
      historical_oas_bps: [],
      data_origin: 'user_input',
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csr-add-bond-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xl dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-ink/[0.08] pb-3 dark:border-ink/15">
          <div>
            <h3 id="csr-add-bond-title" className="text-sm font-semibold text-ink">
              Add Fixed-Income Bond Position
            </h3>
            <p className="text-[11px] text-ink/55">
              Appends the bond and re-runs CS01, Spread VaR/CVaR, and shock ladder analysis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-ink/60 hover:bg-ink/[0.06] hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="text-ink/70">Issuer / Bond Name</span>
              <input
                type="text"
                value={issuer}
                onChange={(e) => setIssuer(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs text-ink dark:bg-zinc-950"
                required
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">Sector</span>
              <input
                type="text"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs text-ink dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">Credit Rating</span>
              <select
                value={rating}
                onChange={(e) => setRating(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs text-ink dark:bg-zinc-950"
              >
                {RATINGS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">Market Value ($M)</span>
              <input
                type="number"
                step="0.5"
                min="0.1"
                value={marketValueM}
                onChange={(e) => setMarketValueM(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="block text-xs">
              <span className="text-ink/70">OAS (bps)</span>
              <input
                type="number"
                step="5"
                min="0"
                value={oasBps}
                onChange={(e) => setOasBps(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">Spread Dur (Y)</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={spreadDuration}
                onChange={(e) => setSpreadDuration(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">Maturity (Y)</span>
              <input
                type="number"
                step="0.5"
                min="0.25"
                value={maturityYears}
                onChange={(e) => setMaturityYears(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">Convexity</span>
              <input
                type="number"
                step="1"
                min="0"
                value={convexity}
                onChange={(e) => setConvexity(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-ink/[0.08] pt-3 dark:border-ink/15">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink/70 hover:bg-ink/[0.05] hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600"
            >
              Add Bond &amp; Run
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
