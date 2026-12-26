'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-neutral-950 p-6 text-neutral-100">
        <div className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-900 p-6 text-center">
          <h2 className="text-lg font-semibold">Application Error</h2>
          <p className="mt-2 text-sm text-neutral-400">
            A critical rendering error occurred. Please try reloading the page.
          </p>
          {error.digest && (
            <p className="mt-2 font-mono text-[11px] text-neutral-500">Ref: {error.digest}</p>
          )}
          <button
            type="button"
            onClick={reset}
            className="mt-5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-600"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
