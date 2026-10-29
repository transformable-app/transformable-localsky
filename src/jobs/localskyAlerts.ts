import { createHash, randomBytes } from 'node:crypto'
import type { PayloadRequest, TaskConfig, Where } from 'payload'
import type { AlertEvent, AlertSubscription, Location, User } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'
import {
  subscriptionNtfyURL,
  publishNtfy,
  NtfyDeliveryRejected,
} from '@/lib/localsky/ntfy-delivery'

const NWS_HEADERS = {
  Accept: 'application/geo+json',
  'User-Agent': process.env.NWS_USER_AGENT || 'LocalSky (weather alerts)',
}
const date = () => new Date().toISOString()
const relationID = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : value && typeof value === 'object' && 'id' in value
      ? String((value as { id: unknown }).id)
      : ''
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
class SuppressDelivery extends Error {}
class KnownDeliveryFailure extends Error {}
const CLAIM_LEASE_MS = 120000

type NwsFeature = {
  id: string
  geometry: unknown
  properties: {
    id?: string
    event?: string
    headline?: string
    description?: string
    instruction?: string
    severity?: string
    sent?: string
    effective?: string
    expires?: string
    ends?: string
    status?: string
    messageType?: string
    references?: unknown[]
    affectedZones?: string[]
    web?: string
    areaDesc?: string
  }
}

async function requestAlerts(): Promise<NwsFeature[]> {
  const url = new URL('https://api.weather.gov/alerts/active')
  const response = await fetch(url, {
    headers: NWS_HEADERS,
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  })
  if (!response.ok) throw new Error(`NWS alert request failed (${response.status})`)
  const result = (await response.json()) as { features?: NwsFeature[] }
  return result.features || []
}

const zoneCode = (value: unknown): string => {
  if (typeof value !== 'string') return ''
  try {
    return new URL(value).pathname.split('/').filter(Boolean).pop() || ''
  } catch {
    return ''
  }
}

type Coordinate = [number, number]
type GeoShape = { type?: string; coordinates?: unknown }
const pointInRing = (point: Coordinate, ring: unknown): boolean => {
  if (!Array.isArray(ring)) return false
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i] as number[]
    const b = ring[j] as number[]
    if (!Array.isArray(a) || !Array.isArray(b)) continue
    const crosses =
      a[1] > point[1] !== b[1] > point[1] &&
      point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1] || Number.EPSILON) + a[0]
    if (crosses) inside = !inside
  }
  return inside
}
const pointInGeometry = (point: Coordinate, geometry: unknown): boolean => {
  if (!geometry || typeof geometry !== 'object') return false
  const shape = geometry as GeoShape
  if (shape.type === 'Polygon' && Array.isArray(shape.coordinates)) {
    const rings = shape.coordinates as unknown[]
    return Boolean(
      rings.length &&
      pointInRing(point, rings[0]) &&
      !rings.slice(1).some((ring) => pointInRing(point, ring)),
    )
  }
  if (shape.type === 'MultiPolygon' && Array.isArray(shape.coordinates))
    return (shape.coordinates as unknown[]).some((polygon) => {
      if (!Array.isArray(polygon)) return false
      return Boolean(
        polygon.length &&
        pointInRing(point, polygon[0]) &&
        !polygon.slice(1).some((ring) => pointInRing(point, ring)),
      )
    })
  return false
}

export function matchedAlertPlaces(
  event: AlertEvent,
  subscription: AlertSubscription,
  locations: Location[],
): Location[] {
  const category = (['Warning', 'Watch', 'Advisory'] as const).find((value) =>
    (event.event || '').endsWith(value),
  )
  if (!category || !subscription.events?.includes(category) || event.status === 'expired') return []
  const selected = new Set((subscription.locations || []).map(relationID))
  const affected = new Set(
    (Array.isArray(event.affectedZones) ? event.affectedZones : [])
      .filter((zone): zone is string => typeof zone === 'string')
      .map(zoneCode)
      .filter(Boolean),
  )
  const hasPolygon = Boolean(
    event.geometry &&
    typeof event.geometry === 'object' &&
    ['Polygon', 'MultiPolygon'].includes(String((event.geometry as GeoShape).type)),
  )
  return locations.filter((location) => {
    if (!selected.has(location.id) || location.status !== 'published') return false
    if (hasPolygon) return pointInGeometry(location.coordinates, event.geometry)
    return [location.forecastZone, location.countyZone].some((zone) => affected.has(zoneCode(zone)))
  })
}

export async function enqueueForEvent(
  req: PayloadRequest,
  event: AlertEvent,
  locations: Location[],
  subscriptions: AlertSubscription[],
) {
  // Avoid notifying on old active alerts when the worker resumes after an outage.
  if (!event.issuedAt || Date.now() - Date.parse(event.issuedAt) > 10 * 60 * 1000) return
  for (const subscription of subscriptions) {
    const places = matchedAlertPlaces(event, subscription, locations)
    if (!places.length) continue
    const ownerID = relationID(subscription.owner)
    if (!ownerID) continue
    const targets: Array<{ channel: 'email' | 'ntfy'; address: string }> = []
    if (
      subscription.emailEnabled &&
      subscription.deliveryStatus === 'confirmed' &&
      subscription.deliveryEmail
    )
      targets.push({ channel: 'email', address: subscription.deliveryEmail })
    const ntfyURL = subscriptionNtfyURL(subscription)
    if (subscription.ntfyEnabled && ntfyURL) targets.push({ channel: 'ntfy', address: ntfyURL })
    for (const target of targets) {
      const deliveryKey = hash(
        `${ownerID}:${target.channel}:${target.channel === 'ntfy' && !subscription.ntfyURL ? subscription.ntfyTopic : target.address}:${event.sourceID}:${event.updateVersion || ''}`,
      )
      const queued = await req.payload.find({
        collection: 'email-deliveries',
        where: { deliveryKey: { equals: deliveryKey } },
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
      })
      if (queued.docs.length) continue
      try {
        await req.payload.create({
          collection: 'email-deliveries',
          data: {
            deliveryKey,
            owner: ownerID,
            subscription: subscription.id,
            event: event.id,
            eventVersion: event.updateVersion,
            matchedLocations: places.map((place) => place.id),
            channel: target.channel,
            target: target.address,
            status: 'pending',
            attempts: 0,
          },
          overrideAccess: true,
          req,
        })
      } catch (error) {
        // Mongo uniqueness errors may be wrapped as Payload ValidationErrors.
        // Confirm the exact key exists rather than parsing a translated message.
        const duplicate = await req.payload.find({
          collection: 'email-deliveries',
          where: { deliveryKey: { equals: deliveryKey } },
          depth: 0,
          limit: 1,
          overrideAccess: true,
          req,
        })
        if (!duplicate.docs.length) throw error
      }
    }
  }
}

export const ingestLocalSkyAlertsTask: TaskConfig = {
  slug: 'localsky-ingest-alerts',
  label: 'LocalSky: ingest NWS alerts',
  schedule: [{ cron: '* * * * *', queue: 'localsky-alerts' }],
  concurrency: { key: () => 'localsky-alert-ingestion', exclusive: true, supersedes: true },
  handler: async ({ req }) => {
    const [placesResult, subscriptionsResult, eventsResult] = await Promise.all([
      req.payload.find({
        collection: 'locations',
        where: { status: { equals: 'published' } },
        depth: 0,
        limit: 1000,
        overrideAccess: true,
        req,
      }),
      req.payload.find({
        collection: 'alert-subscriptions',
        where: { or: [{ emailEnabled: { equals: true } }, { ntfyEnabled: { equals: true } }] },
        depth: 0,
        limit: 10000,
        overrideAccess: true,
        req,
      }),
      req.payload.find({
        collection: 'alert-events',
        where: { status: { in: ['active', 'updated'] } },
        depth: 0,
        limit: 10000,
        overrideAccess: true,
        req,
      }),
    ])
    const places = placesResult.docs as Location[]
    const subscriptions = subscriptionsResult.docs as AlertSubscription[]
    const zones = [
      ...new Set(
        places
          .flatMap((place) => [zoneCode(place.forecastZone), zoneCode(place.countyZone)])
          .filter(Boolean),
      ),
    ]
    const found = new Map((await requestAlerts()).map((feature) => [feature.id, feature]))
    let processed = 0
    for (const feature of found.values()) {
      const p = feature.properties
      if (!p.event || !p.expires) continue
      let sourceID = p.id || feature.id
      const updateVersion = p.sent || p.effective || ''
      let existing = await req.payload.find({
        collection: 'alert-events',
        where: { sourceID: { equals: sourceID } },
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
      })
      if (!existing.docs[0]) {
        for (const reference of p.references || []) {
          const identifier =
            typeof reference === 'string'
              ? reference
              : reference && typeof reference === 'object' && 'identifier' in reference
                ? String((reference as { identifier: unknown }).identifier)
                : ''
          if (!identifier) continue
          existing = await req.payload.find({
            collection: 'alert-events',
            where: { sourceID: { equals: identifier } },
            depth: 0,
            limit: 1,
            overrideAccess: true,
            req,
          })
          if (existing.docs[0]) {
            sourceID = (existing.docs[0] as AlertEvent).sourceID
            break
          }
        }
      }
      const previous = existing.docs[0] as AlertEvent | undefined
      const eventStatus: NonNullable<AlertEvent['status']> =
        p.messageType === 'Cancel'
          ? 'cancelled'
          : Date.parse(p.expires) <= Date.now()
            ? 'expired'
            : previous && previous.updateVersion !== updateVersion
              ? 'updated'
              : 'active'
      const eventData = {
        sourceID,
        event: p.event,
        headline: p.headline || p.event,
        description: p.description || '',
        severity: p.severity || '',
        sourceURL: p.web || `https://www.weather.gov/`,
        updateVersion,
        references: p.references || [],
        geometry: (feature.geometry || null) as AlertEvent['geometry'],
        affectedZones: p.affectedZones || [],
        issuedAt: p.sent || p.effective || date(),
        expiresAt: p.expires,
        status: eventStatus,
        instructions: p.instruction || '',
      }
      if (
        previous &&
        previous.updateVersion === updateVersion &&
        previous.status === eventData.status
      ) {
        await enqueueForEvent(req, previous, places, subscriptions)
        continue
      }
      const event = previous
        ? await req.payload.update({
            collection: 'alert-events',
            id: previous.id,
            data: eventData,
            overrideAccess: true,
            req,
          })
        : await req.payload.create({
            collection: 'alert-events',
            data: eventData,
            overrideAccess: true,
            req,
          })
      if (previous && previous.updateVersion !== updateVersion) {
        const stale = await req.payload.find({
          collection: 'email-deliveries',
          where: {
            and: [
              { event: { equals: previous.id } },
              { eventVersion: { not_equals: updateVersion } },
              { status: { in: ['pending', 'failed'] } },
            ],
          },
          depth: 0,
          limit: 1000,
          overrideAccess: true,
          req,
        })
        for (const delivery of stale.docs)
          await req.payload.update({
            collection: 'email-deliveries',
            id: delivery.id,
            data: {
              status: 'suppressed',
              suppressedAt: date(),
              lastError: 'Replaced by a newer NWS alert update.',
            },
            overrideAccess: true,
            req,
          })
      }
      await enqueueForEvent(req, event as AlertEvent, places, subscriptions)
      processed++
    }
    const unfinished = await req.payload.find({
      collection: 'alert-events',
      where: {
        and: [
          { issuedAt: { greater_than: new Date(Date.now() - 600000).toISOString() } },
          { expiresAt: { greater_than: date() } },
          { status: { in: ['active', 'updated', 'cancelled'] } },
        ],
      },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req,
    })
    for (const event of unfinished.docs)
      await enqueueForEvent(req, event as AlertEvent, places, subscriptions)
    // Expire cached records after validity ends, even when NWS omits them from active results.
    for (const item of eventsResult.docs as AlertEvent[]) {
      if (item.status !== 'expired' && Date.parse(item.expiresAt || '') <= Date.now())
        await req.payload.db.updateOne({
          collection: 'alert-events',
          where: { and: [{ id: { equals: item.id } }, { expiresAt: { less_than_equal: date() } }] },
          data: { status: 'expired', updatedAt: date() },
          req,
        })
    }
    return { output: { zones: zones.length, alerts: found.size, changed: processed } }
  },
}

export function dueAlertDeliveryWhere(now: string): Where {
  return {
    and: [
      { status: { in: ['pending', 'failed'] } },
      { attempts: { less_than: 5 } },
      { or: [{ nextAttemptAt: { exists: false } }, { nextAttemptAt: { less_than_equal: now } }] },
    ],
  }
}

export async function recoverAlertDeliveryClaims(req: PayloadRequest, now: string): Promise<void> {
  const stale = await req.payload.find({
    collection: 'email-deliveries',
    where: {
      and: [
        { status: { equals: 'claimed' } },
        {
          or: [
            { leaseExpiresAt: { less_than_equal: now } },
            {
              and: [
                { leaseExpiresAt: { exists: false } },
                {
                  claimedAt: {
                    less_than_equal: new Date(Date.parse(now) - CLAIM_LEASE_MS).toISOString(),
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
  })
  for (const delivery of stale.docs) {
    // Old claims lack a dispatch marker, so their outcome is also unknown.
    const uncertain = Boolean(delivery.sendStartedAt || !delivery.leaseExpiresAt)
    await req.payload.db.updateOne({
      collection: 'email-deliveries',
      where: {
        and: [
          { id: { equals: delivery.id } },
          { status: { equals: 'claimed' } },
          { claimedAt: { equals: delivery.claimedAt } },
        ],
      },
      data: {
        status: uncertain ? 'uncertain' : (delivery.attempts || 0) >= 5 ? 'failed' : 'pending',
        claimID: null,
        leaseExpiresAt: null,
        nextAttemptAt: now,
        updatedAt: now,
        lastError: uncertain
          ? 'Worker stopped after dispatch may have started. Check the provider before retrying.'
          : 'Claim expired before dispatch; safe to retry.',
      },
      req,
    })
  }
}

async function finishDelivery(
  req: PayloadRequest,
  id: string,
  claimID: string,
  data: Record<string, unknown>,
) {
  return req.payload.db.updateOne({
    collection: 'email-deliveries',
    where: {
      and: [
        { id: { equals: id } },
        { status: { equals: 'claimed' } },
        { claimID: { equals: claimID } },
      ],
    },
    data: { ...data, claimID: null, leaseExpiresAt: null, updatedAt: date() },
    req,
  })
}

export const deliverLocalSkyAlertsTask: TaskConfig = {
  slug: 'localsky-deliver-alerts',
  label: 'LocalSky: deliver alerts',
  schedule: [{ cron: '* * * * *', queue: 'localsky-alerts' }],
  concurrency: { key: () => 'localsky-alert-delivery', exclusive: true, supersedes: true },
  handler: async ({ req }) => {
    const now = date()
    await recoverAlertDeliveryClaims(req, now)
    const due = await req.payload.find({
      collection: 'email-deliveries',
      where: dueAlertDeliveryWhere(now),
      depth: 0,
      limit: 100,
      sort: 'createdAt',
      overrideAccess: true,
      req,
    })
    let sent = 0
    let lastEmailRequestAt = 0
    const configuredDelay = Number(process.env.SMTP_REQUEST_DELAY_MS)
    const emailDelayMs =
      process.env.SMTP_REQUEST_DELAY_MS && Number.isFinite(configuredDelay) && configuredDelay >= 0
        ? Math.floor(configuredDelay)
        : 500
    for (const delivery of due.docs) {
      const deliveryID = delivery.id
      const claimID = randomBytes(12).toString('hex')
      // Internal adapter CAS keeps a second worker from claiming the same row.
      // This collection has no mutation hooks that need Local API execution.
      const attemptNumber = (delivery.attempts || 0) + 1
      const claimed = await req.payload.db.updateOne({
        collection: 'email-deliveries',
        where: { and: [{ id: { equals: deliveryID } }, dueAlertDeliveryWhere(date())] },
        data: {
          status: 'claimed',
          claimID,
          claimedAt: date(),
          leaseExpiresAt: new Date(Date.now() + CLAIM_LEASE_MS).toISOString(),
          sendStartedAt: null,
          attempts: attemptNumber,
        },
        req,
      })
      if (!claimed) continue
      let providerStarted = false
      const startDispatch = async () => {
        const current = await req.payload.db.updateOne({
          collection: 'email-deliveries',
          where: {
            and: [
              { id: { equals: deliveryID } },
              { status: { equals: 'claimed' } },
              { claimID: { equals: claimID } },
              { leaseExpiresAt: { greater_than: date() } },
            ],
          },
          data: {
            sendStartedAt: date(),
            leaseExpiresAt: new Date(Date.now() + CLAIM_LEASE_MS).toISOString(),
          },
          req,
        })
        if (!current) throw new SuppressDelivery('Delivery lease no longer belongs to this worker.')
        providerStarted = true
      }
      try {
        const event = (await req.payload.findByID({
          collection: 'alert-events',
          id: relationID(delivery.event),
          depth: 0,
          overrideAccess: true,
          req,
        })) as AlertEvent
        const subscription = (await req.payload.findByID({
          collection: 'alert-subscriptions',
          id: relationID(delivery.subscription),
          depth: 0,
          overrideAccess: true,
          req,
        })) as AlertSubscription
        if (
          !event ||
          !subscription ||
          delivery.eventVersion !== event.updateVersion ||
          event.status === 'expired' ||
          Date.parse(event.expiresAt || '') <= Date.now() ||
          !event.issuedAt ||
          Date.now() - Date.parse(event.issuedAt) > 15 * 60 * 1000
        )
          throw new SuppressDelivery(
            'Alert expired, changed version, or became stale before delivery.',
          )
        const owner = (await req.payload.findByID({
          collection: 'users',
          id: relationID(delivery.owner),
          depth: 0,
          overrideAccess: true,
          req,
        })) as User
        const targets = subscription.locations.map(relationID)
        const places = await req.payload.find({
          collection: 'locations',
          where: { id: { in: targets } },
          depth: 0,
          limit: 30,
          overrideAccess: true,
          req,
        })
        const originalMatches = new Set((delivery.matchedLocations || []).map(relationID))
        const matched = matchedAlertPlaces(event, subscription, places.docs as Location[]).filter(
          (place) => originalMatches.has(place.id),
        )
        if (!matched.length)
          throw new SuppressDelivery('No subscribed places or categories still match this alert.')
        const placeText = matched.map((p) => p.name).join(', ')
        const title = event.headline || event.event || 'NWS weather alert'
        const geometryType =
          event.geometry && typeof event.geometry === 'object'
            ? String((event.geometry as GeoShape).type)
            : ''
        const zoneNote = ['Polygon', 'MultiPolygon'].includes(geometryType)
          ? ''
          : 'Place matching is based on NWS forecast/county zones.'
        const text = [
          title,
          event.status === 'cancelled'
            ? 'This alert has been canceled by the National Weather Service.'
            : '',
          placeText ? `Affected places: ${placeText}` : '',
          zoneNote,
          event.description || '',
          event.instructions ? `Instructions: ${event.instructions}` : '',
          `Expires: ${event.expiresAt}`,
          `Official alert: ${event.sourceURL}`,
        ]
          .filter(Boolean)
          .join('\n\n')
        if (delivery.channel === 'email') {
          if (!process.env.SMTP_URL)
            throw new KnownDeliveryFailure('Configure SMTP_URL before sending alert email.')
          if (
            !subscription.emailEnabled ||
            subscription.deliveryStatus !== 'confirmed' ||
            !subscription.deliveryEmail ||
            subscription.deliveryEmail !== owner.email ||
            delivery.target !== subscription.deliveryEmail
          )
            throw new SuppressDelivery('Email subscription is no longer active.')
          const elapsed = Date.now() - lastEmailRequestAt
          if (lastEmailRequestAt && elapsed < emailDelayMs)
            await new Promise((resolve) => setTimeout(resolve, emailDelayMs - elapsed))
          const rawToken = randomBytes(32).toString('base64url')
          await req.payload.create({
            collection: 'email-tokens',
            data: {
              tokenHash: hash(rawToken),
              subscription: subscription.id,
              purpose: 'unsubscribe',
              destination: subscription.deliveryEmail,
              expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            },
            overrideAccess: true,
            req,
          })
          const unsubscribeURL = `${getServerSideURL()}/unsubscribe?token=${encodeURIComponent(rawToken)}`
          await startDispatch()
          try {
            await req.payload.sendEmail({
              to: owner.email,
              subject: title,
              text: `${text}\n\nUnsubscribe: ${unsubscribeURL}`,
              html: `<h2>${escapeHTML(title)}</h2><p>${escapeHTML(text).replace(/\n\n/g, '</p><p>')}</p><p><a href="${escapeHTML(event.sourceURL || 'https://www.weather.gov/')}">Official NWS alert</a></p><p><a href="${escapeHTML(unsubscribeURL)}">Unsubscribe</a></p>`,
            })
          } catch (error) {
            if (error && typeof error === 'object' && 'responseCode' in error)
              throw new KnownDeliveryFailure(
                error instanceof Error ? error.message : 'SMTP rejected delivery.',
              )
            throw error
          }
          lastEmailRequestAt = Date.now()
        } else {
          const ntfyURL = subscriptionNtfyURL(subscription)
          const legacyTarget = !subscription.ntfyURL && delivery.target === subscription.ntfyTopic
          if (
            !subscription.ntfyEnabled ||
            !ntfyURL ||
            (delivery.target !== ntfyURL && !legacyTarget)
          )
            throw new SuppressDelivery('ntfy subscription is no longer active.')
          try {
            await publishNtfy({
              url: ntfyURL,
              title,
              message: text,
              sourceURL: event.sourceURL || 'https://www.weather.gov/',
              onDispatch: startDispatch,
            })
          } catch (error) {
            if (error instanceof NtfyDeliveryRejected) throw new KnownDeliveryFailure(error.message)
            throw error
          }
        }
        await finishDelivery(req, deliveryID, claimID, {
          status: 'sent',
          sentAt: date(),
          lastError: null,
        })
        sent++
      } catch (error) {
        const attempts = attemptNumber
        const suppressed = error instanceof SuppressDelivery
        const uncertain = providerStarted && !(error instanceof KnownDeliveryFailure) && !suppressed
        await finishDelivery(req, deliveryID, claimID, {
          status: suppressed
            ? 'suppressed'
            : uncertain
              ? 'uncertain'
              : attempts >= 5
                ? 'failed'
                : 'pending',
          ...(suppressed
            ? { suppressedAt: date() }
            : {
                nextAttemptAt: new Date(
                  Date.now() + Math.min(3600000, 60000 * 2 ** (attempts - 1)),
                ).toISOString(),
              }),
          lastError: uncertain
            ? 'Provider outcome unknown; check the provider before retrying.'
            : error instanceof Error
              ? error.message.slice(0, 1000)
              : 'Unknown delivery error.',
        })
      }
    }
    return { output: { processed: due.docs.length, sent } }
  },
}

function escapeHTML(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  )
}
