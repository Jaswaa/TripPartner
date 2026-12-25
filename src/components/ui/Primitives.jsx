import { useEffect } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

export function SectionHeading({ eyebrow, title, subtitle, accentColor = 'text-[#FF9F43]', className = '' }) {
  return (
    <div className={className}>
      {eyebrow && (
        <p className={`text-xs font-bold uppercase tracking-[0.2em] ${accentColor}`}>
          {eyebrow}
        </p>
      )}
      <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#F1F5F9] sm:text-3xl lg:text-[2.15rem]">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#94A3B8] sm:text-[0.95rem]">
          {subtitle}
        </p>
      )}
    </div>
  )
}

export function StatusNotice({ tone = 'info', children, className = '' }) {
  const styles = {
    success: {
      wrap: 'border-[#4ADE80]/30 bg-[#4ADE80]/10 text-[#BBF7D0]',
      icon: CheckCircle2,
      iconColor: 'text-[#4ADE80]',
      role: 'status',
    },
    warning: {
      wrap: 'border-[#FBBF24]/30 bg-[#FBBF24]/10 text-[#FDE68A]',
      icon: AlertCircle,
      iconColor: 'text-[#FBBF24]',
      role: 'status',
    },
    error: {
      wrap: 'border-[#FB7185]/35 bg-[#FB7185]/10 text-[#FECDD3]',
      icon: AlertCircle,
      iconColor: 'text-[#FB7185]',
      role: 'alert',
    },
    info: {
      wrap: 'border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#BAE6FD]',
      icon: Info,
      iconColor: 'text-[#38BDF8]',
      role: 'status',
    },
  }
  const meta = styles[tone] || styles.info
  const Icon = meta.icon

  return (
    <div
      role={meta.role}
      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm leading-5 ${meta.wrap} ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.iconColor}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape' && !busy) {
        onCancel?.()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [busy, onCancel, open])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#060A14]/80 p-4 backdrop-blur-sm"
      onClick={() => { if (!busy) onCancel?.() }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        onClick={(event) => event.stopPropagation()}
        className="tp-animate-scale-in relative w-full max-w-md rounded-2xl border border-[#334155] bg-[#172337] p-6 shadow-2xl shadow-black/50"
      >
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          aria-label="Close dialog"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-[#94A3B8] transition hover:bg-[#1E2D45] hover:text-[#F1F5F9]"
        >
          <X className="h-4 w-4" />
        </button>
        <h3 id="confirm-dialog-title" className="pr-8 font-display text-lg font-bold text-[#F1F5F9]">
          {title}
        </h3>
        <p id="confirm-dialog-desc" className="mt-2 text-sm leading-6 text-[#94A3B8]">
          {description}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="tp-btn-press rounded-xl border border-[#334155] bg-[#10192B] px-4 py-2.5 text-sm font-semibold text-[#F1F5F9] hover:border-[#475569] hover:bg-[#1E2D45] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`tp-btn-press rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-wait disabled:opacity-60 ${
              destructive
                ? 'bg-[#FB7185] text-[#0B1120] hover:bg-[#FDA4AF]'
                : 'bg-[#FF9F43] text-[#0B1120] hover:bg-[#FFB366]'
            }`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
