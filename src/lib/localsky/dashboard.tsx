import { publicData, session } from './data'
import type { AccountTab } from '@/components/LocalSky/AccountDrawer'
import Dashboard from '@/components/LocalSky/Dashboard'
import { notFound } from 'next/navigation'
import { subscriptionNtfyURL } from './ntfy-delivery'
export async function renderDashboard(slug?: string, initialAccount?: AccountTab) {
  const data = await publicData()
  if (slug && !data.places.some((p) => p.slug === slug)) notFound()
  const { payload, user } = await session()
  const preferences = user
    ? (
        await payload.find({
          collection: 'preferences',
          user,
          overrideAccess: false,
          where: { owner: { equals: user.id } },
          depth: 0,
          limit: 1,
        })
      ).docs[0]
    : null
  const subscription = user
    ? (
        await payload.find({
          collection: 'alert-subscriptions',
          user,
          overrideAccess: false,
          where: { owner: { equals: user.id } },
          depth: 0,
          limit: 1,
        })
      ).docs[0]
    : null
  return (
    <Dashboard
      {...data}
      initialSlug={slug}
      initialAccount={initialAccount}
      subscription={
        subscription ? { ...subscription, ntfyURL: subscriptionNtfyURL(subscription) } : null
      }
      preferences={preferences}
      signedIn={Boolean(user)}
    />
  )
}
