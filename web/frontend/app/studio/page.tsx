import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StudioApp } from '@/components/studio/StudioApp';

export const metadata: Metadata = { title: 'Studio' };

export default function StudioPage() {
  // Open Quant Studio directly in guest/demo mode; private API routes, /account, and /admin still enforce auth.
  // useSearchParams (tab state) must sit under a Suspense boundary for static prerendering.
  return (
    <Suspense fallback={<div className="min-h-screen bg-obsidian-950" />}>
      <StudioApp />
    </Suspense>
  );
}
