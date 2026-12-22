import type { AnimalLog, Farm, Harvest, Money, RepeatUnit, SupplyMove, Task } from './types'

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d ?? 1)
}
export const today = () => iso(new Date())

export function addInterval(date: string, n: number, unit: RepeatUnit): string {
  const d = parse(date)
  if (unit === 'day' || unit === 'week') {
    d.setDate(d.getDate() + n * (unit === 'week' ? 7 : 1))
    return iso(d)
  }
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n * (unit === 'year' ? 12 : 1))
  // 31 Jan + 1 month is the last day of February, not 3 March
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return iso(d)
}

export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5)

/** Repeating tasks move to their next date after today; one-off tasks are closed. */
export function completeTask(task: Task, now: string, by: string | null): Task {
  const done = { ...task, last_done_on: now, last_done_by: by }
  if (!task.repeat_n || !task.repeat_unit) return { ...done, done_on: now }
  let next = task.due_on
  for (let i = 1; next <= now || i === 1; i++) next = addInterval(task.due_on, task.repeat_n * i, task.repeat_unit)
  return { ...done, due_on: next }
}

const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100

/** Wages earned minus wages paid. Below zero is an advance. */
export const wagesOwed = (farm: Pick<Farm, 'work' | 'money'>, workerId: string) =>
  sum([...farm.work.filter((w) => w.worker_id === workerId).map((w) => w.days * w.wage), ...farm.money.filter((m) => m.worker_id === workerId).map((m) => -m.amount)])

export const unpaid = (m: Money) => (m.kind === 'income' && m.received != null ? sum([m.amount, -m.received]) : 0)

/** Sales still to be paid, the earliest expected date first. */
export const toCollect = (money: Money[]) =>
  money.filter((m) => unpaid(m) > 0).sort((a, b) => (a.pay_due ?? '9999').localeCompare(b.pay_due ?? '9999') || a.on_date.localeCompare(b.on_date))

/** `period` is a date prefix: "2026" or "2026-12". */
export const inPeriod = <T extends { on_date: string }>(rows: T[], period: string) =>
  rows.filter((r) => r.on_date.startsWith(period))

export function totals(money: Money[]) {
  const income = sum(money.filter((m) => m.kind === 'income').map((m) => m.amount))
  const expense = sum(money.filter((m) => m.kind === 'expense').map((m) => m.amount))
  return { income, expense, profit: sum([income, -expense]) }
}

/** Entries without a crop are grouped under null so the parts always add up to the whole. */
export function profitByCrop(money: Money[]) {
  const ids = [...new Set(money.map((m) => m.crop_id))]
  return ids
    .map((crop_id) => ({ crop_id, ...totals(money.filter((m) => m.crop_id === crop_id)) }))
    .sort((a, b) => Number(a.crop_id === null) - Number(b.crop_id === null) || b.profit - a.profit)
}

export function shiftPeriod(period: string, by: number) {
  if (period.length === 4) return String(Number(period) + by)
  return addInterval(`${period}-01`, by, 'month').slice(0, 7)
}

export const stockLeft = (moves: SupplyMove[], supplyId: string) =>
  sum(moves.filter((m) => m.supply_id === supplyId).map((m) => m.delta))

export function harvestTotals(harvests: Harvest[]) {
  const out = new Map<string, { product: string | null; unit: string; qty: number }>()
  for (const h of harvests) {
    const k = `${h.product}|${h.unit}`
    out.set(k, { product: h.product, unit: h.unit, qty: sum([out.get(k)?.qty ?? 0, h.qty]) })
  }
  return [...out.values()]
}

/** The newest record of each vaccine or treatment per animal decides its next date. */
export function careDue(logs: AnimalLog[]) {
  const latest = new Map<string, AnimalLog>()
  for (const l of logs) {
    if (l.kind !== 'vaccine' && l.kind !== 'health') continue
    const k = `${l.animal_id}|${l.kind}|${(l.title ?? '').trim().toLowerCase()}`
    const cur = latest.get(k)
    if (!cur || l.on_date >= cur.on_date) latest.set(k, l)
  }
  return [...latest.values()].filter((l) => l.next_due).sort((a, b) => a.next_due!.localeCompare(b.next_due!))
}
