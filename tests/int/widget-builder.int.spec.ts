import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import WidgetBuilder from '@/components/LocalSky/widgets/WidgetBuilder'
import { parseWidgetSettings } from '@/lib/localsky/widget'

vi.mock('@/components/LocalSky/SiteInfoModals', () => ({ default: () => null }))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('creates an embed from search with no published places or submission request', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ results: [{ id: 123, name: 'New town', admin1: 'Pennsylvania' }] }),
  })
  vi.stubGlobal('fetch', fetch)
  render(
    createElement(WidgetBuilder, {
      places: [],
      initialSettings: parseWidgetSettings({}),
      initialSlug: '',
      origin: 'https://localsky.example',
    }),
  )
  expect(
    (screen.getByRole('button', { name: 'Copy embed code' }) as HTMLButtonElement).disabled,
  ).toBe(true)
  fireEvent.change(screen.getByLabelText('Search city, state, or ZIP code'), {
    target: { value: 'New town' },
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500)
  })
  fireEvent.click(screen.getByRole('button', { name: /New town, Pennsylvania/ }))
  const code = (screen.getByLabelText('HTML embed') as HTMLTextAreaElement).value
  expect(code).toContain('https://localsky.example/embed/weather/geonames-123?')
  expect(window.location.search).toContain('location=geonames-123')
  expect(screen.getByTitle('Weather widget preview for New town').getAttribute('src')).toContain(
    '/embed/weather/geonames-123?',
  )
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][0]).toContain('/api/localsky/location-search?')
  expect(
    (screen.getByRole('button', { name: 'Copy embed code' }) as HTMLButtonElement).disabled,
  ).toBe(false)
  fireEvent.click(screen.getByRole('radio', { name: 'Live stream' }))
  const streamCode = (screen.getByLabelText('HTML embed') as HTMLTextAreaElement).value
  expect(streamCode).toContain('layout=stream')
  expect(streamCode).toContain('height="720"')
  expect(streamCode).toContain('allow="autoplay; encrypted-media; picture-in-picture; fullscreen"')
  expect(streamCode).toContain('allowfullscreen')
  expect(streamCode).toContain('referrerpolicy="strict-origin-when-cross-origin"')
  expect(window.location.search).toContain('layout=stream')
  expect(screen.getByText(/searched places may have no camera/)).toBeTruthy()
})
