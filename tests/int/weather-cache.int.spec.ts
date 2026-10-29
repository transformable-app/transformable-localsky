import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWeatherCache } from '@/lib/localsky/weather-cache'

afterEach(() => vi.useRealTimers())

describe('weather request cache', () => {
  it('shares concurrent requests and reuses data until its own TTL expires', async () => {
    vi.useFakeTimers()
    const cache = createWeatherCache<number>()
    const load = vi.fn().mockResolvedValue(42)
    await Promise.all([cache('observation', 600, load), cache('observation', 600, load)])
    await cache('alerts', 60, load)
    expect(load).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(60_000)
    await cache('observation', 600, load)
    await cache('alerts', 60, load)
    expect(load).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(540_000)
    await cache('observation', 600, load)
    expect(load).toHaveBeenCalledTimes(4)
  })

  it('allows a retry after an upstream failure', async () => {
    const cache = createWeatherCache<number>()
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(42)
    await expect(cache('station', 600, load)).rejects.toThrow('offline')
    await expect(cache('station', 600, load)).resolves.toBe(42)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('bounds memory when many different locations are requested', async () => {
    const cache = createWeatherCache<number>(2)
    const load = vi.fn().mockResolvedValue(42)
    for (const key of ['a', 'b', 'c', 'b', 'a']) await cache(key, 600, load)
    expect(load).toHaveBeenCalledTimes(4)
  })
})
