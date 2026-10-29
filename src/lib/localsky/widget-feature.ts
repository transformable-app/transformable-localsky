import { getPayload, type Payload } from 'payload'
import config from '@payload-config'
import type { LocalskySetting } from '@/payload-types'

// Admin opt-in is required; the environment can explicitly force widgets off.
export function widgetsEnabled(settings?: Pick<LocalskySetting, 'widgetsEnabled'>): boolean {
  return process.env.LOCALSKY_WIDGETS_ENABLED !== 'false' && settings?.widgetsEnabled === true
}

export async function getWidgetsEnabled(payload?: Payload): Promise<boolean> {
  if (process.env.LOCALSKY_WIDGETS_ENABLED === 'false') return false
  const client = payload || (await getPayload({ config }))
  const settings = await client.findGlobal({ slug: 'localsky-settings', overrideAccess: false })
  return widgetsEnabled(settings)
}
