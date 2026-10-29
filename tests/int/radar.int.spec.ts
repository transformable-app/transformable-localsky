import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRadarTimeline, recentRadarFrames, supportsIEM } from '../../src/lib/localsky/radar'
const now = Date.parse('2026-10-16T22:00:00Z')
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
describe('radar timeline', () => {
  it('sorts and deduplicates observations and excludes future and old frames', () => {
    expect(recentRadarFrames([now, now - 300000, now, now + 1, now - 3 * 3600000], now)).toEqual([
      now - 300000,
      now,
    ])
    expect(() => recentRadarFrames([now - 21 * 60000], now)).toThrow()
  })
  it('does not use the CONUS fallback for Anchorage or Honolulu', () => {
    expect(supportsIEM(-149.9, 61.2)).toBe(false)
    expect(supportsIEM(-157.8, 21.3)).toBe(false)
    expect(supportsIEM(-75.1, 39.9)).toBe(true)
  })
  it('falls back after NOAA fails using actual Mesonet scan timestamps', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(new Error('NOAA unavailable'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ scans: [{ ts: new Date(now - 300000).toISOString() }] }),
      })
    vi.stubGlobal('fetch', fetcher)
    expect(await getRadarTimeline(-75.1, 39.9)).toEqual({ source: 'iem', frames: [now - 300000] })
  })
  it('uses NOAA first and preserves the observation timestamp', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    const fetcher = vi
      .fn()
      .mockResolvedValue({
        ok: true,
        json: async () => ({ features: [{ attributes: { idp_validtime: now - 600000 } }] }),
      })
    vi.stubGlobal('fetch', fetcher)
    expect((await getRadarTimeline(-149.9, 61.2)).source).toBe('noaa')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect((fetcher.mock.calls[0][0] as URL).searchParams.get('geometry')).toBe('-149.9,61.2')
  })
  it('reports missing coverage instead of silently displaying a CONUS map', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unavailable')))
    await expect(getRadarTimeline(-149.9, 61.2)).rejects.toThrow('contiguous US')
  })
})
