'use client'
import { useEffect, useState } from 'react'
import type { LocationMatch } from '@/lib/localsky/location-submissions'

export default function LocationSuggestions({
  query,
  onSelect,
}: {
  query: string
  onSelect?: (match: LocationMatch) => void
}) {
  const [matches, setMatches] = useState<LocationMatch[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setMatches([])
    setMessage('')
    if (query.trim().length < 2) return () => controller.abort()
    const timer = window.setTimeout(async () => {
      setMessage('Finding US locations…')
      try {
        const response = await fetch(
          `/api/localsky/location-search?query=${encodeURIComponent(query.trim())}`,
          { signal: controller.signal },
        )
        const data = (await response.json()) as { results?: LocationMatch[]; error?: string }
        if (!response.ok) throw new Error(data.error || 'Location search is unavailable.')
        if (controller.signal.aborted) return
        setMatches(data.results || [])
        setMessage(
          data.results?.length
            ? onSelect
              ? 'Select a place to create your widget. No approval needed.'
              : 'Select a place to use it now and submit it for public approval.'
            : 'No US matches. Try a city and state, or a ZIP code.',
        )
      } catch (error) {
        if (!controller.signal.aborted)
          setMessage(error instanceof Error ? error.message : 'Search unavailable.')
      }
    }, 500)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query, onSelect])
  async function useLocation(match: LocationMatch) {
    if (onSelect) {
      onSelect(match)
      return
    }
    setBusy(true)
    setMessage(`Checking weather for ${match.name}…`)
    try {
      const response = await fetch('/api/localsky/submit-location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locationID: match.id }),
      })
      const result = (await response.json()) as {
        error?: string
        slug?: string
        locationID?: string
      }
      if (!response.ok || !result.slug)
        throw new Error(result.error || 'Could not use this location. Try again.')
      try {
        const saved: unknown = JSON.parse(localStorage.getItem('localsky-favorites') || '[]')
        const ids = Array.isArray(saved)
          ? saved.filter((id): id is string => typeof id === 'string')
          : []
        if (result.locationID)
          localStorage.setItem(
            'localsky-favorites',
            JSON.stringify([...new Set([...ids, result.locationID])].slice(-20)),
          )
        localStorage.setItem('localsky-last', result.slug)
      } catch {
        /* The signed cookie still grants access if browser storage is unavailable. */
      }
      window.location.assign(`/${result.slug}`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not use this location.')
      setBusy(false)
    }
  }
  if (query.trim().length < 2) return null
  return (
    <section className="location-suggestions" aria-label="Suggested US locations" aria-busy={busy}>
      <ul className="submission-results">
        {matches.slice(0, 8).map((match) => (
          <li key={match.id}>
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => useLocation(match)}
            >
              <strong>
                {match.name}, {match.admin1}
              </strong>
              <span>{match.admin2 ? `${match.admin2} · ` : ''}Use location</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="account-status" role="status">
        {message}
      </p>
      {matches.length > 0 && (
        <small className="location-credit">
          Search: <a href="https://open-meteo.com/">Open-Meteo</a> /{' '}
          <a href="https://www.geonames.org/">GeoNames</a>
        </small>
      )}
    </section>
  )
}
