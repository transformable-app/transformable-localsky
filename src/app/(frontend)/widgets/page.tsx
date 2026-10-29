import { notFound } from 'next/navigation'
import { widgetsEnabled } from '@/lib/localsky/widget-feature'
import { getPayload } from 'payload'
import config from '@payload-config'
import WidgetBuilder from '@/components/LocalSky/widgets/WidgetBuilder'
import { publishedWidgetPlaces, searchedWidgetPlace } from '@/lib/localsky/widget-data'
import { parseWidgetSettings } from '@/lib/localsky/widget'
import { getServerSideURL } from '@/utilities/getURL'
import '@/components/LocalSky/widgets/widgets.css'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Weather widgets',
  description:
    'Create a LocalSky weather widget for your website. Choose a place, customize your forecast, and copy the embed code.',
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (process.env.LOCALSKY_WIDGETS_ENABLED === 'false') notFound()
  const params = await searchParams
  const payload = await getPayload({ config })
  const settings = await payload.findGlobal({ slug: 'localsky-settings', overrideAccess: false })
  if (!widgetsEnabled(settings)) notFound()
  const places = await publishedWidgetPlaces(payload)
  const initialSlug = typeof params.location === 'string' ? params.location : ''
  const searched = await searchedWidgetPlace(initialSlug)
  if (searched) {
    const { slug, name, state, timeZone } = searched
    places.push({ slug, name, state, timeZone })
  }
  return (
    <WidgetBuilder
      places={places}
      about={settings.about}
      privacy={settings.privacy}
      terms={settings.terms}
      initialSettings={parseWidgetSettings(params)}
      initialSlug={initialSlug}
      origin={new URL(getServerSideURL()).origin}
    />
  )
}
