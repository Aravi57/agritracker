import { useState } from 'react'
import { Camera, Check, ChevronLeft, ChevronRight, HardHat, Package, Trash2, PawPrint, Plus, Settings as Cog } from 'lucide-react'
import type { SheetSpec } from './forms'
import type { Key } from './i18n'
import { addInterval, careDue, completeTask, daysBetween, harvestTotals, inPeriod, profitByCrop, shiftPeriod, stockLeft, toCollect, today, totals, unpaid, wagesOwed } from './logic'
import { PhotoSection } from './photos'
import { Weather } from './weather'
import { batches, readBackup, restoreOps, type Backup } from './restore'
import type { AnimalLog, Op, RepeatUnit, Supply, Task } from './types'
import { useStore } from './store'
import { ConfirmButton, Dot, Empty, Segments, Sheet, Top, cropColor } from './ui'

type P = { open: (s: SheetSpec) => void }
const newest = <R extends { on_date: string; created_at?: string }>(rows: R[]) =>
  [...rows].sort((a, b) => b.on_date.localeCompare(a.on_date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))
const join = (...xs: (string | number | null | undefined | false)[]) => xs.filter(Boolean).join(' · ')
const AddBtn = ({ label, onClick }: { label: string; onClick: () => void }) => <button className="btn shrink-0 bg-white text-leaf" onClick={onClick}><Plus aria-hidden size={20} />{label}</button>

function useWhen() {
  const { t, date, late } = useStore()
  return (due: string) => {
    const d = daysBetween(today(), due)
    return d < 0 ? late(-d) : d === 0 ? t('today') : d === 1 ? t('tomorrow') : date(due)
  }
}

function TaskRow({ task, open }: P & { task: Task }) {
  const { t, farm, apply, toast, me, every } = useStore()
  const when = useWhen()
  const [busy, setBusy] = useState(false)
  const late = task.due_on < today()
  async function finish() {
    setBusy(true)
    const put = (row: Task) => apply([{ op: 'save', table: 'tasks', row }])
    const oops = () => toast(t('errOffline'), true)
    try {
      await put(completeTask(task, today(), me))
      toast(t('done'), false, () => { put(task).then(() => toast(t('saved')), oops) })
    } catch { oops() } finally { setBusy(false) }
  }
  return (
    <li className="flex items-center pl-2">
      <button className="group grid size-14 shrink-0 place-items-center" disabled={busy} aria-label={`${t('markDone')}: ${task.title}`} onClick={() => void finish()}>
        <span className="grid size-8 place-items-center rounded-full border-2 border-leaf text-leaf group-active:bg-leaf group-active:text-white">{busy && <Check aria-hidden size={20} />}</span>
      </button>
      <button className="row !pl-2" onClick={() => open({ type: 'task', row: task })}>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{task.title}</span>
          <span className="sub block">{join(farm.plots.find((p) => p.id === task.plot_id)?.name, task.repeat_unit && every(task.repeat_n!, task.repeat_unit))}</span>
        </span>
        <span className={`max-w-28 shrink-0 text-right text-[15px] font-semibold ${late ? 'text-mace' : 'text-soft'}`}>{when(task.due_on)}</span>
      </button>
    </li>
  )
}

function CareRow({ log, open }: P & { log: AnimalLog }) {
  const { label, farm } = useStore()
  const when = useWhen()
  return (
    <li><button className="row" onClick={() => open({ type: 'animalLog', animalId: log.animal_id })}>
      <PawPrint aria-hidden className="mx-1 shrink-0 text-leaf" />
      <span className="min-w-0 flex-1"><span className="block font-semibold">{log.title}</span><span className="sub block">{join(farm.animals.find((a) => a.id === log.animal_id)?.name, label(log.kind))}</span></span>
      <span className={`max-w-28 shrink-0 text-right text-[15px] font-semibold ${log.next_due! < today() ? 'text-mace' : 'text-soft'}`}>{when(log.next_due!)}</span>
    </button></li>
  )
}

const isLow = (s: Supply, left: number) => s.low_at !== null && left <= s.low_at

export function Today({ open }: P) {
  const { t, farm, date, rupees, num, label } = useStore()
  const [picking, setPicking] = useState(false)
  const now = today()
  const week = addInterval(now, 7, 'day')
  const tasks = farm.tasks.filter((x) => !x.done_on).sort((a, b) => a.due_on.localeCompare(b.due_on))
  const care = careDue(farm.animal_logs)
  const soonT = tasks.filter((x) => x.due_on > now && x.due_on <= week)
  const soonC = care.filter((x) => x.next_due! > now && x.next_due! <= week)
  const dueT = tasks.filter((x) => x.due_on <= now)
  const dueC = care.filter((x) => x.next_due! <= now)
  const low = farm.supplies.map((s) => ({ s, left: stockLeft(farm.supply_moves, s.id) })).filter(({ s, left }) => isLow(s, left))
  const m = totals(inPeriod(farm.money, now.slice(0, 7)))
  const pick = (spec: SheetSpec) => () => { setPicking(false); open(spec) }
  const kinds: [Key, SheetSpec, boolean, Key?][] = [
    ['expense', { type: 'money', kind: 'expense' }, true], ['sale', { type: 'money', kind: 'income' }, true],
    ['harvest', { type: 'harvest' }, farm.plantings.length > 0, 'needPlanting'], ['task', { type: 'task' }, true],
    ['useSupply', { type: 'move', dir: 'use' }, farm.supplies.length > 0, 'needSupply'], ['animalRecord', { type: 'animalLog' }, farm.animals.length > 0, 'needAnimal'],
  ]
  return (
    <>
      <Top title={date(now, true)} sub={farm.farm.name} action={<AddBtn label={t('record')} onClick={() => setPicking(true)} />} />
      <div className="head"><h2>{t('dueNow')}</h2></div>
      {dueT.length + dueC.length === 0 ? <Empty>{t('nothingDue')}</Empty> : <ul className="list">{dueT.map((x) => <TaskRow key={x.id} task={x} open={open} />)}{dueC.map((x) => <CareRow key={x.id} log={x} open={open} />)}</ul>}
      {low.length > 0 && <>
        <div className="head"><h2>{t('runningLow')}</h2></div>
        <ul className="list">{low.map(({ s, left }) => (
          <li key={s.id}><a className="row" href={`#/supplies/${s.id}`}><Package aria-hidden className="mx-1 shrink-0 text-leaf" /><span className="flex-1 font-semibold">{s.name}</span><span className="rounded bg-turmeric px-2 font-semibold">{num(left)} {label(s.unit)} {t('left')}</span></a></li>
        ))}</ul>
      </>}
      <div className="head"><h2>{t('thisMonth')}</h2></div>
      <a href="#/money" className="block border-y border-line bg-white px-4 py-4"><Summary {...m} rupees={rupees} /></a>
      <Pending />
      {soonT.length + soonC.length > 0 && <>
        <div className="head"><h2>{t('comingUp')}</h2></div>
        <ul className="list">{soonT.map((x) => <TaskRow key={x.id} task={x} open={open} />)}{soonC.map((x) => <CareRow key={x.id} log={x} open={open} />)}</ul>
      </>}
      <Weather />
      {picking && (
        <Sheet title={t('whatRecord')} onClose={() => setPicking(false)}>
          <ul className="overflow-y-auto">{kinds.map(([key, spec, ok, why]) => (
            <li key={key} className="border-b border-line"><button className="row disabled:opacity-60" disabled={!ok} onClick={pick(spec)}><span className="flex-1"><span className="block text-lg font-semibold">{t(key)}</span>{!ok && why && <span className="sub block">{t(why)}</span>}</span><ChevronRight aria-hidden /></button></li>
          ))}<li className="border-b border-line"><a className="row" href="#/labour"><span className="flex-1 text-lg font-semibold">{t('labour')}</span><ChevronRight aria-hidden /></a></li></ul>
          <div className="px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"><button className="btn-line w-full" onClick={() => setPicking(false)}>{t('cancel')}</button></div>
        </Sheet>
      )}
    </>
  )
}

function Pending() {
  const { t, farm, rupees } = useStore()
  const collect = toCollect(farm.money)
  const wages = farm.workers.reduce((n, w) => n + Math.max(0, wagesOwed(farm, w.id)), 0)
  if (!collect.length && !wages) return null
  const late = collect.some((m) => m.pay_due && m.pay_due <= today())
  return (
    <>
      <div className="head"><h2>{t('pending')}</h2></div>
      <ul className="list">
        {collect.length > 0 && <li><a className="row" href="#/collect"><span className="flex-1 font-semibold">{t('toCollect')}</span><span className={`num ${late ? 'text-mace' : ''}`}>{rupees(collect.reduce((n, m) => n + unpaid(m), 0))}</span><ChevronRight aria-hidden /></a></li>}
        {wages > 0 && <li><a className="row" href="#/labour"><span className="flex-1 font-semibold">{t('wagesToPay')}</span><span className="num">{rupees(wages)}</span><ChevronRight aria-hidden /></a></li>}
      </ul>
    </>
  )
}

export function Collect({ open }: P) {
  const { t, farm, rupees, date, cropName, label } = useStore()
  const rows = toCollect(farm.money)
  return (
    <>
      <Top title={t('toCollect')} back="#/money" sub={rows.length ? rupees(rows.reduce((n, m) => n + unpaid(m), 0)) : undefined} />
      <div className="pt-4">{rows.length === 0 ? <Empty>{t('nothingToCollect')}</Empty> : <ul className="list">{rows.map((m) => (
        <li key={m.id} className="px-4 py-4">
          <div className="flex items-baseline justify-between gap-3"><span className="text-lg font-bold">{m.party}</span><span className="num text-lg">{rupees(unpaid(m))}</span></div>
          <p className="sub">{join(cropName(farm.crops.find((c) => c.id === m.crop_id)) || label(`c_${m.category}`), `${t('soldOn')} ${date(m.on_date)}`, m.received! > 0 && `${rupees(m.received!)} / ${rupees(m.amount)}`)}</p>
          <p className={`text-[15px] font-semibold ${m.pay_due && m.pay_due < today() ? 'text-mace' : 'text-soft'}`}>{m.pay_due ? `${t('payDue')} ${date(m.pay_due)}` : t('noDate')}</p>
          <div className="mt-3 grid grid-cols-2 gap-3"><button className="btn-line" onClick={() => open({ type: 'money', kind: 'income', row: m })}>{t('edit')}</button><button className="btn-main" onClick={() => open({ type: 'receive', row: m })}>{t('receivePayment')}</button></div>
        </li>
      ))}</ul>}</div>
    </>
  )
}

function Summary({ income, expense, profit, rupees }: { income: number; expense: number; profit: number; rupees: (n: number) => string }) {
  const { t } = useStore()
  return (
    <dl>
      <div className="flex items-baseline justify-between gap-3"><dt className="font-semibold">{t(profit < 0 ? 'loss' : 'profit')}</dt><dd className={`text-3xl font-bold tabular-nums ${profit < 0 ? 'text-mace' : 'text-leaf'}`}>{rupees(Math.abs(profit))}</dd></div>
      <div className="mt-2 flex justify-between gap-3"><dt className="text-soft">{t('income')}</dt><dd className="num">{rupees(income)}</dd></div>
      <div className="flex justify-between gap-3"><dt className="text-soft">{t('expense')}</dt><dd className="num">{rupees(expense)}</dd></div>
    </dl>
  )
}

export function Fields({ open }: P) {
  const { t, farm, num, label, cropName } = useStore()
  return (
    <>
      <Top title={t('fields')} action={<AddBtn label={t('addPlot')} onClick={() => open({ type: 'plot' })} />} />
      {farm.plots.length === 0 && <div className="pt-5"><Empty>{t('noPlots')}</Empty></div>}
      <ul className="space-y-3 pt-4">{farm.plots.map((p) => {
        const here = farm.plantings.filter((x) => x.plot_id === p.id).map((x) => ({ ...x, crop: farm.crops.find((c) => c.id === x.crop_id) }))
        const counted = here.filter((x) => x.plants)
        return (
          <li key={p.id}><a href={`#/fields/${p.id}`} className="block border-y border-line bg-white px-4 py-4">
            <span className="flex items-center justify-between gap-3"><span className="text-xl font-bold">{p.name}</span><span className="flex shrink-0 items-center text-soft">{p.area !== null && `${num(p.area)} ${label(p.area_unit)}`}<ChevronRight aria-hidden /></span></span>
            {counted.length > 0 && <span aria-hidden className="mt-3 flex h-4 gap-0.5 overflow-hidden rounded">{counted.map((x) => <span key={x.id} className="min-w-1.5" style={{ flexGrow: x.plants!, background: cropColor(x.crop) }} />)}</span>}
            <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{here.length === 0 ? <span className="text-soft">{t('noCropsHere')}</span> : here.map((x) => <span key={x.id} className="inline-flex items-center gap-1.5"><Dot crop={x.crop} />{cropName(x.crop)}{x.plants && <span className="num">{num(x.plants)}</span>}</span>)}</span>
          </a></li>
        )
      })}</ul>
    </>
  )
}

export function PlotDetail({ open, id }: P & { id: string }) {
  const { t, farm, num, label, cropName, date } = useStore()
  const plot = farm.plots.find((p) => p.id === id)
  if (!plot) return <Top title={t('fields')} back="#/fields" />
  const plantings = farm.plantings.filter((p) => p.plot_id === id)
  const year = today().slice(0, 4)
  return (
    <>
      <Top title={plot.name} back="#/fields" sub={join(plot.area !== null && `${num(plot.area)} ${label(plot.area_unit)}`, plot.notes)} action={<button className="btn shrink-0 border border-white/50 text-white" onClick={() => open({ type: 'plot', row: plot })}>{t('edit')}</button>} />
      <div className="head"><h2>{t('cropsHere')}</h2><button className="btn-line" onClick={() => open({ type: 'planting', plotId: id })}><Plus aria-hidden size={20} />{t('addCrop')}</button></div>
      {plantings.length === 0 && <Empty>{t('noCropsHere')}</Empty>}
      <div className="space-y-3">{plantings.map((p) => {
        const crop = farm.crops.find((c) => c.id === p.crop_id)
        const hs = newest(farm.harvests.filter((h) => h.planting_id === p.id))
        const yr = harvestTotals(inPeriod(hs, year))
        return (
          <section key={p.id} className="border-y border-line bg-white">
            <div className="flex items-start justify-between gap-3 px-4 pt-4">
              <div><h3 className="flex items-center gap-2 text-xl font-bold"><Dot crop={crop} />{cropName(crop)}</h3>
                <p className="sub">{join(p.plants && `${num(p.plants)} ${t('plants')}`, p.planted_on && `${t('plantedOn')} ${date(p.planted_on)}`, crop?.code === 'banana' && `${t('cycle')} ${p.cycle}`, p.notes)}</p></div>
              <button className="btn-line" onClick={() => open({ type: 'planting', plotId: id, row: p })}>{t('edit')}</button>
            </div>
            <div className="flex items-end justify-between gap-3 px-4 py-4">
              <div><p className="sub">{t('harvest')}, {t('thisYear').toLowerCase()}</p>{yr.length === 0 ? <p className="num">0</p> : yr.map((h) => <p key={`${h.product}${h.unit}`} className="num text-lg">{num(h.qty)} {label(h.unit)}{h.product && <span className="font-normal"> {label(h.product)}</span>}</p>)}</div>
              <button className="btn-main shrink-0" onClick={() => open({ type: 'harvest', plantingId: p.id })}><Plus aria-hidden size={20} />{t('harvest')}</button>
            </div>
            {hs.length > 0 && <details className="border-t border-line"><summary className="flex min-h-12 cursor-pointer items-center justify-between px-4 font-semibold text-leaf">{t('history')} ({hs.length})</summary>
              <ul className="divide-y divide-line border-t border-line">{hs.map((h) => <li key={h.id}><button className="row" onClick={() => open({ type: 'harvest', row: h })}><span className="flex-1"><span className="block">{date(h.on_date)}</span><span className="sub block">{join(label(h.product), crop?.code === 'banana' && `${t('cycle')} ${h.cycle}`, h.by_name, h.notes)}</span></span><span className="num">{num(h.qty)} {label(h.unit)}</span></button></li>)}</ul></details>}
          </section>
        )
      })}</div>
      <PhotoSection owner="plot" id={id} />
    </>
  )
}

export function MoneyScreen({ open }: P) {
  const s = useStore()
  const { t, farm, rupees, date, label, cropName, num } = s
  const [period, setPeriod] = useState(today().slice(0, 7))
  const [view, setView] = useState<'entries' | 'crop'>('entries')
  const rows = newest(inPeriod(farm.money, period))
  const crop = (id: string | null) => farm.crops.find((c) => c.id === id)
  return (
    <>
      <Top title={t('money')} />
      <div className="border-b border-line bg-white px-4 pt-3 pb-4">
        <Segments label={t('date')} value={period.length === 4 ? 'year' : 'month'} options={[['month', t('month')], ['year', t('year')]]} onChange={(v) => setPeriod(v === 'year' ? period.slice(0, 4) : period.length === 7 ? period : period === today().slice(0, 4) ? today().slice(0, 7) : `${period}-01`)} />
        <div className="my-1 flex items-center justify-between">
          <button className="grid size-12 place-items-center" aria-label={t('previous')} onClick={() => setPeriod(shiftPeriod(period, -1))}><ChevronLeft aria-hidden /></button>
          <span aria-live="polite" className="text-lg font-bold">{s.period(period)}</span>
          <button className="grid size-12 place-items-center" aria-label={t('next')} onClick={() => setPeriod(shiftPeriod(period, 1))}><ChevronRight aria-hidden /></button>
        </div>
        <Summary {...totals(rows)} rupees={rupees} />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button className="btn-line" onClick={() => open({ type: 'money', kind: 'expense' })}><Plus aria-hidden size={20} />{t('expense')}</button>
          <button className="btn-main" onClick={() => open({ type: 'money', kind: 'income' })}><Plus aria-hidden size={20} />{t('sale')}</button>
        </div>
      </div>
      {toCollect(farm.money).length > 0 && <a className="row border-b border-line bg-white" href="#/collect"><span className="flex-1 font-semibold">{t('toCollect')}</span><span className="num">{rupees(toCollect(farm.money).reduce((n, m) => n + unpaid(m), 0))}</span><ChevronRight aria-hidden /></a>}
      <div className="px-4 py-4"><Segments label={t('money')} value={view} options={[['entries', t('entries')], ['crop', t('byCrop')]]} onChange={setView} /></div>
      {rows.length === 0 ? <Empty>{t('noMoney')}</Empty> : view === 'entries' ? (
        <ul className="list">{rows.map((m) => (
          <li key={m.id}><button className="row" onClick={() => open({ type: 'money', kind: m.kind, row: m })}>
            <span className="min-w-0 flex-1"><span className="block font-semibold">{m.category === 'crop_sale' ? cropName(crop(m.crop_id)) || label('c_crop_sale') : label(`c_${m.category}`)}</span>
              <span className="sub block">{join(date(m.on_date), m.category !== 'crop_sale' && cropName(crop(m.crop_id)), label(m.product), m.qty !== null && `${num(m.qty)} ${label(m.unit)}`, m.party, farm.workers.find((w) => w.id === m.worker_id)?.name, m.notes, m.by_name)}</span>
              {unpaid(m) > 0 && <span className="block text-[15px] font-semibold text-mace">{t('toCollect')}: {rupees(unpaid(m))}</span>}</span>
            {farm.photos.some((p) => p.money_id === m.id) && <Camera aria-label={t('photo')} size={20} className="shrink-0 text-soft" />}
            <span className={`num shrink-0 ${m.kind === 'income' ? 'text-leaf' : 'text-mace'}`}>{m.kind === 'income' ? '+' : '−'}{rupees(m.amount)}</span>
          </button></li>
        ))}</ul>
      ) : (
        <ul className="list">{profitByCrop(rows).map((r) => (
          <li key={r.crop_id ?? 'general'} className="px-4 py-3">
            <p className="flex items-center justify-between gap-3 text-lg font-bold"><span className="flex items-center gap-2">{r.crop_id && <Dot crop={crop(r.crop_id)} />}{r.crop_id ? cropName(crop(r.crop_id)) : t('general')}</span><span className={`tabular-nums ${r.profit < 0 ? 'text-mace' : 'text-leaf'}`}>{rupees(r.profit)}</span></p>
            <p className="sub">{t('income')} {rupees(r.income)} · {t('expense')} {rupees(r.expense)}</p>
          </li>
        ))}</ul>
      )}
    </>
  )
}

const SUGGEST: [Key, number, RepeatUnit, string?][] = [
  ['sIrrigate', 1, 'week'], ['sManure', 6, 'month'], ['sWeed', 3, 'month'], ['sSpray', 1, 'month'],
  ['sCoconut', 45, 'day', 'coconut'], ['sBanana', 1, 'month', 'banana'], ['sNutmeg', 1, 'week', 'nutmeg'], ['sAreca', 1, 'month', 'areca'],
]

export function Tasks({ open }: P) {
  const { t, farm, date } = useStore()
  const openTasks = farm.tasks.filter((x) => !x.done_on).sort((a, b) => a.due_on.localeCompare(b.due_on))
  const now = today()
  const due = openTasks.filter((x) => x.due_on <= now)
  const later = openTasks.filter((x) => x.due_on > now)
  const done = farm.tasks.filter((x) => x.last_done_on).sort((a, b) => b.last_done_on!.localeCompare(a.last_done_on!)).slice(0, 10)
  const codes = new Set(farm.crops.map((c) => c.code))
  return (
    <>
      <Top title={t('tasks')} action={<AddBtn label={t('addTask')} onClick={() => open({ type: 'task' })} />} />
      {openTasks.length === 0 && <div className="pt-5"><Empty>{t('noTasks')}</Empty></div>}
      {due.length > 0 && <><div className="head"><h2>{t('dueNow')}</h2></div><ul className="list">{due.map((x) => <TaskRow key={x.id} task={x} open={open} />)}</ul></>}
      {later.length > 0 && <><div className="head"><h2>{t('upcoming')}</h2></div><ul className="list">{later.map((x) => <TaskRow key={x.id} task={x} open={open} />)}</ul></>}
      <div className="px-4 pt-5 pb-2"><h2 className="text-lg font-bold">{t('suggestions')}</h2><p className="sub">{t('suggestHint')}</p></div>
      <div className="flex flex-wrap gap-2 px-4">{SUGGEST.filter(([, , , c]) => !c || codes.has(c)).map(([key, n, unit]) => <button key={key} className="btn-line" onClick={() => open({ type: 'task', preset: { title: t(key), n, unit } })}><Plus aria-hidden size={18} />{t(key)}</button>)}</div>
      {done.length > 0 && <><div className="head"><h2>{t('recentlyDone')}</h2></div><ul className="list">{done.map((x) => <li key={x.id}><button className="row" onClick={() => open({ type: 'task', row: x })}><Check aria-hidden className="shrink-0 text-leaf" /><span className="flex-1"><span className="block">{x.title}</span><span className="sub block">{join(date(x.last_done_on!), x.last_done_by)}</span></span></button></li>)}</ul></>}
    </>
  )
}

export function More() {
  const { t } = useStore()
  const links: [string, Key, typeof Cog][] = [['labour', 'labour', HardHat], ['animals', 'animals', PawPrint], ['supplies', 'supplies', Package], ['deleted', 'recentlyDeleted', Trash2], ['settings', 'settings', Cog]]
  return (
    <>
      <Top title={t('more')} />
      <ul className="list mt-4">{links.map(([p, k, Icon]) => <li key={p}><a href={`#/${p}`} className="row"><Icon aria-hidden className="text-leaf" /><span className="flex-1 text-lg font-semibold">{t(k)}</span><ChevronRight aria-hidden /></a></li>)}</ul>
    </>
  )
}

export function Animals({ open }: P) {
  const { t, farm, label, num, date } = useStore()
  const care = careDue(farm.animal_logs)
  return (
    <>
      <Top title={t('animals')} back="#/more" action={<AddBtn label={t('add')} onClick={() => open({ type: 'animal' })} />} />
      <div className="pt-4">{farm.animals.length === 0 ? <Empty>{t('noAnimals')}</Empty> : <ul className="list">{farm.animals.map((a) => {
        const next = care.find((l) => l.animal_id === a.id)
        return <li key={a.id}><a href={`#/animals/${a.id}`} className="row"><span className="flex-1"><span className="block text-lg font-semibold">{a.name}</span><span className="sub block">{join(label(a.kind), a.heads !== 1 && num(a.heads))}</span>{next && <span className={`block text-[15px] font-semibold ${next.next_due! <= today() ? 'text-mace' : 'text-soft'}`}>{next.title}: {date(next.next_due!)}</span>}</span><ChevronRight aria-hidden /></a></li>
      })}</ul>}</div>
    </>
  )
}

export function AnimalDetail({ open, id }: P & { id: string }) {
  const { t, farm, label, num, date } = useStore()
  const a = farm.animals.find((x) => x.id === id)
  if (!a) return <Top title={t('animals')} back="#/animals" />
  const logs = newest(farm.animal_logs.filter((l) => l.animal_id === id))
  const month = inPeriod(logs, today().slice(0, 7))
  const got = (k: 'milk' | 'eggs') => month.filter((l) => l.kind === k).reduce((n, l) => n + (l.qty ?? 0), 0)
  return (
    <>
      <Top title={a.name} back="#/animals" sub={join(label(a.kind), a.heads !== 1 && num(a.heads), a.born_on && `${t('bornOn')} ${date(a.born_on)}`, a.notes)} action={<button className="btn shrink-0 border border-white/50 text-white" onClick={() => open({ type: 'animal', row: a })}>{t('edit')}</button>} />
      <div className="head"><h2>{t('records')}</h2><button className="btn-main" onClick={() => open({ type: 'animalLog', animalId: id })}><Plus aria-hidden size={20} />{t('add')}</button></div>
      {got('milk') + got('eggs') > 0 && <p className="px-4 pb-3">{t('thisMonth')}: <span className="num">{join(got('milk') > 0 && `${num(got('milk'))} ${t('litres')} ${t('milk')}`, got('eggs') > 0 && `${num(got('eggs'))} ${t('eggs')}`)}</span></p>}
      {logs.length === 0 ? <Empty>{t('noRecords')}</Empty> : <ul className="list">{logs.map((l) => <li key={l.id}><button className="row" onClick={() => open({ type: 'animalLog', row: l })}><span className="flex-1"><span className="block font-semibold">{l.title || label(l.kind)}</span><span className="sub block">{join(date(l.on_date), l.title && label(l.kind), l.next_due && `${t('nextDue')} ${date(l.next_due)}`, l.by_name, l.notes)}</span></span>{l.qty !== null && <span className="num shrink-0">{num(l.qty)}{l.kind === 'milk' && ` ${t('litres')}`}</span>}</button></li>)}</ul>}
      <PhotoSection owner="animal" id={id} />
    </>
  )
}

export function Supplies({ open }: P) {
  const { t, farm, label, num } = useStore()
  return (
    <>
      <Top title={t('supplies')} back="#/more" action={<AddBtn label={t('add')} onClick={() => open({ type: 'supply' })} />} />
      <div className="pt-4">{farm.supplies.length === 0 ? <Empty>{t('noSupplies')}</Empty> : <ul className="list">{farm.supplies.map((s) => {
        const left = stockLeft(farm.supply_moves, s.id)
        return <li key={s.id}><a href={`#/supplies/${s.id}`} className="row"><span className="flex-1 text-lg font-semibold">{s.name}</span>{isLow(s, left) && <span className="rounded bg-turmeric px-2 font-semibold">{t('lowStock')}</span>}<span className="num">{num(left)} {label(s.unit)}</span><ChevronRight aria-hidden /></a></li>
      })}</ul>}</div>
    </>
  )
}

export function SupplyDetail({ open, id }: P & { id: string }) {
  const { t, farm, label, num, date, apply, toast } = useStore()
  const s = farm.supplies.find((x) => x.id === id)
  if (!s) return <Top title={t('supplies')} back="#/supplies" />
  const moves = newest(farm.supply_moves.filter((m) => m.supply_id === id))
  const left = stockLeft(moves, id)
  const remove = (mid: string) => apply([{ op: 'delete', table: 'supply_moves', id: mid }]).then(() => toast(t('deleted')), () => toast(t('errOffline'), true))
  return (
    <>
      <Top title={s.name} back="#/supplies" sub={s.notes ?? undefined} action={<button className="btn shrink-0 border border-white/50 text-white" onClick={() => open({ type: 'supply', row: s })}>{t('edit')}</button>} />
      <div className="border-b border-line bg-white px-4 py-5">
        <p className="text-3xl font-bold tabular-nums">{num(left)} <span className="text-xl">{label(s.unit)} {t('left')}</span></p>
        {isLow(s, left) && <p className="mt-1 inline-block rounded bg-turmeric px-2 font-semibold">{t('runningLow')}</p>}
        <div className="mt-4 grid grid-cols-2 gap-3"><button className="btn-line" onClick={() => open({ type: 'move', dir: 'buy', supplyId: id })}>{t('buySupply')}</button><button className="btn-main" disabled={left <= 0} onClick={() => open({ type: 'move', dir: 'use', supplyId: id })}>{t('useSupply')}</button></div>
      </div>
      <div className="head"><h2>{t('history')}</h2></div>
      {moves.length === 0 ? <Empty>{t('noRecords')}</Empty> : <ul className="list">{moves.map((m) => <li key={m.id} className="row"><span className="min-w-0 flex-1"><span className="block"><span className="font-semibold">{t(m.delta > 0 ? 'added' : 'used')}</span> <span className="num">{num(Math.abs(m.delta))} {label(s.unit)}</span></span><span className="sub block">{join(date(m.on_date), m.by_name, m.notes)}</span></span><ConfirmButton className="btn-bad max-w-36 shrink-0 text-[15px]" label={t('delete')} confirm={t('confirmDelete')} onConfirm={() => void remove(m.id)} /></li>)}</ul>}
    </>
  )
}

function Restore({ disabled }: { disabled: boolean }) {
  const { t, num, date, latest, apply, toast } = useStore()
  const [plan, setPlan] = useState<{ from: string; ops: Op[] } | null>(null)
  const [done, setDone] = useState<number | null>(null)
  async function choose(file: File) {
    setPlan(null)
    let backup: Backup
    try { backup = readBackup(await file.text()) } catch { return toast(t('restoreBadFile'), true) }
    try {
      const ops = restoreOps(backup, await latest())
      if (ops.length) setPlan({ from: backup.saved_on, ops })
      else toast(t('restoreSame'))
    } catch { toast(t('errOffline'), true) }
  }
  async function run(ops: Op[]) {
    setDone(0)
    try {
      let n = 0
      for (const b of batches(ops)) { await apply(b, true); setDone((n += b.length)) }
      toast(t('restoreDone'))
    } catch { toast(t('restoreFailed'), true) }
    setPlan(null)
    setDone(null)
  }
  if (!plan) return (
    <label className={`btn-line w-full cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-[#1b7bd0] ${disabled ? 'pointer-events-none opacity-50' : ''}`}>
      <input type="file" accept=".json,application/json" className="sr-only" disabled={disabled} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void choose(f) }} />{t('chooseBackup')}
    </label>
  )
  return (
    <div className="space-y-3 border-t border-line pt-4">
      <p className="flex justify-between gap-3"><span>{t('restoreFrom')}</span><span className="num shrink-0">{date(plan.from)}</span></p>
      <p className="flex justify-between gap-3"><span>{t('restoreCount')}</span><span className="num shrink-0">{num(plan.ops.length)}</span></p>
      <p>{t('restoreBody')}</p>
      <div className="grid grid-cols-2 gap-3">
        <button className="btn-line" disabled={done !== null} onClick={() => setPlan(null)}>{t('cancel')}</button>
        <button className="btn-main" disabled={done !== null} onClick={() => void run(plan.ops)}>{done === null ? t('restoreNow') : `${t('restoring')} ${num(done)}/${num(plan.ops.length)}`}</button>
      </div>
    </div>
  )
}

export function Settings({ open }: P) {
  const s = useStore()
  const { t, farm, me, setMe, toast, cropName, label } = s
  const [name, setName] = useState(me)
  const [farmName, setFarmName] = useState(farm.farm.name)
  const [busy, setBusy] = useState(false)
  async function act(fn: () => Promise<unknown>, ok: Key, failed: Key = 'errOffline') {
    setBusy(true)
    try { await fn(); toast(t(ok)) } catch { toast(t(failed), true) } finally { setBusy(false) }
  }
  async function backup() {
    const { photos: _, ...records } = await s.latest()
    const data = JSON.stringify({ app: 'agritracker', version: 1, saved_on: today(), ...records }, null, 2)
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `agritracker-backup-${today()}.json`
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  return (
    <>
      <Top title={t('settings')} back="#/more" />
      <form className="border-b border-line bg-white px-4 py-4" onSubmit={(e) => { e.preventDefault(); void act(async () => { if (farmName.trim() !== farm.farm.name) await s.renameFarm(farmName.trim()); setMe(name.trim()) }, 'saved') }}>
        <label htmlFor="me" className="mb-1 block font-semibold">{t('yourName')} <span className="font-normal text-soft">({t('optional')})</span></label><input id="me" className="field" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="farm" className="mt-4 mb-1 block font-semibold">{t('farmName')}</label><input id="farm" className="field" maxLength={80} value={farmName} onChange={(e) => setFarmName(e.target.value)} />
        <button className="btn-main mt-4 w-full" disabled={busy || !farmName.trim()}>{t('save')}</button>
      </form>
      <div className="head"><h2>{t('backup')}</h2></div>
      <div className="space-y-3 border-y border-line bg-white px-4 py-4"><p>{t('backupBody')}</p><button className="btn-main w-full" disabled={busy} onClick={() => void act(backup, 'backupDone', 'backupFailed')}>{t('downloadBackup')}</button><Restore disabled={busy} /></div>
      <div className="head"><h2>{t('cropTypes')}</h2><button className="btn-line" onClick={() => open({ type: 'crop' })}><Plus aria-hidden size={20} />{t('add')}</button></div>
      <ul className="list">{farm.crops.map((c) => <li key={c.id}><button className="row" onClick={() => open({ type: 'crop', row: c })}><Dot crop={c} /><span className="flex-1 font-semibold">{cropName(c)}</span><span className="sub">{c.units.map(label).join(', ')}</span></button></li>)}</ul>
    </>
  )
}
