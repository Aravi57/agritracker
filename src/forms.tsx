import { useState } from 'react'
import type { Key, T } from './i18n'
import { stockLeft, today, unpaid } from './logic'
import { PhotoInput, PhotoStrip, src } from './photos'
import type { Animal, AnimalLog, Crop, Harvest, Money, Op, Planting, Plot, Supply, Task, RepeatUnit, Work, Worker } from './types'
import { useStore } from './store'
import { Form, type Field, type Values } from './ui'

export type SheetSpec =
  | { type: 'plot'; row?: Plot }
  | { type: 'planting'; plotId: string; row?: Planting }
  | { type: 'harvest'; plantingId?: string; row?: Harvest }
  | { type: 'crop'; row?: Crop }
  | { type: 'money'; kind: 'expense' | 'income'; row?: Money; preset?: Values }
  | { type: 'receive'; row: Money }
  | { type: 'worker'; row?: Worker }
  | { type: 'work'; row: Work }
  | { type: 'task'; row?: Task; preset?: { title: string; n: number; unit: RepeatUnit } }
  | { type: 'animal'; row?: Animal }
  | { type: 'animalLog'; animalId?: string; row?: AnimalLog }
  | { type: 'supply'; row?: Supply }
  | { type: 'move'; dir: 'use' | 'buy'; supplyId?: string }

const COSTS = ['labour', 'fertiliser', 'plants', 'pesticide', 'water', 'transport', 'tools', 'feed', 'vet', 'other']
const SALES = ['crop_sale', 'milk_eggs', 'animal_sale', 'other']
const UNITS = ['kg', 'bag', 'litre', 'nos', 'tonne', 'bunch']
const REPEAT_LABEL: Record<RepeatUnit, Key> = { day: 'day', week: 'week', month: 'months', year: 'years' }

const str = (x: unknown) => (x === null || x === undefined ? '' : String(x))
const orNull = (s?: string) => s || null
const numOr = (s?: string) => (s ? Number(s) : null)
const opts = (codes: string[], label: T['label']): [string, string][] => codes.map((c) => [c, label(c)])
/** Every column is sent, so an edit never leaves an old value behind. */
const save = <R extends { id: string }>(table: Op['table'], row: R): Op => ({ op: 'save', table, row }) as unknown as Op

export function SheetHost({ spec, onClose }: { spec: SheetSpec; onClose: () => void }) {
  const s = useStore()
  const { t, label, farm, cropName, num } = s
  const row = 'row' in spec ? spec.row : undefined
  // Fixed for the life of the form, so pressing Save again after a lost reply cannot create a second record.
  const [newId] = useState(() => crypto.randomUUID())
  const [otherId] = useState(() => crypto.randomUUID())
  const [photo, setPhoto] = useState<{ id: string; data: string } | null>(null)
  const id = row?.id ?? newId
  const by_name = row?.by_name ?? null
  const notes: Field = { name: 'notes', label: t('notes'), type: 'textarea' }
  const date: Field = { name: 'on_date', label: t('date'), type: 'date', required: true }
  const title = (add: Key) => (row ? `${t('edit')}: ${t(add)}` : t(add))
  const crops = farm.crops.map((c): [string, string] => [c.id, cropName(c)])
  const plots = farm.plots.map((p): [string, string] => [p.id, p.name])
  const removal = (table: Op['table'], warn?: string) => (row ? { ops: [{ op: 'delete', table, id: row.id } as Op], warn } : undefined)
  const base = { onClose }

  const productFields = (crop: Crop | undefined, required: boolean): Field[] => crop ? [
    ...(crop.products.length ? [{ name: 'product', label: t('product'), type: 'choice', required: true, options: opts(crop.products, label) } as Field] : []),
    { name: 'qty', label: t('quantity'), type: 'number', required },
    { name: 'unit', label: t('unit'), type: 'choice', required: true, options: opts(crop.units, label) },
  ] : []

  switch (spec.type) {
    case 'plot': {
      const r = spec.row
      return <Form {...base} title={title('plot')} initial={{ name: str(r?.name), area: str(r?.area), area_unit: r?.area_unit ?? 'cent', notes: str(r?.notes) }}
        fields={() => [
          { name: 'name', label: t('plotName'), hint: t('plotNameHint'), required: true },
          { name: 'area', label: t('area'), type: 'number' },
          { name: 'area_unit', label: t('unit'), type: 'choice', required: true, options: opts(['cent', 'acre'], label) }, notes]}
        ops={(v) => [save('plots', { id, by_name, name: v.name, area: numOr(v.area), area_unit: v.area_unit, notes: orNull(v.notes) })]}
        remove={removal('plots', t('plotDeleteWarn'))} />
    }
    case 'planting': {
      const r = spec.row
      return <Form {...base} title={title('crop')} initial={{ crop_id: r?.crop_id ?? '', plants: str(r?.plants), planted_on: str(r?.planted_on), cycle: str(r?.cycle ?? 1), notes: str(r?.notes) }}
        fields={(v) => [
          { name: 'crop_id', label: t('crop'), type: 'select', required: true, options: crops },
          { name: 'plants', label: t('plantCount'), type: 'number', whole: true },
          { name: 'planted_on', label: t('plantedOn'), type: 'date' },
          ...(farm.crops.find((c) => c.id === v.crop_id)?.code === 'banana' ? [{ name: 'cycle', label: t('cycle'), hint: t('cycleHint'), type: 'number', whole: true, required: true } as Field] : []), notes]}
        ops={(v) => [save('plantings', { id, by_name, plot_id: spec.plotId, crop_id: v.crop_id, plants: numOr(v.plants), planted_on: orNull(v.planted_on), cycle: numOr(v.cycle) ?? 1, notes: orNull(v.notes) })]}
        remove={removal('plantings', t('plantingDeleteWarn'))} />
    }
    case 'harvest': {
      const r = spec.row
      const plantingOf = (pid: string) => farm.plantings.find((p) => p.id === pid)
      return <Form {...base} title={title('harvest')} initial={{ planting_id: r?.planting_id ?? spec.plantingId ?? '', product: str(r?.product), qty: str(r?.qty), unit: str(r?.unit), on_date: r?.on_date ?? today(), notes: str(r?.notes) }}
        fields={(v) => [
          { name: 'planting_id', label: t('cropAndPlot'), type: 'select', required: true, options: farm.plantings.map((p) => [p.id, `${cropName(farm.crops.find((c) => c.id === p.crop_id))}, ${farm.plots.find((x) => x.id === p.plot_id)?.name}`]) },
          ...productFields(farm.crops.find((c) => c.id === plantingOf(v.planting_id)?.crop_id), true), date, notes]}
        ops={(v) => [save('harvests', { id, by_name, planting_id: v.planting_id, on_date: v.on_date, product: orNull(v.product), qty: Number(v.qty), unit: v.unit, cycle: r && r.planting_id === v.planting_id ? r.cycle : plantingOf(v.planting_id)?.cycle ?? 1, notes: orNull(v.notes) })]}
        remove={removal('harvests')} />
    }
    case 'crop': {
      const r = spec.row
      return <Form {...base} title={title('newCrop')} initial={{ name: str(r?.name), name_ta: str(r?.name_ta), unit: r?.units[0] ?? 'kg' }}
        fields={() => [
          { name: 'name', label: t('cropName'), required: true }, { name: 'name_ta', label: t('cropNameTa') },
          { name: 'unit', label: t('harvestUnit'), type: 'choice', required: true, options: opts(UNITS, label) }]}
        ops={(v) => [save('crops', { id, by_name, code: r?.code ?? null, name: v.name, name_ta: orNull(v.name_ta), products: r?.products ?? [], units: [v.unit, ...(r?.units ?? []).filter((u) => u !== v.unit)], notes: undefined })]}
        remove={removal('crops', t('cropDeleteWarn'))} />
    }
    case 'money': {
      const r = spec.row
      const kind = spec.kind
      const cats = kind === 'expense' ? COSTS : SALES
      return <Form {...base} title={title(kind === 'expense' ? 'expense' : 'sale')}
        initial={{ amount: str(r?.amount), category: r?.category ?? cats[0], crop_id: str(r?.crop_id), plot_id: str(r?.plot_id), product: str(r?.product), qty: str(r?.qty), unit: str(r?.unit), on_date: r?.on_date ?? today(), party: str(r?.party), worker_id: str(r?.worker_id), paid: r?.received != null ? 'no' : 'yes', received: str(r?.received ?? 0), pay_due: str(r?.pay_due), notes: str(r?.notes), ...spec.preset }}
        extra={<div className="space-y-3"><PhotoStrip owner="money" id={id} />{photo && <img src={src(photo.data)} alt={t('photo')} className="max-h-48 rounded-lg" />}<PhotoInput label={t(photo ? 'changePhoto' : 'addBill')} onPick={(data) => setPhoto({ id: crypto.randomUUID(), data })} /></div>}
        after={async () => { if (photo) await s.addPhoto('money', id, photo.id, photo.data) }}
        fields={(v) => {
          const sale = v.category === 'crop_sale'
          return [
            { name: 'category', label: t('category'), type: 'select', required: true, options: cats.map((c) => [c, label(`c_${c}`)]) },
            ...(v.category === 'labour' && farm.workers.length ? [{ name: 'worker_id', label: t('worker'), type: 'select', options: farm.workers.map((w) => [w.id, w.name]) } as Field] : []),
            { name: 'crop_id', label: t('crop'), type: 'select', required: sale, options: crops },
            ...(sale ? productFields(farm.crops.find((c) => c.id === (v.crop_id || crops[0]?.[0])), false) : []),
            { name: 'amount', label: t('amount'), type: 'number', required: true }, date,
            ...(kind === 'income' ? [{ name: 'paid', label: t('payment'), type: 'choice', required: true, options: [['yes', t('paidFull')], ['no', t('notPaid')]] } as Field] : []),
            ...(kind === 'income' && v.paid === 'no' ? [{ name: 'received', label: t('receivedSoFar'), type: 'number', zeroOk: true, required: true, max: Number(v.amount) || undefined }, { name: 'pay_due', label: t('payDue'), type: 'date' }] as Field[] : []),
            ...(plots.length ? [{ name: 'plot_id', label: t('plot'), type: 'select', options: plots } as Field] : []),
            { name: 'party', label: t(kind === 'income' ? 'buyer' : 'party'), required: kind === 'income' && v.paid === 'no' }, notes]
        }}
        ops={(v) => [save('money', { id, by_name, kind, amount: Number(v.amount), on_date: v.on_date, category: v.category, crop_id: orNull(v.crop_id), plot_id: orNull(v.plot_id), product: orNull(v.product), qty: numOr(v.qty), unit: v.qty ? orNull(v.unit) : null, party: orNull(v.party), worker_id: orNull(v.worker_id), received: v.paid === 'no' && Number(v.received) < Number(v.amount) ? Number(v.received) : null, pay_due: v.paid === 'no' ? orNull(v.pay_due) : null, notes: orNull(v.notes) })]}
        remove={removal('money')} />
    }
    case 'receive': {
      const r = spec.row
      const due = unpaid(r)
      return <Form {...base} title={t('receivePayment')} initial={{ now: String(due) }}
        fields={() => [{ name: 'now', label: t('amountNow'), type: 'number', required: true, max: due, hint: `${r.party ?? ''} ${s.rupees(due)}`.trim() }]}
        ops={(v) => {
          const got = Math.round(((r.received ?? 0) + Number(v.now)) * 100) / 100
          return [save('money', { ...r, received: got < r.amount ? got : null, pay_due: got < r.amount ? r.pay_due : null })]
        }} />
    }
    case 'worker': {
      const r = spec.row
      return <Form {...base} title={title('worker')} initial={{ name: str(r?.name), daily_wage: str(r?.daily_wage), notes: str(r?.notes) }}
        fields={() => [{ name: 'name', label: t('workerName'), required: true }, { name: 'daily_wage', label: t('dailyWage'), type: 'number', required: true, hint: r ? t('wageHint') : undefined }, notes]}
        ops={(v) => [save('workers', { id, by_name, name: v.name, daily_wage: Number(v.daily_wage), notes: orNull(v.notes) })]}
        remove={removal('workers', t('workerDeleteWarn'))} />
    }
    case 'work': {
      const r = spec.row
      return <Form {...base} title={`${t('workDay')}, ${s.date(r.on_date)}`} initial={{ days: String(r.days), wage: String(r.wage), notes: str(r.notes) }}
        fields={() => [{ name: 'days', label: t('daysWorked'), type: 'choice', required: true, options: [['0.5', '½'], ['1', '1'], ['1.5', '1½']] }, { name: 'wage', label: t('dailyWage'), type: 'number', required: true }, notes]}
        ops={(v) => [save('work', { id, by_name, worker_id: r.worker_id, on_date: r.on_date, days: Number(v.days), wage: Number(v.wage), notes: orNull(v.notes) })]}
        remove={removal('work')} />
    }
    case 'task': {
      const r = spec.row
      const p = spec.preset
      return <Form {...base} title={title('task')} initial={{ title: r?.title ?? str(p?.title), due_on: r?.due_on ?? today(), repeat_unit: r?.repeat_unit ?? p?.unit ?? 'once', repeat_n: str(r?.repeat_n ?? p?.n ?? 1), plot_id: str(r?.plot_id), notes: str(r?.notes) }}
        fields={(v) => [
          { name: 'title', label: t('taskTitle'), required: true },
          { name: 'due_on', label: t('dueOn'), type: 'date', required: true },
          { name: 'repeat_unit', label: t('repeats'), type: 'select', required: true, options: [['once', t('once')], ...(['day', 'week', 'month', 'year'] as const).map((u): [string, string] => [u, t(REPEAT_LABEL[u])])] },
          ...(v.repeat_unit !== 'once' ? [{ name: 'repeat_n', label: `${t('every')} … ${t(REPEAT_LABEL[v.repeat_unit as RepeatUnit])}`, type: 'number', whole: true, required: true, max: 365 } as Field] : []),
          ...(plots.length ? [{ name: 'plot_id', label: t('plot'), type: 'select', options: plots } as Field] : []), notes]}
        ops={(v) => {
          const again = v.repeat_unit !== 'once'
          return [save('tasks', { id, by_name, title: v.title, due_on: v.due_on, repeat_n: again ? Number(v.repeat_n) : null, repeat_unit: again ? v.repeat_unit : null, plot_id: orNull(v.plot_id), done_on: r?.done_on ?? null, last_done_on: r?.last_done_on ?? null, last_done_by: r?.last_done_by ?? null, notes: orNull(v.notes) })]
        }}
        remove={removal('tasks')} />
    }
    case 'animal': {
      const r = spec.row
      return <Form {...base} title={title('animal')} initial={{ kind: r?.kind ?? 'cow', name: str(r?.name), heads: str(r?.heads ?? 1), born_on: str(r?.born_on), notes: str(r?.notes) }}
        fields={() => [
          { name: 'kind', label: t('type'), type: 'choice', required: true, options: opts(['cow', 'buffalo', 'goat', 'poultry', 'other'], label) },
          { name: 'name', label: t('animalName'), required: true },
          { name: 'heads', label: t('heads'), type: 'number', whole: true, zeroOk: true, required: true },
          { name: 'born_on', label: t('bornOn'), type: 'date' }, notes]}
        ops={(v) => [save('animals', { id, by_name, name: v.name, kind: v.kind, heads: Number(v.heads), born_on: orNull(v.born_on), notes: orNull(v.notes) })]}
        remove={removal('animals', t('animalDeleteWarn'))} />
    }
    case 'animalLog': {
      const r = spec.row
      const usual = (aid?: string) => (farm.animals.find((a) => a.id === (aid || farm.animals[0]?.id))?.kind === 'poultry' ? 'eggs' : 'milk')
      const isCare = (k: string) => k === 'vaccine' || k === 'health'
      return <Form {...base} title={title('animalRecord')} initial={{ animal_id: r?.animal_id ?? spec.animalId ?? '', kind: r?.kind ?? usual(spec.animalId), qty: str(r?.qty), title: str(r?.title), next_due: str(r?.next_due), on_date: r?.on_date ?? today(), notes: str(r?.notes) }}
        fields={(v) => [
          { name: 'animal_id', label: t('animal'), type: 'select', required: true, options: farm.animals.map((a) => [a.id, a.name]) },
          { name: 'kind', label: t('type'), type: 'choice', required: true, options: opts(['milk', 'eggs', 'vaccine', 'health'], label) },
          ...(isCare(v.kind)
            ? [{ name: 'title', label: t('logTitle'), required: true }, { name: 'next_due', label: t('nextDue'), type: 'date' }] as Field[]
            : [{ name: 'qty', label: v.kind === 'milk' ? `${t('milk')} (${t('litres')})` : t('eggs'), type: 'number', whole: v.kind === 'eggs', required: true }] as Field[]),
          date, notes]}
        ops={(v) => [save('animal_logs', { id, by_name, animal_id: v.animal_id, kind: v.kind, on_date: v.on_date, qty: numOr(v.qty), title: orNull(v.title), next_due: orNull(v.next_due), notes: orNull(v.notes) })]}
        remove={removal('animal_logs')} />
    }
    case 'supply': {
      const r = spec.row
      return <Form {...base} title={title('supply')} initial={{ name: str(r?.name), unit: r?.unit ?? 'kg', opening: '', low_at: str(r?.low_at), notes: str(r?.notes) }}
        fields={() => [
          { name: 'name', label: t('supplyName'), required: true },
          { name: 'unit', label: t('unit'), type: 'choice', required: true, options: opts(UNITS.slice(0, 4), label) },
          ...(r ? [] : [{ name: 'opening', label: t('openingQty'), type: 'number', zeroOk: true } as Field]),
          { name: 'low_at', label: t('lowAt'), type: 'number', zeroOk: true }, notes]}
        ops={(v) => [
          save('supplies', { id, by_name, name: v.name, unit: v.unit, low_at: numOr(v.low_at), notes: orNull(v.notes) }),
          ...(Number(v.opening) > 0 ? [save('supply_moves', { id: otherId, supply_id: id, delta: Number(v.opening), on_date: today(), notes: null })] : [])]}
        remove={removal('supplies', t('animalDeleteWarn'))} />
    }
    case 'move': {
      const use = spec.dir === 'use'
      const find = (sid: string) => farm.supplies.find((x) => x.id === sid)
      return <Form {...base} title={t(use ? 'useSupply' : 'buySupply')} initial={{ supply_id: spec.supplyId ?? '', qty: '', cost: '', category: 'fertiliser', on_date: today(), notes: '' }}
        fields={(v: Values) => {
          const left = stockLeft(farm.supply_moves, v.supply_id)
          const unit = label(find(v.supply_id)?.unit)
          return [
            { name: 'supply_id', label: t('supply'), type: 'select', required: true, options: farm.supplies.map((x) => [x.id, x.name]) },
            { name: 'qty', label: `${t('quantity')} (${unit})`, type: 'number', required: true, hint: `${num(left)} ${unit} ${t('left')}`, max: use ? left : undefined },
            ...(use ? [] : [{ name: 'cost', label: t('cost'), type: 'number' }] as Field[]),
            ...(!use && Number(v.cost) > 0 ? [{ name: 'category', label: t('category'), type: 'select', required: true, options: COSTS.map((c) => [c, label(`c_${c}`)]) } as Field] : []),
            date, notes]
        }}
        ops={(v) => [
          save('supply_moves', { id, supply_id: v.supply_id, delta: use ? -Number(v.qty) : Number(v.qty), on_date: v.on_date, notes: orNull(v.notes) }),
          ...(Number(v.cost) > 0 ? [save('money', { id: otherId, kind: 'expense', amount: Number(v.cost), on_date: v.on_date, category: v.category, crop_id: null, plot_id: null, product: null, qty: Number(v.qty), unit: find(v.supply_id)?.unit ?? null, party: null, worker_id: null, received: null, pay_due: null, notes: find(v.supply_id)?.name ?? null })] : [])]} />
    }
  }
}
