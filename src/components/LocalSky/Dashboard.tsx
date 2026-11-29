'use client'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import {
  Cloud,
  MapPin,
  Wind,
  Droplets,
  Eye,
  Gauge,
  Camera,
  Star,
  ArrowUpRight,
  Maximize,
  Minimize,
  Pause,
  Play,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  SlidersHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  User,
} from 'lucide-react'
import type {
  Location as Place,
  Camera as Feed,
  Preference as Preferences,
  LocalskySetting,
  AlertSubscription,
} from '@/payload-types'
import type { Weather, Period } from '@/lib/localsky/weather'
import { distanceMiles, palette, youtubeID } from '@/lib/localsky/validation'
import LocationSuggestions from './LocationSuggestions'
import NearTermOutlook from './NearTermOutlook'
import RadarMap from './RadarMap'
import Atmosphere from './Atmosphere'
import WeatherIcon from './WeatherIcon'
import SiteInfoModals from './SiteInfoModals'
import LocalSkyBrand from './LocalSkyBrand'
import { cloudWind } from '@/lib/localsky/wind'
import { solarLighting } from '@/lib/localsky/solar'
import AccountDrawer, { type AccountTab } from './AccountDrawer'
import { Button } from '@/components/ui/button'

type Props = {
  places: Place[]
  cameras: Feed[]
  settings: LocalskySetting
  initialSlug?: string
  preferences?: Preferences | null
  initialAccount?: AccountTab
  subscription?: AlertSubscription | null
  signedIn: boolean
}
const relationID = (value: string | { id: string } | null | undefined) =>
  typeof value === 'string' ? value : value?.id
function shuffle<T>(items: T[]): T[] {
  return items
    .map((item) => ({ item, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .map((v) => v.item)
}
export default function Dashboard({
  places,
  cameras,
  settings,
  initialSlug,
  preferences,
  signedIn,
  initialAccount,
  subscription,
}: Props) {
  const [accountTab, setAccountTab] = useState<AccountTab | null>(initialAccount || null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const shellRef = useRef<HTMLDivElement>(null)
  const fullscreenButtonRef = useRef<HTMLButtonElement>(null)
  const displaySettingsRef = useRef<HTMLDivElement>(null)
  const [displaySettingsOpen, setDisplaySettingsOpen] = useState(false)
  const exitFullscreenButtonRef = useRef<HTMLButtonElement>(null)
  const nativeFullscreen = useRef(false)
  const [presenting, setPresenting] = useState(false)
  const [presentationControlsVisible, setPresentationControlsVisible] = useState(true)
  const presentationControlsRef = useRef<HTMLElement>(null)
  const [rotationSlugs, setRotationSlugs] = useState<string[]>([])
  const [rotating, setRotating] = useState(true)
  const [rotationSeconds, setRotationSeconds] = useState(30)
  useEffect(() => {
    if (!displaySettingsOpen) return
    const dismissOutside = (event: PointerEvent) => {
      if (!displaySettingsRef.current?.contains(event.target as Node)) setDisplaySettingsOpen(false)
    }
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDisplaySettingsOpen(false)
        fullscreenButtonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [displaySettingsOpen])
  function closeAccount() {
    setAccountTab(null)
    const url = new URL(window.location.href)
    url.searchParams.delete('account')
    url.searchParams.delete('token')
    window.history.replaceState(null, '', url)
  }
  const [selected, setSelected] = useState(initialSlug || '')
  const [pool, setPool] = useState(
    places
      .filter((p) => p.fallbackEligible)
      .slice(0, 8)
      .map((p) => p.id),
  )
  const [favorites, setFavorites] = useState<string[]>(
    preferences?.places?.map((p) => relationID(p.location)!).filter(Boolean) || [],
  )
  useEffect(() => {
    if (!signedIn) return
    setFavorites(preferences?.places?.map((p) => relationID(p.location)!).filter(Boolean) || [])
    setUnit(preferences?.temperatureUnit || 'F')
    setMotion(preferences?.motion ?? true)
  }, [preferences, signedIn])
  const [query, setQuery] = useState('')
  const [nearby, setNearby] = useState<{ id: string; distance: number }[] | null>(null)
  const [discovery, setDiscovery] = useState('Explore published US places or find a nearby view.')
  const [view, setView] = useState<'explore' | 'saved' | 'nearby'>(
    preferences?.places?.length ? 'saved' : 'explore',
  )
  const [unit, setUnit] = useState(preferences?.temperatureUnit || 'F')
  const [motion, setMotion] = useState(preferences?.motion ?? true)
  const [weather, setWeather] = useState<Weather | null>(null)
  const [locationWeather, setLocationWeather] = useState<Record<string, Weather>>({})
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState('')
  const hadBrowserSelection = useRef(false)
  const place =
    places.find((p) => p.slug === selected) || places.find((p) => p.id === pool[0]) || places[0]
  const [solarNow, setSolarNow] = useState<Date | null>(null)
  useEffect(() => {
    const update = () => setSolarNow(new Date())
    update()
    const timer = window.setInterval(update, 60000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  const lighting = place && solarNow ? solarLighting(place.coordinates, solarNow) : null
  const savedPlace = preferences?.places?.find((p) => relationID(p.location) === place?.id)
  const customVideoID = youtubeID(savedPlace?.customVideoID)
  const personalFeed: Feed | undefined =
    customVideoID && place
      ? {
          id: `personal-${place.id}`,
          name: 'Your video',
          location: place.id,
          videoID: customVideoID,
          attribution: 'Personal selection · shared approval is separate',
          sourceURL: `https://www.youtube.com/watch?v=${customVideoID}`,
          availability: 'unknown',
          createdAt: '',
          updatedAt: '',
        }
      : undefined
  const feeds = [
    ...(personalFeed ? [personalFeed] : []),
    ...cameras.filter((c) => relationID(c.location) === place?.id),
  ]
  const preferred = savedPlace?.camera
  const [chosenFeed, setChosenFeed] = useState('')
  const feed =
    feeds.find((f) => f.id === chosenFeed) ||
    personalFeed ||
    feeds.find((f) => f.id === relationID(preferred)) ||
    feeds.find((f) => !['ended', 'unavailable', 'offline'].includes(f.availability || 'unknown')) ||
    feeds[0]
  const [playerFailed, setPlayerFailed] = useState(false)
  const condition = weather?.observation?.description || weather?.hourly[0]?.shortForecast || ''
  const theme = preferences?.appearance === 'neutral' ? 'neutral' : palette(condition)
  const temp = (c: number | null | undefined) =>
    c == null ? '—' : `${Math.round(unit === 'C' ? c : (c * 9) / 5 + 32)}°`
  const forecastTemp = (p: Period) =>
    temp(p.temperatureUnit === 'C' ? p.temperature : ((p.temperature - 32) * 5) / 9)
  const time = (value?: string | null) =>
    value && place
      ? new Date(value).toLocaleString('en-US', {
          timeZone: place.timeZone,
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })
      : 'Unavailable'

  useEffect(() => {
    try {
      hadBrowserSelection.current = Boolean(localStorage.getItem('localsky-last'))
      const stored = JSON.parse(sessionStorage.getItem('localsky-pool') || 'null') as
        string[] | null
      const next =
        stored?.filter((id) => places.some((p) => p.id === id)) ||
        shuffle(places.filter((p) => p.fallbackEligible))
          .slice(0, settings.discoveryLimit || 8)
          .map((p) => p.id)
      setPool(next)
      sessionStorage.setItem('localsky-pool', JSON.stringify(next))
      const local = JSON.parse(localStorage.getItem('localsky-favorites') || '[]') as string[]
      if (!signedIn)
        setFavorites(local.filter((id) => places.some((p) => p.id === id)).slice(0, 20))
      const slug =
        initialSlug ||
        places.find((p) => p.id === relationID(preferences?.defaultLocation))?.slug ||
        localStorage.getItem('localsky-last') ||
        places.find((p) => p.id === next[0])?.slug
      if (slug) setSelected(slug)
    } catch {
      /* Browser storage is optional. */
    }
    if (navigator.permissions)
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((p) => {
          if (p.state === 'granted') locate(false)
        })
        .catch(() => {})
    // Initialize once; subsequent selection is driven by the UI.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!place) return
    const controller = new AbortController()
    const slug = place.slug
    let inFlight = false
    const load = () => {
      if (inFlight || controller.signal.aborted) return
      inFlight = true
      setLoading(true)
      fetch(`/api/localsky/weather?location=${encodeURIComponent(slug)}`, {
        signal: controller.signal,
        cache: 'no-store',
      })
        .then((r) => {
          if (!r.ok) throw new Error('Weather unavailable')
          return r.json() as Promise<Weather>
        })
        .then((next) => {
          if (controller.signal.aborted) return
          setWeather(next)
          setLocationWeather((previous) => ({ ...previous, [slug]: next }))
        })
        .catch((e) => {
          if (e.name !== 'AbortError')
            setStatus('Weather is temporarily unavailable. Try refreshing later.')
        })
        .finally(() => {
          inFlight = false
          if (!controller.signal.aborted) setLoading(false)
        })
    }
    setWeather(null)
    setPlayerFailed(false)
    setChosenFeed('')
    load()
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') load()
    }
    const interval = window.setInterval(refreshWhenVisible, 60000)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    try {
      localStorage.setItem('localsky-last', slug)
    } catch {}
    return () => {
      controller.abort()
      clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [place?.slug])
  useEffect(() => {
    setPlayerFailed(false)
  }, [feed?.id])
  const listed = useMemo(() => {
    if (query.trim())
      return places
        .filter((p) => `${p.name} ${p.state}`.toLowerCase().includes(query.trim().toLowerCase()))
        .slice(0, 30)
    const ids =
      view === 'saved' ? favorites : view === 'nearby' ? nearby?.map((p) => p.id) || [] : pool
    return ids.map((id) => places.find((p) => p.id === id)).filter((p): p is Place => Boolean(p))
  }, [query, places, view, favorites, nearby, pool])
  useEffect(() => {
    const controller = new AbortController()
    const pending = new Set<string>()
    const load = () => {
      for (const location of listed) {
        if (location.slug === place?.slug || pending.has(location.slug)) continue
        pending.add(location.slug)
        fetch(`/api/localsky/weather?location=${encodeURIComponent(location.slug)}`, {
          signal: controller.signal,
          cache: 'no-store',
        })
          .then((response) => {
            if (!response.ok) throw new Error('Weather unavailable')
            return response.json() as Promise<Weather>
          })
          .then((next) => {
            if (!controller.signal.aborted)
              setLocationWeather((previous) => ({ ...previous, [location.slug]: next }))
          })
          .catch(() => {
            // A failed sidebar request must not interrupt the selected location.
          })
          .finally(() => pending.delete(location.slug))
      }
    }
    load()
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') load()
    }
    const interval = window.setInterval(refreshWhenVisible, 60000)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      controller.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [listed, place?.slug])
  function choose(p: Place) {
    setSelected(p.slug)
    history.replaceState(null, '', `/${p.slug}`)
  }
  function stepLocation(direction: number) {
    const index = rotationSlugs.indexOf(place?.slug || '')
    const slug = rotationSlugs[(index + direction + rotationSlugs.length) % rotationSlugs.length]
    const next = places.find((p) => p.slug === slug)
    if (next) choose(next)
  }
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.isComposing ||
        accountTab ||
        displaySettingsOpen ||
        !['ArrowLeft', 'ArrowRight'].includes(event.key)
      )
        return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest(
            'input, textarea, select, [contenteditable], [role="slider"], [role="tablist"], [role="combobox"], video, audio',
          ))
      )
        return
      const slugs = presenting ? rotationSlugs : listed.map((location) => location.slug)
      if (slugs.length < 2) return
      const index = slugs.indexOf(place?.slug || '')
      const direction = event.key === 'ArrowRight' ? 1 : -1
      const nextIndex = index < 0 ? (direction === 1 ? 0 : slugs.length - 1) : index + direction
      const slug = slugs[(nextIndex + slugs.length) % slugs.length]
      event.preventDefault()
      setSelected(slug)
      history.replaceState(null, '', `/${slug}`)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [accountTab, displaySettingsOpen, listed, place?.slug, presenting, rotationSlugs])
  async function startPresentation() {
    if (!place) return
    setDisplaySettingsOpen(false)
    const queue = listed.length ? listed : places
    setRotationSlugs([...new Set([place.slug, ...queue.map((p) => p.slug)])])
    setRotating(true)
    setPresenting(true)
    try {
      if (shellRef.current?.requestFullscreen) {
        await shellRef.current.requestFullscreen()
        nativeFullscreen.current = true
      }
    } catch {
      // The viewport mode also works when browser fullscreen is denied.
    }
  }
  function stopPresentation() {
    setPresenting(false)
    if (document.fullscreenElement === shellRef.current) {
      void document
        .exitFullscreen()
        .catch(() => {})
        .finally(() => {
          fullscreenButtonRef.current?.focus()
        })
    }
    nativeFullscreen.current = false
  }
  useEffect(() => {
    if (!presenting) return
    exitFullscreenButtonRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onFullscreenChange = () => {
      if (nativeFullscreen.current && !document.fullscreenElement) stopPresentation()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') stopPresentation()
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('keydown', onKeyDown)
      fullscreenButtonRef.current?.focus()
    }
  }, [presenting])
  useEffect(() => {
    if (!presenting) return
    let timer: number
    let usingKeyboard = false
    const showControls = () => {
      setPresentationControlsVisible(true)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (usingKeyboard && presentationControlsRef.current?.contains(document.activeElement))
          return
        setPresentationControlsVisible(false)
      }, 3000)
    }
    const onPointerActivity = () => {
      usingKeyboard = false
      showControls()
    }
    const onKeyboardActivity = () => {
      usingKeyboard = true
      showControls()
    }
    showControls()
    document.addEventListener('pointermove', onPointerActivity)
    document.addEventListener('pointerdown', onPointerActivity)
    document.addEventListener('keydown', onKeyboardActivity)
    document.addEventListener('focusin', onKeyboardActivity)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('pointermove', onPointerActivity)
      document.removeEventListener('pointerdown', onPointerActivity)
      document.removeEventListener('keydown', onKeyboardActivity)
      document.removeEventListener('focusin', onKeyboardActivity)
    }
  }, [presenting])
  useEffect(() => {
    if (!presenting || !rotating || rotationSlugs.length < 2) return
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      const index = rotationSlugs.indexOf(place?.slug || '')
      const slug = rotationSlugs[(index + 1) % rotationSlugs.length]
      setSelected(slug)
      history.replaceState(null, '', `/${slug}`)
    }, rotationSeconds * 1000)
    return () => window.clearInterval(timer)
  }, [presenting, rotating, rotationSlugs, rotationSeconds, place?.slug])
  function locate(switchView = true) {
    if (!navigator.geolocation) {
      setDiscovery('Location is unsupported. Search for a city and state.')
      return
    }
    setDiscovery('Finding nearby published places…')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = [position.coords.longitude, position.coords.latitude]
        const sorted = places
          .map((p) => ({ id: p.id, distance: distanceMiles(point, p.coordinates) }))
          .sort((a, b) => a.distance - b.distance)
        const radius =
          sorted.filter((p) => p.distance <= (settings.nearbyRadiusMiles || 75)).length >= 3
            ? settings.nearbyRadiusMiles || 75
            : settings.expandedRadiusMiles || 150
        const found = sorted
          .filter((p) => p.distance <= radius)
          .slice(0, settings.discoveryLimit || 8)
        setNearby(found)
        if (found.length) {
          const useNearbyDefault =
            !initialSlug && !preferences?.places?.length && !hadBrowserSelection.current
          if (switchView || useNearbyDefault) {
            setView('nearby')
            const first = places.find((p) => p.id === found[0].id)
            if (first) choose(first)
          }
          setDiscovery('')
        } else
          setDiscovery('No published places nearby. Explore US places or search by city and state.')
      },
      (error) => {
        setDiscovery(
          error.code === 1
            ? 'Location permission was denied. Search by city and state.'
            : 'Could not find your location. Search by city and state.',
        )
      },
      { timeout: 10000, maximumAge: 300000 },
    )
  }
  async function saveFavorite() {
    if (!place) return
    const next = favorites.includes(place.id)
      ? favorites.filter((id) => id !== place.id)
      : [...favorites, place.id].slice(0, 20)
    if (signedIn) {
      const response = await fetch('/api/localsky/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          places: next.map((id) => ({
            location: id,
            customVideoID:
              preferences?.places?.find((p) => relationID(p.location) === id)?.customVideoID ||
              null,
            camera:
              relationID(preferences?.places?.find((p) => relationID(p.location) === id)?.camera) ||
              null,
          })),
          defaultLocation: next.includes(relationID(preferences?.defaultLocation) || '')
            ? relationID(preferences?.defaultLocation)
            : next[0],
          temperatureUnit: unit,
          windUnit: preferences?.windUnit || 'mph',
          appearance: preferences?.appearance || 'weather',
          motion,
        }),
      })
      if (!response.ok) {
        setStatus('Could not save this place. Sign in again and retry.')
        return
      }
    } else {
      try {
        localStorage.setItem('localsky-favorites', JSON.stringify(next))
      } catch {}
    }
    setFavorites(next)
    setStatus(next.includes(place.id) ? 'Place saved.' : 'Place removed.')
  }
  function explore() {
    const next = shuffle(places.filter((p) => p.fallbackEligible))
      .slice(0, settings.discoveryLimit || 8)
      .map((p) => p.id)
    setPool(next)
    setView('explore')
    setQuery('')
    try {
      sessionStorage.setItem('localsky-pool', JSON.stringify(next))
    } catch {}
  }
  const days: { date: string; periods: Period[] }[] = []
  for (const period of weather?.daily || []) {
    const date = new Date(period.startTime).toLocaleDateString('en-CA', {
      timeZone: place?.timeZone || 'UTC',
    })
    const existing = days.find((d) => d.date === date)
    if (existing) existing.periods.push(period)
    else days.push({ date, periods: [period] })
  }
  const observation = weather?.observation
  return (
    <>
      <a className="skip" href="#main-content">
        Skip to weather
      </a>
      <div
        ref={shellRef}
        className={`shell${presenting ? ' shell-presenting' : ''}${sidebarCollapsed ? ' shell-sidebar-collapsed' : ''}`}
        data-weather={theme}
        data-solar={lighting?.phase}
        style={
          lighting
            ? ({
                '--daylight': lighting.daylight,
                '--twilight': lighting.twilight,
              } as CSSProperties)
            : undefined
        }
      >
        <Atmosphere
          enabled={motion}
          condition={theme}
          lighting={lighting}
          wind={cloudWind(weather)}
        />
        <aside className="sidebar">
          <div className="sidebar-header">
            <Link className="brand" href="/" hidden={sidebarCollapsed}>
              <LocalSkyBrand name={settings.brandName || 'LocalSky'} />
            </Link>
            <button
              type="button"
              className="button button-ghost sidebar-toggle"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!sidebarCollapsed}
              aria-controls="sidebar-content"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
          </div>
          <div id="sidebar-content" hidden={sidebarCollapsed}>
            {settings.tagline &&
              !/\bwindow\s+to\s+(?:the\s+)?outside\b/i.test(settings.tagline) && (
                <p className="sidebar-note">{settings.tagline}</p>
              )}
            <label className="sr-only" htmlFor="place-search">
              Search city, state, or ZIP code
            </label>
            <input
              id="place-search"
              className="search"
              placeholder="Search city, state, or ZIP code"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={100}
            />
            <LocationSuggestions query={query} />
            <nav className="discovery-tabs" aria-label="Place lists">
              {(['saved', 'nearby', 'explore'] as const).map((v) => (
                <button
                  key={v}
                  aria-pressed={view === v}
                  onClick={() => {
                    setView(v)
                    setQuery('')
                    if (v === 'nearby' && !nearby) locate()
                  }}
                >
                  {v === 'explore' ? 'Explore US' : v === 'saved' ? 'Saved' : 'Nearby'}
                </button>
              ))}
            </nav>
            <div className="location-list">
              {listed.map((p) => {
                const summary = locationWeather[p.slug]
                const forecast = summary?.hourly[0]
                const description = summary?.observation?.description || forecast?.shortForecast
                const temperature = summary?.observation?.temperature
                return (
                  <button
                    className="location"
                    key={p.id}
                    aria-pressed={p.id === place?.id}
                    onClick={() => choose(p)}
                  >
                    <span className="location-name">{p.name}</span>
                    <div className="location-detail">
                      <span>{p.state}</span>
                      <span
                        className="location-weather"
                        title={description || 'Weather unavailable'}
                      >
                        {description && (
                          <WeatherIcon
                            condition={description}
                            isDaytime={
                              solarNow
                                ? solarLighting(p.coordinates, solarNow).isDaytime
                                : forecast?.isDaytime
                            }
                          />
                        )}
                        <span className="sr-only">
                          {description ? `${description}, ` : 'Temperature '}
                        </span>
                        {temperature != null
                          ? temp(temperature)
                          : forecast
                            ? forecastTemp(forecast)
                            : '—'}
                      </span>
                    </div>
                    {view === 'nearby' && !query && (
                      <small>
                        {Math.round(nearby?.find((n) => n.id === p.id)?.distance || 0)} miles away
                      </small>
                    )}
                  </button>
                )
              })}
              {!listed.length && (
                <p className="muted">
                  {query
                    ? 'No saved or public places match. Choose a US suggestion above.'
                    : 'No places in this list yet.'}
                </p>
              )}
            </div>
            <p className="location-shortcuts small muted">← / → to switch locations</p>
            <div className="sidebar-actions">
              <button className="button" onClick={() => setAccountTab('add-location')}>
                <MapPin size={14} /> Add a US location
              </button>
              <button className="button" onClick={() => locate()}>
                <MapPin size={14} />
                Use my location
              </button>
              <button className="button button-ghost" onClick={explore}>
                Explore other cities
              </button>
            </div>
            {discovery && (
              <p className="sidebar-note" role="status">
                {discovery}
              </p>
            )}
            <div className="sidebar-bottom">
              {settings.widgetsEnabled === true && <Link href="/widgets">Weather widgets</Link>}
              <SiteInfoModals
                about={settings.about}
                privacy={settings.privacy}
                terms={settings.terms}
              />
            </div>
          </div>
        </aside>
        <main id="main-content">
          <header className="topbar">
            {settings.widgetsEnabled === true && (
              <Link className="button weather-widget-link" href="/widgets">
                Free widget for my site <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            )}
            {place && place.status !== 'published' && (
              <span className="eyebrow">Your place · public approval pending</span>
            )}
            <div className="top-actions">
              <div className="display-settings" ref={displaySettingsRef}>
                <button
                  ref={fullscreenButtonRef}
                  className="button"
                  aria-expanded={displaySettingsOpen}
                  aria-controls="display-settings-panel"
                  onClick={() => setDisplaySettingsOpen(!displaySettingsOpen)}
                >
                  <SlidersHorizontal size={14} /> Display settings <ChevronDown size={14} />
                </button>
                <div
                  id="display-settings-panel"
                  className="display-settings-panel"
                  hidden={!displaySettingsOpen}
                >
                  <button
                    className="button button-ghost"
                    disabled={!place}
                    onClick={startPresentation}
                    title="Cycle through the current location list"
                  >
                    <Maximize size={14} /> Full screen
                  </button>
                  <button
                    className="button button-ghost"
                    aria-pressed={motion}
                    onClick={() => setMotion(!motion)}
                  >
                    Motion <span>{motion ? 'on' : 'off'}</span>
                  </button>
                  <button
                    className="button button-ghost"
                    onClick={() => setUnit(unit === 'F' ? 'C' : 'F')}
                    aria-label="Change temperature unit"
                  >
                    Temperature <span>°{unit}</span>
                  </button>
                </div>
              </div>
              <button
                className="button"
                onClick={() => setAccountTab(signedIn ? 'account' : 'login')}
              >
                <User size={14} aria-hidden="true" />
                {signedIn ? 'My account' : 'Sign in'}
              </button>
            </div>
          </header>
          {presenting && (
            <nav
              ref={presentationControlsRef}
              className="presentation-controls"
              data-visible={presentationControlsVisible}
              aria-label="Full-screen location rotation"
            >
              <div className="presentation-controls-inner">
                <div className="presentation-controls-items">
                  <span className="presentation-position">
                    {rotationSlugs.indexOf(place?.slug || '') + 1} / {rotationSlugs.length}{' '}
                    locations
                  </span>
                  <button
                    className="button"
                    disabled={rotationSlugs.length < 2}
                    onClick={() => stepLocation(-1)}
                    aria-label="Previous location"
                    aria-keyshortcuts="ArrowLeft"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    className="button"
                    disabled={rotationSlugs.length < 2}
                    onClick={() => setRotating(!rotating)}
                    aria-label={rotating ? 'Pause rotation' : 'Resume rotation'}
                  >
                    {rotating ? <Pause size={16} /> : <Play size={16} />}
                    {rotating ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    className="button"
                    disabled={rotationSlugs.length < 2}
                    onClick={() => stepLocation(1)}
                    aria-label="Next location"
                    aria-keyshortcuts="ArrowRight"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <label className="presentation-interval">
                    Rotate every
                    <select
                      value={rotationSeconds}
                      onChange={(event) => setRotationSeconds(Number(event.target.value))}
                    >
                      <option value={15}>15 seconds</option>
                      <option value={30}>30 seconds</option>
                      <option value={60}>1 minute</option>
                      <option value={120}>2 minutes</option>
                    </select>
                  </label>
                  <button
                    ref={exitFullscreenButtonRef}
                    className="button"
                    onClick={stopPresentation}
                  >
                    <Minimize size={14} /> Exit full screen
                  </button>
                </div>
              </div>
            </nav>
          )}
          {!place ? (
            <section className="cinema empty-state">
              <Camera size={40} />
              <h1>Your window starts here.</h1>
              <p>
                No locations have been published yet. An administrator can add starter US places
                from the dashboard, then review and approve cameras.
              </p>
              <Link className="button" href="/admin">
                Open administration
              </Link>
            </section>
          ) : (
            <>
              <section className="cinema" aria-label="Local camera and current weather">
                <div className="cinema-bar">
                  <span className="cinema-label">LocalSky</span>
                  <button
                    className="button button-ghost"
                    onClick={saveFavorite}
                    aria-pressed={favorites.includes(place.id)}
                  >
                    <Star size={14} fill={favorites.includes(place.id) ? 'currentColor' : 'none'} />
                    {favorites.includes(place.id) ? 'Saved place' : 'Save place'}
                  </button>
                </div>
                <div className="camera-layout">
                  <div className="camera-weather">
                    <div>
                      <span className="eyebrow">{place.state}</span>
                      <h1>{place.name}</h1>
                      <p className="hero-sub">
                        {place.region} · {place.timeZone.replaceAll('_', ' ')}
                      </p>
                    </div>
                    <div>
                      <div className="hero-temp">{temp(observation?.temperature)}</div>
                      <div className="hero-description">
                        {loading && !weather
                          ? 'Finding current conditions…'
                          : observation?.description || 'Current conditions unavailable'}
                      </div>
                      <p className="hero-sub">
                        {observation
                          ? `Observed ${time(observation.timestamp)}`
                          : 'No recent observation available.'}
                      </p>
                      <span className="camera-badge">NWS · SEPARATE WEATHER SOURCE</span>
                    </div>
                  </div>
                  <div className="camera-feed">
                    <div className="camera-screen">
                      {feed &&
                      !['ended', 'offline', 'unavailable'].includes(feed.availability || '') &&
                      !playerFailed ? (
                        <iframe
                          key={feed.videoID}
                          src={`https://www.youtube-nocookie.com/embed/${feed.videoID}?autoplay=1&mute=1&playsinline=1&controls=1`}
                          title={`${feed.name} — ${feed.attribution}`}
                          allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                          onError={() => setPlayerFailed(true)}
                        />
                      ) : (
                        <div className="camera-placeholder">
                          <Camera size={36} />
                          <h2>
                            {feed ? 'This camera is unavailable.' : 'No local camera available.'}
                          </h2>
                          <p>
                            {feed
                              ? 'Try another reviewed camera or check the source page.'
                              : 'Weather is still available. Explore another city for a reviewed camera.'}
                          </p>
                          {cameras
                            .filter((c) => relationID(c.location) !== place.id)
                            .slice(0, 2)
                            .map((c) => {
                              const p = places.find((p) => p.id === relationID(c.location))
                              return p ? (
                                <button className="button" key={c.id} onClick={() => choose(p)}>
                                  {p.name} ·{' '}
                                  {Math.round(distanceMiles(place.coordinates, p.coordinates))}{' '}
                                  miles away
                                </button>
                              ) : null
                            })}
                        </div>
                      )}
                    </div>
                    <div className="camera-information">
                      <div>
                        <strong>{feed?.name || 'A local view, when available'}</strong>
                        <span>{feed?.attribution || 'Only reviewed local feeds appear here.'}</span>
                        {feed?.coordinates && (
                          <p>
                            Camera point: {feed.coordinates[1].toFixed(3)},{' '}
                            {feed.coordinates[0].toFixed(3)} ·{' '}
                            {distanceMiles(place.coordinates, feed.coordinates).toFixed(1)} miles
                            from city center
                          </p>
                        )}
                        {feed?.checkedAt && <p>Availability checked {time(feed.checkedAt)}</p>}
                      </div>
                      {feed?.sourceURL && (
                        <a
                          className="button"
                          href={feed.sourceURL}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open source <ArrowUpRight size={13} />
                        </a>
                      )}
                    </div>
                    <button
                      className="button button-ghost"
                      onClick={() => setAccountTab(signedIn ? 'account' : 'login')}
                    >
                      {signedIn
                        ? 'Set your own video for this place'
                        : 'Sign in to set your own video'}
                    </button>
                    {feeds.length > 1 && (
                      <label className="camera-picker">
                        Camera{' '}
                        <select
                          value={feed?.id || ''}
                          onChange={(e) => setChosenFeed(e.target.value)}
                        >
                          {feeds.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name} · {f.availability}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {feed &&
                      !['ended', 'offline', 'unavailable'].includes(feed.availability || '') &&
                      !playerFailed && (
                        <button
                          className="button button-ghost"
                          onClick={() => setPlayerFailed(true)}
                        >
                          Player unavailable? Try another view
                        </button>
                      )}
                  </div>
                </div>
                <div className="camera-caption">
                  <span>Camera imagery and weather readings come from separate sources.</span>
                  <span>Provider controls remain visible.</span>
                </div>
              </section>
              <div role="status" className="status-message">
                {status}
              </div>
              <section className="brief">
                <Cloud size={24} />
                <div>
                  <strong>{weather?.daily[0]?.name || 'Your local outlook'}</strong>
                  <p>
                    {weather?.daily[0]?.detailedForecast ||
                      (loading
                        ? 'Loading the latest National Weather Service forecast…'
                        : 'The forecast is temporarily unavailable.')}
                  </p>
                </div>
              </section>
              {!!weather?.unavailable.length && (
                <p className="data-notice">
                  Unavailable: {weather.unavailable.join(', ')}. Available sections are shown below.
                </p>
              )}
              <div className="metrics">
                {[
                  {
                    icon: Wind,
                    title: 'Wind',
                    value:
                      observation?.wind == null
                        ? '—'
                        : `${Math.round(observation.wind * (preferences?.windUnit === 'km/h' ? 1 : 0.621371))}`,
                    suffix: preferences?.windUnit || 'mph',
                  },
                  {
                    icon: Droplets,
                    title: 'Humidity',
                    value:
                      observation?.humidity == null ? '—' : `${Math.round(observation.humidity)}`,
                    suffix: '%',
                  },
                  {
                    icon: Eye,
                    title: 'Visibility',
                    value:
                      observation?.visibility == null
                        ? '—'
                        : `${(observation.visibility / 1609.344).toFixed(1)}`,
                    suffix: 'mi',
                  },
                  {
                    icon: Gauge,
                    title: 'Pressure',
                    value:
                      observation?.pressure == null
                        ? '—'
                        : `${Math.round(observation.pressure / 100)}`,
                    suffix: 'hPa',
                  },
                ].map((m) => (
                  <section className="card" key={m.title}>
                    <div className="card-header">
                      <h3 className="card-title">
                        <m.icon size={14} /> {m.title}
                      </h3>
                    </div>
                    <div className="card-content">
                      <div className="metric-value">
                        {m.value}
                        <small>{m.suffix}</small>
                      </div>
                      <p className="small muted">
                        NWS observation · {time(observation?.timestamp)}
                      </p>
                    </div>
                  </section>
                ))}
              </div>
              {!!weather?.alerts.length && (
                <section className="alerts">
                  <h2>Official weather alerts</h2>
                  {weather.alerts.map((a) => (
                    <details key={a.id} className="card alert">
                      <summary>{a.headline}</summary>
                      <p>{a.description}</p>
                      {a.instruction && <p>{a.instruction}</p>}
                      <p>
                        Expires {time(a.expires)} · {a.severity}
                      </p>
                      <a href={a.url} target="_blank" rel="noreferrer">
                        Official NWS details ↗
                      </a>
                    </details>
                  ))}
                </section>
              )}
              <NearTermOutlook
                forecast={weather?.nearTerm || null}
                timeZone={place.timeZone || 'UTC'}
                unit={unit}
                loading={loading}
              />
              <section className="card" aria-label="Hourly forecast">
                <div className="card-header">
                  <h3 className="card-title">Next 12 hours</h3>
                </div>
                <div className="card-content hourly">
                  {weather?.hourly.slice(0, 12).map((p) => (
                    <div className="hour" key={p.startTime}>
                      <span className="hour-time">
                        {new Date(p.startTime).toLocaleTimeString('en-US', {
                          timeZone: place.timeZone,
                          hour: 'numeric',
                        })}
                      </span>
                      <WeatherIcon condition={p.shortForecast} isDaytime={p.isDaytime} />
                      <strong>{forecastTemp(p)}</strong>
                      <small>
                        {p.probabilityOfPrecipitation?.value == null
                          ? '—'
                          : `${p.probabilityOfPrecipitation.value}%`}
                      </small>
                      <span className="sr-only">{p.shortForecast}; precipitation probability</span>
                    </div>
                  ))}
                  {!weather?.hourly.length && <p className="muted">Hourly forecast unavailable.</p>}
                </div>
              </section>
              <RadarMap
                key={place.slug}
                slug={place.slug}
                name={place.name}
                latitude={place.coordinates[1]}
                longitude={place.coordinates[0]}
                timeZone={place.timeZone || 'UTC'}
              />
              <div className="dashboard-grid">
                <section className="card forecast-card">
                  <div className="card-header">
                    <h3 className="card-title">Seven-day outlook · low / high</h3>
                  </div>
                  <div className="card-content">
                    {days.slice(0, 7).map((day) => {
                      const daytime = day.periods.find((p) => p.isDaytime)
                      const nighttime = day.periods.find((p) => !p.isDaytime)
                      const first = daytime || nighttime!
                      const label = new Date(first.startTime).toLocaleDateString('en-US', {
                        timeZone: place.timeZone,
                        weekday: 'short',
                      })
                      return (
                        <details key={day.date} className="daily-period">
                          <summary>
                            <span>{label}</span>
                            <WeatherIcon
                              condition={first.shortForecast}
                              isDaytime={first.isDaytime}
                            />
                            <strong>
                              <span className="muted">
                                {nighttime ? forecastTemp(nighttime) : '—'}
                              </span>{' '}
                              / {daytime ? forecastTemp(daytime) : '—'}
                            </strong>
                            <span className="muted">{first.shortForecast}</span>
                          </summary>
                          {day.periods.map((p) => (
                            <p key={p.startTime}>
                              <strong>{p.name}: </strong>
                              {p.detailedForecast}
                            </p>
                          ))}
                          {(!daytime || !nighttime) && (
                            <p>Partial day: one forecast period is unavailable.</p>
                          )}
                        </details>
                      )
                    })}
                    {!weather?.daily.length && <p className="muted">Daily forecast unavailable.</p>}
                  </div>
                </section>
                <section className="card source-card">
                  <div className="card-header">
                    <h3 className="card-title">The wider picture</h3>
                  </div>
                  <div className="card-content">
                    <div className="source-orbit" aria-hidden>
                      <span>↗</span>
                    </div>
                    <h2>Know what’s moving in.</h2>
                    <p>
                      Explore official radar and the full forecast from the National Weather
                      Service.
                    </p>
                    <a
                      className="button"
                      href="https://radar.weather.gov/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open official radar ↗
                    </a>
                    <a
                      className="button"
                      href={`https://forecast.weather.gov/MapClick.php?lat=${place.coordinates[1]}&lon=${place.coordinates[0]}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Full local forecast ↗
                    </a>
                    <p className="small muted">
                      Observation station: {observation?.station || 'Unavailable'}
                      <br />
                      Observed: {time(observation?.timestamp)}
                      <br />
                      Forecast issued: {time(weather?.forecastIssued)}
                      <br />
                      Retrieved: {time(weather?.retrievedAt)}
                    </p>
                  </div>
                </section>
              </div>
            </>
          )}
          <footer className="footer">
            <span>LocalSky · Camera availability varies.</span>
            <a
              href="https://www.weather.gov/documentation/services-web-api"
              target="_blank"
              rel="noreferrer"
            >
              Weather: NOAA / NWS ↗
            </a>
            <button className="account-text-button" onClick={() => setAccountTab('alerts')}>
              Email alerts
            </button>
          </footer>
        </main>
        <AccountDrawer
          tab={accountTab}
          onTabChange={setAccountTab}
          onClose={closeAccount}
          places={places}
          cameras={cameras}
          preferences={preferences}
          subscription={subscription}
          signedIn={signedIn}
          emailNotice={settings.emailNotice}
        />
      </div>
    </>
  )
}
