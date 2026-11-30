import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'

interface DialogProps {
  title: string
  eyebrow?: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
  className?: string
}

export function Dialog({ title, eyebrow, children, onClose, wide = false, className = '' }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const element = dialog.current
    const launcher = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (element && !element.open) element.showModal()
    element?.querySelector<HTMLElement>('[data-dialog-autofocus]')?.focus()
    return () => {
      if (element?.open) element.close()
      document.body.style.overflow = previousOverflow
      if (launcher?.isConnected && !document.querySelector('dialog[open]')) launcher.focus()
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      className={`dialog-frame${wide ? ' dialog-frame--wide' : ''} ${className}`}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onKeyDownCapture={(event) => {
        // Search inputs otherwise consume the first Escape to clear their value.
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose() }
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const rect = event.currentTarget.getBoundingClientRect()
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose()
      }}
    >
      <div className="dialog-heading">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h2 id={titleId}>{title}</h2>
        </div>
        <button type="button" className="icon-button dialog-close" aria-label="Close dialog" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  )
}
