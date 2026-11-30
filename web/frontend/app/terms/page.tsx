import type { Metadata } from 'next';
import { Footer } from '@/components/landing/Footer';
import { Header } from '@/components/landing/Header';
import { Terms } from '@/components/landing/Terms';

export const metadata: Metadata = {
  title: 'Terms and Conditions | Spectra Labs',
  description: 'Terms and conditions for using the Spectra Labs quantitative research platform.',
};

export default function TermsPage() {
  return <><Header /><main className="mx-auto max-w-[1320px] px-5 py-24 sm:px-8"><Terms /></main><Footer /></>;
}
