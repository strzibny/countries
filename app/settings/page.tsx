import { redirect } from 'next/navigation'

// Settings open as a dialog over the app; keep the old URL working.
export default function SettingsPage() {
  redirect('/?settings=profile')
}
