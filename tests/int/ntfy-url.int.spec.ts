import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import type { RequestOptions } from 'node:https'
import { normalizeNtfyURL } from '@/lib/localsky/ntfy-url'
import {
  configuredNtfyTarget,
  publicNtfyAddress,
  publishNtfy,
  subscriptionNtfyURL,
} from '@/lib/localsky/ntfy-delivery'

const mocks = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }))
vi.mock('node:dns/promises', () => ({ default: { lookup: mocks.lookup }, lookup: mocks.lookup }))
vi.mock('node:https', () => ({ default: { request: mocks.request }, request: mocks.request }))
vi.mock('node:http', () => ({ default: { request: mocks.request }, request: mocks.request }))

beforeEach(() => {
  mocks.lookup.mockReset().mockResolvedValue([{ address: '93.184.216.34', family: 4 }])
  mocks.request
    .mockReset()
    .mockImplementation(
      (
        _url: URL,
        _options: RequestOptions,
        callback: (response: {
          statusCode: number
          resume: () => void
          on: ReturnType<typeof vi.fn>
        }) => void,
      ) => {
        callback({ statusCode: 200, resume: vi.fn(), on: vi.fn() })
        return { on: vi.fn(), end: vi.fn() }
      },
    )
  vi.stubEnv('NTFY_URL', 'https://ntfy.sh')
  vi.stubEnv('NTFY_TOKEN', 'deployment-secret')
})
afterEach(() => vi.unstubAllEnvs())

const notification = (url = 'https://notify.example.com/my-channel') => ({
  url,
  title: 'NWS warning',
  message: 'Weather alert',
  sourceURL: 'https://www.weather.gov/',
  onDispatch: vi.fn().mockResolvedValue(undefined),
})

describe('ntfy server and channel URL', () => {
  it('normalizes the server, optional base path, port, and channel in one value', () => {
    expect(normalizeNtfyURL(' https://NOTIFY.example.com/ntfy/my-channel/ ')).toBe(
      'https://notify.example.com/ntfy/my-channel',
    )
    expect(normalizeNtfyURL('http://notify.example.com:8080/my-channel')).toBe(
      'http://notify.example.com:8080/my-channel',
    )
  })
  it.each([
    'https://ntfy.sh',
    'https://ntfy.sh/',
    'ftp://ntfy.sh/channel',
    'https://user:pass@ntfy.sh/channel',
    'https://ntfy.sh/channel?token=secret',
    'https://ntfy.sh/channel#hash',
    'https://ntfy.sh/invalid%2Fchannel',
  ])('rejects an incomplete or ambiguous destination: %s', (url) => {
    expect(normalizeNtfyURL(url)).toBeNull()
  })
  it('reads saved full URLs and preserves old topic-only destinations', () => {
    expect(
      subscriptionNtfyURL({ ntfyURL: 'https://custom.example.com/my-channel', ntfyTopic: 'old' }),
    ).toBe('https://custom.example.com/my-channel')
    vi.stubEnv('NTFY_URL', 'https://configured.example.com/ntfy/')
    expect(subscriptionNtfyURL({ ntfyTopic: 'old' })).toBe(
      'https://configured.example.com/ntfy/old',
    )
  })
})

describe('ntfy URL delivery', () => {
  it('posts to the exact user URL and pins the validated DNS answer', async () => {
    const args = notification()
    await publishNtfy(args)
    expect(args.onDispatch).toHaveBeenCalledOnce()
    expect(mocks.request.mock.calls[0][0].toString()).toBe(args.url)
    const options = mocks.request.mock.calls[0][1] as RequestOptions
    expect(options.headers).not.toHaveProperty('authorization')
    const callback = vi.fn()
    options.lookup!('notify.example.com', { all: true }, callback)
    expect(callback).toHaveBeenCalledWith(null, [{ address: '93.184.216.34', family: 4 }])
    expect(mocks.lookup).toHaveBeenCalledOnce()
  })
  it('sends the deployment token only to its configured origin and base path', async () => {
    vi.stubEnv('NTFY_URL', 'https://configured.example.com/ntfy')
    await publishNtfy(notification('https://configured.example.com/ntfy/my-channel'))
    expect(mocks.request.mock.calls[0][1].headers.authorization).toBe('Bearer deployment-secret')
    await publishNtfy(notification('https://configured.example.com/other/channel'))
    expect(mocks.request.mock.calls[1][1].headers.authorization).toBeUndefined()
    expect(configuredNtfyTarget('https://configured.example.com.evil.test/ntfy/channel')).toBe(
      false,
    )
  })
  it.each([
    '127.0.0.1',
    '10.0.0.1',
    '169.254.169.254',
    '192.168.1.1',
    '::1',
    '::ffff:127.0.0.1',
    'fc00::1',
    'fe80::1',
  ])('rejects private/reserved destinations before dispatch: %s', async (address) => {
    expect(publicNtfyAddress(address)).toBe(false)
    mocks.lookup.mockResolvedValue([{ address, family: address.includes(':') ? 6 : 4 }])
    const args = notification()
    await expect(publishNtfy(args)).rejects.toThrow('public network address')
    expect(args.onDispatch).not.toHaveBeenCalled()
    expect(mocks.request).not.toHaveBeenCalled()
  })
  it('allows a private server only when configured by the administrator', async () => {
    vi.stubEnv('NTFY_URL', 'http://192.168.1.10:8080')
    await publishNtfy(notification('http://192.168.1.10:8080/my-channel'))
    expect(mocks.request).toHaveBeenCalledOnce()
  })
  it('does not follow a redirect to a different destination', async () => {
    mocks.request.mockImplementation(
      (
        _url: URL,
        _options: RequestOptions,
        callback: (response: {
          statusCode: number
          resume: () => void
          on: ReturnType<typeof vi.fn>
        }) => void,
      ) => {
        callback({ statusCode: 302, resume: vi.fn(), on: vi.fn() })
        return { on: vi.fn(), end: vi.fn() }
      },
    )
    await expect(publishNtfy(notification())).rejects.toThrow('ntfy returned 302')
    expect(mocks.request).toHaveBeenCalledOnce()
  })
})
