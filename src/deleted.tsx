import { useCallback, useEffect, useState } from 'react'
import type { Key } from './i18n'
import type { Deleted } from './types'
import { useStore } from './store'
import { Empty, Top } from './ui'

const KIND: Record<Deleted['table'], Key> = {
  crops: 'crop', plots: 'plot', plantings: 'crop', harvests: 'harvest', workers: 'worker', work: 'workDay', money: 'money', tasks: 'task',
  animals: 'animal', animal_logs: 'animalRecord', supplies: 'supply', supply_moves: 'supply', photos: 'photo',
}

export function RecentlyDeleted() {
  const s = useStore()
  const { t, farm, date, label, num, rupees, cropName, deletedList, undelete, toast } = s
  const [list, setList] = useState<Deleted[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    setFailed(false)
    try { setList(await deletedList()) } catch { setFailed(true) }
  }, []) // eslint-disable-line
  useEffect(() => { void load() }, [load])

  const by = <R extends { id: string }>(rows: R[], id: unknown) => rows.find((r) => r.id === id)
  function describe({ table, row }: Deleted): string {
    const r = row as Record<string, string & number>
    const crop = cropName(by(farm.crops, r.crop_id))
    switch (table) {
      case 'crops': return (s.lang === 'ta' && r.name_ta) || r.name
      case 'plots': case 'workers': case 'animals': case 'supplies': return r.name
      case 'tasks': return r.title
      case 'plantings': return [crop, by(farm.plots, r.plot_id)?.name].filter(Boolean).join(', ') || t('crop')
      case 'harvests': return `${num(r.qty)} ${label(r.unit)} ${label(r.product) || cropName(by(farm.crops, by(farm.plantings, r.planting_id)?.crop_id))}`.trim()
      case 'work': return `${by(farm.workers, r.worker_id)?.name ?? ''} ${s.worked(r.days)}`.trim()
      case 'money': return `${rupees(r.amount)}, ${crop || label(`c_${r.category}`)}`
      case 'animal_logs': return `${by(farm.animals, r.animal_id)?.name ?? ''} ${r.title || label(r.kind)}`.trim()
      case 'supply_moves': return `${by(farm.supplies, r.supply_id)?.name ?? ''} ${r.delta > 0 ? '+' : '−'}${num(Math.abs(r.delta))}`.trim()
      case 'photos': return by(farm.plots, r.plot_id)?.name ?? by(farm.animals, r.animal_id)?.name ?? t('photo')
    }
  }
  async function bringBack(d: Deleted) {
    setBusy(d.batch)
    try {
      await undelete(d.batch)
      setList((l) => l?.filter((x) => x.batch !== d.batch) ?? null)
      toast(t('broughtBack'))
    } catch (e) {
      const m = (e as Error).message
      toast(t(m === 'needs_parent' ? 'needsParent' : m === 'already_replaced' ? 'alreadyReplaced' : m === 'offline' ? 'errOffline' : 'errSave'), true)
    } finally { setBusy('') }
  }
  return (
    <>
      <Top title={t('recentlyDeleted')} back="#/more" />
      <p className="px-4 py-4">{t('deletedHint')}</p>
      {failed ? <div className="space-y-3 border-y border-line bg-white px-4 py-4"><p>{t('errLoad')}</p><button className="btn-line w-full" onClick={() => void load()}>{t('retry')}</button></div>
        : !list ? <Empty>{t('loadingList')}</Empty> : list.length === 0 ? <Empty>{t('nothingDeleted')}</Empty> : (
          <ul className="list">{list.map((d) => {
            const on = d.row.on_date as string | undefined
            return (
              <li key={d.batch} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{describe(d)}</p>
                  <p className="sub">{[t(KIND[d.table]), on && date(on), d.with_it > 0 && `+${num(d.with_it)} ${t('withIt')}`].filter(Boolean).join(' · ')}</p>
                  <p className="sub">{t('deletedOn')} {s.moment(d.deleted_at)}{d.deleted_by && ` · ${d.deleted_by}`}</p>
                </div>
                <button className="btn-main shrink-0" disabled={!!busy} aria-label={`${t('bringBack')}: ${describe(d)}`} onClick={() => void bringBack(d)}>{busy === d.batch ? '…' : t('bringBack')}</button>
              </li>
            )
          })}</ul>
        )}
    </>
  )
}
