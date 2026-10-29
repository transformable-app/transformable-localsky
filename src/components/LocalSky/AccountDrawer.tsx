'use client'

import { Suspense, useEffect, useRef } from 'react'
import * as Tabs from '@radix-ui/react-tabs'
import { X } from 'lucide-react'
import type { AlertSubscription, Camera, Location, Preference } from '@/payload-types'
import AuthForm from './AuthForm'
import PreferencesForm from './PreferencesForm'
import AlertsForm from './AlertsForm'
import LocationSubmissionForm from './LocationSubmissionForm'

export type AccountTab =
  | 'account'
  | 'alerts'
  | 'add-location'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'reset-password'

export default function AccountDrawer({
  tab,
  onTabChange,
  onClose,
  places,
  cameras,
  preferences,
  subscription,
  signedIn,
  emailNotice,
}: {
  tab: AccountTab | null
  onTabChange: (tab: AccountTab) => void
  onClose: () => void
  places: Location[]
  cameras: Camera[]
  preferences?: Preference | null
  subscription?: AlertSubscription | null
  signedIn: boolean
  emailNotice?: string | null
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const open = tab !== null
  useEffect(() => {
    const element = dialog.current
    if (!element || !open) return
    const previousOverflow = document.body.style.overflow
    element.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = previousOverflow
    }
  }, [open])
  const authTab =
    tab === 'login' || tab === 'register' || tab === 'forgot-password' || tab === 'reset-password'
  const activeTab = !signedIn && tab === 'account' ? 'login' : tab || 'account'
  return (
    <dialog
      ref={dialog}
      className="account-drawer"
      aria-labelledby="account-drawer-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="account-drawer-inner">
        <header className="account-drawer-header">
          <div>
            <h2 id="account-drawer-title">{signedIn ? 'Your LocalSky' : 'Welcome to LocalSky'}</h2>
          </div>
          <button
            type="button"
            className="button"
            aria-label="Close account drawer"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <Tabs.Root value={activeTab} onValueChange={(value) => onTabChange(value as AccountTab)}>
          <Tabs.List className="account-drawer-tabs" aria-label="Account sections">
            {signedIn ? (
              <Tabs.Trigger value="account">My account</Tabs.Trigger>
            ) : (
              <>
                <Tabs.Trigger value="login">Sign in</Tabs.Trigger>
                <Tabs.Trigger value="register">Create account</Tabs.Trigger>
              </>
            )}
            <Tabs.Trigger value="alerts">Email alerts</Tabs.Trigger>
            <Tabs.Trigger value="add-location">Add a location</Tabs.Trigger>
            {(tab === 'forgot-password' || tab === 'reset-password') && (
              <Tabs.Trigger value={tab}>
                {tab === 'forgot-password' ? 'Reset password' : 'New password'}
              </Tabs.Trigger>
            )}
          </Tabs.List>
          <div className="account-drawer-content">
            <Tabs.Content forceMount value="account">
              <h3>Your places. Your sky.</h3>
              {signedIn && (
                <PreferencesForm places={places} cameras={cameras} preferences={preferences} />
              )}
            </Tabs.Content>
            <Tabs.Content forceMount value="alerts">
              <h3>Keep an eye on your places.</h3>
              <div className="account-notice">
                {emailNotice || 'Choose email or ntfy to receive official NWS alerts.'}
              </div>
              <p>
                Choose the places and alert categories you want. Email requires confirmation. Ntfy
                delivery uses the topic shown below.
              </p>
              {signedIn ? (
                <AlertsForm places={places} subscription={subscription} />
              ) : (
                <button className="button" onClick={() => onTabChange('login')}>
                  Sign in to save alert preferences
                </button>
              )}
              <p>
                Email cannot replace official emergency notifications. Visit{' '}
                <a href="https://www.weather.gov/">weather.gov</a> for official instructions.
              </p>
            </Tabs.Content>
            <Tabs.Content forceMount value="add-location">
              <h3>Bring your place to LocalSky.</h3>
              <p>
                Search by city or ZIP code, then select a suggested US location. We check for a
                National Weather Service forecast. Your location appears publicly after
                administrator approval. No account is required.
              </p>
              <LocationSubmissionForm />
              <p className="location-credit">
                Location search by <a href="https://open-meteo.com/">Open-Meteo</a>, using{' '}
                <a href="https://www.geonames.org/">GeoNames</a> data.
              </p>
            </Tabs.Content>
            {(['login', 'register', 'forgot-password', 'reset-password'] as const).map((mode) => (
              <Tabs.Content forceMount key={mode} value={mode}>
                <h3>
                  {mode === 'login'
                    ? 'Welcome back.'
                    : mode === 'register'
                      ? 'Make yourself at home.'
                      : 'Reset your password.'}
                </h3>
                {authTab || activeTab === 'login' ? (
                  <Suspense fallback={<p>Loading…</p>}>
                    <AuthForm mode={mode} onNavigate={onTabChange} />
                  </Suspense>
                ) : null}
              </Tabs.Content>
            ))}
          </div>
        </Tabs.Root>
      </div>
    </dialog>
  )
}
