import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { translator, type Lang, type T } from './i18n'
import type { Crop, Farm, Op } from './types'

const URL_ = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export class ApiError extends Error {}

async function rpc<R>(fn: string, body: object): Promise<R> {
  let res: Response
  try {
    res = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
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
  del: (k: string) => localStorage.removeItem(`agritracker.${k}`),
}

const keyFrom = (s: string) => s.match(/#k=([\w-]{40,})/)?.[1] ?? null

/** The key arrives after "#", so it never reaches a web server, and is taken out of the address bar. */
function takeLinkKey() {
  const k = keyFrom(location.hash)
  if (!k) return
  ls.set('key', k)
  ls.del('pendingKey')
  history.replaceState(null, '', location.pathname + location.search + '#/today')
}
takeLinkKey()

export type Status = 'loading' | 'ready' | 'locked' | 'badkey' | 'error'

type Store = T & {
  status: Status; farm: Farm; me: string
  setLang: (l: Lang) => void; setMe: (n: string) => void
  reload: () => Promise<void>; apply: (ops: Op[]) => Promise<void>
  unlock: (link: string) => boolean; link: () => string
  renameFarm: (name: string) => Promise<void>; replaceLink: () => Promise<void>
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
  const [status, setStatus] = useState<Status>(ls.get('key') ? 'loading' : 'locked')
  const [message, setMessage] = useState<Store['message']>(null)
  const seq = useRef(0)
  const shown = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const toast = useCallback((text: string, bad = false, undo?: () => void) => {
    clearTimeout(timer.current)
    setMessage({ text, bad, undo })
    timer.current = setTimeout(() => setMessage(null), bad || undo ? 6000 : 2200)
  }, [])

  // A slow older answer must never replace a newer one.
  const receive = useCallback((n: number, data: Farm) => {
    if (n < shown.current) return
    shown.current = n
    setFarm(data)
    setStatus('ready')
  }, [])

  const reload = useCallback(async () => {
    const key = ls.get('key')
    if (!key) return setStatus('locked')
    const n = ++seq.current
    try {
      receive(n, await rpc<Farm>('at_load', { p_key: key }))
    } catch (e) {
      if ((e as Error).message === 'bad_key') {
        // The answer to "replace link" may have been lost on the way back.
        const pending = ls.get('pendingKey')
        if (pending) {
          ls.set('key', pending)
          ls.del('pendingKey')
          return reload()
        }
        setFarm(null)
        setStatus('badkey')
      } else setStatus((s) => (s === 'ready' ? s : 'error'))
    }
  }, [receive])

  useEffect(() => {
    void reload()
    const wake = () => { if (document.visibilityState === 'visible') void reload() }
    const hash = () => { if (keyFrom(location.hash)) { takeLinkKey(); setFarm(null); setStatus('loading'); void reload() } }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('hashchange', hash)
    return () => { document.removeEventListener('visibilitychange', wake); window.removeEventListener('hashchange', hash) }
  }, [reload])

  useEffect(() => { document.documentElement.lang = lang }, [lang])

  const store = useMemo<Store>(() => {
    const tr = translator(lang)
    return {
      ...tr, status, farm: farm!, me, message, toast, reload,
      setLang: (l) => { ls.set('lang', l); setLangState(l) },
      setMe: (n) => { ls.set('me', n); setMeState(n) },
      cropName: (c) => (c ? (lang === 'ta' && c.name_ta) || c.name : ''),
      apply: async (ops) => {
        const n = ++seq.current
        const signed = ops.map((o) => (o.op === 'save' ? { ...o, row: { ...o.row, by_name: o.row.by_name ?? me } } : o))
        receive(n, await rpc<Farm>('at_apply', { p_key: ls.get('key'), p_ops: signed }))
      },
      unlock: (link) => {
        const k = keyFrom(link)
        if (!k) return false
        ls.set('key', k)
        setStatus('loading')
        void reload()
        return true
      },
      link: () => `${location.origin}${location.pathname}#k=${ls.get('key')}`,
      renameFarm: async (name) => { await rpc('at_rename_farm', { p_key: ls.get('key'), p_name: name }); await reload() },
      replaceLink: async () => {
        const bytes = crypto.getRandomValues(new Uint8Array(32))
        const next = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
        ls.set('pendingKey', next)
        await rpc('at_change_key', { p_key: ls.get('key'), p_new_key: next })
        ls.set('key', next)
        ls.del('pendingKey')
      },
    }
  }, [lang, me, farm, status, message, toast, reload, receive])

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}
