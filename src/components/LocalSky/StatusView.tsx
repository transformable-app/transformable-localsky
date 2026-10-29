import Link from 'next/link'
import LocalSkyBrand from './LocalSkyBrand'
import type { ReactNode } from 'react'
import './status-view.css'

export default function StatusView({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="status-view">
      <main>
        <Link className="status-view-brand" href="/">
          <LocalSkyBrand />
        </Link>
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  )
}
