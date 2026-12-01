'use client';

import Link from 'next/link';
import { Bell, CreditCard, KeyRound, Palette, ShieldCheck, UserRound, ArrowRight } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const sections = [
  { href: '/settings/notifications', label: 'Notifications', description: 'Alerts, delivery channels, rules, and history.', icon: Bell },
  { href: '/account', label: 'Account & profile', description: 'Personal details, sign-in, and profile completion.', icon: UserRound },
  { href: '/account', label: 'Security & sessions', description: 'Password, sessions, and account protection.', icon: ShieldCheck },
  { href: '/settings/billing', label: 'Billing & plans', description: 'Subscription, invoices, and tax details.', icon: CreditCard },
  { href: '/studio?tab=settings', label: 'Market data connections', description: 'Alpaca and market-data provider settings.', icon: KeyRound },
];

export default function SettingsPage() {
  return (
    <main className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6 lg:px-10">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Preferences</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">Settings</h1>
            <p className="mt-2 text-sm text-ink/60">Manage your SpectraLabs account, workspace, and appearance.</p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-ink/10 bg-panel px-3 py-2 text-xs text-ink/60 shadow-sm">
            <Palette className="h-4 w-4 text-accent" />
            <span>Appearance</span>
            <ThemeToggle />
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
