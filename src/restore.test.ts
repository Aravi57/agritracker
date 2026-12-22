import { expect, test } from 'vitest'
import { batches, readBackup, restoreOps } from './restore'
import type { Farm, Op } from './types'

const farm = (o: object = {}) => ({ farm: { name: 'x' }, crops: [], plots: [], plantings: [], harvests: [], workers: [], work: [], money: [], tasks: [], animals: [], animal_logs: [], supplies: [], supply_moves: [], ...o }) as unknown as Farm
const file = (o: object = {}) => JSON.stringify({ app: 'agritracker', version: 1, saved_on: '2026-12-22', ...farm(), ...o })

test('puts back deleted and changed records, parents first, and leaves the rest alone', () => {
  const kept = { id: 'k', name: 'Same', created_at: 'old' }
  const backup = farm({ plantings: [{ id: 'pl', plot_id: 'gone' }], plots: [kept, { id: 'gone', name: 'Gone' }, { id: 'c', name: 'Before' }] })
  const now = farm({ plots: [{ name: 'Same', id: 'k', created_at: 'new' }, { id: 'c', name: 'After' }, { id: 'later', name: 'Added later' }] })
  expect(restoreOps(backup, now).map((o) => [o.op, o.table, o.op === 'save' && o.row.id])).toEqual([['save', 'plots', 'gone'], ['save', 'plots', 'c'], ['save', 'plantings', 'pl']])
  expect(restoreOps(now, now)).toEqual([])
})
test('an older backup does not wipe newer fields', () => {
  const old = JSON.parse(file({ money: [{ id: 'm', amount: 5 }, { id: 'n', amount: 9 }], workers: undefined, work: undefined }))
  const now = farm({ money: [{ id: 'm', amount: 5, received: 2 }, { id: 'n', amount: 8, received: 1 }] })
  expect(restoreOps(readBackup(JSON.stringify(old)), now)).toEqual([{ op: 'save', table: 'money', row: { id: 'n', amount: 9, received: 1 } }])
})
test('batches stay inside the database limits and keep order', () => {
  const ops = Array.from({ length: 45 }, (_, i) => ({ op: 'save', table: 'tasks', row: { id: String(i), notes: 'x'.repeat(i < 20 ? 4000 : 1) } })) as unknown as Op[]
  const b = batches(ops)
  expect(b.flat()).toEqual(ops)
  expect(b.every((x) => x.length > 0 && x.length <= 20 && JSON.stringify(x).length < 45000)).toBe(true)
  expect(batches([])).toEqual([])
})
test('refuses files that are not a complete AgriTracker backup', () => {
  expect(readBackup(file()).saved_on).toBe('2026-12-22')
  for (const bad of ['hello', 'null', '{}', file({ app: 'other' }), file({ version: 2 }), file({ money: undefined }), file({ plots: [null] }), file({ saved_on: 'x' })]) expect(() => readBackup(bad)).toThrow()
})
