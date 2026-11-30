'use client';

import { useEffect, useState } from 'react';

type Check = { user_id: string; email: string; name: string; status: string; updated_at: string };
const statuses = ['submitted', 'reviewing', 'complete'];

export default function AdminBackgroundChecksPage() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { fetch('/api/admin/background-checks', { cache: 'no-store' }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not load checks.'); setChecks(d.checks || []); }).catch((e) => setError(e.message)); }, []);
  async function update(userId: string, status: string) {
    const r = await fetch('/api/admin/background-checks', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId, status }) });
    if (!r.ok) { const d = await r.json(); setError(d.error || 'Could not update status.'); return; }
    setChecks((all) => all.map((c) => c.user_id === userId ? { ...c, status } : c));
  }
  return <main className="mx-auto max-w-5xl px-6 py-12 text-ink"><h1 className="text-3xl font-bold">Background checks</h1><p className="mt-2 text-sm text-ink/60">Review collection status. Sensitive applicant details remain encrypted and are not shown in this list.</p>{error && <p className="mt-4 rounded-lg bg-rose-500/10 p-3 text-sm text-rose-700">{error}</p>}<div className="mt-8 overflow-x-auto rounded-xl border border-ink/10"><table className="w-full text-left text-sm"><thead className="bg-ink/5"><tr><th className="p-3">Applicant</th><th className="p-3">Status</th><th className="p-3">Updated</th><th className="p-3">Change</th></tr></thead><tbody>{checks.map((c) => <tr key={c.user_id} className="border-t border-ink/10"><td className="p-3"><div className="font-semibold">{c.name || 'Unnamed'}</div><div className="text-xs text-ink/55">{c.email}</div></td><td className="p-3 capitalize">{c.status.replace('_', ' ')}</td><td className="p-3 text-xs">{new Date(c.updated_at).toLocaleString()}</td><td className="p-3"><select value={c.status} onChange={(e) => update(c.user_id, e.target.value)} className="rounded border border-ink/15 bg-transparent px-2 py-1" aria-label={`Status for ${c.email}`}>{statuses.map((s) => <option key={s} value={s}>{s}</option>)}</select></td></tr>)}{checks.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-ink/55">No background-check submissions.</td></tr>}</tbody></table></div></main>;
}
