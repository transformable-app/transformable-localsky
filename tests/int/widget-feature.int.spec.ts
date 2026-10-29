import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { getPayload, type Payload } from 'payload'
import { widgetsEnabled, getWidgetsEnabled } from '@/lib/localsky/widget-feature'
import { getWidgetWeather, publishedWidgetPlaces } from '@/lib/localsky/widget-data'
import BuilderPage from '@/app/(frontend)/widgets/page'
import EmbedPage from '@/app/(frontend)/embed/weather/[slug]/page'
import { GET } from '@/app/(frontend)/api/localsky/widget-weather/route'

vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))
vi.mock('@/lib/localsky/widget-data', () => ({
  getWidgetWeather: vi.fn(),
  publishedWidgetPlaces: vi.fn(),
  searchedWidgetPlace: vi.fn(),
}))
vi.mock('@/components/LocalSky/widgets/WidgetBuilder', () => ({ default: () => null }))
vi.mock('@/components/LocalSky/widgets/WeatherWidget', () => ({ default: () => null }))

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllEnvs()
})

describe('widget feature availability', () => {
  it('defaults off and allows admin opt-in unless the environment forces widgets off', () => {
    vi.stubEnv('LOCALSKY_WIDGETS_ENABLED', undefined)
    expect(widgetsEnabled()).toBe(false)
    expect(widgetsEnabled({ widgetsEnabled: true })).toBe(true)
    expect(widgetsEnabled({ widgetsEnabled: false })).toBe(false)
    vi.stubEnv('LOCALSKY_WIDGETS_ENABLED', 'true')
    expect(widgetsEnabled()).toBe(false)
    expect(widgetsEnabled({ widgetsEnabled: null })).toBe(false)
    expect(widgetsEnabled({ widgetsEnabled: false })).toBe(false)
    expect(widgetsEnabled({ widgetsEnabled: true })).toBe(true)
    vi.stubEnv('LOCALSKY_WIDGETS_ENABLED', 'false')
    expect(widgetsEnabled({ widgetsEnabled: true })).toBe(false)
  })

  it('does not initialize Payload when the environment disables widgets', async () => {
    vi.stubEnv('LOCALSKY_WIDGETS_ENABLED', 'false')
    expect(await getWidgetsEnabled()).toBe(false)
    expect(getPayload).not.toHaveBeenCalled()
  })

  it('reads current public settings with access controls', async () => {
    vi.stubEnv('LOCALSKY_WIDGETS_ENABLED', 'true')
    const findGlobal = vi
      .fn()
      .mockResolvedValueOnce({ widgetsEnabled: false })
      .mockResolvedValueOnce({})
    const payload = { findGlobal } as unknown as Payload
    expect(await getWidgetsEnabled(payload)).toBe(false)
    expect(await getWidgetsEnabled(payload)).toBe(false)
    expect(findGlobal).toHaveBeenCalledWith({ slug: 'localsky-settings', overrideAccess: false })
  })

  it.each(['environment', 'admin', 'unset environment', 'missing admin setting'])(
    'blocks all widget entry points when disabled by %s',
    async (source) => {
      vi.stubEnv(
        'LOCALSKY_WIDGETS_ENABLED',
        source === 'unset environment' ? undefined : source === 'environment' ? 'false' : 'true',
      )
      vi.mocked(getPayload).mockResolvedValue({
        findGlobal: vi
          .fn()
          .mockResolvedValue(source === 'missing admin setting' ? {} : { widgetsEnabled: false }),
      } as unknown as Payload)
      await expect(BuilderPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
        'NEXT_NOT_FOUND',
      )
      await expect(
        EmbedPage({
          params: Promise.resolve({ slug: 'test-town' }),
          searchParams: Promise.resolve({}),
        }),
      ).rejects.toThrow('NEXT_NOT_FOUND')
      const response = await GET(
        new NextRequest('https://localsky.example/api/localsky/widget-weather?location=test-town'),
      )
      expect(response.status).toBe(404)
      expect(response.headers.get('Cache-Control')).toBe('no-store')
      expect(getWidgetWeather).not.toHaveBeenCalled()
      expect(publishedWidgetPlaces).not.toHaveBeenCalled()
      if (source === 'environment') expect(getPayload).not.toHaveBeenCalled()
    },
  )

  it.each([undefined, 'true'])(
    'serves admin-enabled widget pages and API with environment %s',
    async (env) => {
      vi.stubEnv('LOCALSKY_WIDGETS_ENABLED', env)
      vi.mocked(getPayload).mockResolvedValue({
        findGlobal: vi.fn().mockResolvedValue({ widgetsEnabled: true }),
      } as unknown as Payload)
      vi.mocked(publishedWidgetPlaces).mockResolvedValue([])
      vi.mocked(getWidgetWeather).mockResolvedValue({ place: { slug: 'test-town' } } as never)
      expect(await BuilderPage({ searchParams: Promise.resolve({}) })).toBeTruthy()
      expect(
        await EmbedPage({
          params: Promise.resolve({ slug: 'test-town' }),
          searchParams: Promise.resolve({}),
        }),
      ).toBeTruthy()
      const response = await GET(
        new NextRequest('https://localsky.example/api/localsky/widget-weather?location=test-town'),
      )
      expect(response.status).toBe(200)
      expect(response.headers.get('Cache-Control')).toBe('no-store')
      expect(getWidgetWeather).toHaveBeenCalledWith('test-town', undefined, false)
      vi.mocked(getPayload).mockResolvedValue({
        findGlobal: vi.fn().mockResolvedValue({ widgetsEnabled: false }),
      } as unknown as Payload)
      const disabled = await GET(
        new NextRequest('https://localsky.example/api/localsky/widget-weather?location=test-town'),
      )
      expect(disabled.status).toBe(404)
    },
  )
})
