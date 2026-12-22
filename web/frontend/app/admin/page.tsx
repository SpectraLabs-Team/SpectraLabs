import type { Metadata } from 'next';
import { RequireAdmin } from '@/components/auth/Gates';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { Header } from '@/components/landing/Header';
import { Footer } from '@/components/landing/Footer';

export const metadata: Metadata = { title: 'Admin', robots: { index: false } };

export default function AdminPage() {
  return (
    <RequireAdmin>
      <div className="min-h-screen bg-canvas text-ink">
        <Header />
        <main className="mx-auto max-w-[1320px] px-5 pb-20 pt-28 sm:px-8">
          <AdminDashboard />
        </main>
        <Footer />
      </div>
    </RequireAdmin>
  );
}
