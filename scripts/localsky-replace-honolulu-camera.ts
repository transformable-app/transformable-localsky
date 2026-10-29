import 'dotenv/config'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'

const databaseURL = new URL(process.env.DATABASE_URL || '')
if (!['localhost', '127.0.0.1', '[::1]'].includes(databaseURL.hostname)) {
  throw new Error('Camera replacement requires a local database.')
}
const payload = await getPayload({ config })
try {
  const admins = await payload.find({
    collection: 'users',
    where: { or: [{ role: { equals: 'Admin' } }, { role: { exists: false } }] },
    limit: 1,
    overrideAccess: true,
  })
  if (!admins.docs[0]) throw new Error('An existing administrator is required.')
  const req = await createLocalReq({ user: admins.docs[0] }, payload)
  const camera = await payload.findByID({
    collection: 'cameras',
    id: '6ad28eb3da39dd8532c9b40f',
    depth: 1,
    req,
    overrideAccess: false,
  })
  if (
    typeof camera.location !== 'object' ||
    camera.location.slug !== 'honolulu-hawaii' ||
    !['WIUg8wzhq1g', '4CK0CsimBHs'].includes(camera.videoID)
  ) {
    throw new Error('The Honolulu camera no longer matches the expected record.')
  }
  const updated = await payload.update({
    collection: 'cameras',
    id: camera.id,
    req,
    overrideAccess: false,
    data: {
      name: 'Waikiki Beach — Marriott Resort & Spa',
      videoID: '4CK0CsimBHs',
      sourceURL: 'https://www.youtube.com/watch?v=4CK0CsimBHs',
      attribution: 'Ozolio Live / Waikiki Beach Marriott Resort & Spa',
      approval: 'approved',
      availability: 'live',
      enabled: true,
      checkedAt: new Date().toISOString(),
      lastSuccessfulCheck: new Date().toISOString(),
      rightsNotes:
        'Checked 2026-10-16: YouTube reported live, playable and embeddable. Visually confirmed live camera playback with no baked-in advertisement strip; small Ozolio logo remains. Standard YouTube ads can still play. Replaces Waikiki Aquarium feed in the same record.',
    },
  })
  payload.logger.info(`Updated Honolulu: ${updated.name} (${updated.videoID}); ID ${updated.id}`)
} finally {
  await payload.destroy()
}
