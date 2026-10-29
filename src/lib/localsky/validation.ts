export function youtubeID(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const input = value.trim()
  if (/^[\w-]{11}$/.test(input)) return input
  try {
    const url = new URL(input)
    if (url.protocol !== 'https:') return null
    const host = url.hostname.replace(/^www\./, '')
    const id =
      host === 'youtu.be'
        ? url.pathname.slice(1)
        : ['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)
          ? url.searchParams.get('v') ||
            url.pathname.match(/^\/(?:live|embed)\/([\w-]{11})\/?$/)?.[1]
          : null
    return id && /^[\w-]{11}$/.test(id) ? id : null
  } catch {
    return null
  }
}
export const validPoint = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every(Number.isFinite) &&
  Math.abs(value[0]) <= 180 &&
  Math.abs(value[1]) <= 90
export function distanceMiles(a: number[], b: number[]): number {
  const r = Math.PI / 180
  const d =
    Math.sin(((b[1] - a[1]) * r) / 2) ** 2 +
    Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2
  return 3958.8 * 2 * Math.atan2(Math.sqrt(d), Math.sqrt(1 - d))
}
export function palette(condition: string): string {
  if (/snow|sleet|ice/i.test(condition)) return 'snow'
  if (/thunder|storm/i.test(condition)) return 'storm'
  if (/rain|shower|drizzle/i.test(condition)) return 'rain'
  if (/fog|haze|mist/i.test(condition)) return 'fog'
  if (/partly|mostly sunny/i.test(condition)) return 'partly-sunny'
  if (/cloud|overcast/i.test(condition)) return 'cloudy'
  if (/sun|clear/i.test(condition)) return 'sunny'
  return 'neutral'
}
