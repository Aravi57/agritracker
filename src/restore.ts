import type { Farm, Op, Tables } from './types'

/** Parents come before the records that point at them. */
const ORDER: (keyof Tables)[] = ['crops', 'plots', 'plantings', 'harvests', 'money', 'tasks', 'animals', 'animal_logs', 'supplies', 'supply_moves']
export type Backup = Farm & { saved_on: string }

export function readBackup(text: string): Backup {
  const d = JSON.parse(text)
  const ok = d?.app === 'agritracker' && d.version === 1 && /^\d{4}-\d{2}-\d{2}$/.test(d.saved_on) &&
    ORDER.every((t) => Array.isArray(d[t]) && d[t].every((r: { id?: unknown } | null) => typeof r?.id === 'string'))
  if (!ok) throw new Error('bad_file')
  return d
}

const same = (a: object, b: object | undefined) => {
  const flat = (o: object) => JSON.stringify(Object.entries(o).filter(([k]) => k !== 'created_at').sort(([x], [y]) => (x < y ? -1 : 1)))
  return !!b && flat(a) === flat(b)
}

/** Only records that are missing or different now. Records added after the backup are never touched. */
export function restoreOps(backup: Farm, now: Farm): Op[] {
  return ORDER.flatMap((table) => {
    const current = new Map((now[table] as { id: string }[]).map((r) => [r.id, r]))
    return (backup[table] as { id: string }[]).filter((r) => !same(r, current.get(r.id))).map((row) => ({ op: 'save', table, row }) as unknown as Op)
  })
}

/** The database takes at most 20 records and 50,000 characters at a time. */
export function batches(ops: Op[]): Op[][] {
  const out: Op[][] = []
  let size = 0
  for (const op of ops) {
    const n = JSON.stringify(op).length
    if (!out.length || out.at(-1)!.length === 20 || size + n > 30000) { out.push([]); size = 0 }
    out.at(-1)!.push(op)
    size += n
  }
  return out
}
