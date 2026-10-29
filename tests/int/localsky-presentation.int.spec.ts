import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Dashboard from '@/components/LocalSky/Dashboard'
import type { Location, LocalskySetting } from '@/payload-types'

vi.mock('@/components/LocalSky/Atmosphere', () => ({ default: () => null }))
vi.mock('@/components/LocalSky/RadarMap', () => ({ default: () => null }))
vi.mock('@/components/LocalSky/NearTermOutlook', () => ({ default: () => null }))
vi.mock('@/components/LocalSky/LocationSuggestions', () => ({ default: () => null }))
vi.mock('@/components/LocalSky/AccountDrawer', () => ({ default: () => null }))

const places = ['Anchorage', 'Seattle', 'Boston'].map((name, index) => ({
  id: String(index),
  name,
  slug: name.toLowerCase(),
  state: 'US',
  timeZone: 'America/New_York',
  coordinates: [-70, 42],
  fallbackEligible: true,
  status: 'published',
})) as Location[]

function mount(saved = false) {
  return render(
    createElement(Dashboard, {
      places,
      cameras: [],
      settings: {} as LocalskySetting,
      initialSlug: 'anchorage',
      signedIn: false,
      preferences: saved ? ({ places: [{ location: '0' }, { location: '2' }] } as never) : null,
    }),
  )
}
const current = () => screen.getByRole('heading', { level: 1 }).textContent
const tick = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000))

beforeEach(() => {
  vi.useFakeTimers()
  for (const name of ['localStorage', 'sessionStorage']) {
    const values = new Map<string, string>()
    vi.stubGlobal(name, {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      clear: () => values.clear(),
    })
  }
  localStorage.clear()
  sessionStorage.clear()
  sessionStorage.setItem('localsky-pool', JSON.stringify(['0', '1', '2']))
  window.history.replaceState(null, '', '/')
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('full-screen location rotation', () => {
  it('navigates the visible list with arrow keys and preserves input and menu interactions', () => {
    mount()
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    expect(current()).toBe('Boston')
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(current()).toBe('Anchorage')
    fireEvent.keyDown(screen.getByLabelText('Search city, state, or ZIP code'), {
      key: 'ArrowRight',
    })
    fireEvent.keyDown(document, { key: 'ArrowRight', ctrlKey: true })
    expect(current()).toBe('Anchorage')
    fireEvent.click(screen.getByRole('button', { name: 'Display settings' }))
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(current()).toBe('Anchorage')
    fireEvent.click(screen.getByRole('button', { name: 'Display settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(current()).toBe('Seattle')
    expect(window.location.pathname).toBe('/seattle')
  })

  it('uses the presentation queue for arrow keys and restarts the rotation interval', () => {
    localStorage.setItem('localsky-favorites', JSON.stringify(['0', '2']))
    mount(true)
    fireEvent.click(screen.getByRole('button', { name: 'Display settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }))
    tick(29)
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(current()).toBe('Boston')
    tick(1)
    expect(current()).toBe('Boston')
    fireEvent.keyDown(screen.getByLabelText('Rotate every'), { key: 'ArrowRight' })
    expect(current()).toBe('Boston')
    tick(29)
    expect(current()).toBe('Anchorage')
  })

  it('hides idle controls and restores them on pointer or keyboard activity', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Display settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }))
    const controls = screen.getByRole('navigation', { name: 'Full-screen location rotation' })
    expect(controls.getAttribute('data-visible')).toBe('true')
    tick(3)
    expect(controls.getAttribute('data-visible')).toBe('false')
    fireEvent.pointerMove(document)
    expect(controls.getAttribute('data-visible')).toBe('true')
    tick(3)
    expect(controls.getAttribute('data-visible')).toBe('false')
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(controls.getAttribute('data-visible')).toBe('true')
    tick(3)
    expect(controls.getAttribute('data-visible')).toBe('true')
    fireEvent.pointerDown(document)
    tick(3)
    expect(controls.getAttribute('data-visible')).toBe('false')
  })

  it('cycles in order, wraps around, pauses, and cleans up on Escape', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Display settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(document.querySelector('.shell-presenting')).not.toBeNull()
    expect(document.body.style.overflow).toBe('hidden')
    tick(30)
    expect(current()).toBe('Seattle')
    expect(window.location.pathname).toBe('/seattle')
    fireEvent.click(screen.getByRole('button', { name: 'Pause rotation' }))
    tick(60)
    expect(current()).toBe('Seattle')
    fireEvent.click(screen.getByRole('button', { name: 'Next location' }))
    expect(current()).toBe('Boston')
    fireEvent.click(screen.getByRole('button', { name: 'Resume rotation' }))
    tick(30)
    expect(current()).toBe('Anchorage')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.querySelector('.shell-presenting')).toBeNull()
    expect(document.body.style.overflow).toBe('')
    tick(30)
    expect(current()).toBe('Anchorage')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Display settings' }))
  })

  it('uses the saved list, changes interval, and resets timing after manual navigation', () => {
    localStorage.setItem('localsky-favorites', JSON.stringify(['0', '2']))
    mount(true)
    fireEvent.click(screen.getByRole('button', { name: 'Display settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }))
    fireEvent.change(screen.getByLabelText('Rotate every'), { target: { value: '15' } })
    tick(14)
    expect(current()).toBe('Anchorage')
    fireEvent.click(screen.getByRole('button', { name: 'Previous location' }))
    expect(current()).toBe('Boston')
    tick(1)
    expect(current()).toBe('Boston')
    tick(14)
    expect(current()).toBe('Anchorage')
    fireEvent.click(screen.getByRole('button', { name: 'Exit full screen' }))
    tick(30)
    expect(current()).toBe('Anchorage')
  })
})
