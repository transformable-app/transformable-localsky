import type { Payload, PayloadRequest } from 'payload'
import type { Camera } from '@/payload-types'

// Explore US baseline captured from the reviewed local catalog on 2026-10-16.
// Seattle updated to the SEA-TAC Airport stream on 2026-10-19.
// Keep these records in source so fresh installations get the same places and videos.
const cameras: (Pick<
  Camera,
  'name' | 'videoID' | 'attribution' | 'sourceURL' | 'coordinates' | 'priority'
> & { locationSlug: string })[] = [
  {
    locationSlug: 'anchorage-alaska',
    name: 'Lake Hood Seaplane Base',
    videoID: '61pi8UjLOlo',
    attribution: 'StreamTime LIVE / Alaska Aviation Museum',
    sourceURL: 'https://streamtimelive.com/lake-hood/',
    coordinates: [-149.965, 61.178],
    priority: 1,
  },
  {
    locationSlug: 'seattle-washington',
    name: 'SEA-TAC Airport (SEA) LIVE 24/7',
    videoID: 'S48Tq3RCjV8',
    attribution: 'Beaker & Honeydew / Video courtesy of Fox News',
  },
  {
    locationSlug: 'san-diego-california',
    name: 'San Diego Bay — rotating views',
    videoID: 'edz0ux7JClE',
    attribution: 'San Diego Web Cam',
  },
  {
    locationSlug: 'philadelphia-pennsylvania',
    name: 'Earthcam Philadelphia',
    videoID: '9mMnqO1UuIU',
    attribution: 'Earthcam Philadelphia Live on YouTube',
  },
  {
    locationSlug: 'new-york-new-york',
    name: 'Times Square North',
    videoID: 'JQ_jwk_7OVE',
    attribution: 'EarthCam',
  },
  {
    locationSlug: 'chicago-illinois',
    name: 'Willis Tower Skydeck',
    videoID: 'O0UGT7AT3aw',
    attribution: 'EarthCam / Skydeck Chicago',
  },
  {
    locationSlug: 'miami-florida',
    name: 'PortMiami — arrivals and departures',
    videoID: 'm1R-LmvVt30',
    attribution: 'Cruise Ships Live',
  },
  {
    locationSlug: 'honolulu-hawaii',
    name: 'Waikiki Beach — Marriott Resort & Spa',
    videoID: '4CK0CsimBHs',
    attribution: 'Ozolio Live / Waikiki Beach Marriott Resort & Spa',
  },
]

export async function seedLocalSky(payload: Payload, req: PayloadRequest, overrideAccess = false) {
  const cities = [
    ['Anchorage', 'Alaska', 'Alaska', -149.9003, 61.2181, 'America/Anchorage'],
    ['Seattle', 'Washington', 'West', -122.3321, 47.6062, 'America/Los_Angeles'],
    ['San Diego', 'California', 'West', -117.1611, 32.7157, 'America/Los_Angeles'],
    ['Philadelphia', 'Pennsylvania', 'Northeast', -75.1652, 39.9526, 'America/New_York'],
    ['New York', 'New York', 'Northeast', -74.006, 40.7128, 'America/New_York'],
    ['Chicago', 'Illinois', 'Midwest', -87.6298, 41.8781, 'America/Chicago'],
    ['Miami', 'Florida', 'Southeast', -80.1918, 25.7617, 'America/New_York'],
    ['Honolulu', 'Hawaii', 'Hawaii', -157.8583, 21.3069, 'Pacific/Honolulu'],
  ] as const
  for (const [name, state, region, longitude, latitude, timeZone] of cities) {
    const slug = `${name}-${state}`.toLowerCase().replace(/ /g, '-')
    const existing = await payload.find({
      collection: 'locations',
      where: { slug: { equals: slug } },
      req,
      overrideAccess,
      limit: 1,
    })
    if (!existing.docs.length && slug === 'philadelphia-pennsylvania') {
      const previous = await payload.find({
        collection: 'locations',
        where: { slug: { equals: 'newtown-square-pennsylvania' } },
        req,
        overrideAccess,
        limit: 1,
      })
      if (previous.docs[0]) {
        // Preserve the location ID so saved places keep their relationship.
        await payload.update({
          collection: 'locations',
          id: previous.docs[0].id,
          data: { name, slug, coordinates: [longitude, latitude] },
          req,
          overrideAccess,
        })
        continue
      }
    }
    if (!existing.docs.length)
      await payload.create({
        collection: 'locations',
        data: {
          name,
          slug,
          state,
          region,
          coordinates: [longitude, latitude],
          timeZone,
          status: 'published',
          fallbackEligible: true,
        },
        req,
        overrideAccess,
      })
  }
  for (const { locationSlug, ...camera } of cameras) {
    const places = await payload.find({
      collection: 'locations',
      where: { slug: { equals: locationSlug } },
      req,
      overrideAccess,
      depth: 0,
      limit: 1,
    })
    const place = places.docs[0]
    if (!place) throw new Error(`Missing seed location: ${locationSlug}`)
    const existing = await payload.find({
      collection: 'cameras',
      where: {
        and: [{ videoID: { equals: camera.videoID } }, { location: { equals: place.id } }],
      },
      req,
      overrideAccess,
      depth: 0,
      limit: 1,
    })
    // Preserve subsequent moderation, availability checks, and administrator edits.
    if (!existing.docs.length)
      await payload.create({
        collection: 'cameras',
        req,
        overrideAccess,
        data: {
          ...camera,
          location: place.id,
          provider: 'youtube',
          sourceURL: camera.sourceURL || `https://www.youtube.com/watch?v=${camera.videoID}`,
          approval: 'approved',
          availability: 'live',
          enabled: true,
          priority: camera.priority ?? 100,
          rightsNotes:
            'Seeded from the approved Explore US catalog. Availability reflects the seed catalog snapshot; seeding does not perform a fresh playback check.',
        },
      })
  }
}
