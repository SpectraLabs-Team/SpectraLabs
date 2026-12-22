import { redirect } from 'next/navigation';

export default function StrategyStudioRedirectPage() {
  redirect('/studio?tab=strategies');
}
