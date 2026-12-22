'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';

type Check = { user_id: string; email: string; name: string; status: string; updated_at: string };
const statuses = ['submitted', 'reviewing', 'complete'];

export default function AdminBackgroundChecksPage() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/admin/background-checks', { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Could not load checks.');
        setChecks(d.checks || []);
      })
      .catch((e) => setError(e.message));
  }, []);
  async function update(userId: string, status: string) {
    const r = await fetch('/api/admin/background-checks', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId, status }),
    });
    if (!r.ok) {
      const d = await r.json();
      setError(d.error || 'Could not update status.');
      return;
    }
    setChecks((all) => all.map((c) => (c.user_id === userId ? { ...c, status } : c)));
  }
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <main className="mx-auto max-w-5xl px-6 py-16">
        <Link href="/admin" className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Admin Console
        </Link>
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Background Checks</h1>
          <span className="rounded-full bg-[#064E3B] px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-white">
            Compliance
          </span>
        </div>
        <p className="mt-2 text-sm text-ink/60">
          Review collection status. Sensitive applicant details remain encrypted and are not shown in this list.
        </p>
        {error && (
          <p className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>
        )}
        <div className="mt-8 overflow-x-auto rounded-2xl border border-black/10 bg-white shadow-sm dark:border-white/10 dark:bg-[#101015]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-black/10 bg-black/[0.02] text-[11px] font-semibold uppercase tracking-wider text-black/60 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60">
              <tr>
                <th className="p-3.5">Applicant</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Updated</th>
                <th className="p-3.5">Change</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((c) => (
                <tr key={c.user_id} className="border-t border-black/[0.06] transition hover:bg-black/[0.02] dark:border-white/10 dark:hover:bg-white/[0.02]">
                  <td className="p-3.5">
                    <div className="font-semibold text-black dark:text-white">{c.name || 'Unnamed'}</div>
                    <div className="text-xs text-black/60 dark:text-white/60">{c.email}</div>
                  </td>
                  <td className="p-3.5">
                    <span className="rounded-full border border-emerald-600/20 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold capitalize text-emerald-700 dark:text-emerald-300">
                      {c.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="p-3.5 font-mono text-xs text-ink/65">{new Date(c.updated_at).toLocaleString()}</td>
                  <td className="p-3.5">
                    <select
                      value={c.status}
                      onChange={(e) => update(c.user_id, e.target.value)}
                      className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1 text-xs text-ink focus:border-emerald-700 focus:outline-none"
                      aria-label={`Status for ${c.email}`}
                    >
                      {statuses.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
              {checks.length === 0 && (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-ink/55">
                    No background-check submissions.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
