import type { Location } from '@/payload-types'
import type { Payload, PayloadRequest } from 'payload'
import { distanceMiles, validPoint } from './validation'
import { verifyLocationWeather } from './weather'

export type LocationMatch = {
  id: number
  name: string
  admin1: string
  admin2?: string
  latitude: number
  longitude: number
  country_code: string
}
export class LocationSubmissionError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}
function isUSMatch(value: LocationMatch): boolean {
  return Boolean(
    value &&
    Number.isSafeInteger(value.id) &&
    value.id > 0 &&
    value.country_code === 'US' &&
    typeof value.name === 'string' &&
    value.name &&
    typeof value.admin1 === 'string' &&
    value.admin1 &&
    validPoint([value.longitude, value.latitude]),
  )
}
async function geocode<T>(path: string): Promise<T> {
  const host = process.env.OPEN_METEO_API_KEY
    ? 'customer-geocoding-api.open-meteo.com'
    : 'geocoding-api.open-meteo.com'
  const url = new URL(path, `https://${host}`)
  if (process.env.OPEN_METEO_API_KEY) url.searchParams.set('apikey', process.env.OPEN_METEO_API_KEY)
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
      next: { revalidate: 86400 },
    })
    if (!response.ok) throw new Error('Location lookup failed')
    return (await response.json()) as T
  } catch {
    throw new LocationSubmissionError(
      'Location search is temporarily unavailable. Please try again.',
      503,
    )
  }
}
export async function searchUSLocations(query: unknown): Promise<LocationMatch[]> {
  if (typeof query !== 'string' || query.trim().length < 2 || query.trim().length > 100)
    throw new LocationSubmissionError('Enter a city or ZIP code (2–100 characters).')
  const params = new URLSearchParams({
    name: query.trim(),
    countryCode: 'US',
    count: '20',
    language: 'en',
  })
  const result = await geocode<{ results?: LocationMatch[] }>(`/v1/search?${params}`)
  return (result.results || [])
    .filter(isUSMatch)
    .map(({ id, name, admin1, admin2, latitude, longitude, country_code }) => ({
      id,
      name,
      admin1,
      admin2,
      latitude,
      longitude,
      country_code,
    }))
}
export async function resolveUSLocation(id: unknown) {
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0)
    throw new LocationSubmissionError('Choose a US location from the search results.')
  // Resolve provider ID on the server. Never accept submitted coordinates, status, or ownership.
  const match = await geocode<LocationMatch>(`/v1/get?id=${id}&language=en`)
  if (!isUSMatch(match) || match.id !== id)
    throw new LocationSubmissionError('Choose a location in the United States.')
  return match
}
export async function submitUSLocation(payload: Payload, req: PayloadRequest, locationID: unknown) {
  const match = await resolveUSLocation(locationID)
  const id = match.id
  const baseSlug = `${match.name}-${match.admin1}`
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 75)
  const slug = `${baseSlug}-${id}`
  const matches = await payload.find({
    collection: 'locations',
    where: { or: [{ geonamesID: { equals: id } }, { slug: { in: [baseSlug, slug] } }] },
    limit: 10,
    depth: 0,
    req,
    // Intentional internal lookup includes pending submissions to avoid duplicates.
    overrideAccess: true,
  })
  const existing = matches.docs.find(
    (place) =>
      place.geonamesID === id ||
      place.slug === slug ||
      distanceMiles(place.coordinates, [match.longitude, match.latitude]) < 3,
  )
  let weather: Awaited<ReturnType<typeof verifyLocationWeather>>
  try {
    const coordinates = existing?.coordinates || [match.longitude, match.latitude]
    weather = await verifyLocationWeather(coordinates[0], coordinates[1])
  } catch {
    throw new LocationSubmissionError(
      'Weather could not be verified for this location. Please try again later.',
      422,
    )
  }
  let location: Location
  if (existing) {
    location = existing
  } else
    try {
      location = await payload.create({
        collection: 'locations',
        data: {
          name: match.name,
          state: match.admin1,
          slug,
          geonamesID: id,
          coordinates: [match.longitude, match.latitude],
          timeZone: weather.timeZone,
          forecastZone: weather.forecastZone,
          countyZone: weather.countyZone,
          status: 'pending',
          fallbackEligible: false,
          discoveryEnabled: false,
          submittedBy: req.user?.id || null,
          personalUsers: req.user ? [req.user.id] : [],
          submittedAt: new Date().toISOString(),
          weatherVerifiedAt: new Date().toISOString(),
        },
        req,
        // Narrow, verified submission path. Direct public collection writes remain blocked.
        overrideAccess: true,
      })
    } catch (error) {
      // A simultaneous submission may have won the unique slug race.
      const duplicate = await payload.find({
        collection: 'locations',
        where: { slug: { equals: slug } },
        depth: 0,
        limit: 1,
        req,
        overrideAccess: true,
      })
      if (!duplicate.docs.length) throw error
      location = duplicate.docs[0]
    }
  if (req.user) {
    const users = (location.personalUsers || []).map((user) =>
      typeof user === 'string' ? user : user.id,
    )
    if (!users.includes(req.user.id)) {
      await payload.update({
        collection: 'locations',
        id: location.id,
        data: { personalUsers: [...users, req.user.id] },
        req,
        overrideAccess: true,
      })
    }
  }
  if (req.user) {
    const preferences = (
      await payload.find({
        collection: 'preferences',
        where: { owner: { equals: req.user.id } },
        limit: 1,
        depth: 0,
        req,
        overrideAccess: false,
      })
    ).docs[0]
    const saved = preferences?.places || []
    if (
      !saved.some(
        (place) =>
          (typeof place.location === 'string' ? place.location : place.location.id) === location.id,
      ) &&
      saved.length < 20
    ) {
      const changes = {
        places: [...saved, { location: location.id }],
        defaultLocation: preferences?.defaultLocation || location.id,
      }
      if (preferences)
        await payload.update({
          collection: 'preferences',
          id: preferences.id,
          data: changes,
          req,
          overrideAccess: false,
        })
      else
        await payload.create({
          collection: 'preferences',
          data: { owner: req.user.id, ...changes },
          req,
          overrideAccess: false,
        })
    }
  }
  return {
    status: location.status === 'published' ? 'published' : 'pending',
    slug: location.slug,
    locationID: location.id,
  }
}
