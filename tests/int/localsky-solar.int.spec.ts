import { describe, expect, it } from 'vitest'
import { getTimes } from 'suncalc'
import { solarLighting } from '@/lib/localsky/solar'

describe('LocalSky solar lighting', () => {
  it('follows sunrise and sunset in Anchorage independently of the device timezone', () => {
    const coordinates = [-149.9, 61.2]
    const times = getTimes(new Date('2026-10-16T21:00:00Z'), coordinates[1], coordinates[0])
    const sunrise = solarLighting(coordinates, times.sunrise!)
    const sunset = solarLighting(coordinates, times.sunset!)
    expect(sunrise.phase).toBe('sunrise')
    expect(sunset.phase).toBe('sunset')
    expect(sunrise.twilight).toBeGreaterThan(0.6)
    expect(sunset.twilight).toBeGreaterThan(0.6)
    expect(sunrise.sunX).toBeLessThan(sunset.sunX)
    expect(solarLighting(coordinates, times.solarNoon).phase).toBe('day')
    expect(solarLighting(coordinates, times.nadir).phase).toBe('night')
  })

  it('handles polar day and night without requiring a sunrise or sunset event', () => {
    const coordinates = [-156.79, 71.29]
    const summer = solarLighting(coordinates, new Date('2026-06-21T10:00:00Z'))
    const winter = solarLighting(coordinates, new Date('2026-12-21T22:00:00Z'))
    expect(summer.daylight).toBeGreaterThan(0.5)
    expect(winter.daylight).toBeLessThan(0.2)
    for (const light of [summer, winter]) {
      expect(
        Object.values(light)
          .filter((v) => typeof v === 'number')
          .every(Number.isFinite),
      ).toBe(true)
    }
  })

  it('uses the selected location at the same instant', () => {
    const now = new Date('2026-10-16T11:00:00Z')
    expect(solarLighting([-74.006, 40.7128], now).daylight).toBeGreaterThan(
      solarLighting([-149.9, 61.2], now).daylight,
    )
  })
})
