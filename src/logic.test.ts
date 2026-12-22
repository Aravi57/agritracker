import { expect, test } from 'vitest'
import { addInterval, careDue, completeTask, daysBetween, harvestTotals, profitByCrop, shiftPeriod, stockLeft, toCollect, totals, unpaid, wagesOwed } from './logic'
import type { AnimalLog, Harvest, Money, SupplyMove, Task, Work } from './types'

const money = (m: Partial<Money>) => ({ id: 'x', kind: 'expense', amount: 1, on_date: '2026-01-01', category: 'other', crop_id: null, ...m }) as Money
const task = (t: Partial<Task>) => ({ id: 't', title: 'x', due_on: '2026-01-01', repeat_n: null, repeat_unit: null, done_on: null, ...t }) as Task

test('date steps handle month ends, leap years and year change', () => {
  expect(addInterval('2026-01-31', 1, 'month')).toBe('2026-02-28')
  expect(addInterval('2028-02-29', 1, 'year')).toBe('2029-02-28')
  expect(addInterval('2026-12-28', 1, 'week')).toBe('2027-01-04')
  expect(addInterval('2026-11-30', 3, 'month')).toBe('2027-02-28')
  expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3)
})
test('repeating tasks jump past missed dates and stay open', () => {
  const t = completeTask(task({ due_on: '2026-01-01', repeat_n: 1, repeat_unit: 'week' }), '2026-01-20', 'A')
  expect(t).toMatchObject({ due_on: '2026-01-22', done_on: null, last_done_on: '2026-01-20', last_done_by: 'A' })
})
test('a repeating task done early still moves on one step', () => {
  expect(completeTask(task({ due_on: '2026-03-10', repeat_n: 1, repeat_unit: 'month' }), '2026-03-01', null).due_on).toBe('2026-04-10')
})
test('one-off tasks close', () => {
  expect(completeTask(task({}), '2026-01-02', null)).toMatchObject({ done_on: '2026-01-02', due_on: '2026-01-01' })
})
test('profit per crop adds up to the overall profit, general costs last', () => {
  const rows = [money({ amount: 0.1 }), money({ amount: 0.2 }), money({ kind: 'income', amount: 500, crop_id: 'a' }), money({ amount: 120, crop_id: 'a' }), money({ amount: 40, crop_id: 'b' })]
  const by = profitByCrop(rows)
  expect(by.map((r) => [r.crop_id, r.profit])).toEqual([['a', 380], ['b', -40], [null, -0.3]])
  expect(totals(rows).profit).toBeCloseTo(by.reduce((s, r) => s + r.profit, 0))
})
test('periods', () => {
  expect(shiftPeriod('2026-12', 1)).toBe('2027-01')
  expect(shiftPeriod('2026', -1)).toBe('2025')
})
test('stock is the sum of its own moves', () => {
  const m = (supply_id: string, delta: number) => ({ supply_id, delta }) as SupplyMove
  expect(stockLeft([m('a', 10.5), m('a', -0.2), m('b', 9)], 'a')).toBe(10.3)
})
test('nut and mace are never added together', () => {
  const h = (product: string, qty: number) => ({ product, qty, unit: 'kg' }) as Harvest
  expect(harvestTotals([h('nut', 5), h('mace', 1), h('nut', 2)])).toEqual([{ product: 'nut', unit: 'kg', qty: 7 }, { product: 'mace', unit: 'kg', qty: 1 }])
})
test('a newer dose replaces the old due date, other vaccines stay due', () => {
  const l = (title: string, on_date: string, next_due: string | null) => ({ animal_id: 'c', kind: 'vaccine', title, on_date, next_due }) as AnimalLog
  expect(careDue([l('FMD', '2026-01-01', '2026-07-01'), l('fmd ', '2026-07-02', '2027-01-02'), l('BQ', '2026-02-01', '2026-08-01')]).map((x) => x.next_due)).toEqual(['2026-08-01', '2027-01-02'])
})
test('wages owed: half days, changed rates, payments and advances, one worker at a time', () => {
  const work = [{ worker_id: 'a', days: 0.5, wage: 700 }, { worker_id: 'a', days: 1, wage: 750 }, { worker_id: 'b', days: 1, wage: 600 }] as Work[]
  expect(wagesOwed({ work, money: [money({ worker_id: 'a', amount: 600 })] }, 'a')).toBe(500)
  expect(wagesOwed({ work, money: [money({ worker_id: 'b', amount: 1000 })] }, 'b')).toBe(-400)
})
test('unpaid sales: part payments, paid ones left out, earliest date first', () => {
  const sale = (id: string, received: number | null, pay_due: string | null = null) => money({ id, kind: 'income', amount: 100.5, received, pay_due })
  expect([unpaid(sale('a', 40)), unpaid(sale('a', null)), unpaid(sale('a', 0)), unpaid(money({ received: 0 }))]).toEqual([60.5, 0, 100.5, 0])
  expect(toCollect([sale('none', 0), sale('paid', null), sale('late', 0, '2026-05-01'), sale('soon', 1, '2026-02-01')]).map((m) => m.id)).toEqual(['soon', 'late', 'none'])
})
