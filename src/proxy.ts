import { NextResponse } from 'next/server'
// LocalSky is public. Authentication belongs to account routes and Payload access controls.
export function proxy() {
  return NextResponse.next()
}
export const config = { matcher: '/:path*' }
