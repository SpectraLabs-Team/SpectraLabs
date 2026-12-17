import { Instrument_Serif } from 'next/font/google';
import { Benchmarks } from '@/components/landing/Benchmarks';
import { Architecture } from '@/components/landing/Architecture';
import { Capabilities } from '@/components/landing/Capabilities';
import { Footer } from '@/components/landing/Footer';
import { Header } from '@/components/landing/Header';
import { Hero } from '@/components/landing/Hero';
import { AuthRedirectPrompt, PendingSectionScroll } from '@/components/landing/NavLink';
import { PlanSelectorAndFaq } from '@/components/landing/PlanSelectorAndFaq';
import { StrategyStackBuilder } from '@/components/landing/StrategyStackBuilder';
import { Taxonomy } from '@/components/landing/Taxonomy';

const editorialSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-editorial',
  display: 'swap',
});

export default function LandingPage() {
  return (
    <div className={editorialSerif.variable}>
      <Header overHero />
      <PendingSectionScroll />
      <AuthRedirectPrompt />
      <main className="bg-[#09090C] text-[#F4F0E8]">
        <Hero />
        <StrategyStackBuilder />
        <Capabilities />
        <Taxonomy />
        <Architecture />
        <Benchmarks />
        <PlanSelectorAndFaq />
      </main>
      <Footer />
    </div>
  );
}
