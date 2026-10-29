import { widgetsEnabled } from './widget-feature'
import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { headers } from 'next/headers'
import { visibleLocations } from './personal-locations'
export async function publicData() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  const req = await createLocalReq(
    { user: user || undefined, req: { headers: requestHeaders } },
    payload,
  )
  const [places, cameras, settings] = await Promise.all([
    payload.find({
      collection: 'locations',
      where: visibleLocations(req),
      req,
      overrideAccess: false,
      pagination: false,
      depth: 0,
      sort: 'name',
      limit: 1000,
    }),
    payload.find({
      collection: 'cameras',
      overrideAccess: false,
      pagination: false,
      depth: 0,
      sort: 'priority',
      limit: 1000,
    }),
    payload.findGlobal({ slug: 'localsky-settings', overrideAccess: false }),
  ])
  return {
    places: places.docs,
    cameras: cameras.docs,
    settings: { ...settings, widgetsEnabled: widgetsEnabled(settings) },
  }
}
export async function session() {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await headers() })
  return { payload, user }
}
