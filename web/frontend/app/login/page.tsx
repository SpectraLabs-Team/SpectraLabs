import { redirect } from 'next/navigation';

/** Stable deep link for bookmarks and external auth links. The real form is the landing-page modal. */
export default function LoginPage() {
  redirect('/?auth=login');
}
