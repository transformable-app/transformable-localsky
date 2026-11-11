import { createHash } from 'node:crypto'
import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSideURL } from '@/utilities/getURL'
import { registrationContext } from '@/lib/localsky/access'
import { getWeather } from '@/lib/localsky/weather'
import { getRadarTimeline } from '@/lib/localsky/radar'
import {
  LocationSubmissionError,
  searchUSLocations,
  submitUSLocation,
} from '@/lib/localsky/location-submissions'
import { personalLocationCookie } from '@/lib/localsky/personal-locations'
import { normalizeNtfyURL } from '@/lib/localsky/ntfy-url'
import {
  AlertEmailError,
  consumeAlertEmailToken,
  requestAlertConfirmation,
} from '@/lib/localsky/email-alerts'

export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params
  if (action === 'location-search') {
    try {
      return NextResponse.json(
        { results: await searchUSLocations(request.nextUrl.searchParams.get('query')) },
        { headers: { 'Cache-Control': 'public, s-maxage=300' } },
      )
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'Search unavailable.' },
        { status: error instanceof LocationSubmissionError ? error.status : 503 },
      )
    }
  }
  if (action !== 'weather' && action !== 'radar')
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  const req = await createLocalReq(
    { user: user || undefined, req: { headers: request.headers } },
    payload,
  )
  const slug = request.nextUrl.searchParams.get('location') || ''
  if (!/^[a-z0-9-]{1,100}$/.test(slug))
    return NextResponse.json({ error: 'Invalid place' }, { status: 400 })
  const places = await payload.find({
    collection: 'locations',
    req,
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    overrideAccess: false,
  })
  const place = places.docs[0]
  if (!place) return NextResponse.json({ error: 'Place unavailable' }, { status: 404 })
  if (action === 'radar') {
    try {
      return NextResponse.json(
        await getRadarTimeline(
          place.coordinates[0],
          place.coordinates[1],
          request.nextUrl.searchParams.get('source') === 'iem',
        ),
        {
          headers: {
            'Cache-Control':
              place.status === 'published' ? 'public, s-maxage=300' : 'private, no-store',
          },
        },
      )
    } catch {
      return NextResponse.json(
        { error: 'Radar is temporarily unavailable for this place.' },
        { status: 503 },
      )
    }
  }
  return NextResponse.json(await getWeather(place.coordinates[0], place.coordinates[1]), {
    headers: {
      'Cache-Control': place.status === 'published' ? 'public, s-maxage=60' : 'private, no-store',
    },
  })
}
export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params
  // All mutations are same-origin. Use a configured canonical origin, not client Host headers.
  if (action === 'seed') return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (request.headers.get('origin') !== new URL(getServerSideURL()).origin)
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 })
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  const req = await createLocalReq(
    { user: user || undefined, req: { headers: request.headers } },
    payload,
  )
  try {
    const raw = await request.text()
    if (raw.length > 16000)
      return NextResponse.json({ error: 'Request too large' }, { status: 413 })
    const data = JSON.parse(raw) as Record<string, unknown>
    if (action === 'confirm-email' || action === 'unsubscribe') {
      const message = await consumeAlertEmailToken(
        req,
        data.token,
        action === 'confirm-email' ? 'confirm' : 'unsubscribe',
      )
      return NextResponse.json({ ok: true, message })
    }
    if (action === 'location-search' || action === 'submit-location') {
      // Hash transport-provided IPs; never persist raw addresses. Without a proxy IP,
      // anonymous requests share a small throttle. The proxy must replace forwarded headers.
      const actor =
        user?.id || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'public'
      const windowMs = action === 'location-search' ? 3000 : 10000
      const key = createHash('sha256')
        .update(`${action}:${actor}:${Math.floor(Date.now() / windowMs)}`)
        .digest('hex')
      const previous = await payload.find({
        collection: 'rate-limits',
        where: { key: { equals: key } },
        limit: 1,
        depth: 0,
        req,
        overrideAccess: true,
      })
      if (previous.docs.length)
        return NextResponse.json(
          { error: 'Please wait a few seconds before trying again.' },
          { status: 429 },
        )
      try {
        await payload.create({
          collection: 'rate-limits',
          data: { key, expiresAt: new Date(Date.now() + windowMs).toISOString() },
          req,
          overrideAccess: true,
        })
      } catch (error) {
        const concurrent = await payload.find({
          collection: 'rate-limits',
          where: { key: { equals: key } },
          limit: 1,
          depth: 0,
          req,
          overrideAccess: true,
        })
        if (!concurrent.docs.length) throw error
        return NextResponse.json(
          { error: 'Please wait a few seconds before trying again.' },
          { status: 429 },
        )
      }
      if (action === 'location-search')
        return NextResponse.json({ results: await searchUSLocations(data.query) })
      const result = await submitUSLocation(payload, req, data.locationID)
      const response = NextResponse.json(result)
      if (!user)
        response.cookies.set(
          personalLocationCookie(request.headers, result.locationID, payload.secret),
        )
      return response
    }
    if (action === 'register') {
      if (process.env.LOCALSKY_SIGNUP_ENABLED !== 'true')
        return NextResponse.json({ error: 'Registration is not open yet.' }, { status: 403 })
      if (
        typeof data.email !== 'string' ||
        data.email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) ||
        typeof data.password !== 'string' ||
        data.password.length < 12 ||
        data.password.length > 128
      )
        return NextResponse.json(
          { error: 'Enter an email and a password of 12–128 characters.' },
          { status: 400 },
        )
      // Shared database uniqueness bounds registration attempts per address across instances.
      const key = createHash('sha256')
        .update(`${data.email.trim().toLowerCase()}:${Math.floor(Date.now() / 600000)}`)
        .digest('hex')
      try {
        await payload.create({
          collection: 'rate-limits',
          data: { key, expiresAt: new Date(Date.now() + 600000).toISOString() },
          overrideAccess: true,
          req,
        })
      } catch {
        return NextResponse.json({ error: 'Please wait before trying again.' }, { status: 429 })
      }
      req.context[registrationContext] = true
      await payload.create({
        collection: 'users',
        data: {
          email: data.email.trim().toLowerCase(),
          password: data.password,
          name: typeof data.name === 'string' ? data.name.slice(0, 100) : undefined,
        },
        req,
        overrideAccess: false,
      })
      return NextResponse.json({ ok: true })
    }
    if (!user) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
    if (action === 'preferences') {
      const existing = await payload.find({
        collection: 'preferences',
        where: { owner: { equals: user.id } },
        req,
        overrideAccess: false,
        depth: 0,
        limit: 1,
      })
      const changes = {
        places: Array.isArray(data.places)
          ? data.places.slice(0, 20).map((value) => {
              const p: Record<string, unknown> =
                typeof value === 'object' && value
                  ? (value as Record<string, unknown>)
                  : { location: value }
              return {
                location: String(p.location),
                camera: typeof p.camera === 'string' && p.camera ? p.camera : null,
                customVideoID: typeof p.customVideoID === 'string' ? p.customVideoID.trim() : null,
              }
            })
          : [],
        defaultLocation:
          typeof data.defaultLocation === 'string' && data.defaultLocation
            ? data.defaultLocation
            : null,
        temperatureUnit: data.temperatureUnit === 'C' ? ('C' as const) : ('F' as const),
        windUnit: data.windUnit === 'km/h' ? ('km/h' as const) : ('mph' as const),
        appearance: data.appearance === 'neutral' ? ('neutral' as const) : ('weather' as const),
        motion: typeof data.motion === 'boolean' ? data.motion : (existing.docs[0]?.motion ?? true),
      }
      const doc = existing.docs[0]
        ? await payload.update({
            collection: 'preferences',
            id: existing.docs[0].id,
            data: changes,
            req,
            overrideAccess: false,
          })
        : await payload.create({
            collection: 'preferences',
            data: { owner: user.id, ...changes },
            req,
            overrideAccess: false,
          })
      return NextResponse.json({ ok: true, id: doc.id })
    }
    if (action === 'alerts') {
      const locations = Array.isArray(data.locations) ? data.locations.slice(0, 20).map(String) : []
      if (!locations.length)
        return NextResponse.json({ error: 'Choose at least one place.' }, { status: 400 })
      const rawNtfyURL = typeof data.ntfyURL === 'string' ? data.ntfyURL.trim() : ''
      const ntfyURL = normalizeNtfyURL(rawNtfyURL)
      const ntfyEnabled = data.ntfyEnabled === true
      const emailEnabled = data.emailEnabled === true
      if ((ntfyEnabled || rawNtfyURL) && !ntfyURL)
        return NextResponse.json(
          { error: 'Enter a full ntfy server/channel URL, such as https://ntfy.sh/my-channel.' },
          { status: 400 },
        )
      if (
        (ntfyEnabled || emailEnabled) &&
        data.events &&
        Array.isArray(data.events) &&
        !data.events.length
      )
        return NextResponse.json({ error: 'Choose at least one alert category.' }, { status: 400 })
      for (const id of locations)
        await payload.findByID({ collection: 'locations', id, req, overrideAccess: false })
      const existing = await payload.find({
        collection: 'alert-subscriptions',
        where: { owner: { equals: user.id } },
        req,
        overrideAccess: false,
        limit: 1,
      })
      const changes = {
        locations,
        events: (Array.isArray(data.events) ? data.events : ['Warning']).filter(
          (v): v is 'Warning' | 'Watch' | 'Advisory' =>
            ['Warning', 'Watch', 'Advisory'].includes(String(v)),
        ),
        enabled: false,
        emailEnabled,
        ntfyEnabled,
        ntfyURL: ntfyURL || '',
      }
      let subscription = existing.docs[0]
        ? await payload.update({
            collection: 'alert-subscriptions',
            id: existing.docs[0].id,
            data: changes,
            req,
            overrideAccess: false,
          })
        : await payload.create({
            collection: 'alert-subscriptions',
            data: { owner: user.id, ...changes },
            req,
            overrideAccess: false,
          })
      const addressNeedsConfirmation = Boolean(
        emailEnabled &&
        user.email &&
        subscription.deliveryEmail &&
        subscription.deliveryEmail !== user.email,
      )
      if (addressNeedsConfirmation && subscription.deliveryStatus === 'confirmed') {
        subscription = await payload.update({
          collection: 'alert-subscriptions',
          id: subscription.id,
          data: { deliveryStatus: 'unconfirmed', confirmedAt: null },
          overrideAccess: true,
          req,
        })
      }
      if (
        emailEnabled &&
        user.email &&
        (subscription.deliveryStatus !== 'confirmed' || subscription.deliveryEmail !== user.email)
      ) {
        const message = await requestAlertConfirmation(req, subscription, user.email)
        return NextResponse.json({ ok: true, message })
      }
      return NextResponse.json({
        ok: true,
        message:
          emailEnabled &&
          (subscription.deliveryStatus !== 'confirmed' || subscription.deliveryEmail !== user.email)
            ? 'Preferences saved. Check your account email to confirm alerts.'
            : 'Alert preferences saved.',
      })
    }
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  } catch (error) {
    if (error instanceof AlertEmailError)
      return NextResponse.json({ error: error.message }, { status: error.status })
    if (error instanceof LocationSubmissionError)
      return NextResponse.json({ error: error.message }, { status: error.status })
    payload.logger.error({ message: `LocalSky ${action} failed` })
    return NextResponse.json(
      {
        error:
          action === 'register'
            ? 'Unable to register. Try signing in or recovering your password.'
            : 'Unable to save. Check your selections and try again.',
      },
      { status: 400 },
    )
  }
}
