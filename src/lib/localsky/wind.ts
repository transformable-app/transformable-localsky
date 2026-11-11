import type { Weather } from './weather'

/** Visual velocities in viewport heights per second, with gravity always pointing down. */
export function precipitationVelocity(
  wind: { x: number; y: number },
  kind: 'rain' | 'snow',
): { x: number; y: number } {
  const x = Number.isFinite(wind.x) ? wind.x : 0
  const y = Number.isFinite(wind.y) ? wind.y : 0
  const scale = Math.min(1, 0.08 / (Math.hypot(x, y) || 1))
  // Snow couples more strongly to wind; rain has a much higher terminal fall speed.
  return kind === 'rain'
    ? { x: x * scale * 2.4, y: -0.24 + y * scale * 0.65 }
    : { x: x * scale * 3.8, y: -0.042 + y * scale * 0.2 }
}

const compass = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
]

export function windSpeedKmH(value: number | null, unitCode?: string): number | null {
  if (value == null || !Number.isFinite(value) || value < 0) return null
  const factor: Record<string, number> = {
    'wmoUnit:km_h-1': 1,
    'wmoUnit:m_s-1': 3.6,
    'wmoUnit:mi_h-1': 1.609344,
    'wmoUnit:kn': 1.852,
  }
  return unitCode && factor[unitCode] ? value * factor[unitCode] : null
}

/** North-up view: wind bearings describe where wind comes FROM; clouds travel the opposite way. */
export function cloudWind(weather: Weather | null): { x: number; y: number } {
  const observation = weather?.observation
  let speed = observation?.wind
  let bearing = observation?.windDirection
  if (speed === 0) return { x: 0, y: 0 }
  if (
    speed == null ||
    !Number.isFinite(speed) ||
    speed < 0 ||
    bearing == null ||
    !Number.isFinite(bearing)
  ) {
    const hourly = weather?.hourly[0]
    const text = hourly?.windSpeed.trim() || ''
    if (/^calm$/i.test(text)) return { x: 0, y: 0 }
    const match = text.match(
      /^(\d+(?:\.\d+)?)(?:\s*(?:to|-)\s*(\d+(?:\.\d+)?))?\s*(mph|km\/h|knots|kts)$/i,
    )
    const direction = compass.indexOf(hourly?.windDirection.trim().toUpperCase() || '')
    if (!match || direction < 0) return { x: 0, y: 0 }
    const average = (Number(match[1]) + Number(match[2] || match[1])) / 2
    speed =
      average *
      (match[3].toLowerCase() === 'mph' ? 1.609344 : match[3].toLowerCase() === 'km/h' ? 1 : 1.852)
    bearing = direction * 22.5
  }
  // Visual scale, capped for readability; this represents surface wind, not measured cloud altitude wind.
  const rate = Math.min(speed, 100) * 0.0008
  const angle = (bearing * Math.PI) / 180
  return { x: -Math.sin(angle) * rate, y: -Math.cos(angle) * rate }
}
