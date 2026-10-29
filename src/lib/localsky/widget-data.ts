import { getPayload } from 'payload'
import config from '@payload-config'
import type { Payload } from 'payload'
import type { WidgetPlace, WidgetWeather } from './widget'
import { validWidgetSlug } from './widget'
import { getWeather, verifyLocationWeather } from './weather'
import { LocationSubmissionError, resolveUSLocation } from './location-submissions'
import { youtubeID } from './validation'

export async function searchedWidgetPlace(slug: string) {
  if (!/^geonames-[1-9][0-9]{0,15}$/.test(slug)) return null
  try {
    const match = await resolveUSLocation(Number(slug.slice(9)))
    const weather = await verifyLocationWeather(match.longitude, match.latitude)
    return {
      slug,
      name: match.name,
      state: match.admin1,
      timeZone: weather.timeZone,
      coordinates: [match.longitude, match.latitude] as [number, number],
    }
  } catch (error) {
    if (error instanceof LocationSubmissionError && error.status === 400) return null
    throw error
  }
}

// Explicit published filters apply even if access rules change. Never attach the
// viewer's user or headers: these responses are public and shared across sites.
export async function publishedWidgetPlaces(payload?: Payload): Promise<WidgetPlace[]> {
  const client = payload || (await getPayload({ config }))
  const { docs } = await client.find({
    collection: 'locations',
    overrideAccess: false,
    where: { status: { equals: 'published' } },
    select: { slug: true, name: true, state: true, timeZone: true },
    depth: 0,
    pagination: false,
    limit: 1000,
    sort: 'name',
  })
  return docs.map(({ slug, name, state, timeZone }) => ({ slug, name, state, timeZone }))
}
export async function getWidgetWeather(
  slug: string,
  payload?: Payload,
  includeCamera = false,
): Promise<WidgetWeather | null> {
  if (!validWidgetSlug(slug)) return null
  let place: (WidgetPlace & { id?: string; coordinates: number[] }) | null =
    await searchedWidgetPlace(slug)
  if (!place) {
    if (slug.startsWith('geonames-')) return null
    const client = payload || (await getPayload({ config }))
    const { docs } = await client.find({
      collection: 'locations',
      overrideAccess: false,
      where: { and: [{ slug: { equals: slug } }, { status: { equals: 'published' } }] },
      select: { id: true, slug: true, name: true, state: true, timeZone: true, coordinates: true },
      depth: 0,
      limit: 1,
    })
    place = docs[0] || null
  }
  if (!place) return null
  let camera: WidgetWeather['camera'] = null
  if (includeCamera && place.id) {
    const client = payload || (await getPayload({ config }))
    const { docs } = await client.find({
      collection: 'cameras',
      overrideAccess: false,
      where: {
        and: [
          { location: { equals: place.id } },
          { approval: { equals: 'approved' } },
          { enabled: { equals: true } },
          { availability: { not_in: ['offline', 'ended', 'unavailable'] } },
        ],
      },
      select: { name: true, videoID: true, attribution: true },
      depth: 0,
      limit: 1,
      sort: 'priority',
    })
    const feed = docs[0]
    const videoID = feed && youtubeID(feed.videoID)
    if (feed && videoID) camera = { name: feed.name, videoID, attribution: feed.attribution }
  }
  const weather = await getWeather(place.coordinates[0], place.coordinates[1])
  return {
    ...(includeCamera ? { camera } : {}),
    place: { slug: place.slug, name: place.name, state: place.state, timeZone: place.timeZone },
    observation: weather.observation,
    hourly: weather.hourly.slice(0, 1),
    daily: weather.daily.slice(0, 8),
    forecastIssued: weather.forecastIssued,
    alerts: weather.alerts.map(({ headline, expires }) => ({ headline, expires })),
    retrievedAt: weather.retrievedAt,
    unavailable: weather.unavailable.filter((value) => value !== 'Next 2 hours'),
  }
}
