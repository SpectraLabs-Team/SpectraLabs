import type { Metadata } from 'next';
import Link from 'next/link';
import { Award, CheckCircle2, Download, ExternalLink, ShieldAlert } from 'lucide-react';
import { Footer } from '@/components/landing/Footer';
import { Header } from '@/components/landing/Header';
import { getPublicBadgeByToken } from '@/lib/server/learningEngine';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const result = await getPublicBadgeByToken(token);
  if (!result.found || result.revoked || !result.badge) {
    return {
      title: 'Badge Verification Unavailable · MathVest',
      robots: { index: false },
    };
  }
  const title = `${result.badge.title} · MathVest Verified Achievement`;
  const description = `${result.badge.description} Issued by MathVest on ${result.earnedAt?.slice(0, 10)}.`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [{ url: `/api/badges/${token}/image`, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`/api/badges/${token}/image`],
    },
  };
}

export default async function PublicBadgeVerificationPage({ params }: Props) {
  const { token } = await params;
  const result = await getPublicBadgeByToken(token);

  return (
    <>
      <Header />
      <main className="mx-auto min-h-[70vh] max-w-3xl px-5 py-24 sm:px-8">
        {!result.found || result.revoked || !result.badge ? (
          <div className="rounded-2xl border border-[#DDE5DF] bg-white p-8 text-center shadow-sm dark:border-ink/15 dark:bg-zinc-900">
            <ShieldAlert className="mx-auto h-8 w-8 text-ink/40" />
            <h1 className="mt-3 text-xl font-bold text-ink">
              {result.revoked ? 'Public Sharing Revoked' : 'Verification Record Not Found'}
            </h1>
            <p className="mt-2 text-sm text-ink/60">
              {result.revoked
                ? 'The learner has made this achievement private.'
                : 'This verification link is invalid or no longer active.'}
            </p>
            <Link
              href="/learn"
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Explore MathVest Learning Center
            </Link>
          </div>
        ) : (
          <article className="rounded-2xl border border-[#DDE5DF] bg-white p-6 shadow-sm dark:border-ink/15 dark:bg-zinc-900 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> Verified Achievement
              </span>
              <span className="font-mono text-xs text-ink/50">
                {result.badge.category} · {result.badge.tier.toUpperCase()}
              </span>
            </div>

            <div className="mt-6 flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-900 text-emerald-300">
                <Award className="h-7 w-7" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-ink">{result.badge.title}</h1>
                <p className="mt-1 text-sm text-ink/70">{result.badge.description}</p>
                {result.displayName && (
                  <p className="mt-2 text-xs font-medium text-ink/80">
                    Awarded to <span className="font-semibold text-ink">{result.displayName}</span>
                  </p>
                )}
              </div>
            </div>

            <dl className="mt-6 grid gap-3 rounded-xl border border-[#DDE5DF] bg-canvas/50 p-4 text-xs dark:border-ink/10 sm:grid-cols-3">
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-ink/50">Issuing Platform</dt>
                <dd className="mt-1 font-semibold text-ink">MathVest</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-ink/50">Issue Date</dt>
                <dd className="mt-1 font-mono font-semibold text-ink tabular-nums">
                  {result.earnedAt?.slice(0, 10)}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-ink/50">Criteria</dt>
                <dd className="mt-1 font-medium text-ink">{result.badge.criteriaLabel}</dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <a
                href={`/api/badges/${token}/image`}
                download={`mathvest-${result.badge.id}-landscape.svg`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" /> Download Landscape Card (1200×630)
              </a>
              <a
                href={`/api/badges/${token}/image?format=square`}
                download={`mathvest-${result.badge.id}-square.svg`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDE5DF] px-3.5 py-2 text-xs font-semibold text-ink hover:border-emerald-500/40 dark:border-ink/15"
              >
                <Download className="h-3.5 w-3.5" /> Download Square Card (1080×1080)
              </a>
              <Link
                href="/learn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDE5DF] px-3.5 py-2 text-xs font-semibold text-ink/75 hover:text-ink dark:border-ink/15"
              >
                <ExternalLink className="h-3.5 w-3.5" /> MathVest Learning Center
              </Link>
            </div>
          </article>
        )}
      </main>
      <Footer />
    </>
  );
}
