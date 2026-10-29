import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import {
  forecastDays,
  parseWidgetSettings,
  periodCelsius,
  temperature,
} from '@/lib/localsky/widget'
import { getWidgetWeather, publishedWidgetPlaces } from '@/lib/localsky/widget-data'
import type { Weather, Period } from '@/lib/localsky/weather'
import { getWeather, verifyLocationWeather } from '@/lib/localsky/weather'
import { LocationSubmissionError, resolveUSLocation } from '@/lib/localsky/location-submissions'

vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn() }))
vi.mock('@/lib/localsky/weather', () => ({ getWeather: vi.fn(), verifyLocationWeather: vi.fn() }))
vi.mock('@/lib/localsky/location-submissions', async (original) => ({
  ...(await original<typeof import('@/lib/localsky/location-submissions')>()),
  resolveUSLocation: vi.fn(),
}))
afterEach(() => vi.clearAllMocks())

const period = (startTime: string, isDaytime: boolean, temp: number): Period => ({
  name: 'Monday',
  startTime,
  isDaytime,
  temperature: temp,
  temperatureUnit: 'F',
  windSpeed: '5 mph',
  windDirection: 'W',
  shortForecast: 'Sunny',
  detailedForecast: 'Sunny.',
})
describe('widget public data boundary', () => {
  it('only selects an available approved camera for the published location and projects safe fields', async () => {
    const find = vi
      .fn()
      .mockResolvedValueOnce({
        docs: [
          {
            id: 'location-id',
            slug: 'test-town',
            name: 'Town',
            state: 'PA',
            timeZone: 'America/New_York',
            coordinates: [-75, 40],
          },
        ],
      })
      .mockResolvedValueOnce({
        docs: [
          {
            name: 'Harbor',
            videoID: '61pi8UjLOlo',
            attribution: 'Operator',
            rightsNotes: 'private',
            reviewer: 'private',
          },
        ],
      })
    vi.mocked(getWeather).mockResolvedValue({
      observation: null,
      hourly: [],
      daily: [],
      forecastIssued: null,
      alerts: [],
      retrievedAt: '2026-10-19T12:00:00Z',
      unavailable: [],
      nearTerm: null,
    } as Weather)
    const result = await getWidgetWeather('test-town', { find } as unknown as Payload, true)
    expect(find.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        collection: 'cameras',
        overrideAccess: false,
        depth: 0,
        limit: 1,
        sort: 'priority',
        where: {
          and: [
            { location: { equals: 'location-id' } },
            { approval: { equals: 'approved' } },
            { enabled: { equals: true } },
            { availability: { not_in: ['offline', 'ended', 'unavailable'] } },
          ],
        },
      }),
    )
    expect(find.mock.calls[1][0]).not.toHaveProperty('user')
    expect(result?.camera).toEqual({
      name: 'Harbor',
      videoID: '61pi8UjLOlo',
      attribution: 'Operator',
    })
  })
  it('resolves searched US locations without reading or creating collection records', async () => {
    vi.mocked(resolveUSLocation).mockResolvedValue({
      id: 123,
      name: 'New town',
      admin1: 'Pennsylvania',
      longitude: -75,
      latitude: 40,
      country_code: 'US',
    })
    vi.mocked(verifyLocationWeather).mockResolvedValue({
      timeZone: 'America/New_York',
      forecastZone: undefined,
      countyZone: undefined,
    })
    vi.mocked(getWeather).mockResolvedValue({
      observation: null,
      hourly: [],
      daily: [],
      forecastIssued: null,
      alerts: [],
      retrievedAt: '2026-10-19T12:00:00Z',
      unavailable: [],
      nearTerm: null,
    } as Weather)
    const find = vi.fn()
    const result = await getWidgetWeather('geonames-123', { find } as unknown as Payload)
    expect(resolveUSLocation).toHaveBeenCalledWith(123)
    expect(verifyLocationWeather).toHaveBeenCalledWith(-75, 40)
    expect(result?.place).toEqual({
      slug: 'geonames-123',
      name: 'New town',
      state: 'Pennsylvania',
      timeZone: 'America/New_York',
    })
    expect(find).not.toHaveBeenCalled()
  })
  it('rejects invalid or non-US provider IDs without falling back to collection access', async () => {
    vi.mocked(resolveUSLocation).mockRejectedValue(
      new LocationSubmissionError('Choose a location in the United States.'),
    )
    const find = vi.fn()
    const payload = { find } as unknown as Payload
    expect(await getWidgetWeather('geonames-123', payload)).toBeNull()
    expect(await getWidgetWeather('geonames-0', payload)).toBeNull()
    expect(find).not.toHaveBeenCalled()
    expect(getWeather).not.toHaveBeenCalled()
  })
  it('queries published locations anonymously with access controls and projects public fields', async () => {
    const find = vi.fn().mockResolvedValue({
      docs: [
        {
          slug: 'test-town',
          name: 'Town',
          state: 'PA',
          timeZone: 'America/New_York',
          coordinates: [-75, 40],
          personalUsers: ['secret'],
        },
      ],
    })
    vi.mocked(getWeather).mockResolvedValue({
      observation: null,
      hourly: [],
      daily: [],
      forecastIssued: null,
      alerts: [],
      retrievedAt: '2026-10-19T12:00:00Z',
      unavailable: ['Current observations', 'Next 2 hours'],
      nearTerm: null,
    } as Weather)
    const payload = { find } as unknown as Payload
    const result = await getWidgetWeather('test-town', payload)
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        overrideAccess: false,
        where: { and: [{ slug: { equals: 'test-town' } }, { status: { equals: 'published' } }] },
      }),
    )
    expect(find.mock.calls[0][0]).not.toHaveProperty('user')
    expect(find.mock.calls[0][0]).not.toHaveProperty('req')
    expect(result?.place).not.toHaveProperty('personalUsers')
    expect(result?.place).not.toHaveProperty('coordinates')
    expect(result?.unavailable).toEqual(['Current observations'])
    expect(getWeather).toHaveBeenCalledWith(-75, 40)
    find.mockClear()
    const places = await publishedWidgetPlaces(payload)
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        overrideAccess: false,
        where: { status: { equals: 'published' } },
      }),
    )
    expect(places[0]).not.toHaveProperty('personalUsers')
  })
  it('does not fetch weather for unpublished, unknown, or malformed locations', async () => {
    const find = vi.fn().mockResolvedValue({ docs: [] })
    const payload = { find } as unknown as Payload
    expect(await getWidgetWeather('private-town', payload)).toBeNull()
    expect(await getWidgetWeather('../account', payload)).toBeNull()
    expect(find).toHaveBeenCalledTimes(1)
    expect(getWeather).not.toHaveBeenCalled()
  })
})
describe('widget weather presentation', () => {
  it('keeps missing temperatures unavailable and converts forecast units', () => {
    expect(temperature(null, 'F')).toBe('—')
    expect(temperature(NaN, 'F')).toBe('—')
    expect(temperature(0, 'F')).toBe('32°')
    expect(temperature(0, 'C')).toBe('0°')
    expect(periodCelsius(period('2026-10-19T12:00:00Z', true, 68))).toBe(20)
  })
  it('groups daytime and overnight forecasts by the location date, keeping unknown highs unavailable', () => {
    const days = forecastDays(
      [
        period('2026-10-20T01:00:00Z', false, 40), // Monday night in New York
        period('2026-10-20T12:00:00Z', true, 68),
        period('2026-10-21T01:00:00Z', false, 50),
      ],
      'America/New_York',
    )
    expect(days).toEqual([
      expect.objectContaining({ label: 'Mon', high: null, low: expect.any(Number) }),
      expect.objectContaining({ label: 'Tue', high: 20, low: 10 }),
    ])
  })
  it('accepts only supported settings and ignores untrusted URL values', () => {
    expect(
      parseWidgetSettings({ theme: '<style>', layout: ['compact'], units: 'K', wind: 'knots' }),
    ).toEqual({ layout: 'card', theme: 'light', units: 'F', wind: 'mph' })
  })
})
