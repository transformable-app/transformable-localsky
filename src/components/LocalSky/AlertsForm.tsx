'use client'
import { useState, type FormEvent } from 'react'
import type { Location, AlertSubscription } from '@/payload-types'
export default function AlertsForm({
  places,
  subscription,
}: {
  places: Location[]
  subscription?: AlertSubscription | null
}) {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const form = new FormData(event.currentTarget)
    try {
      const response = await fetch('/api/localsky/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locations: form.getAll('locations'),
          events: form.getAll('events'),
          emailEnabled: form.get('emailEnabled') === 'on',
          ntfyEnabled: form.get('ntfyEnabled') === 'on',
          ntfyURL: String(form.get('ntfyURL') || ''),
        }),
      })
      const result = await response.json().catch(() => ({}))
      setStatus(
        response.ok
          ? result.message || 'Alert preferences saved.'
          : result.error || 'Unable to save preferences.',
      )
    } catch {
      setStatus('Could not connect. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="account-form" onSubmit={save}>
      <fieldset>
        <legend>Places to watch</legend>
        {places.map((p) => (
          <label className="check-row" key={p.id}>
            <input
              type="checkbox"
              name="locations"
              value={p.id}
              defaultChecked={subscription?.locations?.some(
                (v) => (typeof v === 'string' ? v : v.id) === p.id,
              )}
            />
            {p.name}, {p.state}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Alert delivery</legend>
        <label className="check-row">
          <input
            type="checkbox"
            name="emailEnabled"
            defaultChecked={subscription?.emailEnabled === true}
          />{' '}
          Email official alerts to my account address (confirmation required)
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            name="ntfyEnabled"
            defaultChecked={subscription?.ntfyEnabled === true}
          />{' '}
          Send official alerts to ntfy
        </label>
        <label>
          ntfy server/channel URL{' '}
          <input
            name="ntfyURL"
            type="url"
            maxLength={2048}
            placeholder="https://ntfy.sh/my-channel"
            defaultValue={subscription?.ntfyURL || ''}
            autoComplete="off"
          />
        </label>
        <p>
          Include your server and channel in one URL. Anyone who knows a public channel URL can
          subscribe to it.
        </p>
      </fieldset>
      <fieldset>
        <legend>Official NWS event categories</legend>
        {(['Warning', 'Watch', 'Advisory'] as const).map((e) => (
          <label className="check-row" key={e}>
            <input
              type="checkbox"
              name="events"
              value={e}
              defaultChecked={subscription?.events?.includes(e) ?? e === 'Warning'}
            />
            {e}
          </label>
        ))}
      </fieldset>
      <button className="button button-primary" disabled={busy}>
        Save alert preferences
      </button>
      <div role="status" className="account-status">
        {status}
      </div>
    </form>
  )
}
