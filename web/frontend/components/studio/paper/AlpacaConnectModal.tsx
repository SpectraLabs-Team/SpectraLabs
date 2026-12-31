'use client';

import { useEffect, type FormEvent } from 'react';
import { Eye, EyeOff, ShieldCheck, Wallet, X } from 'lucide-react';
import { ErrorNote, Spinner } from '@/components/ui/primitives';

interface AlpacaConnectModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
  connectError: string | null;
  connecting: boolean;
  inputKeyId: string;
  onInputKeyIdChange: (v: string) => void;
  inputSecretKey: string;
  onInputSecretKeyChange: (v: string) => void;
  showSecret: boolean;
  onToggleShowSecret: () => void;
}

export function AlpacaConnectModal({
  open,
  onClose,
  onSubmit,
  connectError,
  connecting,
  inputKeyId,
  onInputKeyIdChange,
  inputSecretKey,
  onInputSecretKeyChange,
  showSecret,
  onToggleShowSecret,
}: AlpacaConnectModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Connect Alpaca Paper Account"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-ink/[0.08] bg-white p-6 text-ink shadow-2xl dark:border-ink/15 dark:bg-zinc-900">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded p-1 text-ink/55 hover:text-ink"
          aria-label="Close connect modal"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold">Connect Alpaca Paper Trading</h3>
            <p className="text-xs text-ink/55">Workspace AES-256 encrypted credential storage</p>
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs leading-relaxed text-ink/75">
          <span className="font-semibold text-emerald-900 dark:text-emerald-300">Paper Trading Keys Required:</span>{' '}
          Generate your keys in the{' '}
          <a
            href="https://app.alpaca.markets/paper/dashboard/overview"
            target="_blank"
            rel="noreferrer"
            className="font-medium underline hover:text-emerald-800 dark:hover:text-emerald-300"
          >
            Alpaca Paper Dashboard
          </a>
          . Key IDs usually start with <code className="font-mono font-bold text-emerald-900 dark:text-emerald-300">PK</code>. Live keys (<code className="font-mono text-loss">AK...</code>) cannot be used in paper mode.
        </div>

        {connectError && (
          <div className="mt-4">
            <ErrorNote>{connectError}</ErrorNote>
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-ink/55">
              Alpaca API Key ID
            </label>
            <input
              type="text"
              required
              value={inputKeyId}
              onChange={(e) => onInputKeyIdChange(e.target.value)}
              placeholder="e.g. PK0123456789ABCDEF"
              className="mt-1.5 w-full rounded-xl border border-ink/20 bg-white px-4 py-2.5 font-mono text-sm text-ink placeholder:text-ink/40 outline-none transition focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600/40 dark:bg-zinc-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-ink/55">
              Alpaca Secret Key
            </label>
            <div className="relative mt-1.5">
              <input
                type={showSecret ? 'text' : 'password'}
                required
                value={inputSecretKey}
                onChange={(e) => onInputSecretKeyChange(e.target.value)}
                placeholder="Your 40-character Alpaca paper secret key"
                className="w-full rounded-xl border border-ink/20 bg-white px-4 py-2.5 pr-10 font-mono text-sm text-ink placeholder:text-ink/40 outline-none transition focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600/40 dark:bg-zinc-950 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={onToggleShowSecret}
                className="absolute right-3 top-2.5 text-ink/55 hover:text-ink"
              >
                {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-ink/10 bg-ink/[0.04] px-4 py-2 text-xs font-semibold text-ink/70 hover:bg-ink/[0.07]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={connecting}
              className="flex items-center gap-2 rounded-xl bg-emerald-900 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-700 dark:hover:bg-emerald-600"
            >
              {connecting ? <Spinner className="h-3.5 w-3.5 text-white" /> : <ShieldCheck className="h-3.5 w-3.5" />}
              <span>Connect Credentials</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
