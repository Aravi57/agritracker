import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import type { Crop, Op } from './types'
import { useStore } from './store'

export type Values = Record<string, string>
export type Field = {
  name: string; label: string; hint?: string; required?: boolean
  type?: 'text' | 'number' | 'date' | 'select' | 'choice' | 'textarea'
  options?: [value: string, label: string][]
  whole?: boolean; zeroOk?: boolean; max?: number
}

/** Keeps a chosen value only while it is still one of the options on offer. */
function settle(fields: Field[], v: Values): Values {
  const out = { ...v }
  for (const f of fields) {
    if (f.options && !f.options.some(([o]) => o === (v[f.name] ?? ''))) out[f.name] = f.required ? f.options[0]?.[0] ?? '' : ''
  }
  return out
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = before }
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose() }}
      className="mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-2xl bg-white p-0 text-ink open:flex">
      <h2 id={id} tabIndex={-1} autoFocus className="shrink-0 border-b border-line px-4 py-4 text-xl font-bold outline-none">{title}</h2>
      {children}
    </dialog>
  )
}

export function ConfirmButton({ label, confirm, onConfirm, className = 'btn-bad w-full', disabled }: { label: string; confirm: string; onConfirm: () => void; className?: string; disabled?: boolean }) {
  const [armed, setArmed] = useState(false)
  return (
    <button type="button" disabled={disabled} onBlur={() => setArmed(false)}
      className={`${className} ${armed ? '!bg-mace !text-white' : ''}`} onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? confirm : label}
    </button>
  )
}

export function Form({ title, initial, fields, ops, remove, extra, after, onClose }: {
  title: string; initial: Values; fields: (v: Values) => Field[]; ops: (v: Values) => Op[]
  remove?: { ops: Op[]; warn?: string }
  extra?: ReactNode; after?: () => Promise<void>; onClose: () => void
}) {
  const { t, num, apply, toast } = useStore()
  const [raw, setRaw] = useState(initial)
  const [errors, setErrors] = useState<Values>({})
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)
  const uid = useId()
  const v = settle(fields(raw), raw)
  const shown = fields(v)

  async function send(list: Op[], done: string, then?: () => Promise<void>) {
    setBusy(true)
    setFailed('')
    try {
      await apply(list)
    } catch (e) {
      setFailed(t((e as Error).message === 'offline' ? 'errOffline' : 'errSave'))
      return setBusy(false)
    }
    try {
      await then?.()
    } catch (e) {
      setFailed(t((e as Error).message === 'photo_limit' ? 'photoLimit' : 'photoRetry'))
      return setBusy(false)
    }
    toast(done)
    onClose()
  }

  function submit() {
    const bad: Values = {}
    for (const f of shown) {
      const x = (v[f.name] ?? '').trim()
      if (!x) { if (f.required) bad[f.name] = t('required'); continue }
      if (f.type === 'number') {
        const n = Number(x)
        if (!(f.zeroOk ? n >= 0 : n > 0) || (f.whole && !Number.isInteger(n))) bad[f.name] = t('tooSmall')
        else if (f.max !== undefined && n > f.max) bad[f.name] = `${t('tooMuch')} ${num(f.max)}`
      }
    }
    setErrors(bad)
    const first = Object.keys(bad)[0]
    if (first) return document.getElementById(`${uid}-${first}`)?.focus()
    const clean: Values = {}
    for (const f of shown) clean[f.name] = (v[f.name] ?? '').trim()
    void send(ops(clean), t('saved'), after)
  }

  return (
    <Sheet title={title} onClose={() => !busy && onClose()}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit() }} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
          {shown.map((f) => {
            const id = `${uid}-${f.name}`
            const err = errors[f.name]
            const about = err || f.hint ? `${id}-d` : undefined
            const p = {
              id, value: v[f.name] ?? '', 'aria-invalid': !!err, 'aria-describedby': about, className: `field ${err ? '!border-mace' : ''}`,
              onChange: (e: { target: { value: string } }) => setRaw({ ...v, [f.name]: e.target.value }),
            }
            const label = <>{f.label}{!f.required && f.type !== 'choice' && <span className="font-normal text-soft"> ({t('optional')})</span>}</>
            return (
              <div key={f.name}>
                {f.type === 'choice' ? (
                  <fieldset>
                    <legend className="mb-1 font-semibold">{label}</legend>
                    <div className="flex flex-wrap gap-2">
                      {f.options!.map(([o, l]) => (
                        <label key={o} className="btn border border-[#8b9791] bg-white has-checked:border-leaf has-checked:bg-leaf has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-[#1b7bd0]">
                          <input type="radio" name={id} className="sr-only" checked={v[f.name] === o} onChange={() => setRaw({ ...v, [f.name]: o })} />{l}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : (
                  <>
                    <label htmlFor={id} className="mb-1 block font-semibold">{label}</label>
                    {f.type === 'select' ? (
                      <select {...p}>{!f.required && <option value="">{t('none')}</option>}{f.options!.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>
                    ) : f.type === 'textarea' ? <textarea {...p} rows={2} maxLength={1000} className={`${p.className} py-2`} />
                      : <input {...p} type={f.type ?? 'text'} step="any" inputMode={f.type === 'number' ? (f.whole ? 'numeric' : 'decimal') : undefined} maxLength={80} autoComplete="off" />}
                  </>
                )}
                {about && <p id={about} className={`mt-1 text-[15px] ${err ? 'font-semibold text-mace' : 'text-soft'}`}>{err || f.hint}</p>}
              </div>
            )
          })}
          {extra}
          {remove && (
            <div className="border-t border-line pt-4">
              {remove.warn && <p className="sub mb-2">{remove.warn}</p>}
              <ConfirmButton disabled={busy} label={t('delete')} confirm={t('confirmDelete')} onConfirm={() => void send(remove.ops, t('deleted'))} />
            </div>
          )}
        </div>
        <div className="shrink-0 border-t border-line px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {failed && <p role="alert" className="mb-3 rounded-lg bg-mace-soft p-3 font-semibold text-mace">{failed}</p>}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="btn-line" disabled={busy} onClick={onClose}>{t('cancel')}</button>
            <button className="btn-main" disabled={busy}>{busy ? t('saving') : t('save')}</button>
          </div>
        </div>
      </form>
    </Sheet>
  )
}

export function Top({ title, sub, back, action }: { title: string; sub?: string; back?: string; action?: ReactNode }) {
  const { t, lang, setLang } = useStore()
  return (
    <header className="bg-leaf px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-4 text-white">
      <div className="flex min-h-12 items-center justify-between">
        {back ? <a href={back} className="-ml-2 inline-flex min-h-12 items-center gap-1 pr-3 font-semibold"><ChevronLeft aria-hidden />{t('back')}</a> : <span className="font-semibold">AgriTracker</span>}
        <button className="min-h-11 rounded-lg border border-white/50 px-3 font-semibold" lang={lang === 'ta' ? 'en' : 'ta'} onClick={() => setLang(lang === 'ta' ? 'en' : 'ta')}>{lang === 'ta' ? 'English' : 'தமிழ்'}</button>
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0"><h1 className="text-[28px] font-bold">{title}</h1>{sub && <p className="text-white/85">{sub}</p>}</div>
        {action}
      </div>
    </header>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="border-y border-line bg-white px-4 py-5 text-soft">{children}</p>

export function Segments<V extends string>({ value, options, onChange, label }: { value: V; options: [V, string][]; onChange: (v: V) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-leaf bg-white p-0.5">
      {options.map(([o, l]) => (
        <button key={o} aria-pressed={o === value} onClick={() => onChange(o)} className={`min-h-11 flex-1 rounded-md px-3 font-semibold ${o === value ? 'bg-leaf text-white' : 'text-leaf'}`}>{l}</button>
      ))}
    </div>
  )
}

const COLORS: Record<string, string> = { coconut: '#6b4a2f', banana: '#f0c419', nutmeg: '#b3261e', areca: '#e98a3a' }
export const cropColor = (c?: Crop) => COLORS[c?.code ?? ''] ?? '#5b6b8c'
export const Dot = ({ crop }: { crop?: Crop }) => <span aria-hidden className="size-3.5 shrink-0 rounded-full" style={{ background: cropColor(crop) }} />
