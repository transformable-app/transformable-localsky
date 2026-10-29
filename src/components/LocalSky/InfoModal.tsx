'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import './info-modal.css'

export default function InfoModal({
  label,
  title,
  children,
}: {
  label: string
  title: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const titleID = useId()
  useEffect(() => {
    const element = dialog.current
    if (!element || !open) return
    const previousOverflow = document.body.style.overflow
    element.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = previousOverflow
    }
  }, [open])
  return (
    <>
      <button
        type="button"
        className="info-trigger"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        className="info-modal"
        aria-labelledby={titleID}
        onKeyDown={(event) => event.stopPropagation()}
        onCancel={(event) => {
          event.preventDefault()
          setOpen(false)
        }}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false)
        }}
      >
        <div className="info-modal-inner">
          <header className="info-modal-header">
            <div>
              <h2 id={titleID}>{title}</h2>
            </div>
            <button
              type="button"
              className="info-modal-close"
              aria-label={`Close ${title}`}
              onClick={() => setOpen(false)}
            >
              <X size={20} aria-hidden />
            </button>
          </header>
          <div className="info-modal-content">{children}</div>
        </div>
      </dialog>
    </>
  )
}
