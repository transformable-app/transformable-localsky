import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { GeistSans } from 'geist/font/sans'
import './globals.css'
import '@/components/LocalSky/localsky.css'

export const metadata: Metadata = {
  title: { default: 'LocalSky', template: '%s · LocalSky' },
  description:
    'Local cameras, current conditions, and US forecasts from the National Weather Service.',
  icons: { icon: '/favicon.svg' },
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <body>{children}</body>
    </html>
  )
}
