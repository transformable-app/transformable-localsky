import { getWidgetsEnabled } from '@/lib/localsky/widget-feature'
import { notFound } from 'next/navigation'
import WeatherWidget from '@/components/LocalSky/widgets/WeatherWidget'
import { getWidgetWeather } from '@/lib/localsky/widget-data'
import { parseWidgetSettings } from '@/lib/localsky/widget'
import '@/components/LocalSky/widgets/widgets.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Weather widget', robots: { index: false, follow: false } }
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (!(await getWidgetsEnabled())) notFound()
  const { slug } = await params
  const settings = parseWidgetSettings(await searchParams)
  const data = await getWidgetWeather(slug, undefined, settings.layout === 'stream')
  if (!data) notFound()
  return (
    <main className="ls-embed">
      <WeatherWidget initialData={data} settings={settings} />
    </main>
  )
}
