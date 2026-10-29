import 'dotenv/config'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { seedLocalSky } from '../src/lib/localsky/seed'
const payload = await getPayload({ config })
try {
  const admins = await payload.find({
    collection: 'users',
    where: { or: [{ role: { equals: 'Admin' } }, { role: { exists: false } }] },
    limit: 1,
    overrideAccess: true,
  })
  const req = await createLocalReq({ user: admins.docs[0] || undefined }, payload)
  await seedLocalSky(payload, req, !admins.docs[0])
  payload.logger.info(
    'LocalSky: eight Explore US locations and their approved videos added if missing.',
  )
} finally {
  await payload.destroy()
}
