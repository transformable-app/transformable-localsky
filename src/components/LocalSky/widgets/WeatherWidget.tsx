'use client'

import { useEffect, useState } from 'react'
import { ArrowUpRight, Wind, Droplets, AlertTriangle } from 'lucide-react'
import WeatherIcon from '../WeatherIcon'
import { palette } from '@/lib/localsky/validation'
import {
  forecastDays,
  periodCelsius,
  temperature,
  type WidgetSettings,
  type WidgetWeather,
} from '@/lib/localsky/widget'

export default function WeatherWidget({
  initialData,
  settings,
}: {
  initialData: WidgetWeather
  settings: WidgetSettings
}) {
  const [data, setData] = useState(initialData)
  const [failed, setFailed] = useState(false)
  const [gone, setGone] = useState(false)
  const [failedVideo, setFailedVideo] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.parse(initialData.retrievedAt))
  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let controller: AbortController | undefined
    let failures = 0
    const refresh = async () => {
      if (document.hidden || stopped) return
      controller?.abort()
      controller = new AbortController()
      const requestController = controller
      const timeout = setTimeout(() => requestController.abort(), 20_000)
      try {
        const response = await fetch(
          `/api/localsky/widget-weather?location=${encodeURIComponent(initialData.place.slug)}${settings.layout === 'stream' ? '&layout=stream' : ''}`,
          { credentials: 'omit', signal: controller.signal },
        )
        if (stopped || controller !== requestController) return
        if (response.status === 404) {
          setGone(true)
          return
        }
        if (!response.ok) throw new Error('Weather unavailable')
        const next = (await response.json()) as WidgetWeather
        if (stopped || controller !== requestController) return
        // Retain the last successful sections during a partial upstream outage.
        // Their source timestamps and unavailable flags remain visible.
        setData((previous) => ({
          ...next,
          observation: next.unavailable.includes('Current observations')
            ? previous.observation
            : next.observation,
          hourly: next.unavailable.includes('Hourly forecast') ? previous.hourly : next.hourly,
          daily: next.unavailable.includes('Daily forecast') ? previous.daily : next.daily,
          forecastIssued: next.unavailable.includes('Daily forecast')
            ? previous.forecastIssued
            : next.forecastIssued,
          alerts: next.unavailable.includes('Active alerts') ? previous.alerts : next.alerts,
        }))
        const unavailable = ['Current observations', 'Hourly forecast', 'Daily forecast'].every(
          (section) => next.unavailable.includes(section),
        )
        setFailed(unavailable)
        failures = unavailable ? failures + 1 : 0
      } catch {
        if (stopped || controller !== requestController) return
        setFailed(true)
        failures++
      } finally {
        clearTimeout(timeout)
      }
      if (!stopped) timer = setTimeout(refresh, Math.min(300_000 * 2 ** failures, 1_800_000))
    }
    const visibility = () => {
      clearTimeout(timer)
      if (!document.hidden) void refresh()
    }
    timer = setTimeout(refresh, 300_000)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      stopped = true
      clearTimeout(timer)
      controller?.abort()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [initialData.place.slug, settings.layout])
  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  if (gone)
    return (
      <article className="ls-widget" data-theme={settings.theme}>
        <h1>Location unavailable</h1>
        <p>This location is no longer available publicly.</p>
        <a href="/" target="_blank" rel="noopener noreferrer">
          Visit LocalSky ↗
        </a>
      </article>
    )
  const { place, observation } = data
  const hourly = data.hourly[0]
  const condition = observation?.description || hourly?.shortForecast || 'Conditions unavailable'
  const stale = failed || now - Date.parse(data.retrievedAt) > 900_000
  const observationOld = Boolean(
    observation &&
    (now - Date.parse(observation.timestamp) > 7_200_000 ||
      data.unavailable.includes('Current observations')),
  )
  const currentTemp = observation?.temperature ?? (hourly ? periodCelsius(hourly) : null)
  const days = forecastDays(data.daily, place.timeZone)
  const locationURL = place.slug.startsWith('geonames-')
    ? `/widgets?location=${encodeURIComponent(place.slug)}`
    : `/${place.slug}`
  const time = (value: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: place.timeZone,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(new Date(value))
  const activeAlerts = data.alerts.filter((alert) => Date.parse(alert.expires) > now)
  const wind = observation?.wind
  const sourceTime = observation?.timestamp || data.forecastIssued
  return (
    <article
      className={`ls-widget ls-widget-${settings.layout}`}
      data-theme={settings.theme}
      data-weather={palette(condition)}
      aria-label={`${place.name} weather`}
    >
      <header className="ls-widget-place">
        <h1>
          {place.name}
          <span>{place.state}</span>
        </h1>
        <span className="ls-live-label">
          {!observation
            ? 'Forecast'
            : observationOld || stale
              ? 'Last reported'
              : 'Current weather'}
        </span>
      </header>
      {settings.layout === 'stream' && (
        <section className="ls-stream" aria-label="Local live stream">
          <div className="ls-stream-screen">
            {data.camera && failedVideo !== data.camera.videoID ? (
              <iframe
                key={data.camera.videoID}
                src={`https://www.youtube-nocookie.com/embed/${data.camera.videoID}?autoplay=1&mute=1&playsinline=1&controls=1`}
                title={`${data.camera.name} — ${data.camera.attribution}`}
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                onError={() => setFailedVideo(data.camera?.videoID || null)}
              />
            ) : (
              <p role="status">
                {data.camera
                  ? 'This camera is temporarily unavailable.'
                  : 'No local live stream available.'}
                <span>Weather for this location is shown below.</span>
              </p>
            )}
          </div>
          {data.camera && (
            <div className="ls-stream-caption">
              <strong>{data.camera.name}</strong>
              <a
                href={`https://www.youtube.com/watch?v=${data.camera.videoID}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {data.camera.attribution} <ArrowUpRight size={12} aria-hidden />
              </a>
            </div>
          )}
          <p className="ls-stream-note">Camera video · Weather provided separately by NWS</p>
        </section>
      )}
      <div className="ls-current">
        <div>
          <div className="ls-temperature">
            {temperature(currentTemp, settings.units)}
            <span>{settings.units}</span>
          </div>
          <p className="ls-condition">{condition}</p>
        </div>
        <WeatherIcon condition={condition} isDaytime={hourly?.isDaytime} />
      </div>
      {settings.layout !== 'compact' && (
        <>
          <div className="ls-high-low">
            <span>
              High <b>{temperature(days[0]?.high, settings.units)}</b>
            </span>
            <span>
              Low <b>{temperature(days[0]?.low, settings.units)}</b>
            </span>
          </div>
          <dl className="ls-metrics">
            <div>
              <dt>
                <Wind size={15} aria-hidden /> Wind
              </dt>
              <dd>
                {wind == null
                  ? 'Unavailable'
                  : `${Math.round(settings.wind === 'mph' ? wind / 1.609344 : wind)} ${settings.wind}`}
              </dd>
            </div>
            <div>
              <dt>
                <Droplets size={15} aria-hidden /> Humidity
              </dt>
              <dd>
                {observation?.humidity == null
                  ? 'Unavailable'
                  : `${Math.round(observation.humidity)}%`}
              </dd>
            </div>
          </dl>
        </>
      )}
      {settings.layout === 'forecast' && (
        <div className="ls-forecast">
          <h2>Three-day outlook</h2>
          {days.length ? (
            days.map((day, i) => (
              <div className="ls-forecast-day" key={i}>
                <span>{day.label}</span>
                <WeatherIcon condition={day.condition} isDaytime={day.isDaytime} />
                <span className="ls-day-condition">{day.condition}</span>
                <span>
                  <b>{temperature(day.high, settings.units)}</b> /{' '}
                  {temperature(day.low, settings.units)}
                </span>
              </div>
            ))
          ) : (
            <p>Forecast temporarily unavailable.</p>
          )}
        </div>
      )}
      <div className="ls-widget-status" role="status">
        {activeAlerts.length > 0 ? (
          <a className="ls-alert" href={locationURL} target="_blank" rel="noopener noreferrer">
            <AlertTriangle size={14} aria-hidden /> {activeAlerts.length} active weather{' '}
            {activeAlerts.length === 1 ? 'alert' : 'alerts'} <ArrowUpRight size={13} aria-hidden />
          </a>
        ) : (
          <span>
            {data.unavailable.includes('Active alerts') || stale
              ? 'Alert status unavailable'
              : 'No active weather alerts'}
          </span>
        )}
        {(stale || observationOld) && (
          <span>
            Older data · {failed ? 'refresh unavailable; retrying' : 'check the latest forecast'}
          </span>
        )}
        {data.unavailable.some((value) => value !== 'Active alerts') && (
          <span>Some weather data is unavailable.</span>
        )}
      </div>
      <footer className="ls-widget-footer">
        <div>
          <a href={locationURL} target="_blank" rel="noopener noreferrer">
            LocalSky <ArrowUpRight size={12} aria-hidden />
          </a>
          <a href="https://www.weather.gov/" target="_blank" rel="noopener noreferrer">
            Weather: NWS
          </a>
        </div>
        <small>
          {sourceTime
            ? `${observation ? 'Observed' : 'Forecast issued'} ${time(sourceTime)}`
            : 'Observation unavailable'}
        </small>
      </footer>
    </article>
  )
}
