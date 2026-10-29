import { getWidgetsEnabled } from '@/lib/localsky/widget-feature'
import { NextRequest, NextResponse } from 'next/server'
import { getWidgetWeather } from '@/lib/localsky/widget-data'
import { validWidgetSlug } from '@/lib/localsky/widget'

export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest) {
  try {
    if (!(await getWidgetsEnabled()))
      return NextResponse.json(
        { error: 'Not found.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      )
    const slug = request.nextUrl.searchParams.get('location') || ''
    if (!validWidgetSlug(slug))
      return NextResponse.json({ error: 'Invalid location.' }, { status: 400 })
    const data = await getWidgetWeather(
      slug,
      undefined,
      request.nextUrl.searchParams.get('layout') === 'stream',
    )
    if (!data)
      return NextResponse.json(
        { error: 'Location unavailable.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      )
    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch {
    return NextResponse.json(
      { error: 'Weather is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
