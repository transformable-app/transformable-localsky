import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import type { AlertSubscription } from '@/payload-types'
import { normalizeNtfyURL } from './ntfy-url'

const blockedIPv4 = new BlockList()
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  blockedIPv4.addSubnet(address, prefix, 'ipv4')
const globalIPv6 = new BlockList()
globalIPv6.addSubnet('2000::', 3, 'ipv6')
const blockedIPv6 = new BlockList()
blockedIPv6.addSubnet('2001:db8::', 32, 'ipv6')
blockedIPv6.addSubnet('2001::', 32, 'ipv6')
blockedIPv6.addSubnet('2002::', 16, 'ipv6')

export const publicNtfyAddress = (address: string): boolean =>
  isIP(address) === 4
    ? !blockedIPv4.check(address, 'ipv4')
    : isIP(address) === 6 &&
      globalIPv6.check(address, 'ipv6') &&
      !blockedIPv6.check(address, 'ipv6')

export function configuredNtfyTarget(value: string): boolean {
  try {
    const target = new URL(value)
    const configured = new URL(process.env.NTFY_URL || 'https://ntfy.sh')
    const basePath = configured.pathname.replace(/\/+$/, '')
    return (
      target.origin === configured.origin &&
      target.pathname.slice(0, target.pathname.lastIndexOf('/')) === basePath
    )
  } catch {
    return false
  }
}

/** Read legacy topics until the owner saves the full URL in the new field. */
export function subscriptionNtfyURL(
  subscription: Pick<AlertSubscription, 'ntfyURL' | 'ntfyTopic'>,
): string | null {
  if (subscription.ntfyURL) return normalizeNtfyURL(subscription.ntfyURL)
  if (!subscription.ntfyTopic || !/^[A-Za-z0-9_-]{1,64}$/.test(subscription.ntfyTopic)) return null
  return normalizeNtfyURL(
    `${(process.env.NTFY_URL || 'https://ntfy.sh').replace(/\/+$/, '')}/${subscription.ntfyTopic}`,
  )
}

export class NtfyDeliveryRejected extends Error {}

export async function publishNtfy(args: {
  url: string
  title: string
  message: string
  sourceURL: string
  onDispatch: () => Promise<void>
}): Promise<void> {
  const normalized = normalizeNtfyURL(args.url)
  if (!normalized) throw new NtfyDeliveryRejected('Enter a full ntfy server URL and channel.')
  const url = new URL(normalized)
  const trusted = configuredNtfyTarget(normalized)
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  // Resolve once and pin the connection to the validated address. Checking DNS
  // and then using fetch would allow a second lookup to resolve internally.
  const addresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await lookup(hostname, { all: true })
  if (
    !addresses.length ||
    (!trusted && addresses.some(({ address }) => !publicNtfyAddress(address)))
  )
    throw new NtfyDeliveryRejected('The ntfy server must resolve to a public network address.')
  const address = addresses[0]
  const headers: Record<string, string> = {
    'content-type': 'text/plain; charset=utf-8',
    title: args.title,
    click: args.sourceURL,
  }
  if (trusted && process.env.NTFY_TOKEN) headers.authorization = `Bearer ${process.env.NTFY_TOKEN}`
  await args.onDispatch()
  await new Promise<void>((resolve, reject) => {
    const request = url.protocol === 'https:' ? httpsRequest : httpRequest
    const req = request(
      url,
      {
        method: 'POST',
        headers,
        agent: false,
        signal: AbortSignal.timeout(10000),
        // Keep the URL hostname for Host/SNI while using the vetted DNS answer.
        lookup: (_host, options, callback) => {
          if (typeof options === 'object' && options.all)
            callback(null, [{ address: address.address, family: address.family }])
          else callback(null, address.address, address.family)
        },
      },
      (response) => {
        response.on('error', reject)
        response.resume()
        const status = response.statusCode || 0
        if (status < 200 || status >= 300)
          reject(new NtfyDeliveryRejected(`ntfy returned ${status}.`))
        else resolve()
      },
    )
    req.on('error', reject)
    req.end(args.message)
  })
}
