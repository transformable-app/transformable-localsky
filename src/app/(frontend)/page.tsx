import { renderDashboard } from '@/lib/localsky/dashboard'
import type { AccountTab } from '@/components/LocalSky/AccountDrawer'
export const dynamic = 'force-dynamic'
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ account?: string }>
}) {
  const { account } = await searchParams
  return renderDashboard(
    undefined,
    [
      'account',
      'alerts',
      'add-location',
      'login',
      'register',
      'forgot-password',
      'reset-password',
    ].includes(account || '')
      ? (account as AccountTab)
      : undefined,
  )
}
