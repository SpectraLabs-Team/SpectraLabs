import { Benchmarks } from '@/components/landing/Benchmarks';
import { Architecture } from '@/components/landing/Architecture';
import { Capabilities } from '@/components/landing/Capabilities';
import { Footer } from '@/components/landing/Footer';
import { Header } from '@/components/landing/Header';
import { Hero } from '@/components/landing/Hero';
import { AuthRedirectPrompt, PendingSectionScroll } from '@/components/landing/NavLink';
import { Taxonomy } from '@/components/landing/Taxonomy';

export default function LandingPage() {
  return (
    <>
      <Header overHero />
      <PendingSectionScroll />
      <AuthRedirectPrompt />
      <main>
        <Hero />
        <Capabilities />
        <Taxonomy />
        <Architecture />
        <Benchmarks />
      </main>
      <Footer />
    </>
  );
}
