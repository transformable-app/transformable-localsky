'use client'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import type { Location, Preference, Camera } from '@/payload-types'
const idOf = (v: string | { id: string } | null | undefined) => (typeof v === 'string' ? v : v?.id)
export default function PreferencesForm({
  places,
  cameras,
  preferences,
}: {
  places: Location[]
  cameras: Camera[]
  preferences?: Preference | null
}) {
  const router = useRouter()
  const [saved, setSaved] = useState(preferences?.places?.map((p) => idOf(p.location)!) || [])
  const [defaultPlace, setDefault] = useState(idOf(preferences?.defaultLocation) || saved[0] || '')
  const [choices, setChoices] = useState<Record<string, string>>(
    Object.fromEntries(
      preferences?.places?.map((p) => [idOf(p.location)!, idOf(p.camera) || '']) || [],
    ),
  )
  const [videos, setVideos] = useState<Record<string, string>>(
    Object.fromEntries(
      preferences?.places?.map((p) => [idOf(p.location)!, p.customVideoID || '']) || [],
    ),
  )
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [local, setLocal] = useState<string[]>([])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const values = Object.fromEntries(new FormData(event.currentTarget))
    try {
      const response = await fetch('/api/localsky/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...values,
          places: saved.map((id) => ({
            location: id,
            camera: choices[id] || null,
            customVideoID: videos[id] || null,
          })),
          defaultLocation: saved.includes(defaultPlace) ? defaultPlace : saved[0],
          motion: values.motion === 'on',
        }),
      })
      const result = await response.json()
      setStatus(
        response.ok
          ? 'Preferences saved. Your videos are ready to use and submitted for shared review.'
          : result.error || 'Could not save. Please retry.',
      )
      if (response.ok) router.refresh()
      if (response.ok && local.length) {
        localStorage.removeItem('localsky-favorites')
        setLocal([])
      }
    } catch {
      setStatus('Connection failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  function findLocal() {
    try {
      const ids = JSON.parse(localStorage.getItem('localsky-favorites') || '[]') as string[]
      setLocal(ids.filter((id) => places.some((p) => p.id === id)))
      setStatus(
        ids.length
          ? 'Browser places found. Choose “Add browser places” to merge them.'
          : 'No browser places to import.',
      )
    } catch {
      setStatus('Browser places could not be read.')
    }
  }
  function move(index: number, direction: number) {
    const next = [...saved]
    ;[next[index], next[index + direction]] = [next[index + direction], next[index]]
    setSaved(next)
  }
  async function logout() {
    await fetch('/api/users/logout', { method: 'POST' })
    try {
      localStorage.removeItem('localsky-last')
      localStorage.removeItem('localsky-favorites')
    } catch {}
    location.assign('/')
  }
  return (
    <>
      <p>Your places, units, and display preferences follow your account. Save up to 20 places.</p>
      <p>
        Add a YouTube video to any saved place for your own view. Each video enters the shared
        review queue once per location. An administrator may approve it for everyone. Clear the
        video to use a reviewed camera.
      </p>
      <form className="account-form" onSubmit={submit}>
        <fieldset>
          <legend>Saved places, in order</legend>
          {saved.map((id, i) => (
            <div className="saved-row" key={id}>
              <span>{places.find((p) => p.id === id)?.name || 'Unavailable place'}</span>
              <select
                aria-label="Preferred camera"
                value={choices[id] || ''}
                onChange={(e) => setChoices({ ...choices, [id]: e.target.value })}
              >
                <option value="">Primary reviewed camera</option>
                {cameras
                  .filter((c) => idOf(c.location) === id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <label className="custom-video-field">
                Your video for {places.find((p) => p.id === id)?.name || 'this place'}
                <input
                  type="text"
                  maxLength={200}
                  placeholder="YouTube URL or video ID"
                  value={videos[id] || ''}
                  onChange={(e) => setVideos({ ...videos, [id]: e.target.value })}
                />
              </label>
              <button
                type="button"
                className="button"
                disabled={i === 0}
                onClick={() => move(i, -1)}
                aria-label="Move place up"
              >
                ↑
              </button>
              <button
                type="button"
                className="button"
                disabled={i === saved.length - 1}
                onClick={() => move(i, 1)}
                aria-label="Move place down"
              >
                ↓
              </button>
              <button
                type="button"
                className="button"
                onClick={() => setSaved(saved.filter((v) => v !== id))}
              >
                Remove
              </button>
            </div>
          ))}
          <label>
            Add a place
            <select
              value=""
              onChange={(e) => {
                if (e.target.value && saved.length < 20) setSaved([...saved, e.target.value])
              }}
            >
              <option value="">Choose a place</option>
              {places
                .filter((p) => !saved.includes(p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}, {p.state}
                  </option>
                ))}
            </select>
          </label>
        </fieldset>
        <label>
          Default place
          <select
            value={saved.includes(defaultPlace) ? defaultPlace : saved[0] || ''}
            onChange={(e) => setDefault(e.target.value)}
          >
            <option value="">First saved place</option>
            {saved.map((id) => (
              <option key={id} value={id}>
                {places.find((p) => p.id === id)?.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Temperature
          <select name="temperatureUnit" defaultValue={preferences?.temperatureUnit || 'F'}>
            <option value="F">Fahrenheit</option>
            <option value="C">Celsius</option>
          </select>
        </label>
        <label>
          Wind
          <select name="windUnit" defaultValue={preferences?.windUnit || 'mph'}>
            <option value="mph">Miles per hour</option>
            <option value="km/h">Kilometers per hour</option>
          </select>
        </label>
        <label>
          Appearance
          <select name="appearance" defaultValue={preferences?.appearance || 'weather'}>
            <option value="weather">Follow the weather</option>
            <option value="neutral">Neutral</option>
          </select>
        </label>
        <label className="check-row">
          <input name="motion" type="checkbox" defaultChecked={preferences?.motion || false} />
          Allow decorative motion (respects reduced motion)
        </label>
        <button className="button button-primary" disabled={busy}>
          Save preferences
        </button>
        <div role="status" className="account-status">
          {status}
        </div>
      </form>
      <div className="account-links">
        <button className="button" onClick={findLocal}>
          Find browser places
        </button>
        {local.length > 0 && (
          <button
            className="button"
            onClick={() => {
              setSaved(Array.from(new Set([...saved, ...local])).slice(0, 20))
              setStatus('Places merged. Save preferences to keep them.')
            }}
          >
            Add browser places
          </button>
        )}
        <button className="button" onClick={logout}>
          Sign out
        </button>
      </div>
    </>
  )
}
