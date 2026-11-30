import Link from 'next/link';
import { ArrowLeft, FileText, Lock, ShieldCheck } from 'lucide-react';
import { GlassCard } from '@/components/ui/primitives';

export function Terms() {
  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <div className="space-y-4">
        <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:brightness-110">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Spectra Labs
        </Link>
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-accent">Legal</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Terms and Conditions</h1>
          <p className="mt-3 text-sm text-ink/65">Effective date: November 30, 2026</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <GlassCard className="p-5"><FileText className="h-5 w-5 text-accent" /><h2 className="mt-3 text-sm font-bold text-ink">Use responsibly</h2><p className="mt-2 text-xs leading-relaxed text-ink/65">Use the platform lawfully and keep your account credentials secure.</p></GlassCard>
        <GlassCard className="p-5"><Lock className="h-5 w-5 text-accent" /><h2 className="mt-3 text-sm font-bold text-ink">Your data</h2><p className="mt-2 text-xs leading-relaxed text-ink/65">You retain ownership of your research, uploads, and workspace content.</p></GlassCard>
        <GlassCard className="p-5"><ShieldCheck className="h-5 w-5 text-accent" /><h2 className="mt-3 text-sm font-bold text-ink">Service limits</h2><p className="mt-2 text-xs leading-relaxed text-ink/65">Quantitative outputs are research tools and are not investment advice.</p></GlassCard>
      </div>

      <div className="space-y-8 text-sm leading-7 text-ink/75">
        <GlassCard className="border-accent/30 bg-accent/5 p-5">
          <h2 className="text-base font-bold text-ink">Ready to create your account?</h2>
          <p className="mt-1 text-sm text-ink/65">By continuing with Google, you confirm that you have read and accept these Terms and the Privacy Policy.</p>
          <Link href="/api/auth/google/start?termsAccepted=1" className="mt-4 inline-flex rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:brightness-110">Continue with Google</Link>
        </GlassCard>
        <section><h2 className="text-xl font-bold text-ink">1. Agreement</h2><p className="mt-2">By creating an account or using Spectra Labs, you agree to these Terms and our <Link className="text-accent hover:underline" href="/privacy">Privacy &amp; Data Retention Policy</Link>. If you do not agree, do not use the service.</p></section>
        <section><h2 className="text-xl font-bold text-ink">2. Accounts and security</h2><p className="mt-2">You must provide accurate account information, keep authentication factors confidential, and promptly report unauthorized access. You are responsible for activity performed through your account.</p></section>
        <section><h2 className="text-xl font-bold text-ink">3. Acceptable use</h2><p className="mt-2">Do not misuse the service, circumvent access controls, upload malicious content, violate another person&apos;s rights, or use outputs to make decisions where professional advice or legally required review is needed.</p></section>
        <section><h2 className="text-xl font-bold text-ink">4. Your content</h2><p className="mt-2">You retain your content. You grant Spectra Labs the limited permissions needed to host, process, secure, and display it to provide the service. You are responsible for having the rights and permissions required for anything you upload.</p></section>
        <section><h2 className="text-xl font-bold text-ink">5. Research disclaimer</h2><p className="mt-2">Backtests, signals, analytics, and other outputs are provided for research and informational purposes. They are not financial, investment, tax, legal, or other professional advice, and past performance does not guarantee future results.</p></section>
        <section><h2 className="text-xl font-bold text-ink">6. Availability and changes</h2><p className="mt-2">We may improve, modify, suspend, or discontinue features. We may update these Terms by posting a revised version with a new effective date. Continued use after an update means you accept the revised Terms.</p></section>
        <section><h2 className="text-xl font-bold text-ink">7. Contact</h2><p className="mt-2">Questions about these Terms can be sent to the Spectra Labs team through the contact channel provided in your account.</p></section>
      </div>
    </div>
  );
}
