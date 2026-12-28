'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { derivePersona, getDefaultPrefs, saveWorkspacePrefs } from '@/lib/workspacePersona';

export function ProfileCompletionGate({ onComplete }: { onComplete?: () => void }) {
  const { user, isLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', country: '', purpose: '', experience: '' });

  useEffect(() => {
    if (isLoading || !user) { setLoading(false); return; }
    if (user.email === 'guest@mathvest.local') {
      setDone(true);
      onComplete?.();
      setLoading(false);
      return;
    }
    let active = true;
    fetch('/api/auth/profile-completion', { cache: 'no-store' }).then((r) => r.json()).then((data) => {
      if (!active) return;
      setDone(Boolean(data.complete));
      if (data.complete) onComplete?.();
      setForm((f) => ({ ...f, name: data.name || user.name || '', ...(data.profile || {}) }));
    }).catch(() => active && setError('Could not load your profile. Please refresh.')).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [isLoading, user]);

  if (isLoading || !user || loading || done) return null;
  const update = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const save = async (e: FormEvent) => {
    e.preventDefault(); setSaving(true); setError('');
    const response = await fetch('/api/auth/profile-completion', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form) });
    const data = await response.json();
    if (!response.ok) setError(data.error || 'Could not save your profile.');
    else {
      const persona = derivePersona(form.experience, form.purpose);
      saveWorkspacePrefs(getDefaultPrefs(persona));
      setDone(true);
      onComplete?.();
    }
    setSaving(false);
  };
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
    <form onSubmit={save} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900">
      <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Complete your profile</h2>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Tell us a little about yourself before entering Studio. This is required for every sign-in method.</p>
      <div className="mt-5 grid gap-3">
        <input required value={form.name} onChange={(e) => update('name', e.target.value)} placeholder="Full name" className="rounded-lg border p-3" />
        <input value={form.phone} onChange={(e) => update('phone', e.target.value)} placeholder="Phone number (optional)" className="rounded-lg border p-3" />
        <select required value={form.country} onChange={(e) => update('country', e.target.value)} className="rounded-lg border p-3">
          <option value="">Select country</option>
          <option value="India">India</option>
          <option value="United States">United States</option>
          <option value="United Kingdom">United Kingdom</option>
          <option value="Singapore">Singapore</option>
          <option value="United Arab Emirates">United Arab Emirates</option>
          <option value="Canada">Canada</option>
          <option value="Australia">Australia</option>
          <option value="Germany">Germany</option>
          <option value="Japan">Japan</option>
          <option value="Other">Other</option>
        </select>
        <select required value={form.purpose} onChange={(e) => update('purpose', e.target.value)} className="rounded-lg border p-3"><option value="">What will you use MathVest for?</option><option value="personal_research">Personal research</option><option value="education">Education</option><option value="professional_research">Professional research</option><option value="other">Other</option></select>
        <select required value={form.experience} onChange={(e) => update('experience', e.target.value)} className="rounded-lg border p-3"><option value="">Experience level</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <button disabled={saving} className="mt-5 w-full rounded-lg bg-blue-600 p-3 font-medium text-white disabled:opacity-50">{saving ? 'Saving…' : 'Continue to Studio'}</button>
    </form>
  </div>;
}
