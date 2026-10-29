import { createWeatherCache } from './weather-cache'

export type NearTermPeriod = {
  startTime: string
  endTime: string
  precipitation: number // Liquid-equivalent millimeters over this 15-minute interval.
  temperature: number // Celsius at endTime.
  condition: string
}
export type NearTermForecast = { retrievedAt: string; periods: NearTermPeriod[] }

export function describeWeatherCode(code: number): string {
  if (code === 0) return 'Clear'
  if (code === 1 || code === 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if ([45, 48].includes(code)) return 'Fog'
  if ([56, 57, 66, 67].includes(code)) return 'Freezing rain'
  if ([51, 53, 55].includes(code)) return 'Drizzle'
  if ([61, 63, 65, 80, 81, 82].includes(code)) return 'Rain'
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow'
  if ([95, 96, 99].includes(code)) return 'Thunderstorms'
  return 'Conditions unavailable'
}

type OpenMeteoResponse = {
  minutely_15?: {
    time: number[]
    precipitation: (number | null)[]
    temperature_2m: (number | null)[]
    weather_code: (number | null)[]
  }
}

export function parseNearTerm(data: OpenMeteoResponse, now: number): NearTermForecast {
  const block = data.minutely_15
  if (!block || !Array.isArray(block.time)) throw new Error('Missing 15-minute forecast')
  const step = 15 * 60 * 1000
  const until = now + 2 * 60 * 60 * 1000
  const periods: NearTermPeriod[] = []
  for (let i = 0; i < block.time.length; i++) {
    const end = block.time[i] * 1000
    // Open-Meteo precipitation is the sum of the PRECEDING 15 minutes.
    if (!Number.isFinite(end) || end <= now || end - step >= until) continue
    const precipitation = block.precipitation?.[i]
    const temperature = block.temperature_2m?.[i]
    const code = block.weather_code?.[i]
    if (
      typeof precipitation !== 'number' ||
      !Number.isFinite(precipitation) ||
      precipitation < 0 ||
      typeof temperature !== 'number' ||
      !Number.isFinite(temperature) ||
      typeof code !== 'number' ||
      !Number.isInteger(code)
    )
      throw new Error('Incomplete 15-minute forecast')
    periods.push({
      startTime: new Date(end - step).toISOString(),
      endTime: new Date(end).toISOString(),
      precipitation,
      temperature,
      condition: describeWeatherCode(code),
    })
  }
  if (
    !periods.length ||
    Date.parse(periods[0].startTime) > now ||
    Date.parse(periods.at(-1)!.endTime) < until ||
    periods.some((period, i) => i > 0 && period.startTime !== periods[i - 1].endTime)
  )
    throw new Error('Incomplete two-hour coverage')
  return { retrievedAt: new Date(now).toISOString(), periods }
}

export function nearTermSummary(periods: NearTermPeriod[], timeZone: string, now: number): string {
  const upcoming = periods.filter((period) => Date.parse(period.endTime) > now)
  if (!upcoming.length)
    return 'The short-term outlook is out of date. Refresh for the latest forecast.'
  const wet = upcoming.find((period) => period.precipitation >= 0.1)
  if (!wet) return 'Little or no precipitation expected over the next 2 hours.'
  const kind = /snow/i.test(wet.condition)
    ? 'Snow'
    : /freezing/i.test(wet.condition)
      ? 'Freezing rain'
      : /rain|drizzle|thunder/i.test(wet.condition)
        ? 'Rain'
        : 'Precipitation'
  if (Date.parse(wet.startTime) <= now)
    return `${kind} possible now and during the next 15 minutes.`
  const time = new Date(wet.startTime).toLocaleTimeString('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  })
  return `${kind} possible around ${time}.`
}

const cachedForecast = createWeatherCache<OpenMeteoResponse>()

export async function getNearTerm(longitude: number, latitude: number): Promise<NearTermForecast> {
  const key = process.env.OPEN_METEO_API_KEY
  const url = new URL(
    '/v1/forecast',
    key ? 'https://customer-api.open-meteo.com' : 'https://api.open-meteo.com',
  )
  url.search = new URLSearchParams({
    latitude: latitude.toFixed(4),
    longitude: longitude.toFixed(4),
    minutely_15: 'precipitation,temperature_2m,weather_code',
    forecast_minutely_15: '10',
    timeformat: 'unixtime',
    timezone: 'GMT',
    precipitation_unit: 'mm',
    temperature_unit: 'celsius',
    ...(key ? { apikey: key } : {}),
  }).toString()
  const data = await cachedForecast(url.toString(), 300, async () => {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
      next: { revalidate: 300 },
    })
    if (!response.ok) throw new Error(`Open-Meteo ${response.status}`)
    const data = (await response.json()) as OpenMeteoResponse
    parseNearTerm(data, Date.now()) // Do not retain malformed or stale responses.
    return data
  })
  return parseNearTerm(data, Date.now())
}
