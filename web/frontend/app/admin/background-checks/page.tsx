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
    <div className="min-h-screen bg-[#09090C] text-[#F4F0E8]">
      <main className="mx-auto max-w-5xl px-6 py-16">
        <Link href="/admin" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C8A96E] hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Admin Console
        </Link>
        <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.22em] text-[#C8A96E]">Compliance Review</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[#F4F0E8]">Background checks</h1>
        <p className="mt-2 text-sm text-[#A1A1AA]">
          Review collection status. Sensitive applicant details remain encrypted and are not shown in this list.
        </p>
        {error && (
          <p className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">{error}</p>
        )}
        <div className="mt-8 overflow-x-auto rounded-xl border border-[#F4F0E8]/10 bg-[#101015]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#F4F0E8]/10 font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
              <tr>
                <th className="p-3.5">Applicant</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Updated</th>
                <th className="p-3.5">Change</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((c) => (
                <tr key={c.user_id} className="border-t border-[#F4F0E8]/8 transition hover:bg-[#F4F0E8]/[0.02]">
                  <td className="p-3.5">
                    <div className="font-medium text-[#F4F0E8]">{c.name || 'Unnamed'}</div>
                    <div className="text-xs text-[#71717A]">{c.email}</div>
                  </td>
                  <td className="p-3.5">
                    <span className="rounded-full border border-[#C8A96E]/30 bg-[#C8A96E]/10 px-2.5 py-0.5 text-xs font-medium capitalize text-[#C8A96E]">
                      {c.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="p-3.5 font-mono text-xs text-[#A1A1AA]">{new Date(c.updated_at).toLocaleString()}</td>
                  <td className="p-3.5">
                    <select
                      value={c.status}
                      onChange={(e) => update(c.user_id, e.target.value)}
                      className="rounded-lg border border-[#F4F0E8]/15 bg-[#09090C] px-2.5 py-1 text-xs text-[#F4F0E8] focus:border-[#C8A96E] focus:outline-none"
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
                  <td colSpan={4} className="p-8 text-center text-[#71717A]">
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
