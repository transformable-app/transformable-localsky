'use client'
import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'next/navigation'
export default function AuthForm({
  mode,
  onNavigate,
}: {
  mode: 'login' | 'register' | 'forgot-password' | 'reset-password'
  onNavigate: (tab: 'login' | 'register' | 'forgot-password') => void
}) {
  const search = useSearchParams()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setStatus('')
    const data = Object.fromEntries(new FormData(event.currentTarget))
    try {
      const endpoint = mode === 'register' ? '/api/localsky/register' : `/api/users/${mode}`
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          ...(mode === 'reset-password' ? { token: search.get('token') } : {}),
        }),
      })
      if (mode === 'forgot-password') {
        setStatus('If an account exists for this address, you will receive a password reset link.')
        return
      }
      if (!response.ok) {
        const result = await response.json()
        throw new Error(result.error || 'Unable to continue. Check your details and try again.')
      }
      // Payload login sets its HTTP-only session cookie. The token response is never persisted.
      if (mode === 'login') {
        location.assign('/?account=account')
        return
      }
      if (mode === 'reset-password') {
        location.assign('/?account=login')
        return
      }
      setStatus('Account created. You can now sign in. Email alerts remain off.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not connect. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <form className="account-form" onSubmit={submit}>
        {mode === 'register' && (
          <label>
            Display name (optional)
            <input name="name" autoComplete="name" maxLength={100} />
          </label>
        )}
        {mode !== 'reset-password' && (
          <label>
            Email address
            <input name="email" type="email" autoComplete="email" required maxLength={254} />
          </label>
        )}
        {mode !== 'forgot-password' && (
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'login' ? undefined : 12}
              maxLength={128}
              required
            />
          </label>
        )}
        <button className="button button-primary" disabled={busy}>
          {busy
            ? 'Please wait…'
            : mode === 'register'
              ? 'Create account'
              : mode === 'forgot-password'
                ? 'Send reset link'
                : mode === 'reset-password'
                  ? 'Set new password'
                  : 'Sign in'}
        </button>
        <div role="status" className="account-status">
          {status}
        </div>
      </form>
      <div className="account-links">
        <button type="button" className="account-text-button" onClick={() => onNavigate('login')}>
          Sign in
        </button>
        <button
          type="button"
          className="account-text-button"
          onClick={() => onNavigate('register')}
        >
          Create account
        </button>
        <button
          type="button"
          className="account-text-button"
          onClick={() => onNavigate('forgot-password')}
        >
          Forgot password?
        </button>
      </div>
    </>
  )
}
