import { redirect } from 'next/navigation';

/** Stable deep link for bookmarks and external signup links. The real form is the landing-page modal. */
export default function SignupPage() {
  redirect('/?auth=signup');
}
