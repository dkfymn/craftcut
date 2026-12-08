import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '../lib/utils'

export function Keycap({ children, className }: { children: ReactNode; className?: string }): ReactNode {
  return <kbd className={cn('cc-keycap tnum font-mono', className)}>{children}</kbd>
}

export function Tip({
  label,
  children,
  side = 'bottom'
}: {
  label: string
  children: ReactNode
  side?: 'bottom' | 'top'
}): ReactNode {
  return (
    <span className="tooltip inline-flex" data-tip={label} style={side === 'top' ? { position: 'relative' } : undefined}>
      {children}
    </span>
  )
}

export function Field({
  label,
  children,
  hint
}: {
  label: string
  children: ReactNode
  hint?: string
}): ReactNode {
  return (
    <label className="flex flex-col gap-2">
      <span className="cc-label">{label}</span>
      {children}
      {hint ? <span className="text-[12px] text-mist-500">{hint}</span> : null}
    </label>
  )
}

export function NumField({
  label,
  value,
  min,
  max,
  step,
  suffix,
  precision = 2,
  compact = false,
  onChange
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  suffix?: string
  precision?: number
  compact?: boolean
  onChange: (v: number) => void
}): ReactNode {
  const p = Math.pow(10, precision)
  const input = (
    <input
      type="number"
      className={cn('cc-field tnum font-mono text-right', compact ? 'h-8 min-w-0 flex-1' : 'w-20')}
      value={Number.isFinite(value) ? Math.round(value * p) / p : 0}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        const n = Number(e.target.value)
        if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)))
      }}
    />
  )
  if (compact) {
    return (
      <label className="flex min-w-0 flex-col gap-1">
        <span className="cc-label truncate">{label}</span>
        <span className="flex items-center gap-1">
          {input}
          {suffix ? <span className="shrink-0 text-[12px] text-mist-500">{suffix}</span> : null}
        </span>
      </label>
    )
  }
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="cc-label">{label}</span>
      <span className="flex items-center gap-1">
        {input}
        {suffix ? <span className="w-6 text-[12px] text-mist-500">{suffix}</span> : null}
      </span>
    </label>
  )
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  format,
  onChange
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  format?: (v: number) => string
  onChange: (v: number) => void
}): ReactNode {
  return (
    <label className="block">
      <span className="mb-1 flex items-center justify-between">
        <span className="cc-label">{label}</span>
        <span className="tnum font-mono text-[12px] text-mist-300">{format ? format(value) : value.toFixed(2)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

export function Seg<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: Array<{ id: T; label: ReactNode }>
  onChange: (v: T) => void
}): ReactNode {
  return (
    <div className="flex gap-1 rounded-[10px] border border-line bg-shell p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={cn('cc-tab flex-1 text-center', value === o.id && 'active')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Section({
  title,
  right,
  children
}: {
  title: string
  right?: ReactNode
  children: ReactNode
}): ReactNode {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-medium text-mist-100">{title}</span>
        {right}
      </div>
      {children}
    </section>
  )
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 'w-[560px]'
}: {
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: string
}): ReactNode {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-6" onMouseDown={onClose}>
      <div
        className={cn('cc-panel max-h-[88vh] overflow-hidden rounded-2xl', width)}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <div className="text-[15px] font-medium text-mist-100">{title}</div>
            {subtitle ? <div className="mt-0.5 text-[12px] text-mist-500">{subtitle}</div> : null}
          </div>
          <button className="cc-icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
        <div className="cc-scroll max-h-[72vh] overflow-y-auto p-5">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-line px-5 py-4">{footer}</div> : null}
      </div>
    </div>
  )
}
