import type { Period, Weather } from './weather'

export type WidgetSettings = {
  layout: 'compact' | 'card' | 'forecast' | 'stream'
  theme: 'light' | 'dark' | 'auto' | 'weather'
  units: 'F' | 'C'
  wind: 'mph' | 'km/h'
}
export type WidgetPlace = { slug: string; name: string; state: string; timeZone: string }
export type WidgetWeather = {
  camera?: { name: string; videoID: string; attribution: string } | null
  place: WidgetPlace
  observation: Weather['observation']
  hourly: Period[]
  daily: Period[]
  forecastIssued: string | null
  alerts: { headline: string; expires: string }[]
  retrievedAt: string
  unavailable: string[]
}
export const widgetHeights = { compact: 220, card: 460, forecast: 700, stream: 720 } as const
export const validWidgetSlug = (slug: string) => /^[a-z0-9-]{1,100}$/.test(slug)
export function parseWidgetSettings(params: Record<string, unknown>): WidgetSettings {
  return {
    layout:
      params.layout === 'compact' || params.layout === 'forecast' || params.layout === 'stream'
        ? params.layout
        : 'card',
    theme:
      params.theme === 'dark' || params.theme === 'auto' || params.theme === 'weather'
        ? params.theme
        : 'light',
    units: params.units === 'C' ? 'C' : 'F',
    wind: params.wind === 'km/h' ? 'km/h' : 'mph',
  }
}
export function widgetPath(slug: string, settings: WidgetSettings) {
  return `/embed/weather/${encodeURIComponent(slug)}?${new URLSearchParams(settings)}`
}
export function temperature(celsius: number | null | undefined, unit: 'F' | 'C') {
  return celsius == null || !Number.isFinite(celsius)
    ? '—'
    : `${Math.round(unit === 'C' ? celsius : (celsius * 9) / 5 + 32)}°`
}
export function periodCelsius(period: Period) {
  return period.temperatureUnit === 'C' ? period.temperature : ((period.temperature - 32) * 5) / 9
}
export function forecastDays(periods: Period[], timeZone: string) {
  const dates = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const days = new Map<
    string,
    {
      label: string
      condition: string
      isDaytime: boolean
      high: number | null
      low: number | null
    }
  >()
  for (const period of periods) {
    const date = new Date(period.startTime)
    if (!Number.isFinite(date.getTime())) continue
    const key = dates.format(date)
    const day = days.get(key) || {
      label: new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(date),
      condition: period.shortForecast,
      isDaytime: period.isDaytime,
      high: null,
      low: null,
    }
    if (period.isDaytime) {
      day.high = periodCelsius(period)
      day.condition = period.shortForecast
      day.isDaytime = true
    } else day.low = periodCelsius(period)
    days.set(key, day)
  }
  return [...days.values()].slice(0, 3)
}
