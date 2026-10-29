import { createElement } from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WeatherWidget from '@/components/LocalSky/widgets/WeatherWidget'
import { parseWidgetSettings, type WidgetWeather } from '@/lib/localsky/widget'

const data: WidgetWeather = {
  place: { slug: 'test-town', name: 'Test Town', state: 'PA', timeZone: 'America/New_York' },
  observation: {
    temperature: 20,
    humidity: null,
    wind: null,
    pressure: null,
    visibility: null,
    description: 'Sunny',
    timestamp: '2026-10-19T12:00:00Z',
    station: 'Station',
  },
  hourly: [],
  daily: [],
  forecastIssued: null,
  alerts: [{ headline: 'Warning', expires: '2026-10-19T12:04:00Z' }],
  retrievedAt: '2026-10-19T12:00:00Z',
  unavailable: [],
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-19T12:00:00Z'))
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
const mount = (initialData = data) =>
  render(createElement(WeatherWidget, { initialData, settings: parseWidgetSettings({}) }))
describe('embedded weather refresh', () => {
  it('embeds the reviewed camera and removes it when refresh no longer returns an available feed', async () => {
    const camera = { name: 'Harbor camera', videoID: '61pi8UjLOlo', attribution: 'Camera operator' }
    render(
      createElement(WeatherWidget, {
        initialData: { ...data, camera },
        settings: parseWidgetSettings({ layout: 'stream' }),
      }),
    )
    const player = screen.getByTitle('Harbor camera — Camera operator') as HTMLIFrameElement
    expect(player.src).toContain('https://www.youtube-nocookie.com/embed/61pi8UjLOlo?')
    expect(player.src).toContain('mute=1')
    expect(player.allowFullscreen).toBe(true)
    expect(player.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin')
    expect(screen.getByRole('link', { name: 'Camera operator' }).getAttribute('href')).toBe(
      'https://www.youtube.com/watch?v=61pi8UjLOlo',
    )
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ...data, camera: null }),
    } as Response)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000)
    })
    expect(fetch).toHaveBeenCalledWith(
      '/api/localsky/widget-weather?location=test-town&layout=stream',
      expect.objectContaining({ credentials: 'omit' }),
    )
    expect(screen.queryByTitle('Harbor camera — Camera operator')).toBeNull()
    expect(screen.getByText('No local live stream available.')).toBeTruthy()
    expect(screen.getByText('Sunny')).toBeTruthy()
  })

  it('keeps weather available when a location has no camera', () => {
    render(
      createElement(WeatherWidget, {
        initialData: { ...data, camera: null },
        settings: parseWidgetSettings({ layout: 'stream' }),
      }),
    )
    expect(screen.getByText('No local live stream available.')).toBeTruthy()
    expect(screen.getByText('Sunny')).toBeTruthy()
    expect(document.querySelector('iframe')).toBeNull()
  })
  it('retains observations during partial upstream failures and labels them as last reported', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ...data,
        observation: null,
        alerts: [],
        unavailable: ['Current observations'],
      }),
    } as Response)
    mount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000)
    })
    expect(screen.getByText('Sunny')).toBeTruthy()
    expect(screen.getByText('Last reported')).toBeTruthy()
    expect(screen.getByText('Some weather data is unavailable.')).toBeTruthy()
  })
  it('retains weather on failure, expires alerts, and retries with backoff without sending credentials', async () => {
    vi.mocked(fetch)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          ...data,
          alerts: [],
          observation: { ...data.observation, temperature: 21 },
        }),
      } as Response)
    mount()
    expect(screen.getByText('1 active weather alert')).toBeTruthy()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000)
    })
    expect(screen.queryByText('1 active weather alert')).toBeNull()
    expect(screen.getByText(/refresh unavailable; retrying/)).toBeTruthy()
    expect(screen.getByText('Sunny')).toBeTruthy()
    expect(screen.getByText('Alert status unavailable')).toBeTruthy()
    expect(fetch).toHaveBeenCalledWith(
      '/api/localsky/widget-weather?location=test-town',
      expect.objectContaining({ credentials: 'omit' }),
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(599_000)
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000)
    })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/refresh unavailable; retrying/)).toBeNull()
  })
  it('removes weather when a location is no longer published', async () => {
    vi.mocked(fetch).mockResolvedValue({ status: 404 } as Response)
    mount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000)
    })
    expect(screen.getByText('Location unavailable')).toBeTruthy()
    expect(screen.queryByText('Sunny')).toBeNull()
  })
  it('pauses refresh in hidden documents and resumes when visible', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => data,
    } as Response)
    mount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000)
    })
    expect(fetch).not.toHaveBeenCalled()
    hidden.mockReturnValue(false)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('distinguishes unavailable alerts and observations from absent alerts or zero readings', () => {
    mount({
      ...data,
      observation: null,
      alerts: [],
      unavailable: ['Active alerts', 'Current observations'],
    })
    expect(screen.getByText('Alert status unavailable')).toBeTruthy()
    expect(screen.queryByText('No active weather alerts')).toBeNull()
    expect(screen.getByText('Conditions unavailable')).toBeTruthy()
    expect(screen.getAllByText('Unavailable')).toHaveLength(2)
  })
})
