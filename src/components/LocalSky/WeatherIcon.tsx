import { Cloud, CloudRain, Snowflake, Sun } from 'lucide-react'
import { palette } from '@/lib/localsky/validation'

export default function WeatherIcon({ condition }: { condition: string }) {
  const p = palette(condition)
  const Icon =
    p === 'rain' || p === 'storm'
      ? CloudRain
      : p === 'sunny'
        ? Sun
        : p === 'snow'
          ? Snowflake
          : Cloud
  return <Icon aria-hidden className="weather-icon" />
}
