import { redirect } from 'next/navigation';

export default function SettingsAlertsPage() {
  redirect('/settings/notifications?tab=history');
}
