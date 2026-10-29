import { afterEach, describe, expect, it, vi } from 'vitest'
import { getNearTerm, nearTermSummary, parseNearTerm } from '../../src/lib/localsky/near-term'

const now = Date.parse('2026-10-16T18:07:00Z')
function fixture() {
  return {
    minutely_15: {
      time: Array.from(
        { length: 10 },
        (_, i) => Date.parse('2026-10-16T18:00:00Z') / 1000 + i * 900,
      ),
      precipitation: Array<number | null>(10).fill(0),
      temperature_2m: Array(10).fill(15),
      weather_code: Array(10).fill(61),
    },
  }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})
describe('two-hour forecast', () => {
  it('uses preceding precipitation intervals and covers the entire two-hour window', () => {
    const data = fixture()
    data.minutely_15.precipitation[0] = 10 // Already ended; must not affect the outlook.
    const forecast = parseNearTerm(data, now)
    expect(forecast.periods).toHaveLength(9)
    expect(forecast.periods[0].startTime).toBe('2026-10-16T18:00:00.000Z')
    expect(forecast.periods.at(-1)?.endTime).toBe('2026-10-16T20:15:00.000Z')
    expect(nearTermSummary(forecast.periods, 'America/New_York', now)).toContain('Little or no')
  })
  it('formats approximate timing in the selected place timezone across midnight', () => {
    const data = fixture()
    data.minutely_15.precipitation[2] = 0.5
    const forecast = parseNearTerm(data, now)
    expect(nearTermSummary(forecast.periods, 'Asia/Tokyo', now)).toBe(
      'Rain possible around 3:15 AM.',
    )
    data.minutely_15.precipitation[1] = 0.2
    expect(nearTermSummary(parseNearTerm(data, now).periods, 'UTC', now)).toContain('possible now')
  })
  it('rejects missing values, gaps and stale data rather than reporting dry weather', () => {
    const missing = fixture()
    missing.minutely_15.precipitation[3] = null
    expect(() => parseNearTerm(missing, now)).toThrow()
    const gap = fixture()
    gap.minutely_15.time[4] += 60
    expect(() => parseNearTerm(gap, now)).toThrow()
    expect(() => parseNearTerm(fixture(), now + 86400000)).toThrow()
  })
  it('uses the commercial host with a key and requests actual 15-minute variables', async () => {
    vi.stubEnv('OPEN_METEO_API_KEY', 'test-key')
    vi.useFakeTimers()
    vi.setSystemTime(now)
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => fixture() })
    vi.stubGlobal('fetch', fetcher)
    await getNearTerm(-76.88, 40.27)
    const url = fetcher.mock.calls[0][0] as URL
    expect(url.hostname).toBe('customer-api.open-meteo.com')
    expect(url.searchParams.get('apikey')).toBe('test-key')
    expect(url.searchParams.get('minutely_15')).toContain('precipitation')
    expect(url.searchParams.get('timeformat')).toBe('unixtime')
  })
  it('propagates upstream failures for the independent unavailable state', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }))
    await expect(getNearTerm(-76.88, 40.27)).rejects.toThrow('Open-Meteo 503')
  })
  it('shares upstream forecasts for five minutes before refreshing', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => fixture() })
    vi.stubGlobal('fetch', fetcher)
    const [first] = await Promise.all([getNearTerm(-75, 40), getNearTerm(-75, 40)])
    expect(fetcher).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(240_000)
    await getNearTerm(-75, 40)
    expect(fetcher).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    const refreshed = await getNearTerm(-75, 40)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(refreshed.retrievedAt).not.toBe(first.retrievedAt)
  })
})
