/** Browser-safe normalization shared by the form, collection, and route. */
export function normalizeNtfyURL(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null
  try {
    const url = new URL(value.trim())
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return null
    url.pathname = url.pathname.replace(/\/+$/, '')
    const topic = url.pathname.split('/').pop() || ''
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(topic)) return null
    return url.toString()
  } catch {
    return null
  }
}
