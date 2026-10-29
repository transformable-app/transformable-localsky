'use client'

import Link from 'next/link'
import SiteInfoModals from '../SiteInfoModals'
import LocalSkyBrand from '../LocalSkyBrand'
import { useCallback, useEffect, useState } from 'react'
import LocationSuggestions from '../LocationSuggestions'
import type { LocationMatch } from '@/lib/localsky/location-submissions'
import { ArrowUpRight, Check, Code2, Copy } from 'lucide-react'
import {
  widgetHeights,
  widgetPath,
  type WidgetPlace,
  type WidgetSettings,
} from '@/lib/localsky/widget'

export default function WidgetBuilder({
  places,
  initialSettings,
  initialSlug,
  origin,
  about,
  privacy,
  terms,
}: {
  places: WidgetPlace[]
  initialSettings: WidgetSettings
  initialSlug: string
  origin: string
  about?: string | null
  privacy?: string | null
  terms?: string | null
}) {
  const [settings, setSettings] = useState(initialSettings)
  const [slug, setSlug] = useState(
    places.some((place) => place.slug === initialSlug) ? initialSlug : places[0]?.slug || '',
  )
  const [width, setWidth] = useState('sidebar')
  const [query, setQuery] = useState('')
  const [searchedPlace, setSearchedPlace] = useState<WidgetPlace | null>(null)
  const selectLocation = useCallback((match: LocationMatch) => {
    const slug = `geonames-${match.id}`
    setSearchedPlace({ slug, name: match.name, state: match.admin1, timeZone: 'UTC' })
    setSlug(slug)
    setQuery('')
  }, [])
  const [copyStatus, setCopyStatus] = useState('')
  const path = widgetPath(slug, settings)
  const height = widgetHeights[settings.layout]
  const place =
    searchedPlace?.slug === slug ? searchedPlace : places.find((place) => place.slug === slug)
  const src = `${origin}${path}`
  const code = `<iframe\n  src="${src.replaceAll('&', '&amp;')}"\n  title="LocalSky ${settings.layout === 'stream' ? 'live stream and weather' : 'weather'} for ${place?.name.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;') || 'your location'}"\n  width="100%"\n  height="${height}"\n  style="border:0;display:block"\n  loading="lazy"\n  referrerpolicy="${settings.layout === 'stream' ? 'strict-origin-when-cross-origin' : 'no-referrer'}"${settings.layout === 'stream' ? '\n  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"\n  allowfullscreen' : ''}\n></iframe>`
  useEffect(() => {
    const params = new URLSearchParams({ location: slug, ...settings })
    window.history.replaceState(null, '', `/widgets?${params}`)
    setCopyStatus('')
  }, [slug, settings])
  const change = <K extends keyof WidgetSettings>(key: K, value: WidgetSettings[K]) =>
    setSettings((previous) => ({ ...previous, [key]: value }))
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopyStatus('Embed code copied.')
    } catch {
      setCopyStatus('Select the code below and copy it manually.')
    }
  }
  return (
    <div className="ls-builder">
      <header className="ls-builder-nav">
        <Link href="/" className="ls-builder-brand">
          <LocalSkyBrand />
        </Link>
        <Link href="/">
          Weather & cameras <ArrowUpRight size={15} aria-hidden />
        </Link>
      </header>
      <main>
        <div className="ls-builder-intro">
          <span className="ls-eyebrow">A little outside, on your site</span>
          <h1>
            Your local weather & views.
            <br />
            <span>Right at home.</span>
          </h1>
          <p>
            A clear forecast for your community, wherever they find you.
            <br />
            Choose a place, make it yours, and add it to your website.
          </p>
          <div className="ls-builder-promises">
            <span>No account needed</span>
            <span>Free to embed</span>
            <span>US weather from NWS</span>
          </div>
        </div>
        <>
          <div className="ls-builder-workspace">
            <section className="ls-builder-controls" aria-labelledby="customize-title">
              <div className="ls-section-title">
                <span>01</span>
                <h2 id="customize-title">Make it yours</h2>
              </div>
              <label htmlFor="widget-location">Location</label>
              <input
                id="widget-location-search"
                aria-label="Search city, state, or ZIP code"
                placeholder="Search city, state, or ZIP code"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                maxLength={100}
              />
              <LocationSuggestions query={query} onSelect={selectLocation} />
              <select
                id="widget-location"
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
              >
                {!slug && <option value="">Choose a US location</option>}
                {searchedPlace && (
                  <option value={searchedPlace.slug}>
                    {searchedPlace.name}, {searchedPlace.state}
                  </option>
                )}
                {places
                  .filter((place) => place.slug !== searchedPlace?.slug)
                  .map((place) => (
                    <option value={place.slug} key={place.slug}>
                      {place.name}, {place.state}
                    </option>
                  ))}
              </select>
              <fieldset>
                <legend>Layout</legend>
                <div className="ls-layout-options">
                  {(['compact', 'card', 'forecast', 'stream'] as const).map((layout) => (
                    <label key={layout} className={settings.layout === layout ? 'is-selected' : ''}>
                      <input
                        type="radio"
                        name="layout"
                        value={layout}
                        checked={settings.layout === layout}
                        onChange={() => change('layout', layout)}
                      />
                      <span className={`ls-layout-sketch ls-sketch-${layout}`} aria-hidden>
                        <i />
                        <i />
                        <i />
                      </span>
                      <span>
                        {layout === 'stream'
                          ? 'Live stream'
                          : layout === 'forecast'
                            ? 'Forecast'
                            : layout === 'card'
                              ? 'Card'
                              : 'Compact'}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {settings.layout === 'stream' && (
                <p className="ls-builder-note">
                  Embeds the location’s first available reviewed camera. Choose a listed location
                  for local video; searched places may have no camera. Streams start muted and
                  include player controls.
                </p>
              )}
              <label htmlFor="widget-theme">Appearance</label>
              <select
                id="widget-theme"
                value={settings.theme}
                onChange={(event) => change('theme', event.target.value as WidgetSettings['theme'])}
              >
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="auto">Automatic · follows device</option>
                <option value="weather">Weather colors</option>
              </select>
              <div className="ls-unit-controls">
                <div>
                  <label htmlFor="widget-units">Temperature</label>
                  <select
                    id="widget-units"
                    value={settings.units}
                    onChange={(event) =>
                      change('units', event.target.value as WidgetSettings['units'])
                    }
                  >
                    <option value="F">Fahrenheit (°F)</option>
                    <option value="C">Celsius (°C)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="widget-wind">Wind speed</label>
                  <select
                    id="widget-wind"
                    value={settings.wind}
                    onChange={(event) =>
                      change('wind', event.target.value as WidgetSettings['wind'])
                    }
                  >
                    <option value="mph">Miles / hour</option>
                    <option value="km/h">Kilometers / hour</option>
                  </select>
                </div>
              </div>
              <p className="ls-builder-note">
                Search any US city or ZIP code. No account or approval needed.
              </p>
            </section>
            <section className="ls-builder-preview" aria-labelledby="preview-title">
              <div className="ls-preview-toolbar">
                <div className="ls-section-title">
                  <span>02</span>
                  <h2 id="preview-title">Live preview</h2>
                </div>
                <label>
                  Preview width
                  <select
                    aria-label="Preview width"
                    value={width}
                    onChange={(event) => setWidth(event.target.value)}
                  >
                    <option value="sidebar">Sidebar · 320 px</option>
                    <option value="mobile">Mobile · 375 px</option>
                    <option value="wide">Full width</option>
                  </select>
                </label>
              </div>
              <div className="ls-preview-stage">
                <div
                  className="ls-preview-frame"
                  style={{ width: width === 'wide' ? '100%' : width === 'mobile' ? 375 : 320 }}
                >
                  {slug ? (
                    <iframe
                      src={path}
                      title={`Weather widget preview for ${place?.name}`}
                      height={height}
                      width="100%"
                      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                      allowFullScreen
                    />
                  ) : (
                    <p>Choose a location to preview your widget.</p>
                  )}
                </div>
              </div>
              <p className="ls-preview-caption">
                {settings.layout === 'stream' ? 'Local video and real weather.' : 'Real weather.'}{' '}
                The same widget your visitors will see.
              </p>
            </section>
          </div>
          <section className="ls-builder-install">
            <div className="ls-install-heading">
              <div>
                <div className="ls-section-title">
                  <span>03</span>
                  <h2>Add your weather widget</h2>
                </div>
                <p>Paste this into an HTML block on your website.</p>
              </div>
              <div className="ls-install-actions">
                <a
                  href={slug ? path : undefined}
                  aria-disabled={!slug}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open preview <ArrowUpRight size={15} aria-hidden />
                </a>
                <button type="button" onClick={copy} disabled={!slug}>
                  {copyStatus === 'Embed code copied.' ? (
                    <Check size={16} aria-hidden />
                  ) : (
                    <Copy size={16} aria-hidden />
                  )}{' '}
                  Copy embed code
                </button>
              </div>
            </div>
            <label className="ls-code-label" htmlFor="widget-code">
              <Code2 size={15} aria-hidden /> HTML embed
            </label>
            <textarea
              id="widget-code"
              readOnly
              value={slug ? code : ''}
              spellCheck={false}
              onFocus={(event) => event.target.select()}
            />
            <p className="ls-copy-status" role="status">
              {copyStatus}
            </p>
            <div className="ls-install-tips">
              <div>
                <h3>Works with your website</h3>
                <p>
                  Use a Custom HTML block in WordPress, an Embed element in Webflow, or an HTML/code
                  block in your website builder that allows iframes.
                </p>
              </div>
              <div>
                <h3>Fits the space you give it</h3>
                <p>
                  The widget fills its container. Allow at least 240 px of width and keep the
                  supplied height. Switch layouts here to generate a new size.
                </p>
              </div>
              <div>
                <h3>Fresh, with context</h3>
                <p>
                  Weather refreshes while visible. Observation times, missing data, and active
                  alerts stay clear. LocalSky and NWS attribution are included.
                </p>
              </div>
            </div>
          </section>
        </>
      </main>
      <footer className="ls-builder-footer">
        <Link href="/">LocalSky</Link>
        <nav>
          <SiteInfoModals about={about} privacy={privacy} terms={terms} />
        </nav>
      </footer>
    </div>
  )
}
