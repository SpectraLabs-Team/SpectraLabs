import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-ink/10 bg-white p-6 text-center shadow-sm dark:bg-zinc-900">
        <p className="font-mono text-xs uppercase tracking-widest text-ink/45">404</p>
        <h2 className="mt-1 text-lg font-semibold text-ink">Page not found</h2>
        <p className="mt-2 text-sm text-ink/65">
          The page you requested does not exist or has been moved.
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-ink/15 px-4 py-2 text-xs font-medium text-ink hover:bg-ink/[0.04]"
          >
            Home
          </Link>
          <Link
            href="/studio"
            className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 dark:bg-emerald-700"
          >
            Open Studio
          </Link>
        </div>
      </div>
    </div>
  );
}
