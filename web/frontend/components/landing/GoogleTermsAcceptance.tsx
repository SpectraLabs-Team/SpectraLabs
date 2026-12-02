'use client';

import { useSearchParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { GlassCard } from '@/components/ui/primitives';

export function GoogleTermsAcceptance() {
  const params = useSearchParams();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (params.get('google') !== '1') return null;
  const accept = async () => {
    setBusy(true); setError('');
    const res = await fetch('/api/auth/terms/accept', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version: '2026-11-30' }) });
    if (res.ok) router.replace('/studio');
    else { const body = await res.json().catch(() => ({})); setError(body.error || 'Could not save your acceptance. Please try again.'); setBusy(false); }
  };
  return <GlassCard className="border-accent/30 bg-accent/5 p-5">
    <h2 className="text-base font-bold text-ink">Review and accept to continue</h2>
    <p className="mt-1 text-sm text-ink/65">Google verified your identity. Please accept these Terms and the Privacy Policy before completing your profile.</p>
    {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    <button type="button" disabled={busy} onClick={accept} className="mt-4 inline-flex rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-50">{busy ? 'Saving…' : 'Accept and continue'}</button>
  </GlassCard>;
}
