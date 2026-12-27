'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Bell, CreditCard, KeyRound, Palette, ShieldCheck, Sparkles, UserRound, ArrowRight } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { PERSONA_PRESETS, loadWorkspacePrefs, saveWorkspacePrefs, type PersonaId, type WorkspacePrefs } from '@/lib/workspacePersona';
import { cn } from '@/lib/utils';

const sections = [
  { href: '/settings/notifications', label: 'Notifications', description: 'Alerts, delivery channels, rules, and history.', icon: Bell },
  { href: '/account', label: 'Account & profile', description: 'Personal details, sign-in, and profile completion.', icon: UserRound },
  { href: '/account', label: 'Security & sessions', description: 'Password, sessions, and account protection.', icon: ShieldCheck },
  { href: '/settings/billing', label: 'Billing & plans', description: 'Subscription, invoices, and tax details.', icon: CreditCard },
  { href: '/studio?tab=settings', label: 'Market data connections', description: 'Alpaca and market-data provider settings.', icon: KeyRound },
];

export default function SettingsPage() {
  const [prefs, setPrefs] = useState<WorkspacePrefs>(() => loadWorkspacePrefs());

  useEffect(() => {
    queueMicrotask(() => setPrefs(loadWorkspacePrefs()));
  }, []);

  const applyPersona = (persona: PersonaId) => {
    const next: WorkspacePrefs = {
      ...prefs,
      persona,
      visibleTabs: [...PERSONA_PRESETS[persona].defaultTabs],
    };
    setPrefs(next);
    saveWorkspacePrefs(next);
  };

  return (
    <main className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6 lg:px-10">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <Link
              href="/studio"
              className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-ink/60 transition hover:text-accent"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Studio
            </Link>
            <p className="eyebrow">Preferences</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">Settings</h1>
            <p className="mt-2 text-sm text-ink/60">Manage your MathVest account, workspace, and appearance.</p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-ink/10 bg-panel px-3 py-2 text-xs text-ink/60 shadow-sm">
            <Palette className="h-4 w-4 text-accent" />
            <span>Appearance</span>
            <ThemeToggle />
          </div>
        </div>

        <div className="mb-6 rounded-2xl border border-ink/10 bg-panel p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Sparkles className="h-4 w-4 text-accent" />
                Experience Level &amp; Workspace Persona
              </h2>
              <p className="mt-0.5 text-xs text-ink/60">
                Choose your trading profile to tailor visible Quant Studio workspaces and sidebar badge.
              </p>
            </div>
            <span className="rounded-full border border-ink/15 bg-ink/[0.04] px-2.5 py-0.5 font-mono text-[11px] text-ink/75">
              Active: {PERSONA_PRESETS[prefs.persona].label}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {(Object.keys(PERSONA_PRESETS) as PersonaId[]).map((pid) => {
              const p = PERSONA_PRESETS[pid];
              const active = prefs.persona === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => applyPersona(pid)}
                  className={cn(
                    'rounded-xl border p-3 text-left transition',
                    active
                      ? 'border-accent bg-accent/10 shadow-sm'
                      : 'border-ink/10 bg-canvas/50 hover:border-ink/25'
                  )}
                >
                  <div className="text-xs font-semibold text-ink">{p.label}</div>
                  <div className="mt-0.5 text-[11px] text-ink/55">{p.description}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {sections.map(({ href, label, description, icon: Icon }) => (
            <Link key={href} href={href} className="group rounded-2xl border border-ink/10 bg-panel p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-md">
              <div className="flex items-start justify-between gap-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent"><Icon className="h-5 w-5" /></span>
                <ArrowRight className="h-4 w-4 text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-accent" />
              </div>
              <h2 className="mt-4 font-semibold">{label}</h2>
              <p className="mt-1 text-sm text-ink/60">{description}</p>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
