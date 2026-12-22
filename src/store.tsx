import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { translator, type Lang, type T } from './i18n'
import type { Crop, Deleted, Farm, Op, PhotoOwner } from './types'

const URL_ = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
/** Shipped inside the public site on purpose: the owner wants the farm to open with no login or link. */
const FARM_KEY = import.meta.env.VITE_FARM_KEY

export class ApiError extends Error {}

async function rpc<R>(fn: string, body: object, wait = 20000): Promise<R> {
  let res: Response
  try {
    res = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(wait),
    })
  } catch {
    throw new ApiError('offline')
  }
  const text = await res.text()
  if (!res.ok) {
    let msg = 'failed'
    try { msg = JSON.parse(text).message } catch { /* not JSON */ }
    throw new ApiError(msg)
  }
  return (text ? JSON.parse(text) : null) as R
}

const ls = {
  get: (k: string) => localStorage.getItem(`agritracker.${k}`),
  set: (k: string, v: string) => localStorage.setItem(`agritracker.${k}`, v),
}

export type Status = 'loading' | 'ready' | 'error'

type Store = T & {
  status: Status; farm: Farm; me: string
  setLang: (l: Lang) => void; setMe: (n: string) => void
  reload: () => Promise<void>; /** `exact` keeps rows as they are, for restoring a backup; otherwise new rows get this phone's name. */
  apply: (ops: Op[], exact?: boolean) => Promise<void>
  renameFarm: (name: string) => Promise<void>; latest: () => Promise<Farm>
  deletedList: () => Promise<Deleted[]>; undelete: (batch: string) => Promise<void>
  addPhoto: (owner: PhotoOwner, ownerId: string, id: string, data: string) => Promise<void>
  photo: (id: string) => Promise<string | null>; deletePhoto: (id: string) => Promise<void>
  cropName: (c: Crop | undefined | null) => string
  toast: (msg: string, bad?: boolean, undo?: () => void) => void
  message: { text: string; bad: boolean; undo?: () => void } | null
}
const Ctx = createContext<Store>(null!)
export const useStore = () => useContext(Ctx)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(ls.get('lang') === 'ta' ? 'ta' : 'en')
  const [me, setMeState] = useState(ls.get('me') ?? '')
  const [farm, setFarm] = useState<Farm | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [message, setMessage] = useState<Store['message']>(null)
  const seq = useRef(0)
  const shown = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const toast = useCallback((text: string, bad = false, undo?: () => void) => {
    clearTimeout(timer.current)
    setMessage({ text, bad, undo })
    timer.current = setTimeout(() => setMessage(null), bad || undo ? 6000 : Math.max(2200, text.length * 80))
  }, [])

  // A slow older answer must never replace a newer one.
  const receive = useCallback((n: number, data: Farm) => {
    if (n < shown.current) return
    shown.current = n
    setFarm(data)
    setStatus('ready')
  }, [])

  const reload = useCallback(async () => {
    const n = ++seq.current
    try {
      receive(n, await rpc<Farm>('at_load', { p_key: FARM_KEY }))
    } catch {
      setStatus((s) => (s === 'ready' ? s : 'error'))
    }
  }, [receive])

  useEffect(() => {
    void reload()
    const wake = () => { if (document.visibilityState === 'visible') void reload() }
    document.addEventListener('visibilitychange', wake)
    return () => document.removeEventListener('visibilitychange', wake)
  }, [reload])

  useEffect(() => { document.documentElement.lang = lang }, [lang])

  const store = useMemo<Store>(() => {
    const tr = translator(lang)
    return {
      ...tr, status, farm: farm!, me, message, toast, reload,
      setLang: (l) => { ls.set('lang', l); setLangState(l) },
      setMe: (n) => { ls.set('me', n); setMeState(n) },
      cropName: (c) => (c ? (lang === 'ta' && c.name_ta) || c.name : ''),
      apply: async (ops, exact) => {
        const n = ++seq.current
        const signed = ops.map((o) => (o.op === 'save' && !exact ? { ...o, row: { ...o.row, by_name: o.row.by_name ?? me } } : o.op === 'delete' ? { ...o, by: me } : o))
        receive(n, await rpc<Farm>('at_apply', { p_key: FARM_KEY, p_ops: signed }))
      },
      deletedList: () => rpc<Deleted[]>('at_deleted', { p_key: FARM_KEY }),
      undelete: async (batch) => {
        const n = ++seq.current
        receive(n, await rpc<Farm>('at_undelete', { p_key: FARM_KEY, p_batch: batch }))
      },
      addPhoto: async (owner, ownerId, id, data) => {
        const n = ++seq.current
        receive(n, await rpc<Farm>('at_add_photo', { p_key: FARM_KEY, p_id: id, p_owner: owner, p_owner_id: ownerId, p_by: me, p_data: data }, 60000))
      },
      photo: (id) => rpc<string | null>('at_photo', { p_key: FARM_KEY, p_id: id }, 60000),
      deletePhoto: async (id) => {
        const n = ++seq.current
        receive(n, await rpc<Farm>('at_delete_photo', { p_key: FARM_KEY, p_id: id }))
      },
      latest: () => rpc<Farm>('at_load', { p_key: FARM_KEY }),
      renameFarm: async (name) => { await rpc('at_rename_farm', { p_key: FARM_KEY, p_name: name }); await reload() },
    }
  }, [lang, me, farm, status, message, toast, reload, receive])

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}
