'use client'

import { useState } from 'react'

export default function EmailAction({
  token,
  action,
  label,
}: {
  token: string
  action: 'confirm-email' | 'unsubscribe'
  label: string
}) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() {
    setBusy(true)
    try {
      const response = await fetch(`/api/localsky/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      const result = await response.json()
      setMessage(response.ok ? result.message : result.error)
    } catch {
      setMessage('Unable to complete this request. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button className="button button-primary" onClick={submit} disabled={busy || !token}>
        {busy ? 'Working…' : label}
      </button>
      <p role="status">{message}</p>
    </>
  )
}
