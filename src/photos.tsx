import { useEffect, useState } from 'react'
import { Camera } from 'lucide-react'
import type { PhotoOwner } from './types'
import { useStore } from './store'
import { ConfirmButton, Sheet } from './ui'

/** Redraws the picture small. This also drops hidden data such as the GPS position. Returns base64 JPEG. */
export async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    for (const [side, quality] of [[1400, 0.72], [1100, 0.62], [800, 0.5]]) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.naturalWidth * k))
      c.height = Math.max(1, Math.round(img.naturalHeight * k))
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'
      g.fillRect(0, 0, c.width, c.height)
      g.drawImage(img, 0, 0, c.width, c.height)
      const data = c.toDataURL('image/jpeg', quality).split(',')[1]
      if (data.length <= 390000) return data
    }
    throw new Error('too big')
  } finally { URL.revokeObjectURL(url) }
}
export const src = (data: string) => `data:image/jpeg;base64,${data}`

export function PhotoInput({ label, disabled, onPick }: { label: string; disabled?: boolean; onPick: (data: string) => void }) {
  const { t } = useStore()
  const [state, setState] = useState<'' | 'busy' | 'bad'>('')
  async function pick(file: File) {
    setState('busy')
    try { onPick(await shrink(file)); setState('') } catch { setState('bad') }
  }
  const off = disabled || state === 'busy'
  return (
    <div>
      <label className={`btn-line w-full cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-[#1b7bd0] ${off ? 'pointer-events-none opacity-50' : ''}`}>
        <input type="file" accept="image/*" className="sr-only" disabled={off} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pick(f) }} />
        <Camera aria-hidden size={20} />{label}
      </label>
      {state === 'bad' && <p role="alert" className="mt-1 font-semibold text-mace">{t('photoBad')}</p>}
    </div>
  )
}

const seen = new Map<string, string>()

/** Saved photos of one plot, animal or money entry. */
export function PhotoStrip({ owner, id }: { owner: PhotoOwner; id: string }) {
  const { farm } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const list = farm.photos.filter((p) => p[`${owner}_id`] === id)
  if (!list.length) return null
  return (
    <>
      <ul className="flex gap-2 overflow-x-auto overscroll-x-contain">{list.map((p) => <li key={p.id} className="shrink-0"><Thumb id={p.id} when={p.created_at.slice(0, 10)} onOpen={() => setOpen(p.id)} /></li>)}</ul>
      {open && <Viewer id={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function usePhoto(id: string) {
  const { photo } = useStore()
  const [data, setData] = useState(seen.get(id) ?? null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (data) return
    let live = true
    photo(id).then((d) => { if (d) seen.set(id, d); if (live) { if (d) setData(d); else setFailed(true) } }, () => { if (live) setFailed(true) })
    return () => { live = false }
  }, [id]) // eslint-disable-line
  return { data, failed }
}

function Thumb({ id, when, onOpen }: { id: string; when: string; onOpen: () => void }) {
  const { t, date } = useStore()
  const { data, failed } = usePhoto(id)
  return (
    <button type="button" className="block text-left" aria-label={`${t('photo')}, ${date(when)}`} onClick={onOpen}>
      <span className="grid size-24 place-items-center overflow-hidden rounded-lg bg-ground text-soft">{data ? <img src={src(data)} alt="" className="size-full object-cover" /> : failed ? '!' : <Camera aria-hidden />}</span>
      <span className="sub">{date(when)}</span>
    </button>
  )
}

function Viewer({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, deletePhoto, toast } = useStore()
  const { data, failed } = usePhoto(id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function remove() {
    setBusy(true)
    setError(false)
    try { await deletePhoto(id); onClose(); toast(t('deleted')) } catch { setError(true); setBusy(false) }
  }
  return (
    <Sheet title={t('photo')} onClose={onClose}>
      <div className="grid min-h-40 flex-1 place-items-center overflow-auto bg-ground">{data ? <img src={src(data)} alt={t('photo')} className="w-full" /> : <p className="p-4">{t(failed ? 'photoLoadFailed' : 'photoLoading')}</p>}</div>
      <div className="shrink-0 border-t border-line px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="mb-2 font-semibold text-mace">{t('errOffline')}</p>}
        <div className="grid grid-cols-2 gap-3"><button type="button" className="btn-line" onClick={onClose}>{t('close')}</button><ConfirmButton disabled={busy} label={t('delete')} confirm={t('confirmDelete')} onConfirm={() => void remove()} /></div>
      </div>
    </Sheet>
  )
}

/** Photos section of a plot or animal page. */
export function PhotoSection({ owner, id }: { owner: PhotoOwner; id: string }) {
  const { t, addPhoto, toast } = useStore()
  const [busy, setBusy] = useState(false)
  async function add(data: string) {
    setBusy(true)
    try { await addPhoto(owner, id, crypto.randomUUID(), data); toast(t('saved')) }
    catch (e) { toast(t((e as Error).message === 'photo_limit' ? 'photoLimit' : 'photoFailed'), true) } finally { setBusy(false) }
  }
  return (
    <>
      <div className="head"><h2>{t('photos')}</h2></div>
      <div className="space-y-3 border-y border-line bg-white px-4 py-4"><PhotoStrip owner={owner} id={id} /><PhotoInput label={busy ? t('saving') : t('addPhoto')} disabled={busy} onPick={(d) => void add(d)} /></div>
    </>
  )
}
