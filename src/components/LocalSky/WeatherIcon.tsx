import { Cloud, CloudMoon, CloudRain, CloudSun, Moon, Snowflake, Sun } from 'lucide-react'
import { palette } from '@/lib/localsky/validation'

export default function WeatherIcon({
  condition,
  isDaytime = true,
}: {
  condition: string
  isDaytime?: boolean
}) {
  const p = palette(condition)
  const Icon =
    p === 'rain' || p === 'storm'
      ? CloudRain
      : p === 'sunny'
        ? isDaytime
          ? Sun
          : Moon
        : p === 'partly-sunny'
          ? isDaytime
            ? CloudSun
            : CloudMoon
          : p === 'snow'
            ? Snowflake
            : Cloud
  return <Icon aria-hidden className="weather-icon" />
}
