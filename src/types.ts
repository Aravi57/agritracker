type Base = { id: string; by_name?: string | null; created_at?: string; notes?: string | null }
export type Crop = Base & { code: string | null; name: string; name_ta: string | null; products: string[]; units: string[] }
export type Plot = Base & { name: string; area: number | null; area_unit: 'cent' | 'acre' }
export type Planting = Base & { plot_id: string; crop_id: string; plants: number | null; planted_on: string | null; cycle: number }
export type Harvest = Base & { planting_id: string; on_date: string; product: string | null; qty: number; unit: string; cycle: number }
export type Money = Base & {
  kind: 'expense' | 'income'; amount: number; on_date: string; category: string; crop_id: string | null
  plot_id: string | null; product: string | null; qty: number | null; unit: string | null; party: string | null; worker_id: string | null
  /** Sales only: null means paid in full. */
  received: number | null; pay_due: string | null
}
export type Worker = Base & { name: string; daily_wage: number }
export type Work = Base & { worker_id: string; on_date: string; days: number; wage: number }
export type PhotoOwner = 'plot' | 'money' | 'animal'
export type Photo = { id: string; plot_id: string | null; money_id: string | null; animal_id: string | null; by_name: string | null; created_at: string }
export type RepeatUnit = 'day' | 'week' | 'month' | 'year'
export type Task = Base & {
  title: string; due_on: string; repeat_n: number | null; repeat_unit: RepeatUnit | null; plot_id: string | null
  done_on: string | null; last_done_on: string | null; last_done_by: string | null
}
export type Animal = Base & { name: string; kind: 'cow' | 'buffalo' | 'goat' | 'poultry' | 'other'; heads: number; born_on: string | null }
export type AnimalLog = Base & {
  animal_id: string; kind: 'milk' | 'eggs' | 'vaccine' | 'health'; on_date: string; qty: number | null
  title: string | null; next_due: string | null
}
export type Supply = Base & { name: string; unit: string; low_at: number | null }
export type SupplyMove = Base & { supply_id: string; delta: number; on_date: string }

export type Tables = {
  crops: Crop; plots: Plot; plantings: Planting; harvests: Harvest; workers: Worker; work: Work; money: Money; tasks: Task
  animals: Animal; animal_logs: AnimalLog; supplies: Supply; supply_moves: SupplyMove
}
export type Farm = { farm: { name: string }; photos: Photo[] } & { [K in keyof Tables]: Tables[K][] }
export type Op =
  | { [K in keyof Tables]: { op: 'save'; table: K; row: Tables[K] } }[keyof Tables]
  | { op: 'delete'; table: keyof Tables; id: string }
/** One delete, with a count of the records that went with it. */
export type Deleted = { batch: string; table: keyof Tables | 'photos'; row: Record<string, unknown>; with_it: number; deleted_by: string | null; deleted_at: string }
