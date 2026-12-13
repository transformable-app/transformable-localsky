import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest'
import { createHash, randomBytes } from 'node:crypto'
import * as ntfyDelivery from '@/lib/localsky/ntfy-delivery'
import { consumeAlertEmailToken } from '@/lib/localsky/email-alerts'
import { deliverLocalSkyAlertsTask, enqueueForEvent } from '@/jobs/localskyAlerts'
import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'
import config from '@/payload.config'
import { distanceMiles, palette, validPoint, youtubeID } from '@/lib/localsky/validation'
import { canRunJobs, isAdmin, registrationContext } from '@/lib/localsky/access'
import { seedLocalSky } from '@/lib/localsky/seed'
import { personalLocationCookie, guestLocationIDs } from '@/lib/localsky/personal-locations'
import { searchUSLocations, submitUSLocation } from '@/lib/localsky/location-submissions'
import type { User } from '@/payload-types'

describe('LocalSky normalization', () => {
  it('signs guest access and rejects tampered, expired, or incorrectly signed cookies', () => {
    const cookie = personalLocationCookie(new Headers(), 'abc123', 'test-secret')
    const headers = new Headers({ cookie: `${cookie.name}=${cookie.value}` })
    expect(guestLocationIDs(headers, 'test-secret')).toEqual(['abc123'])
    expect(guestLocationIDs(headers, 'wrong-secret')).toEqual([])
    expect(
      guestLocationIDs(
        new Headers({ cookie: `${cookie.name}=fake.${cookie.value.split('.')[1]}` }),
        'test-secret',
      ),
    ).toEqual([])
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 91 * 86400000)
    expect(guestLocationIDs(headers, 'test-secret')).toEqual([])
    now.mockRestore()
  })
  it('allows only structured YouTube IDs and known HTTPS providers', () => {
    for (const value of [
      '61pi8UjLOlo',
      'https://www.youtube.com/watch?v=61pi8UjLOlo',
      'https://youtu.be/61pi8UjLOlo',
      'https://www.youtube.com/live/61pi8UjLOlo',
    ])
      expect(youtubeID(value)).toBe('61pi8UjLOlo')
    for (const value of [
      'https://evil.test/watch?v=61pi8UjLOlo',
      'javascript:alert(1)',
      '<iframe />',
      'http://youtube.com/watch?v=61pi8UjLOlo',
      'https://youtube.com.evil.test/watch?v=61pi8UjLOlo',
    ])
      expect(youtubeID(value)).toBeNull()
  })
  it('validates longitude/latitude and geospatial distance', () => {
    expect(validPoint([-149.9, 61.2])).toBe(true)
    expect(validPoint([61.2, -149.9])).toBe(false)
    expect(validPoint([NaN, 0])).toBe(false)
    expect(distanceMiles([-74.006, 40.7128], [-87.6298, 41.8781])).toBeCloseTo(711, -1)
  })
  it('maps conditions to neutral and weather palettes', () => {
    expect(palette('')).toBe('neutral')
    expect(palette('Light Rain')).toBe('rain')
    expect(palette('Snow Showers')).toBe('snow')
    expect(palette('Thunderstorms')).toBe('storm')
  })
})

describe('LocalSky collection boundaries (isolated Mongo database)', () => {
  let payload: Payload
  let admin: User
  let viewer: User
  let second: User
  let adminReq: PayloadRequest
  let placeID: string
  let preferencesID: string
  beforeAll(async () => {
    const source = await config
    payload = await getPayload({
      config: {
        ...source,
        db: {
          ...mongooseAdapter({
            url: `mongodb://127.0.0.1:27017/localsky_codex_test_${process.pid}`,
          }),
          allowIDOnCreate: false,
          defaultIDType: 'text',
          name: 'mongoose',
        },
      },
      key: 'localsky-isolated-tests',
    })
  }, 30000)
  afterAll(async () => {
    if (payload) {
      await payload.db.connection.dropDatabase()
      await payload.destroy()
    }
  })
  it('does not promote registration on an empty database', async () => {
    const req = await createLocalReq({}, payload)
    req.context[registrationContext] = true
    await expect(
      payload.create({
        collection: 'users',
        data: { email: 'first@example.test', password: 'a-long-test-password' },
        req,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    expect((await payload.count({ collection: 'users' })).totalDocs).toBe(0)
  })
  it('bootstraps only through Payload first-register and keeps viewer registration constrained', async () => {
    const req = await createLocalReq({ urlSuffix: '/api/users/first-register' }, payload)
    admin = await payload.create({
      collection: 'users',
      data: { email: 'admin@example.test', password: 'a-long-test-password' },
      req,
      overrideAccess: true,
    })
    expect(admin.role).toBe('Admin')
    expect(isAdmin(admin)).toBe(true)
    expect((await payload.count({ collection: 'locations' })).totalDocs).toBe(8)
    expect((await payload.count({ collection: 'cameras' })).totalDocs).toBe(8)
    adminReq = await createLocalReq({ user: admin }, payload)
    const registration = await createLocalReq({}, payload)
    registration.context[registrationContext] = true
    viewer = await payload.create({
      collection: 'users',
      data: { email: 'viewer@example.test', password: 'a-long-test-password', role: 'Admin' },
      req: registration,
      overrideAccess: false,
    })
    second = await payload.create({
      collection: 'users',
      data: { email: 'second@example.test', password: 'a-long-test-password' },
      req: registration,
      overrideAccess: false,
    })
    expect(viewer.role).toBe('LocalSkyViewer')
    expect(isAdmin(viewer)).toBe(false)
    await expect(
      payload.create({
        collection: 'users',
        data: { email: 'raw@example.test', password: 'a-long-test-password', role: 'Admin' },
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })
  it('blocks promotion, access to other accounts, maintenance and legacy collections', async () => {
    const updated = await payload.update({
      collection: 'users',
      id: viewer.id,
      data: { role: 'Admin', name: 'Viewer' },
      user: viewer,
      overrideAccess: false,
    })
    expect(updated.role).toBe('LocalSkyViewer')
    await expect(
      payload.update({
        collection: 'users',
        id: admin.id,
        data: { name: 'Changed' },
        user: viewer,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    const req = await createLocalReq({ user: viewer }, payload)
    expect(canRunJobs(req)).toBe(false)
    await expect(
      payload.find({ collection: 'rss-feeds', user: viewer, overrideAccess: false }),
    ).rejects.toThrow()
  })
  it('seeds the current Explore US places and public videos idempotently', async () => {
    const initial = await payload.find({
      collection: 'cameras',
      req: adminReq,
      overrideAccess: false,
      pagination: false,
      depth: 0,
    })
    // An administrator's later moderation must survive repeat seed runs.
    await payload.update({
      collection: 'cameras',
      id: initial.docs[0].id,
      data: { availability: 'offline', rightsNotes: 'Administrator review' },
      req: adminReq,
      overrideAccess: false,
    })
    await seedLocalSky(payload, adminReq)
    const places = await payload.find({
      collection: 'locations',
      overrideAccess: false,
      pagination: false,
    })
    expect(places.docs.map((place) => place.slug).sort()).toEqual([
      'anchorage-alaska',
      'chicago-illinois',
      'honolulu-hawaii',
      'miami-florida',
      'new-york-new-york',
      'philadelphia-pennsylvania',
      'san-diego-california',
      'seattle-washington',
    ])
    placeID = places.docs[0].id
    const cameras = await payload.find({
      collection: 'cameras',
      overrideAccess: false,
      pagination: false,
      depth: 1,
    })
    expect(
      cameras.docs
        .map((camera) => [
          typeof camera.location === 'object' ? camera.location.slug : camera.location,
          camera.videoID,
        ])
        .sort(),
    ).toEqual([
      ['anchorage-alaska', '61pi8UjLOlo'],
      ['chicago-illinois', 'W9ghgZD6Ugw'],
      ['honolulu-hawaii', 'f_yY-0miTzo'],
      ['miami-florida', 'm1R-LmvVt30'],
      ['new-york-new-york', '5C9oM7C2Q9k'],
      ['philadelphia-pennsylvania', 'P3sGke9M59o'],
      ['san-diego-california', 'edz0ux7JClE'],
      ['seattle-washington', 'NqOmHpwMUxs'],
    ])
    expect(cameras.docs.map((camera) => camera.id).sort()).toEqual(
      initial.docs.map((camera) => camera.id).sort(),
    )
    const preserved = await payload.findByID({
      collection: 'cameras',
      id: initial.docs[0].id,
      req: adminReq,
      overrideAccess: false,
    })
    expect(preserved.availability).toBe('offline')
    expect(preserved.rightsNotes).toBe('Administrator review')
    await payload.delete({
      collection: 'cameras',
      id: initial.docs[1].id,
      req: adminReq,
      overrideAccess: false,
    })
    await payload.create({
      collection: 'users',
      data: { email: 'later-admin@example.test', password: 'a-long-test-password', role: 'Admin' },
      req: adminReq,
      overrideAccess: false,
    })
    await payload.update({
      collection: 'users',
      id: admin.id,
      data: { name: 'Updated administrator' },
      req: adminReq,
      overrideAccess: false,
    })
    expect((await payload.count({ collection: 'cameras' })).totalDocs).toBe(7)
    await seedLocalSky(payload, adminReq)
    const restored = await payload.find({
      collection: 'cameras',
      where: { videoID: { equals: initial.docs[1].videoID } },
      req: adminReq,
      overrideAccess: false,
    })
    expect(restored.docs).toHaveLength(1)
    expect(restored.docs[0].approval).toBe('approved')
    expect(
      (
        await payload.count({
          collection: 'cameras',
          req: adminReq,
          overrideAccess: false,
        })
      ).totalDocs,
    ).toBe(8)
  })
  it('forces session ownership and prevents cross-owner access', async () => {
    const doc = await payload.create({
      collection: 'preferences',
      data: { owner: second.id, places: [{ location: placeID }], defaultLocation: placeID },
      user: viewer,
      overrideAccess: false,
    })
    expect(typeof doc.owner === 'string' ? doc.owner : doc.owner.id).toBe(viewer.id)
    preferencesID = doc.id
    expect(
      (
        await payload.find({
          collection: 'preferences',
          user: second,
          overrideAccess: false,
        })
      ).docs,
    ).toEqual([])
    await expect(
      payload.update({
        collection: 'preferences',
        id: doc.id,
        data: { temperatureUnit: 'C' },
        user: second,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'preferences',
        id: doc.id,
        data: { places: [{ location: placeID }, { location: placeID }] },
        user: viewer,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })
  it('uses personal videos privately, deduplicates review, and requires admin approval', async () => {
    const save = (customVideoID: string) =>
      payload.update({
        collection: 'preferences',
        id: preferencesID,
        data: { places: [{ location: placeID, customVideoID }] },
        user: viewer,
        overrideAccess: false,
      })
    await expect(save('https://evil.test/watch?v=abcdefghijk')).rejects.toThrow()
    const personal = await save('https://youtu.be/abcdefghijk')
    expect(personal.places?.[0].customVideoID).toBe('abcdefghijk')
    await save('abcdefghijk')
    const queue = await payload.find({
      collection: 'camera-candidates',
      where: { videoID: { equals: 'abcdefghijk' } },
      req: adminReq,
      overrideAccess: false,
    })
    expect(queue.docs).toHaveLength(1)
    const candidate = queue.docs[0]
    expect(candidate.review).toBe('pending')
    expect(
      typeof candidate.submittedBy === 'string' ? candidate.submittedBy : candidate.submittedBy?.id,
    ).toBe(viewer.id)
    expect(
      (
        await payload.find({
          collection: 'cameras',
          where: { videoID: { equals: 'abcdefghijk' } },
          overrideAccess: false,
        })
      ).docs,
    ).toEqual([])
    await expect(
      payload.find({
        collection: 'camera-candidates',
        user: viewer,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'camera-candidates',
        id: candidate.id,
        data: { review: 'approved' },
        user: viewer,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await payload.update({
      collection: 'camera-candidates',
      id: candidate.id,
      data: { review: 'approved' },
      req: adminReq,
      overrideAccess: false,
    })
    await payload.update({
      collection: 'camera-candidates',
      id: candidate.id,
      data: { review: 'approved' },
      req: adminReq,
      overrideAccess: false,
    })
    const shared = await payload.find({
      collection: 'cameras',
      where: { videoID: { equals: 'abcdefghijk' } },
      overrideAccess: false,
    })
    expect(shared.docs).toHaveLength(1)
    expect(shared.docs[0].approval).toBe('approved')
    await payload.update({
      collection: 'camera-candidates',
      id: candidate.id,
      data: { review: 'rejected' },
      req: adminReq,
      overrideAccess: false,
    })
    expect(
      (
        await payload.find({
          collection: 'cameras',
          where: { videoID: { equals: 'abcdefghijk' } },
          overrideAccess: false,
        })
      ).docs,
    ).toEqual([])
    await save('abcdefghijk')
    expect(
      (
        await payload.findByID({
          collection: 'camera-candidates',
          id: candidate.id,
          req: adminReq,
          overrideAccess: false,
        })
      ).review,
    ).toBe('rejected')
    const cleared = await payload.update({
      collection: 'preferences',
      id: preferencesID,
      data: { places: [{ location: placeID, customVideoID: null }] },
      user: viewer,
      overrideAccess: false,
    })
    expect(cleared.places?.[0].customVideoID).toBeNull()
  })
  it('reviews the same video independently for multiple locations', async () => {
    const locations = await payload.find({
      collection: 'locations',
      limit: 2,
      overrideAccess: false,
    })
    const locationIDs = locations.docs.map((place) => place.id)
    expect(locationIDs).toHaveLength(2)
    const save = () =>
      payload.update({
        collection: 'preferences',
        id: preferencesID,
        data: {
          places: locationIDs.map((location) => ({ location, customVideoID: 'multiplaces' })),
        },
        user: viewer,
        overrideAccess: false,
      })
    await save()
    await save()
    const queue = await payload.find({
      collection: 'camera-candidates',
      where: { videoID: { equals: 'multiplaces' } },
      req: adminReq,
      overrideAccess: false,
    })
    expect(queue.docs).toHaveLength(2)
    for (const candidate of queue.docs) {
      await payload.update({
        collection: 'camera-candidates',
        id: candidate.id,
        data: { review: 'approved' },
        req: adminReq,
        overrideAccess: false,
      })
    }
    const shared = await payload.find({
      collection: 'cameras',
      where: { videoID: { equals: 'multiplaces' } },
      depth: 0,
      overrideAccess: false,
    })
    expect(shared.docs).toHaveLength(2)
    expect(shared.docs.map((camera) => camera.location).sort()).toEqual(locationIDs.sort())
    await payload.update({
      collection: 'camera-candidates',
      id: queue.docs[0].id,
      data: { review: 'rejected' },
      req: adminReq,
      overrideAccess: false,
    })
    expect(
      (
        await payload.find({
          collection: 'cameras',
          where: { videoID: { equals: 'multiplaces' } },
          overrideAccess: false,
        })
      ).docs,
    ).toHaveLength(1)
    // Leave the shared-camera state unchanged for subsequent boundary checks.
    await payload.update({
      collection: 'camera-candidates',
      id: queue.docs[1].id,
      data: { review: 'rejected' },
      req: adminReq,
      overrideAccess: false,
    })
    await payload.update({
      collection: 'preferences',
      id: preferencesID,
      data: { places: [{ location: placeID }] },
      user: viewer,
      overrideAccess: false,
    })
  })
  it('accepts verified guest and account location submissions without publishing them', async () => {
    const match = {
      id: 5197079,
      name: 'Lancaster',
      admin1: 'Pennsylvania',
      country_code: 'US',
      latitude: 40.0379,
      longitude: -76.3055,
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input))
      if (url.hostname.includes('geocoding-api')) {
        if (url.pathname === '/v1/search') {
          expect(url.searchParams.get('countryCode')).toBe('US')
          return Response.json({ results: [match, { ...match, id: 123, country_code: 'GB' }] })
        }
        const id = Number(url.searchParams.get('id'))
        return Response.json(
          id === match.id
            ? match
            : { ...match, id, name: 'York', latitude: 39.9626, longitude: -76.7277 },
        )
      }
      if (url.pathname.startsWith('/points/'))
        return Response.json({
          properties: {
            timeZone: 'America/New_York',
            forecast: 'https://api.weather.gov/gridpoints/CTP/100,100/forecast',
          },
        })
      return Response.json({ properties: { periods: [{ temperature: 65 }] } })
    })
    try {
      expect(await searchUSLocations('Lancaster, PA')).toEqual([match])
      const guestReq = await createLocalReq({}, payload)
      await expect(
        payload.create({
          collection: 'locations',
          data: {
            name: 'Injected',
            state: 'Pennsylvania',
            slug: 'injected',
            timeZone: 'America/New_York',
            coordinates: [-76, 40],
            status: 'published',
          },
          req: guestReq,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
      expect((await submitUSLocation(payload, guestReq, match.id)).status).toBe('pending')
      const submitted = (
        await payload.find({
          collection: 'locations',
          where: { geonamesID: { equals: match.id } },
          req: adminReq,
          overrideAccess: false,
        })
      ).docs[0]
      expect(submitted.status).toBe('pending')
      expect(submitted.submittedBy).toBeFalsy()
      expect(submitted.timeZone).toBe('America/New_York')
      expect(submitted.weatherVerifiedAt).toBeTruthy()
      const cookie = personalLocationCookie(new Headers(), submitted.id, payload.secret)
      const browserReq = await createLocalReq(
        { req: { headers: new Headers({ cookie: `${cookie.name}=${cookie.value}` }) } },
        payload,
      )
      expect(
        (
          await payload.findByID({
            collection: 'locations',
            id: submitted.id,
            req: browserReq,
            overrideAccess: false,
          })
        ).slug,
      ).toBe(submitted.slug)
      await expect(
        payload.findByID({
          collection: 'locations',
          id: submitted.id,
          req: guestReq,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
      const forgedReq = await createLocalReq(
        { req: { headers: new Headers({ cookie: `${cookie.name}=forged` }) } },
        payload,
      )
      await expect(
        payload.findByID({
          collection: 'locations',
          id: submitted.id,
          req: forgedReq,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
      expect(
        (
          await payload.find({
            collection: 'locations',
            where: { id: { equals: submitted.id } },
            overrideAccess: false,
          })
        ).docs,
      ).toEqual([])
      const calls = fetchMock.mock.calls.length
      // Expire both the 24-hour NWS points cache and the shorter forecast cache.
      const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * 60 * 60 * 1000)
      try {
        await submitUSLocation(payload, guestReq, match.id)
      } finally {
        now.mockRestore()
      }
      expect(fetchMock.mock.calls.length).toBe(calls + 3)
      expect(
        (
          await payload.count({
            collection: 'locations',
            where: { geonamesID: { equals: match.id } },
            req: adminReq,
            overrideAccess: false,
          })
        ).totalDocs,
      ).toBe(1)
      await expect(
        payload.update({
          collection: 'locations',
          id: submitted.id,
          data: { status: 'published' },
          user: viewer,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
      await payload.update({
        collection: 'locations',
        id: submitted.id,
        data: { status: 'published' },
        req: adminReq,
        overrideAccess: false,
      })
      expect(await submitUSLocation(payload, guestReq, match.id)).toEqual({
        status: 'published',
        slug: submitted.slug,
        locationID: submitted.id,
      })
      await payload.update({
        collection: 'locations',
        id: submitted.id,
        data: { status: 'rejected' },
        req: adminReq,
        overrideAccess: false,
      })
      expect((await submitUSLocation(payload, guestReq, match.id)).status).toBe('pending')
      expect(
        (
          await payload.findByID({
            collection: 'locations',
            id: submitted.id,
            req: adminReq,
            overrideAccess: false,
          })
        ).status,
      ).toBe('rejected')
      const viewerReq = await createLocalReq({ user: viewer }, payload)
      await submitUSLocation(payload, viewerReq, 4562407)
      const accountSubmission = (
        await payload.find({
          collection: 'locations',
          where: { geonamesID: { equals: 4562407 } },
          req: adminReq,
          overrideAccess: false,
          depth: 0,
        })
      ).docs[0]
      expect(accountSubmission.status).toBe('pending')
      expect(accountSubmission.submittedBy).toBe(viewer.id)
      expect(
        (
          await payload.findByID({
            collection: 'locations',
            id: accountSubmission.id,
            user: viewer,
            overrideAccess: false,
          })
        ).status,
      ).toBe('pending')
      await expect(
        payload.findByID({
          collection: 'locations',
          id: accountSubmission.id,
          user: second,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
      const preferences = (
        await payload.find({
          collection: 'preferences',
          user: viewer,
          overrideAccess: false,
          depth: 0,
        })
      ).docs[0]
      expect(preferences.places?.some((place) => place.location === accountSubmission.id)).toBe(
        true,
      )
      const secondReq = await createLocalReq({ user: second }, payload)
      await submitUSLocation(payload, secondReq, 4562407)
      expect(
        (
          await payload.findByID({
            collection: 'locations',
            id: accountSubmission.id,
            user: second,
            overrideAccess: false,
          })
        ).status,
      ).toBe('pending')
      expect(
        (
          await payload.findByID({
            collection: 'locations',
            id: accountSubmission.id,
            user: viewer,
            overrideAccess: false,
          })
        ).status,
      ).toBe('pending')
      expect(
        (
          await payload.find({
            collection: 'locations',
            where: { id: { equals: accountSubmission.id } },
            overrideAccess: false,
          })
        ).docs,
      ).toEqual([])
    } finally {
      fetchMock.mockRestore()
    }
  })
  it('rejects foreign, invalid, and weather-unavailable submissions', async () => {
    const guestReq = await createLocalReq({}, payload)
    const match = {
      id: 999999,
      name: 'Testville',
      admin1: 'Pennsylvania',
      country_code: 'CA',
      latitude: 40,
      longitude: -76,
    }
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => Response.json(match))
    try {
      await expect(submitUSLocation(payload, guestReq, '999999')).rejects.toThrow(
        'Choose a US location',
      )
      await expect(submitUSLocation(payload, guestReq, match.id)).rejects.toThrow('United States')
      match.country_code = 'US'
      fetchMock.mockImplementation(async (input) =>
        String(input).includes('geocoding-api')
          ? Response.json(match)
          : Response.json({}, { status: 404 }),
      )
      await expect(submitUSLocation(payload, guestReq, match.id)).rejects.toThrow(
        'Weather could not be verified',
      )
      expect(
        (
          await payload.count({
            collection: 'locations',
            where: { geonamesID: { equals: match.id } },
            req: adminReq,
            overrideAccess: false,
          })
        ).totalDocs,
      ).toBe(0)
      fetchMock.mockImplementation(async () => {
        throw new Error('Provider outage')
      })
      await expect(searchUSLocations('Lancaster')).rejects.toMatchObject({ status: 503 })
    } finally {
      fetchMock.mockRestore()
    }
  })
  it('does not expose a camera on an unpublished place', async () => {
    const camera = (
      await payload.find({
        collection: 'cameras',
        where: { videoID: { equals: '61pi8UjLOlo' } },
        req: adminReq,
        overrideAccess: false,
      })
    ).docs[0]
    await payload.update({
      collection: 'cameras',
      id: camera.id,
      data: { approval: 'approved' },
      req: adminReq,
      overrideAccess: false,
    })
    expect(
      (
        await payload.find({
          collection: 'cameras',
          overrideAccess: false,
          pagination: false,
        })
      ).docs,
    ).toHaveLength(8)
    await payload.update({
      collection: 'locations',
      id: typeof camera.location === 'string' ? camera.location : camera.location.id,
      data: { status: 'draft' },
      req: adminReq,
      overrideAccess: false,
    })
    expect(
      (await payload.find({ collection: 'cameras', overrideAccess: false })).docs,
    ).toHaveLength(7)
  })
  it('keeps confirmation server-controlled, rotates consent revisions, and protects tokens', async () => {
    const doc = await payload.create({
      collection: 'alert-subscriptions',
      data: {
        owner: viewer.id,
        locations: [placeID],
        enabled: true,
        emailEnabled: true,
        deliveryStatus: 'confirmed',
      },
      user: viewer,
      overrideAccess: false,
    })
    expect(doc.enabled).toBe(false)
    expect(doc.deliveryStatus).toBe('unconfirmed')
    expect(doc.emailConsentRevision).toBeTruthy()
    expect(doc.consentAt).toBeTruthy()
    const saved = await payload.update({
      collection: 'alert-subscriptions',
      id: doc.id,
      data: { ntfyURL: 'https://ntfy.example.com/unrelated-topic' },
      user: viewer,
      overrideAccess: false,
    })
    expect(saved.emailConsentRevision).toBe(doc.emailConsentRevision)
    const disabled = await payload.update({
      collection: 'alert-subscriptions',
      id: doc.id,
      data: { emailEnabled: false },
      user: viewer,
      overrideAccess: false,
    })
    expect(disabled.emailConsentRevision).not.toBe(doc.emailConsentRevision)
    const enabled = await payload.update({
      collection: 'alert-subscriptions',
      id: doc.id,
      data: { emailEnabled: true },
      user: viewer,
      overrideAccess: false,
    })
    expect(enabled.emailConsentRevision).not.toBe(disabled.emailConsentRevision)
    await expect(
      payload.find({ collection: 'email-tokens', user: viewer, overrideAccess: false }),
    ).rejects.toThrow()
  })
  it('atomically consumes address-bound confirmation tokens in MongoDB', async () => {
    const subscription = await payload.create({
      collection: 'alert-subscriptions',
      data: { owner: viewer.id, locations: [placeID], emailEnabled: true },
      user: viewer,
      overrideAccess: false,
      depth: 0,
    })
    const rawToken = randomBytes(32).toString('base64url')
    await payload.create({
      collection: 'email-tokens',
      data: {
        tokenHash: createHash('sha256').update(rawToken).digest('hex'),
        subscription: subscription.id,
        purpose: 'confirm',
        destination: viewer.email,
        consentRevision: subscription.emailConsentRevision,
        expiresAt: new Date(Date.now() + 600000).toISOString(),
      },
      overrideAccess: true,
    })
    const req1 = await createLocalReq({}, payload)
    const req2 = await createLocalReq({}, payload)
    const results = await Promise.allSettled([
      consumeAlertEmailToken(req1, rawToken, 'confirm'),
      consumeAlertEmailToken(req2, rawToken, 'confirm'),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    const confirmed = await payload.findByID({
      collection: 'alert-subscriptions',
      id: subscription.id,
      overrideAccess: true,
    })
    expect(confirmed.deliveryStatus).toBe('confirmed')
    expect(confirmed.deliveryEmail).toBe(viewer.email)
  })
  it('atomically claims a delivery when two workers share MongoDB', async () => {
    // Mongoose builds unique indexes asynchronously on a fresh isolated DB.
    await payload.db.collections['email-deliveries'].init()
    const location = await payload.findByID({
      collection: 'locations',
      id: placeID,
      overrideAccess: true,
    })
    const [longitude, latitude] = location.coordinates
    const subscription = await payload.create({
      collection: 'alert-subscriptions',
      data: {
        owner: viewer.id,
        locations: [placeID],
        events: ['Warning'],
        ntfyEnabled: true,
        ntfyURL: 'https://ntfy.example.com/localsky-test',
      },
      user: viewer,
      overrideAccess: false,
    })
    const now = new Date().toISOString()
    const event = await payload.create({
      collection: 'alert-events',
      data: {
        sourceID: 'mongo-claim-test',
        event: 'Tornado Warning',
        updateVersion: now,
        issuedAt: now,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [longitude - 1, latitude - 1],
              [longitude + 1, latitude - 1],
              [longitude + 1, latitude + 1],
              [longitude - 1, latitude + 1],
              [longitude - 1, latitude - 1],
            ],
          ],
        },
      },
      overrideAccess: true,
    })
    const req1 = await createLocalReq({}, payload)
    const req2 = await createLocalReq({}, payload)
    await enqueueForEvent(req1, event, [location], [subscription])
    await enqueueForEvent(req1, event, [location], [subscription])
    const queued = await payload.find({
      collection: 'email-deliveries',
      where: { event: { equals: event.id } },
      overrideAccess: true,
    })
    expect(queued.docs).toHaveLength(1)
    const delivery = queued.docs[0]
    const publishMock = vi
      .spyOn(ntfyDelivery, 'publishNtfy')
      .mockImplementation(async ({ onDispatch }) => {
        await onDispatch()
      })
    try {
      const handler = deliverLocalSkyAlertsTask.handler
      if (typeof handler !== 'function') throw new Error('Expected inline delivery handler')
      await Promise.all([
        handler({ req: req1, input: {}, job: {} } as Parameters<typeof handler>[0]),
        handler({ req: req2, input: {}, job: {} } as Parameters<typeof handler>[0]),
      ])
      expect(publishMock).toHaveBeenCalledTimes(1)
      expect(
        (
          await payload.findByID({
            collection: 'email-deliveries',
            id: delivery.id,
            overrideAccess: true,
          })
        ).status,
      ).toBe('sent')
    } finally {
      publishMock.mockRestore()
    }
  })
})
