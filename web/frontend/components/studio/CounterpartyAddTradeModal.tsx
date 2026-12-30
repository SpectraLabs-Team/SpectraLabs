'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { CounterpartyTradeInput, DerivativeInstrument } from '@/lib/counterpartyRisk';

interface CounterpartyAddTradeModalProps {
  open: boolean;
  onClose: () => void;
  nextIndex: number;
  defaultMporDays: 5 | 10 | 20;
  onSubmit: (trade: CounterpartyTradeInput) => void;
}

const INSTRUMENTS: { value: DerivativeInstrument; label: string }[] = [
  { value: 'interest_rate_swap', label: 'Interest Rate Swap' },
  { value: 'fx_forward', label: 'FX Forward' },
  { value: 'equity_swap', label: 'Equity Swap' },
  { value: 'credit_default_swap', label: 'Credit Default Swap' },
  { value: 'commodity_swap', label: 'Commodity Swap' },
];

const RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB+', 'BB', 'B', 'CCC'];

export function CounterpartyAddTradeModal({
  open,
  onClose,
  nextIndex,
  defaultMporDays,
  onSubmit,
}: CounterpartyAddTradeModalProps) {
  const [name, setName] = useState(`Counterparty ${nextIndex}`);
  const [sector, setSector] = useState('Financials');
  const [rating, setRating] = useState('A');
  const [instrument, setInstrument] = useState<DerivativeInstrument>('interest_rate_swap');
  const [notionalM, setNotionalM] = useState('25');
  const [mtmM, setMtmM] = useState('1.5');
  const [volPct, setVolPct] = useState('15');
  const [maturityYears, setMaturityYears] = useState('5');
  const [pdPct, setPdPct] = useState('1.2');
  const [lgdPct, setLgdPct] = useState('45');
  const [wwrRho, setWwrRho] = useState('0.15');
  const [collateralM, setCollateralM] = useState('1.0');
  const [nettingEnabled, setNettingEnabled] = useState(true);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const idNum = nextIndex;
    const notional = Math.max(0.1, Number(notionalM) || 10) * 1e6;
    const mtm = (Number(mtmM) || 0) * 1e6;
    const vol = Math.max(0.01, (Number(volPct) || 15) / 100);
    const mat = Math.max(0.25, Number(maturityYears) || 5);
    const pd = Math.min(1, Math.max(0.0001, (Number(pdPct) || 1.2) / 100));
    const lgd = Math.min(1, Math.max(0.05, (Number(lgdPct) || 45) / 100));
    const rho = Math.min(0.95, Math.max(-0.95, Number(wwrRho) || 0));
    const collateral = Math.max(0, Number(collateralM) || 0) * 1e6;

    onSubmit({
      trade_id: `TRD-${idNum}`,
      counterparty_id: `CP-${idNum}`,
      counterparty_name: name.trim() || `Counterparty ${idNum}`,
      sector: sector.trim() || 'Financials',
      rating,
      netting_set_id: `NS-${idNum}`,
      instrument_type: instrument,
      notional,
      mtm,
      annualized_volatility: vol,
      maturity_years: mat,
      counterparty_pd_12m: pd,
      counterparty_lgd: lgd,
      wrong_way_correlation: rho,
      collateral: {
        netting_enabled: nettingEnabled,
        posted_collateral: collateral,
        csa_threshold: 0,
        mta: 250_000,
        independent_amount: 0,
        mpor_days: defaultMporDays,
      },
      data_origin: 'user_input',
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ccr-add-trade-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xl dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-ink/[0.08] pb-3 dark:border-ink/15">
          <div>
            <h3 id="ccr-add-trade-title" className="text-sm font-semibold text-ink">
              Add OTC Derivative Trade
            </h3>
            <p className="text-[11px] text-ink/55">
              Adds a new netting set and re-runs Monte Carlo exposure analysis.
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
              <span className="text-ink/70">Counterparty Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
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
              <span className="text-ink/70">Instrument</span>
              <select
                value={instrument}
                onChange={(e) => setInstrument(e.target.value as DerivativeInstrument)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs text-ink dark:bg-zinc-950"
              >
                {INSTRUMENTS.map((i) => (
                  <option key={i.value} value={i.value}>
                    {i.label}
                  </option>
                ))}
              </select>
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
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="block text-xs">
              <span className="text-ink/70">Notional ($M)</span>
              <input
                type="number"
                step="0.5"
                min="0.1"
                value={notionalM}
                onChange={(e) => setNotionalM(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">MtM ($M)</span>
              <input
                type="number"
                step="0.1"
                value={mtmM}
                onChange={(e) => setMtmM(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">Vol (%)</span>
              <input
                type="number"
                step="1"
                min="1"
                max="150"
                value={volPct}
                onChange={(e) => setVolPct(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">Maturity (Y)</span>
              <input
                type="number"
                step="0.5"
                min="0.25"
                max="30"
                value={maturityYears}
                onChange={(e) => setMaturityYears(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="block text-xs">
              <span className="text-ink/70">PD 12m (%)</span>
              <input
                type="number"
                step="0.1"
                min="0.01"
                max="100"
                value={pdPct}
                onChange={(e) => setPdPct(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">LGD (%)</span>
              <input
                type="number"
                step="1"
                min="5"
                max="100"
                value={lgdPct}
                onChange={(e) => setLgdPct(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">WWR ρ</span>
              <input
                type="number"
                step="0.05"
                min="-0.9"
                max="0.9"
                value={wwrRho}
                onChange={(e) => setWwrRho(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="text-ink/70">CSA ($M)</span>
              <input
                type="number"
                step="0.25"
                min="0"
                value={collateralM}
                onChange={(e) => setCollateralM(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
              />
            </label>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-ink/75">
            <input
              type="checkbox"
              checked={nettingEnabled}
              onChange={(e) => setNettingEnabled(e.target.checked)}
              className="rounded border-ink/20"
            />
            ISDA Close-Out Netting Enabled
          </label>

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
              Add Trade &amp; Run
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
