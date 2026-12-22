import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import type { SheetSpec } from './forms'
import { addInterval, wagesOwed, today } from './logic'
import type { Work, Worker } from './types'
import { useStore } from './store'
import { Empty, Top } from './ui'

type P = { open: (s: SheetSpec) => void }
const DAYS: [number, string][] = [[0, '0'], [0.5, '½'], [1, '1'], [1.5, '1½']]

function Owed({ worker }: { worker: Worker }) {
  const { t, farm, rupees } = useStore()
  const owed = wagesOwed(farm, worker.id)
  return owed === 0 ? <span className="text-soft">{t('allPaid')}</span> : <span className={`num ${owed > 0 ? 'text-mace' : 'text-leaf'}`}>{rupees(Math.abs(owed))} {t(owed > 0 ? 'toPay' : 'advance')}</span>
}

export function Labour({ open }: P) {
  const { t, farm, date, apply, toast, reload, rupees } = useStore()
  const [day, setDay] = useState(today())
  const [busy, setBusy] = useState('')
  const total = farm.workers.reduce((n, w) => n + Math.max(0, wagesOwed(farm, w.id)), 0)

  async function mark(w: Worker, had: Work | undefined, days: number) {
    if ((had?.days ?? 0) === days) return
    setBusy(w.id)
    try {
      await apply([days === 0 ? { op: 'delete', table: 'work', id: had!.id }
        : { op: 'save', table: 'work', row: { id: had?.id ?? crypto.randomUUID(), worker_id: w.id, on_date: day, days, wage: had?.wage ?? w.daily_wage, notes: had?.notes ?? null, by_name: had?.by_name } }])
    } catch (e) {
      toast(t((e as Error).message === 'offline' ? 'errOffline' : 'errSave'), true)
      void reload()
    } finally { setBusy('') }
  }
  return (
    <>
      <Top title={t('labour')} back="#/more" sub={total > 0 ? `${rupees(total)} ${t('toPay')}` : undefined} action={<button className="btn shrink-0 bg-white text-leaf" onClick={() => open({ type: 'worker' })}><Plus aria-hidden size={20} />{t('add')}</button>} />
      {farm.workers.length === 0 ? <div className="pt-4"><Empty>{t('noWorkers')}</Empty></div> : <>
        <div className="flex items-center justify-between px-2 py-2">
          <button className="grid size-12 place-items-center" aria-label={t('previous')} onClick={() => setDay(addInterval(day, -1, 'day'))}><ChevronLeft aria-hidden /></button>
          <h2 aria-live="polite" className="text-lg font-bold">{day === today() ? `${t('today')}, ${date(day)}` : date(day, true)}</h2>
          <button className="grid size-12 place-items-center disabled:opacity-30" aria-label={t('next')} disabled={day >= today()} onClick={() => setDay(addInterval(day, 1, 'day'))}><ChevronRight aria-hidden /></button>
        </div>
        <p className="sub px-4 pb-2">{t('markDays')}</p>
        <ul className="list">{farm.workers.map((w) => {
          const had = farm.work.find((x) => x.worker_id === w.id && x.on_date === day)
          return (
            <li key={w.id} className="px-4 py-3">
              <a href={`#/labour/${w.id}`} className="flex min-h-11 items-center justify-between gap-3"><span className="text-lg font-semibold">{w.name}</span><span className="flex items-center text-right text-[15px]"><Owed worker={w} /><ChevronRight aria-hidden className="shrink-0" /></span></a>
              <div role="group" aria-label={`${w.name}: ${t('daysWorked')}`} className="mt-1 grid grid-cols-4 gap-2">{DAYS.map(([n, l]) => {
                const on = (had?.days ?? 0) === n
                return <button key={n} disabled={busy === w.id} aria-pressed={on} className={`${on ? 'btn-main' : 'btn-line'} !px-1 text-lg`} onClick={() => void mark(w, had, n)}>{l}</button>
              })}</div>
            </li>
          )
        })}</ul>
      </>}
    </>
  )
}

export function WorkerDetail({ open, id }: P & { id: string }) {
  const { t, farm, date, worked, rupees } = useStore()
  const w = farm.workers.find((x) => x.id === id)
  if (!w) return <Top title={t('labour')} back="#/labour" />
  const owed = wagesOwed(farm, id)
  const rows = [
    ...farm.work.filter((x) => x.worker_id === id).map((x) => ({ id: x.id, on: x.on_date, work: x, money: undefined })),
    ...farm.money.filter((x) => x.worker_id === id).map((x) => ({ id: x.id, on: x.on_date, work: undefined, money: x })),
  ].sort((a, b) => b.on.localeCompare(a.on))
  const month = farm.work.filter((x) => x.worker_id === id && x.on_date.startsWith(today().slice(0, 7))).reduce((n, x) => n + x.days, 0)
  return (
    <>
      <Top title={w.name} back="#/labour" sub={[`${rupees(w.daily_wage)} ${t('perDay')}`, w.notes].filter(Boolean).join(' · ')} action={<button className="btn shrink-0 border border-white/50 text-white" onClick={() => open({ type: 'worker', row: w })}>{t('edit')}</button>} />
      <div className="border-b border-line bg-white px-4 py-5">
        <p className={`text-3xl font-bold tabular-nums ${owed > 0 ? 'text-mace' : 'text-leaf'}`}>{owed === 0 ? t('allPaid') : <>{rupees(Math.abs(owed))} <span className="text-xl">{t(owed > 0 ? 'toPay' : 'advance')}</span></>}</p>
        <p className="mt-1">{t('thisMonth')}: <span className="font-semibold">{worked(month)}</span></p>
        <button className="btn-main mt-4 w-full" onClick={() => open({ type: 'money', kind: 'expense', preset: { category: 'labour', worker_id: id, amount: owed > 0 ? String(owed) : '' } })}>{t('payWages')}</button>
      </div>
      <div className="head"><h2>{t('history')}</h2></div>
      {rows.length === 0 ? <Empty>{t('noRecords')}</Empty> : <ul className="list">{rows.map((r) => (
        <li key={r.id}><button className="row" onClick={() => open(r.work ? { type: 'work', row: r.work } : { type: 'money', kind: 'expense', row: r.money })}>
          <span className="min-w-0 flex-1"><span className="block font-semibold">{r.work ? worked(r.work.days) : t('paid')}</span><span className="sub block">{[date(r.on), (r.work ?? r.money)?.notes].filter(Boolean).join(' · ')}</span></span>
          <span className={`num shrink-0 ${r.work ? '' : 'text-leaf'}`}>{r.work ? rupees(r.work.days * r.work.wage) : `−${rupees(r.money!.amount)}`}</span>
        </button></li>
      ))}</ul>}
    </>
  )
}
