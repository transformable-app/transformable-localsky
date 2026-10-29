import { windSpeedKmH } from './wind'
import { unstable_cache } from 'next/cache'
import { getNearTerm, type NearTermForecast } from './near-term'
import { createWeatherCache } from './weather-cache'

type Quantity = { value: number | null; unitCode?: string }
export type Period = {
  name: string
  startTime: string
  isDaytime: boolean
  temperature: number
  temperatureUnit: string
  windSpeed: string
  windDirection: string
  shortForecast: string
  detailedForecast: string
  probabilityOfPrecipitation?: Quantity
}
export type Weather = {
  nearTerm: NearTermForecast | null
  observation: {
    temperature: number | null
    humidity: number | null
    windDirection?: number | null
    wind: number | null
    pressure: number | null
    visibility: number | null
    description: string
    timestamp: string
    station: string
  } | null
  hourly: Period[]
  daily: Period[]
  forecastIssued: string | null
  alerts: {
    id: string
    headline: string
    severity: string
    description: string
    instruction: string | null
    expires: string
    url: string
  }[]
  retrievedAt: string
  unavailable: string[]
}
const cachedNws = createWeatherCache<unknown>()

async function nws<T>(url: string, ttl = 600): Promise<T> {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'api.weather.gov')
    throw new Error('Unsupported weather endpoint')
  return cachedNws(url, ttl, async () => {
    const response = await fetch(url.replace('/alerts/active?', '/alerts?active=true&'), {
      headers: {
        'User-Agent': process.env.NWS_USER_AGENT || 'LocalSky (local development)',
        Accept: 'application/geo+json',
      },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
      next: { revalidate: ttl },
    })
    if (!response.ok) throw new Error(`NWS ${response.status}`)
    return response.json()
  }) as Promise<T>
}
export const getWeather = unstable_cache(
  async (longitude: number, latitude: number): Promise<Weather> => {
    const result: Weather = {
      nearTerm: null,
      observation: null,
      hourly: [],
      daily: [],
      forecastIssued: null,
      alerts: [],
      retrievedAt: new Date().toISOString(),
      unavailable: [],
    }
    let point: {
      properties: { forecast: string; forecastHourly: string; observationStations: string }
    } | null = null
    try {
      point = await nws(
        `https://api.weather.gov/points/${latitude.toFixed(4)},${longitude.toFixed(4)}`,
        86400,
      )
    } catch {
      result.unavailable.push('Forecast mapping')
    }
    const tasks = [
      (async () => {
        if (!point) throw new Error('No point')
        const stations = await nws<{ features: { id: string; properties: { name: string } }[] }>(
          point.properties.observationStations,
          86400,
        )
        // Try several stations; missing observations do not become zero values.
        for (const station of stations.features.slice(0, 3)) {
          try {
            const { properties: p } = await nws<{
              properties: {
                temperature: Quantity
                relativeHumidity: Quantity
                windDirection?: Quantity
                windSpeed: Quantity
                barometricPressure: Quantity
                visibility: Quantity
                textDescription: string
                timestamp: string
              }
            }>(`${station.id}/observations/latest`, 60)
            if (p.temperature.value === null || Date.now() - Date.parse(p.timestamp) > 2 * 3600000)
              continue
            result.observation = {
              temperature: p.temperature.value,
              humidity: p.relativeHumidity.value,
              wind: windSpeedKmH(p.windSpeed.value, p.windSpeed.unitCode),
              windDirection: p.windDirection?.value ?? null,
              pressure: p.barometricPressure.value,
              visibility: p.visibility.value,
              description: p.textDescription,
              timestamp: p.timestamp,
              station: station.properties.name,
            }
            return
          } catch {
            /* Try the next station. */
          }
        }
        throw new Error('No recent observations')
      })(),
      (async () => {
        if (!point) throw new Error('No point')
        const data = await nws<{
          properties: {
            periods: Period[]
            updated?: string
            updateTime?: string
            generatedAt?: string
          }
        }>(point.properties.forecastHourly, 1800)
        result.hourly = data.properties.periods.slice(0, 24)
      })(),
      (async () => {
        if (!point) throw new Error('No point')
        const data = await nws<{
          properties: {
            periods: Period[]
            updated?: string
            updateTime?: string
            generatedAt?: string
          }
        }>(point.properties.forecast, 1800)
        result.daily = data.properties.periods.slice(0, 14)
        result.forecastIssued =
          data.properties.updateTime ||
          data.properties.updated ||
          data.properties.generatedAt ||
          null
      })(),
      (async () => {
        const data = await nws<{
          features: {
            id: string
            properties: {
              headline: string
              severity: string
              description: string
              instruction: string | null
              expires: string
              sent: string
            }
          }[]
        }>(
          `https://api.weather.gov/alerts/active?point=${latitude.toFixed(4)},${longitude.toFixed(4)}`,
          60,
        )
        result.alerts = data.features
          .filter((a) => Date.parse(a.properties.expires) > Date.now())
          .map((a) => ({
            id: a.id,
            ...a.properties,
            url: `https://forecast.weather.gov/MapClick.php?lat=${latitude}&lon=${longitude}`,
          }))
      })(),
      (async () => {
        result.nearTerm = await getNearTerm(longitude, latitude)
      })(),
    ]
    const statuses = await Promise.allSettled(tasks)
    statuses.forEach((status, i) => {
      if (status.status === 'rejected')
        result.unavailable.push(
          [
            'Current observations',
            'Hourly forecast',
            'Daily forecast',
            'Active alerts',
            'Next 2 hours',
          ][i],
        )
    })
    return result
  },
  ['localsky-weather-v3'],
  { revalidate: 60 },
)

// Submission checks are separate from the dashboard's partial-weather fallback.
export async function verifyLocationWeather(longitude: number, latitude: number) {
  try {
    const { properties } = await nws<{
      properties: { forecast: string; timeZone: string; forecastZone?: string; county?: string }
    }>(`https://api.weather.gov/points/${latitude.toFixed(4)},${longitude.toFixed(4)}`, 86400)
    new Intl.DateTimeFormat('en', { timeZone: properties.timeZone })
    if (!properties.timeZone) throw new Error('Missing time zone')
    const forecast = await nws<{ properties: { periods: Period[] } }>(properties.forecast, 1800)
    if (!forecast.properties.periods.some((period) => Number.isFinite(period.temperature)))
      throw new Error('No forecast periods')
    return {
      timeZone: properties.timeZone,
      forecastZone: properties.forecastZone,
      countyZone: properties.county,
    }
  } catch {
    // Do not accept locations based on alerts alone or a failed weather lookup.
    throw new Error('Weather could not be verified for this location. Please try again later.')
  }
}
