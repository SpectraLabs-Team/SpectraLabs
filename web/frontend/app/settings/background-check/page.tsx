'use client';

import { FormEvent, useEffect, useState } from 'react';

type Check = { status: string; createdAt: string; updatedAt: string } | null;

export default function BackgroundCheckPage() {
  const [check, setCheck] = useState<Check>(null);
  const [form, setForm] = useState({ legalName: '', dateOfBirth: '', address: '', governmentId: '', consent: false });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { fetch('/api/auth/background-check').then((r) => r.json()).then((d) => setCheck(d.check ?? null)).catch(() => undefined); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage('');
    const res = await fetch('/api/auth/background-check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form) });
    const data = await res.json();
    setBusy(false); setMessage(data.ok ? 'Details securely saved.' : data.error || 'Could not save details.');
    if (data.ok) setCheck({ status: data.status, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  }

  return <main className="mx-auto max-w-2xl px-5 py-16 text-ink"><h1 className="text-3xl font-bold">Background check</h1><p className="mt-2 text-sm text-ink/65">Provide the details needed for a background check. Sensitive fields are encrypted before storage.</p>
    {check && <p className="mt-5 rounded-lg bg-emerald-500/10 p-3 text-sm">Current status: <strong>{check.status.replace('_', ' ')}</strong></p>}
    <form onSubmit={submit} className="mt-8 space-y-4">
      {([['legalName', 'Legal name'], ['dateOfBirth', 'Date of birth'], ['address', 'Current address'], ['governmentId', 'Government ID number']] as const).map(([key, label]) => <label key={key} className="block text-sm font-medium">{label}<input required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} type={key === 'dateOfBirth' ? 'date' : 'text'} className="mt-1 w-full rounded-lg border border-ink/15 bg-transparent px-3 py-2" /></label>)}
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} /> I consent to Spectra Labs collecting these details for the background-check process.</label>
      <button disabled={busy} className="rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save details'}</button>
      {message && <p className="text-sm">{message}</p>}
    </form></main>;
}
