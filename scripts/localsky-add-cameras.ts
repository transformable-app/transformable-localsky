import 'dotenv/config'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'

const cameras = [
  ['san-diego-california', 'San Diego Bay — rotating views', 'edz0ux7JClE', 'San Diego Web Cam'],
  ['new-york-new-york', 'Times Square North', 'JQ_jwk_7OVE', 'EarthCam'],
  ['chicago-illinois', 'Willis Tower Skydeck', 'O0UGT7AT3aw', 'EarthCam / Skydeck Chicago'],
  ['miami-florida', 'PortMiami — arrivals and departures', 'm1R-LmvVt30', 'Cruise Ships Live'],
  [
    'honolulu-hawaii',
    'Waikiki Beach — Marriott Resort & Spa',
    '4CK0CsimBHs',
    'Ozolio Live / Waikiki Beach Marriott Resort & Spa',
  ],
] as const

// This maintenance script is only authorized for the local database.
const databaseURL = new URL(process.env.DATABASE_URL || '')
if (!['localhost', '127.0.0.1', '[::1]'].includes(databaseURL.hostname)) {
  throw new Error('Camera import requires a local database.')
}

const payload = await getPayload({ config })
try {
  const admins = await payload.find({
    collection: 'users',
    where: { or: [{ role: { equals: 'Admin' } }, { role: { exists: false } }] },
    limit: 1,
    overrideAccess: true,
  })
  const admin = admins.docs[0]
  if (!admin) throw new Error('An existing administrator is required.')
  const req = await createLocalReq({ user: admin }, payload)

  // Resolve every location before writing any camera records.
  const resolved = []
  for (const [slug, name, videoID, attribution] of cameras) {
    const locations = await payload.find({
      collection: 'locations',
      where: { slug: { equals: slug } },
      limit: 1,
      depth: 0,
      req,
      overrideAccess: false,
    })
    const location = locations.docs[0]
    if (!location) throw new Error(`Missing location: ${slug}`)
    resolved.push({ location, name, videoID, attribution })
  }

  for (const { location, name, videoID, attribution } of resolved) {
    const existing = await payload.find({
      collection: 'cameras',
      where: { and: [{ videoID: { equals: videoID } }, { location: { equals: location.id } }] },
      limit: 1,
      depth: 0,
      req,
      overrideAccess: false,
    })
    const checkedAt = new Date().toISOString()
    const data = {
      name,
      location: location.id,
      provider: 'youtube' as const,
      videoID,
      sourceURL: `https://www.youtube.com/watch?v=${videoID}`,
      attribution,
      approval: 'approved' as const,
      availability: 'live' as const,
      enabled: true,
      checkedAt,
      rightsNotes:
        'YouTube reported isLive=true, playabilityStatus=OK and playableInEmbed=true on 2026-10-16. Uses the official YouTube embed with provider controls. Playback inside LocalSky has not been verified.',
    }
    const camera = existing.docs[0]
      ? await payload.update({
          collection: 'cameras',
          id: existing.docs[0].id,
          data,
          req,
          overrideAccess: false,
        })
      : await payload.create({
          collection: 'cameras',
          data,
          req,
          overrideAccess: false,
        })
    payload.logger.info(`${location.name}: ${camera.name} (${camera.videoID})`)
  }
} finally {
  await payload.destroy()
}
