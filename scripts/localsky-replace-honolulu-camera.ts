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
    !['WIUg8wzhq1g', '4CK0CsimBHs', 'f_yY-0miTzo'].includes(camera.videoID)
  ) {
    throw new Error('The Honolulu camera no longer matches the expected record.')
  }
  const updated = await payload.update({
    collection: 'cameras',
    id: camera.id,
    req,
    overrideAccess: false,
    data: {
      videoID: 'f_yY-0miTzo',
      sourceURL: 'https://www.youtube.com/watch?v=f_yY-0miTzo',
      availability: 'unknown',
      checkedAt: null,
      lastSuccessfulCheck: null,
      rightsNotes:
        'Video replaced at administrator request on 2026-11-28. Playback and availability of the replacement have not been verified.',
    },
  })
  payload.logger.info(`Updated Honolulu: ${updated.name} (${updated.videoID}); ID ${updated.id}`)
} finally {
  await payload.destroy()
}
