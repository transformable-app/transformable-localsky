import { describe, expect, it } from 'vitest'
import { cloudWind, windSpeedKmH } from '@/lib/localsky/wind'
import type { Weather } from '@/lib/localsky/weather'

function weather(
  wind: number | null,
  windDirection: number | null,
  forecast?: { windSpeed: string; windDirection: string },
): Weather {
  return {
    observation: {
      wind,
      windDirection,
      temperature: 10,
      humidity: 60,
      pressure: null,
      visibility: null,
      description: 'Cloudy',
      timestamp: '',
      station: '',
    },
    hourly: forecast
      ? [
          {
            ...forecast,
            name: 'Now',
            startTime: '',
            isDaytime: true,
            temperature: 50,
            temperatureUnit: 'F',
            shortForecast: 'Cloudy',
            detailedForecast: '',
          },
        ]
      : [],
    daily: [],
    nearTerm: null,
    alerts: [],
    forecastIssued: null,
    retrievedAt: '',
    unavailable: [],
  }
}

describe('cloud wind', () => {
  it('converts wind-from bearings into north-up cloud travel', () => {
    expect(cloudWind(weather(20, 270)).x).toBeGreaterThan(0)
    expect(cloudWind(weather(20, 90)).x).toBeLessThan(0)
    expect(cloudWind(weather(20, 0)).y).toBeLessThan(0)
    expect(cloudWind(weather(20, 180)).y).toBeGreaterThan(0)
  })
  it('scales speed, caps extreme motion, and preserves calm', () => {
    expect(cloudWind(weather(20, 270)).x).toBeCloseTo(cloudWind(weather(10, 270)).x * 2)
    expect(cloudWind(weather(200, 270)).x).toBe(cloudWind(weather(100, 270)).x)
    expect(cloudWind(weather(0, null, { windSpeed: '20 mph', windDirection: 'W' }))).toEqual({
      x: 0,
      y: 0,
    })
  })
  it('uses hourly ranges and compass directions only when observations lack usable wind', () => {
    const fallback = cloudWind(
      weather(null, null, { windSpeed: '5 to 15 mph', windDirection: 'SW' }),
    )
    expect(fallback.x).toBeGreaterThan(0)
    expect(fallback.y).toBeGreaterThan(0)
    expect(Math.hypot(fallback.x, fallback.y)).toBeCloseTo(10 * 1.609344 * 0.0008)
    expect(cloudWind(weather(null, null, { windSpeed: '10 mph', windDirection: 'VRB' }))).toEqual({
      x: 0,
      y: 0,
    })
    expect(cloudWind(null)).toEqual({ x: 0, y: 0 })
  })
  it('normalizes observation units and preserves missing values', () => {
    expect(windSpeedKmH(10, 'wmoUnit:m_s-1')).toBe(36)
    expect(windSpeedKmH(10, 'wmoUnit:km_h-1')).toBe(10)
    expect(windSpeedKmH(10, 'wmoUnit:mi_h-1')).toBeCloseTo(16.09344)
    expect(windSpeedKmH(null, 'wmoUnit:km_h-1')).toBeNull()
    expect(windSpeedKmH(10, 'unknown')).toBeNull()
  })
})
