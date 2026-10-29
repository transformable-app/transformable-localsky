import { createHmac, timingSafeEqual } from 'node:crypto'
import type { PayloadRequest, Where } from 'payload'

export const personalLocationsCookie = 'localsky-personal-places'
const lifetime = 90 * 24 * 60 * 60
export function guestLocationIDs(headers: Headers, secret: string): string[] {
  try {
    const token = headers
      .get('cookie')
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${personalLocationsCookie}=`))
      ?.slice(personalLocationsCookie.length + 1)
    if (!token || token.length > 4000) return []
    const [encoded, signature] = token.split('.')
    const expected = createHmac('sha256', secret)
      .update(`localsky-personal:${encoded}`)
      .digest('base64url')
    if (
      !signature ||
      signature.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    )
      return []
    const data = JSON.parse(Buffer.from(encoded, 'base64url').toString()) as {
      ids: unknown
      expires: number
    }
    if (data.expires <= Date.now() || !Array.isArray(data.ids)) return []
    return data.ids
      .filter((id): id is string => typeof id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(id))
      .slice(-40)
  } catch {
    return []
  }
}
export function personalLocationCookie(headers: Headers, id: string, secret: string) {
  const ids = [...new Set([...guestLocationIDs(headers, secret), id])].slice(-40)
  const encoded = Buffer.from(
    JSON.stringify({ ids, expires: Date.now() + lifetime * 1000 }),
  ).toString('base64url')
  const signature = createHmac('sha256', secret)
    .update(`localsky-personal:${encoded}`)
    .digest('base64url')
  return {
    name: personalLocationsCookie,
    value: `${encoded}.${signature}`,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: lifetime,
  }
}
export function visibleLocations(req: PayloadRequest): Where {
  const guestIDs = guestLocationIDs(req.headers, req.payload.secret)
  return {
    or: [
      { status: { equals: 'published' } },
      ...(req.user ? [{ personalUsers: { in: [req.user.id] } }] : []),
      ...(guestIDs.length ? [{ id: { in: guestIDs } }] : []),
    ],
  }
}
