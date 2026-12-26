'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[APP ERROR BOUNDARY]', error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-ink/10 bg-white p-6 text-center shadow-sm dark:bg-zinc-900">
        <h2 className="text-lg font-semibold text-ink">Something went wrong</h2>
        <p className="mt-2 text-sm text-ink/65">
          An unexpected error occurred while rendering this view. Your saved data is safe.
        </p>
        {error.digest && (
          <p className="mt-2 font-mono text-[11px] text-ink/45">Ref: {error.digest}</p>
        )}
        <div className="mt-5 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 dark:bg-emerald-700"
          >
            Try again
          </button>
          <Link
            href="/studio"
            className="rounded-lg border border-ink/15 px-4 py-2 text-xs font-medium text-ink hover:bg-ink/[0.04]"
          >
            Back to Studio
          </Link>
        </div>
      </div>
    </div>
  );
}
