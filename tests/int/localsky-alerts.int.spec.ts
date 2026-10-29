import { createHash } from 'node:crypto'
import type { Payload, PayloadRequest, TaskConfig, Where } from 'payload'
import type { AlertEvent, AlertSubscription, Location } from '@/payload-types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { publishNtfy, NtfyDeliveryRejected } from '@/lib/localsky/ntfy-delivery'
vi.mock('@/lib/localsky/ntfy-delivery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/localsky/ntfy-delivery')>()),
  publishNtfy: vi.fn(),
}))
import { consumeAlertEmailToken, requestAlertConfirmation } from '@/lib/localsky/email-alerts'
import {
  deliverLocalSkyAlertsTask,
  ingestLocalSkyAlertsTask,
  matchedAlertPlaces,
} from '@/jobs/localskyAlerts'

type Doc = Record<string, unknown>
type Args = {
  collection: string
  id?: string
  where?: Where
  data?: Doc
  limit?: number
  pagination?: boolean
}
const NOW = '2026-10-20T01:00:00.000Z'
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
function matches(doc: Doc, where: Where = {}): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'and') return (value as Where[]).every((item) => matches(doc, item))
    if (key === 'or') return (value as Where[]).some((item) => matches(doc, item))
    const actual = doc[key]
    return Object.entries(value as Doc).every(([operator, expected]) => {
      switch (operator) {
        case 'equals':
          return actual === expected
        case 'not_equals':
          return actual !== expected
        case 'exists':
          return (actual !== null && actual !== undefined) === expected
        case 'in':
          return (expected as unknown[]).includes(actual)
        case 'less_than':
          return typeof actual === 'number'
            ? actual < Number(expected)
            : typeof actual === 'string' && typeof expected === 'string' && actual < expected
        case 'less_than_equal':
          return typeof actual === 'number'
            ? actual <= Number(expected)
            : typeof actual === 'string' && typeof expected === 'string' && actual <= expected
        case 'greater_than':
          return typeof actual === 'number'
            ? actual > Number(expected)
            : typeof actual === 'string' && typeof expected === 'string' && actual > expected
        default:
          throw new Error(`Unsupported test operator: ${operator}`)
      }
    })
  })
}

function harness() {
  const data: Record<string, Doc[]> = {
    users: [{ id: 'owner', email: 'viewer@example.test' }],
    locations: [
      {
        id: 'ny',
        name: 'New York',
        status: 'published',
        coordinates: [-74, 40.7],
        forecastZone: 'https://api.weather.gov/zones/forecast/NYZ001',
      },
      {
        id: 'chicago',
        name: 'Chicago',
        status: 'published',
        coordinates: [-87, 41.8],
        forecastZone: 'https://api.weather.gov/zones/forecast/ILZ001',
      },
    ],
    'alert-subscriptions': [
      {
        id: 'sub',
        owner: 'owner',
        locations: ['ny', 'chicago'],
        events: ['Warning'],
        emailEnabled: true,
        deliveryEmail: 'viewer@example.test',
        deliveryStatus: 'confirmed',
        emailConsentRevision: 'revision-1',
        ntfyEnabled: true,
        ntfyURL: 'https://ntfy.example.com/private-topic',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    'alert-events': [
      {
        id: 'event',
        sourceID: 'nws-event',
        updateVersion: NOW,
        event: 'Tornado Warning',
        headline: 'Tornado Warning',
        affectedZones: ['https://api.weather.gov/zones/forecast/NYZ001'],
        issuedAt: NOW,
        expiresAt: '2026-10-20T02:00:00.000Z',
        status: 'active',
      },
    ],
    'email-deliveries': [],
    'email-tokens': [],
    'rate-limits': [],
  }
  let serial = 0
  const clone = <T>(value: T): T => structuredClone(value)
  const find = vi.fn(async ({ collection, where, limit, pagination }: Args) => ({
    docs: clone(
      (data[collection] || [])
        .filter((item) => matches(item, where))
        .slice(0, pagination === false ? undefined : limit),
    ),
    hasNextPage: false,
  }))
  const findByID = vi.fn(async ({ collection, id }: Args) => {
    const doc = data[collection].find((item) => item.id === id)
    if (!doc) throw new Error('Not found')
    return clone(doc)
  })
  const create = vi.fn(async ({ collection, data: input }: Args) => {
    const unique = ['deliveryKey', 'tokenHash', 'key'].find((key) => input?.[key])
    if (unique && data[collection].some((item) => item[unique] === input?.[unique]))
      throw new Error('E11000 duplicate key')
    const doc = {
      id: `created-${++serial}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...clone(input),
    }
    data[collection].push(doc)
    return clone(doc)
  })
  const update = vi.fn(async ({ collection, id, data: input }: Args) => {
    const doc = data[collection].find((item) => item.id === id)!
    Object.assign(doc, clone(input), { updatedAt: new Date().toISOString() })
    return clone(doc)
  })
  const remove = vi.fn(async ({ collection, id }: Args) => {
    data[collection] = data[collection].filter((item) => item.id !== id)
  })
  // Synchronously match-and-update before yielding, as the Mongo adapter's
  // findOneAndUpdate does. This exercises the worker's conditional predicates.
  const updateOne = vi.fn(async ({ collection, where, data: input }: Args) => {
    const doc = data[collection].find((item) => matches(item, where))
    if (!doc) return null
    Object.assign(doc, clone(input))
    return clone(doc)
  })
  const sendEmail = vi.fn().mockResolvedValue({ messageId: 'mail-1' })
  const payload = {
    find,
    findByID,
    create,
    update,
    delete: remove,
    sendEmail,
    db: { updateOne },
  } as unknown as Payload
  const req = { payload } as PayloadRequest
  const subscription = () => clone(data['alert-subscriptions'][0]) as unknown as AlertSubscription
  const queue = (channel = 'ntfy') =>
    data['email-deliveries'].push({
      id: `delivery-${++serial}`,
      deliveryKey: `key-${serial}`,
      owner: 'owner',
      subscription: 'sub',
      event: 'event',
      eventVersion: NOW,
      matchedLocations: ['ny'],
      channel,
      target: channel === 'ntfy' ? 'https://ntfy.example.com/private-topic' : 'viewer@example.test',
      status: 'pending',
      attempts: 0,
    })
  return { data, req, create, sendEmail, updateOne, subscription, queue }
}

async function run(task: TaskConfig, req: PayloadRequest) {
  if (typeof task.handler !== 'function') throw new Error('Expected an inline task')
  return task.handler({ req, input: {}, job: {} } as Parameters<typeof task.handler>[0])
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  vi.stubEnv('SMTP_REQUEST_DELAY_MS', '0')
  vi.stubEnv('SMTP_URL', 'smtp://localhost:1025')
  vi.stubEnv('NEXT_PUBLIC_SERVER_URL', 'http://localhost:3000')
  vi.mocked(publishNtfy)
    .mockReset()
    .mockImplementation(async ({ onDispatch }) => {
      await onDispatch()
    })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 200 })))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('alert email consent', () => {
  async function issue(h: ReturnType<typeof harness>) {
    await requestAlertConfirmation(h.req, h.subscription(), 'viewer@example.test')
    const body = h.sendEmail.mock.calls[0][0].text as string
    return new URL(body.match(/http\S+/)![0]).searchParams.get('token')!
  }
  it('rejects an old-address confirmation after the account address changes', async () => {
    const h = harness()
    const token = await issue(h)
    h.data.users[0].email = 'new@example.test'
    await expect(consumeAlertEmailToken(h.req, token, 'confirm')).rejects.toThrow(
      'no longer matches',
    )
    expect(h.data['email-tokens'][0].usedAt).toBeUndefined()
  })
  it('keeps a confirmation valid across unrelated saves and throttled resend requests', async () => {
    const h = harness()
    const token = await issue(h)
    h.data['alert-subscriptions'][0].updatedAt = '2026-10-20T01:00:05.000Z'
    await requestAlertConfirmation(h.req, h.subscription(), 'viewer@example.test')
    expect(h.sendEmail).toHaveBeenCalledTimes(1)
    await expect(consumeAlertEmailToken(h.req, token, 'confirm')).resolves.toBe(
      'Email alerts confirmed.',
    )
    expect(h.data['alert-subscriptions'][0].deliveryEmail).toBe('viewer@example.test')
  })
  it('rejects a confirmation from a previous opt-in revision', async () => {
    const h = harness()
    const token = await issue(h)
    h.data['alert-subscriptions'][0].emailConsentRevision = 'revision-2'
    await expect(consumeAlertEmailToken(h.req, token, 'confirm')).rejects.toThrow(
      'no longer matches',
    )
  })
  it('consumes a confirmation only once under concurrent requests', async () => {
    const h = harness()
    const token = await issue(h)
    const results = await Promise.allSettled([
      consumeAlertEmailToken(h.req, token, 'confirm'),
      consumeAlertEmailToken(h.req, token, 'confirm'),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
  })
  it('honors an unsubscribe link after preferences or consent revisions change', async () => {
    const h = harness()
    const token = 'a'.repeat(43)
    h.data['email-tokens'].push({
      id: 'unsubscribe',
      tokenHash: hash(token),
      subscription: 'sub',
      purpose: 'unsubscribe',
      destination: 'viewer@example.test',
      createdAt: '2026-10-19T00:00:00Z',
      expiresAt: '2027-01-01T00:00:00Z',
    })
    h.data['alert-subscriptions'][0].emailConsentRevision = 'revision-2'
    await consumeAlertEmailToken(h.req, token, 'unsubscribe')
    expect(h.data['alert-subscriptions'][0].emailEnabled).toBe(false)
  })
  it('removes the resend throttle when SMTP rejects the confirmation', async () => {
    const h = harness()
    h.sendEmail.mockRejectedValueOnce(new Error('SMTP unavailable'))
    await expect(issue(h)).rejects.toThrow('SMTP unavailable')
    expect(h.data['rate-limits']).toHaveLength(0)
    expect(h.data['email-tokens']).toHaveLength(0)
    await requestAlertConfirmation(h.req, h.subscription(), 'viewer@example.test')
    expect(h.sendEmail).toHaveBeenCalledTimes(2)
  })
})

describe('alert delivery reliability', () => {
  it('lists only matching places in email and ntfy messages', async () => {
    const h = harness()
    h.queue('email')
    h.queue('ntfy')
    await run(deliverLocalSkyAlertsTask, h.req)
    expect(h.sendEmail.mock.calls[0][0].text).toContain('Affected places: New York')
    expect(h.sendEmail.mock.calls[0][0].text).not.toContain('Chicago')
    expect(vi.mocked(publishNtfy).mock.calls[0][0].message).toContain('Affected places: New York')
    expect(h.data['email-deliveries'].every((item) => item.status === 'sent')).toBe(true)
  })
  it.each(['category', 'location', 'version'])(
    'suppresses queued mail after a changed %s',
    async (change) => {
      const h = harness()
      h.queue('email')
      if (change === 'category') h.data['alert-subscriptions'][0].events = ['Watch']
      if (change === 'location') h.data['alert-subscriptions'][0].locations = ['chicago']
      if (change === 'version') h.data['alert-events'][0].updateVersion = 'newer'
      await run(deliverLocalSkyAlertsTask, h.req)
      expect(h.sendEmail).not.toHaveBeenCalled()
      expect(h.data['email-deliveries'][0].status).toBe('suppressed')
    },
  )
  it('honors exponential retry times and stops after five known failures', async () => {
    const h = harness()
    h.queue()
    vi.mocked(publishNtfy).mockImplementation(async ({ onDispatch }) => {
      await onDispatch()
      throw new NtfyDeliveryRejected('ntfy returned 503.')
    })
    for (let attempt = 1; attempt <= 5; attempt++) {
      await run(deliverLocalSkyAlertsTask, h.req)
      expect(publishNtfy).toHaveBeenCalledTimes(attempt)
      await run(deliverLocalSkyAlertsTask, h.req)
      expect(publishNtfy).toHaveBeenCalledTimes(attempt)
      vi.setSystemTime(Date.now() + 60000 * 2 ** (attempt - 1))
    }
    await run(deliverLocalSkyAlertsTask, h.req)
    expect(publishNtfy).toHaveBeenCalledTimes(5)
    expect(h.data['email-deliveries'][0].status).toBe('failed')
  })
  it('reclaims a pre-dispatch crash but audits a post-dispatch crash as uncertain', async () => {
    const h = harness()
    h.queue()
    h.queue()
    Object.assign(h.data['email-deliveries'][0], {
      status: 'claimed',
      claimID: 'old-1',
      claimedAt: '2026-10-20T00:50:00Z',
      leaseExpiresAt: '2026-10-20T00:52:00Z',
    })
    Object.assign(h.data['email-deliveries'][1], {
      status: 'claimed',
      claimID: 'old-2',
      claimedAt: '2026-10-20T00:50:00Z',
      leaseExpiresAt: '2026-10-20T00:52:00Z',
      sendStartedAt: '2026-10-20T00:50:01Z',
    })
    await run(deliverLocalSkyAlertsTask, h.req)
    expect(publishNtfy).toHaveBeenCalledTimes(1)
    expect(h.data['email-deliveries'].map((item) => item.status)).toEqual(['sent', 'uncertain'])
  })
  it('uses conditional claims to prevent simultaneous workers from sending twice', async () => {
    const h = harness()
    h.queue()
    await Promise.all([
      run(deliverLocalSkyAlertsTask, h.req),
      run(deliverLocalSkyAlertsTask, h.req),
    ])
    expect(publishNtfy).toHaveBeenCalledTimes(1)
  })
  it('does not automatically resend a request whose provider outcome is unknown', async () => {
    const h = harness()
    h.queue()
    vi.mocked(publishNtfy).mockImplementation(async ({ onDispatch }) => {
      await onDispatch()
      throw new Error('socket closed after request')
    })
    await run(deliverLocalSkyAlertsTask, h.req)
    await run(deliverLocalSkyAlertsTask, h.req)
    expect(publishNtfy).toHaveBeenCalledTimes(1)
    expect(h.data['email-deliveries'][0].status).toBe('uncertain')
  })
})

describe('alert ingestion fan-out', () => {
  it('resumes a partial fan-out on the next unchanged feed without duplicating successes', async () => {
    const h = harness()
    h.data['alert-events'] = []
    const event = {
      id: 'nws-event',
      geometry: null,
      properties: {
        id: 'nws-event',
        event: 'Tornado Warning',
        headline: 'Tornado Warning',
        sent: NOW,
        expires: '2026-10-20T02:00:00Z',
        affectedZones: ['https://api.weather.gov/zones/forecast/NYZ001'],
      },
    }
    vi.mocked(fetch).mockImplementation(
      async () => new Response(JSON.stringify({ features: [event] })),
    )
    const original = h.create.getMockImplementation()!
    let fail = true
    h.create.mockImplementation(async (args) => {
      if (args.collection === 'email-deliveries' && args.data?.channel === 'ntfy' && fail) {
        fail = false
        throw new Error('temporary database failure')
      }
      return original(args)
    })
    await expect(run(ingestLocalSkyAlertsTask, h.req)).rejects.toThrow('temporary database failure')
    expect(h.data['email-deliveries']).toHaveLength(1)
    await run(ingestLocalSkyAlertsTask, h.req)
    expect(h.data['email-deliveries']).toHaveLength(2)
    expect(h.data['email-deliveries'].map((item) => item.channel)).toEqual(['email', 'ntfy'])
    expect(h.data['email-deliveries'][0].matchedLocations).toEqual(['ny'])
  })
  it('uses polygons when present and excludes matching zones outside the polygon', () => {
    const h = harness()
    const event = {
      ...h.data['alert-events'][0],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-75, 40],
            [-73, 40],
            [-73, 42],
            [-75, 42],
            [-75, 40],
          ],
        ],
      },
      affectedZones: ['https://api.weather.gov/zones/forecast/ILZ001'],
    } as unknown as AlertEvent
    expect(
      matchedAlertPlaces(event, h.subscription(), h.data.locations as unknown as Location[]).map(
        (place) => place.id,
      ),
    ).toEqual(['ny'])
  })
})
