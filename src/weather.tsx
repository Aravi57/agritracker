import { useEffect, useState } from 'react'
import { Cloud, CloudFog, CloudLightning, CloudRain, Sun } from 'lucide-react'
import type { Key } from './i18n'
import { useStore } from './store'
import { Empty, Sheet } from './ui'

// The place stays on this phone: the farm's records are open to anyone who finds the site.
type Place = { name: string; lat: number; lon: number }
type Day = { date: string; code: number; max: number; min: number; rain: number; chance: number | null }
const PLACE = 'agritracker.place', CACHE = 'agritracker.weather'
const read = <R,>(k: string): R | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') } catch { return null } }
const getJson = async (url: string) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw new Error('weather')
  return r.json()
}

async function forecast(p: Place): Promise<Day[]> {
  const { daily: d } = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max&timezone=auto&forecast_days=5`)
  return d.time.map((date: string, i: number) => ({ date, code: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], rain: d.precipitation_sum[i], chance: d.precipitation_probability_max[i] }))
}

const look = (code: number): [Key, typeof Sun] =>
  code >= 95 ? ['wThunder', CloudLightning] : code >= 51 ? ['wRain', CloudRain] : code >= 45 ? ['wFog', CloudFog] : code >= 2 ? ['wCloud', Cloud] : ['wClear', Sun]

export function Weather() {
  const { t, num, day } = useStore()
  const [place, setPlace] = useState(() => read<Place>(PLACE))
  const [days, setDays] = useState<Day[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [picking, setPicking] = useState(false)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    if (!place) return
    const key = `${place.lat},${place.lon}`
    const old = read<{ key: string; at: number; days: Day[] }>(CACHE)
    setFailed(false)
    if (old?.key === key && Date.now() - old.at < 3600e3) return setDays(old.days)
    let live = true
    setDays(null)
    forecast(place).then(
      (d) => { if (live) { setDays(d); localStorage.setItem(CACHE, JSON.stringify({ key, at: Date.now(), days: d })) } },
      () => { if (live) setFailed(true) },
    )
    return () => { live = false }
  }, [place, tries])

  return (
    <>
      <div className="head"><h2>{t('weather')}</h2>{place && <button className="min-h-11 min-w-0 truncate font-semibold text-leaf underline underline-offset-4" onClick={() => setPicking(true)}>{place.name || t('thisPhone')}</button>}</div>
      {!place ? (
        <div className="space-y-3 border-y border-line bg-white px-4 py-4"><p>{t('weatherSetup')}</p><button className="btn-line w-full" onClick={() => setPicking(true)}>{t('setPlace')}</button></div>
      ) : failed ? (
        <div className="space-y-3 border-y border-line bg-white px-4 py-4"><p>{t('weatherFailed')}</p><button className="btn-line w-full" onClick={() => setTries(tries + 1)}>{t('retry')}</button></div>
      ) : !days ? <Empty>{t('weatherLoading')}</Empty> : (
        <ul className="list">{days.map((d, i) => {
          const [k, Icon] = look(d.code)
          return (
            <li key={d.date} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <Icon aria-hidden className={`shrink-0 ${d.code >= 51 ? 'text-[#1b6fb5]' : 'text-soft'}`} />
              <span className="min-w-0 flex-1"><span className="block font-semibold">{i === 0 ? t('today') : day(d.date)}</span><span className="sub block">{t(k)}</span></span>
              <span className="text-right"><span className="num block">{num(Math.round(d.rain * 10) / 10)} mm{d.chance !== null && <span className="font-normal text-soft"> ({d.chance}%)</span>}</span><span className="sub block tabular-nums">{Math.round(d.min)}–{Math.round(d.max)}°C</span></span>
            </li>
          )
        })}</ul>
      )}
      {place && <p className="px-4 pt-2 text-[15px] text-soft">{t('weatherNote')} <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo.com</a></p>}
      {picking && <PlacePicker onClose={() => setPicking(false)} onPick={(p) => { localStorage.setItem(PLACE, JSON.stringify(p)); setPlace(p); setPicking(false) }} />}
    </>
  )
}

const round = (n: number) => Math.round(n * 100) / 100 // about 1 km: enough for a forecast

function PlacePicker({ onClose, onPick }: { onClose: () => void; onPick: (p: Place) => void }) {
  const { t } = useStore()
  const [q, setQ] = useState('')
  const [found, setFound] = useState<{ id: number; name: string; sub: string; lat: number; lon: number }[] | null>(null)
  const [error, setError] = useState<Key | null>(null)
  const [busy, setBusy] = useState(false)

  function here() {
    setError(null)
    if (!navigator.geolocation) return setError('placeDenied')
    setBusy(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => onPick({ name: '', lat: round(coords.latitude), lon: round(coords.longitude) }),
      () => { setBusy(false); setError('placeDenied') }, { timeout: 15000, maximumAge: 3600e3 })
  }
  async function search() {
    setError(null)
    setBusy(true)
    try {
      const d = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.trim())}&count=8&language=en`)
      setFound((d.results ?? []).map((r: { id: number; name: string; admin2?: string; admin1?: string; country?: string; latitude: number; longitude: number }) => ({ id: r.id, name: r.name, sub: [r.admin2, r.admin1, r.country].filter(Boolean).join(', '), lat: round(r.latitude), lon: round(r.longitude) })))
    } catch { setError('weatherFailed') } finally { setBusy(false) }
  }
  return (
    <Sheet title={t('setPlace')} onClose={onClose}>
      <div className="space-y-4 overflow-y-auto px-4 py-4">
        <button type="button" className="btn-main w-full" disabled={busy} onClick={here}>{t('usePhonePlace')}</button>
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (q.trim()) void search() }}>
          <label htmlFor="place" className="block font-semibold">{t('searchPlace')}</label>
          <div className="flex gap-2"><input id="place" className="field min-w-0" value={q} maxLength={60} autoComplete="off" enterKeyHint="search" onChange={(e) => setQ(e.target.value)} /><button className="btn-line shrink-0" disabled={busy || !q.trim()}>{t('search')}</button></div>
          <p className="sub">{t('searchHint')}</p>
        </form>
        {error && <p role="alert" className="font-semibold text-mace">{t(error)}</p>}
        {found?.length === 0 && <p role="status">{t('placeNone')}</p>}
        {!!found?.length && <ul className="divide-y divide-line border-y border-line">{found.map((p) => <li key={p.id}><button className="row !px-0" onClick={() => onPick({ name: p.name, lat: p.lat, lon: p.lon })}><span><span className="block font-semibold">{p.name}</span><span className="sub block">{p.sub}</span></span></button></li>)}</ul>}
      </div>
      <div className="border-t border-line px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"><button type="button" className="btn-line w-full" onClick={onClose}>{t('cancel')}</button></div>
    </Sheet>
  )
}
