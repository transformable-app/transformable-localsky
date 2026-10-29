'use client'

import type { User } from '@/payload-types'

import { useAuth, useConfig } from '@payloadcms/ui'
import { ExternalLink } from 'lucide-react'
import React from 'react'

const circleStyle: React.CSSProperties = {
  alignItems: 'center',
  border: '1px solid var(--theme-elevation-250)',
  borderRadius: '9999px',
  color: 'var(--theme-text)',
  display: 'inline-flex',
  height: 32,
  justifyContent: 'center',
  width: 32,
}

const AdminAvatar: React.FC = () => {
  const { user } = useAuth<User>()
  const {
    config: { serverURL },
  } = useConfig()
  const siteURL = process.env.NEXT_PUBLIC_SERVER_URL || serverURL || '/'
  const initial = (user?.name || user?.email || '').trim().charAt(0).toUpperCase() || 'U'

  const openSite = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    window.open(siteURL, '_blank', 'noopener,noreferrer')
  }

  return (
    <span style={{ alignItems: 'center', display: 'inline-flex', gap: 8 }}>
      <button
        aria-label={`Open live site: ${siteURL}`}
        onClick={openSite}
        style={{ ...circleStyle, background: 'transparent', cursor: 'pointer', padding: 0 }}
        title="Open live site"
        type="button"
      >
        <ExternalLink aria-hidden="true" size={16} strokeWidth={2} />
      </button>
      <span
        aria-label="Account"
        style={{
          ...circleStyle,
          background: 'var(--theme-elevation-150)',
          fontSize: '0.75rem',
          fontWeight: 600,
          overflow: 'hidden',
          textTransform: 'uppercase',
        }}
      >
        {initial}
      </span>
    </span>
  )
}

export default AdminAvatar
