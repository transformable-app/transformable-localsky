'use client'

import { useEffect, useRef, useState } from 'react'
import type * as Leaflet from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { IEM_WMS, NOAA_RADAR, type RadarTimeline } from '@/lib/localsky/radar'

export default function RadarMap({
  slug,
  latitude,
  longitude,
  name,
  timeZone,
}: {
  slug: string
  latitude: number
  longitude: number
  name: string
  timeZone: string
}) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<Leaflet.Map | null>(null)
  const leaflet = useRef<typeof Leaflet | null>(null)
  const [active, setActive] = useState(false)
  const [ready, setReady] = useState(false)
  const [timeline, setTimeline] = useState<RadarTimeline | null>(null)
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [fallback, setFallback] = useState(false)
  const [revision, setRevision] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [clock, setClock] = useState(Date.now())

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setActive(true)
      },
      { rootMargin: '200px' },
    )
    if (container.current) observer.observe(container.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!active || !container.current) return
    let cancelled = false
    let instance: Leaflet.Map | undefined
    let resize: ResizeObserver | undefined
    import('leaflet')
      .then((L) => {
        if (cancelled || !container.current) return
        leaflet.current = L
        instance = L.map(container.current, {
          scrollWheelZoom: false,
          minZoom: 4,
          maxZoom: 11,
        }).setView([latitude, longitude], 7)
        map.current = instance
        L.tileLayer(
          process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
          {
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 19,
          },
        ).addTo(instance)
        const label = document.createElement('span')
        label.textContent = name
        L.circleMarker([latitude, longitude], {
          radius: 6,
          color: '#152c39',
          fillColor: '#fff',
          fillOpacity: 1,
          weight: 2,
        })
          .addTo(instance)
          .bindTooltip(label)
        instance.on('moveend', () => setRevision((value) => value + 1))
        resize = new ResizeObserver(() => instance?.invalidateSize())
        resize.observe(container.current)
        setReady(true)
      })
      .catch(() => setError('The radar map could not load.'))
    return () => {
      cancelled = true
      resize?.disconnect()
      instance?.remove()
      map.current = null
    }
  }, [active, latitude, longitude, name])
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    setError('')
    setPlaying(false)
    setLoaded(false)
    setTimeline(null)
    fetch(
      `/api/localsky/radar?location=${encodeURIComponent(slug)}${fallback ? '&source=iem' : ''}`,
      { signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error('Radar is temporarily unavailable for this place.')
        return (await response.json()) as RadarTimeline
      })
      .then((data) => {
        setTimeline(data)
        setFrame(data.frames.length - 1)
      })
      .catch((reason) => {
        if (reason.name !== 'AbortError') setError(reason.message)
      })
    return () => controller.abort()
  }, [active, slug, fallback, refresh])
  useEffect(() => {
    if (!active) return
    const interval = window.setInterval(() => {
      setClock(Date.now())
      if (document.visibilityState === 'visible') {
        setFallback(false)
        setRefresh((value) => value + 1)
      }
    }, 5 * 60000)
    return () => clearInterval(interval)
  }, [active])
  useEffect(() => {
    const L = leaflet.current,
      instance = map.current
    const timestamp = timeline?.frames[frame]
    if (!ready || !instance || !L || !timeline || !timestamp) return
    setLoaded(false)
    const bounds = instance.getBounds()
    const sw = L.CRS.EPSG3857.project(bounds.getSouthWest()),
      ne = L.CRS.EPSG3857.project(bounds.getNorthEast())
    const size = instance.getSize()
    const params = new URLSearchParams(
      timeline.source === 'noaa'
        ? {
            bbox: `${sw.x},${sw.y},${ne.x},${ne.y}`,
            bboxSR: '3857',
            imageSR: '3857',
            size: `${Math.round(size.x)},${Math.round(size.y)}`,
            format: 'png32',
            transparent: 'true',
            f: 'image',
            time: String(timestamp),
          }
        : {
            SERVICE: 'WMS',
            VERSION: '1.1.1',
            REQUEST: 'GetMap',
            LAYERS: 'nexrad-n0q-wmst',
            STYLES: '',
            SRS: 'EPSG:3857',
            BBOX: `${sw.x},${sw.y},${ne.x},${ne.y}`,
            WIDTH: String(Math.round(size.x)),
            HEIGHT: String(Math.round(size.y)),
            FORMAT: 'image/png',
            TRANSPARENT: 'TRUE',
            TIME: new Date(timestamp).toISOString(),
          },
    )
    const overlay = L.imageOverlay(
      `${timeline.source === 'noaa' ? `${NOAA_RADAR}/exportImage` : IEM_WMS}?${params}`,
      bounds,
      { opacity: 0.7, interactive: false },
    ).addTo(instance)
    const failed = () => {
      setPlaying(false)
      if (timeline.source === 'noaa') setFallback(true)
      else setError('Radar imagery is temporarily unavailable.')
    }
    const timeout = window.setTimeout(failed, 15000)
    overlay.on('load', () => {
      clearTimeout(timeout)
      setLoaded(true)
    })
    overlay.on('error', failed)
    return () => {
      clearTimeout(timeout)
      overlay.off()
      overlay.remove()
    }
  }, [ready, timeline, frame, revision])
  useEffect(() => {
    if (!playing || !loaded || !timeline) return
    const timeout = window.setTimeout(() => {
      if (document.visibilityState !== 'visible') setPlaying(false)
      else setFrame((value) => (value + 1) % timeline.frames.length)
    }, 900)
    return () => clearTimeout(timeout)
  }, [playing, loaded, timeline, frame])
  const timestamp = timeline?.frames[frame]
  const time = (value: number) =>
    new Date(value).toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
  const stale = timeline && clock - timeline.frames.at(-1)! > 20 * 60000
  return (
    <section className="card radar-card" aria-labelledby="radar-title">
      <div className="card-header radar-heading">
        <h3 className="card-title" id="radar-title">
          Radar near {name}
        </h3>
        <span className="small muted">Recent observations</span>
      </div>
      <div className="card-content">
        <div
          className="radar-map"
          ref={container}
          role="region"
          aria-label={`Interactive radar map near ${name}`}
        />
        <div className="radar-controls">
          <button
            className="button"
            disabled={!timeline || !!error || !!stale}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <input
            aria-label="Radar observation time"
            type="range"
            min="0"
            max={Math.max(0, (timeline?.frames.length || 1) - 1)}
            value={frame}
            disabled={!timeline || !!error}
            onChange={(event) => {
              setPlaying(false)
              setFrame(Number(event.target.value))
            }}
          />
          <button
            className="button"
            disabled={!ready}
            onClick={() => map.current?.setView([latitude, longitude], 7)}
          >
            Recenter
          </button>
        </div>
        <p className="small" role="status">
          {error ||
            (stale ? 'Radar data is delayed. ' : '') +
              (timestamp
                ? `Observed ${time(timestamp)}${loaded ? '' : ' · Loading image…'}`
                : 'Loading radar…')}
        </p>
        {error && (
          <button
            className="button"
            onClick={() => {
              setFallback(false)
              setRefresh((value) => value + 1)
            }}
          >
            Retry radar
          </button>
        )}
        <p className="small muted">
          {timeline ? `${time(timeline.frames[0])}–${time(timeline.frames.at(-1)!)} · ` : ''}Local
          time. Areas with no echoes may also have limited radar coverage.
        </p>
        <details className="radar-legend">
          <summary>Radar reflectivity legend (dBZ)</summary>
          {timeline?.source === 'iem' ? (
            <img
              loading="lazy"
              src="https://mesonet.agron.iastate.edu/docs/nexrad_mosaic/n0q_ramp.png"
              alt="Iowa Mesonet base reflectivity color scale in dBZ"
            />
          ) : (
            <img
              loading="lazy"
              src="https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?service=WMS&request=GetLegendGraphic&format=image/png&layer=conus_bref_qcd"
              alt="NOAA base reflectivity color scale in dBZ"
            />
          )}
          <p className="small muted">
            Higher values indicate stronger radar echoes; colors do not directly identify rain or
            snow.
          </p>
        </details>
        <p className="small muted">
          Radar:{' '}
          <a
            href={
              timeline?.source === 'iem'
                ? 'https://mesonet.agron.iastate.edu/'
                : 'https://radar.weather.gov/'
            }
            target="_blank"
            rel="noreferrer"
          >
            {timeline?.source === 'iem'
              ? 'Iowa Environmental Mesonet · NOAA/NWS data (backup)'
              : 'NOAA / National Weather Service'}
          </a>
          . {fallback && !timeline ? 'Mesonet backup is available for the contiguous US only.' : ''}
        </p>
      </div>
    </section>
  )
}
