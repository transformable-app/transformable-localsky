import { getPosition } from 'suncalc'

export type SolarLighting = {
  isDaytime: boolean
  phase: 'day' | 'sunrise' | 'sunset' | 'night'
  daylight: number
  twilight: number
  sunX: number
  sunY: number
}

const clamp = (value: number) => Math.max(0, Math.min(1, value))

/** Solar altitude follows the location, including polar day/night, without device time-zone assumptions. */
export function solarLighting(coordinates: number[], now = new Date()): SolarLighting {
  const [longitude, latitude] = coordinates
  const position = getPosition(now, latitude, longitude)
  const rising =
    getPosition(new Date(now.getTime() + 60000), latitude, longitude).altitude > position.altitude
  const progress = clamp((position.altitude + 6) / 14)
  return {
    // Apparent sunrise/sunset includes atmospheric refraction and the solar disc.
    isDaytime: position.altitude >= -0.833,
    phase:
      position.altitude >= 8
        ? 'day'
        : position.altitude <= -6
          ? 'night'
          : rising
            ? 'sunrise'
            : 'sunset',
    daylight: progress * progress * (3 - 2 * progress),
    twilight: clamp(1 - Math.abs(position.altitude - 1) / 7),
    sunX: 0.12 + 0.76 * clamp((position.azimuth - 90) / 180),
    sunY: 0.1 + 0.8 * clamp(position.altitude / 65),
  }
}
