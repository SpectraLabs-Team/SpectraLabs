import { Logo } from '@/components/ui/primitives';
import { NavLink } from './NavLink';
import { DEV_LINKS, NAV } from '@/lib/site';
import { cn } from '@/lib/utils';
import Link from 'next/link';

export function Footer({ className }: { className?: string }) {
  return (
    <footer className={cn('border-t border-ink/[0.07] bg-panel/40', className)}>
      <div className="mx-auto flex max-w-[1320px] flex-col gap-6 px-5 py-8 sm:px-8 lg:flex-row lg:items-center">
        <div>
          <Link href="/" aria-label="Spectra Labs home"><Logo /></Link>
          <p className="mt-1.5 pl-[38px] text-xs text-ink/50">Evidence-First Quantitative Research</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-4 gap-y-1.5 lg:mx-auto">
          {[...NAV, ...DEV_LINKS].filter((l) => l.label !== 'Privacy').map((l) => (
            <NavLink key={l.label} href={l.href} external={l.external} className="text-[13px] text-ink/60 transition hover:text-ink">
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11.5px] text-ink/50">
          <Link href="/terms" className="whitespace-nowrap transition hover:text-ink">Terms</Link>
          <Link href="/privacy" className="whitespace-nowrap transition hover:text-ink">Privacy</Link>
          <a href="mailto:spectralabs.team@gmail.com?subject=Spectra%20Labs%20Contact" className="whitespace-nowrap transition hover:text-ink">Contact us</a>
          <span className="whitespace-nowrap">v0.7.0</span>
          <span className="whitespace-nowrap">Proprietary · all rights reserved</span>
        </div>
      </div>
      <div className="border-t border-ink/[0.05] px-5 py-5 sm:px-8 bg-ink/[0.01]">
        <div className="mx-auto max-w-[1320px] space-y-2 text-[11px] leading-relaxed text-ink/45 text-center sm:text-left">
          <p>
            <strong className="text-ink/60 font-semibold">Risk Disclosure & Disclaimer:</strong> Trading equities, options, futures, cryptocurrencies, and algorithmic or quantitative strategies involves substantial risk of loss and is not suitable for every investor. You may lose some or all of your invested capital. Simulated, hypothetical, or backtested performance results have inherent limitations, do not represent actual trading, and are not indicative of future performance.
          </p>
          <p>
            <strong className="text-ink/60 font-semibold">No Financial or Investment Advice:</strong> Spectra Labs is a technology and quantitative research platform, not a registered investment advisor, broker-dealer, or commodity trading advisor. None of the content, technical indicators, mathematical models, backtests, screener outputs, or research tools provided on this platform constitute financial, investment, tax, legal, or trading advice, nor an endorsement, recommendation, or solicitation to buy, sell, or hold any security, asset, or financial instrument. All trading and investment decisions are self-directed and made solely at your own risk.
          </p>
        </div>
      </div>
    </footer>
  );
}
