import { useEffect, useState } from 'react'
import { CalendarCheck, Ellipsis, IndianRupee, Sprout, SunMedium } from 'lucide-react'
import type { Key } from './i18n'
import { SheetHost, type SheetSpec } from './forms'
import { RecentlyDeleted } from './deleted'
import { Labour, WorkerDetail } from './labour'
import { AnimalDetail, Animals, Collect, Fields, MoneyScreen, More, PlotDetail, Settings, Supplies, SupplyDetail, Tasks, Today } from './screens'
import { useStore } from './store'

const TABS: [string, Key, typeof Sprout][] = [['today', 'today', SunMedium], ['fields', 'fields', Sprout], ['money', 'money', IndianRupee], ['tasks', 'tasks', CalendarCheck], ['more', 'more', Ellipsis]]
const route = () => location.hash.replace(/^#\/?/, '').split('/')

export function App() {
  const s = useStore()
  const { t, status, message } = s
  const [[page, id], setRoute] = useState(route)
  const [sheet, setSheet] = useState<SheetSpec | null>(null)
  useEffect(() => {
    const go = () => { setRoute(route()); setSheet(null); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', go)
    return () => window.removeEventListener('hashchange', go)
  }, [])

  if (status === 'loading') return <div className="shell grid place-items-center"><p role="status" className="text-soft">{t('loading')}</p></div>
  if (status === 'error') return (
    <div className="shell grid place-content-center gap-4 px-6 text-center"><p>{t('errLoad')}</p><button className="btn-main" onClick={() => void s.reload()}>{t('retry')}</button></div>
  )

  const p = { open: setSheet }
  const screen = {
    fields: id ? <PlotDetail {...p} id={id} /> : <Fields {...p} />, money: <MoneyScreen {...p} />, tasks: <Tasks {...p} />, more: <More />,
    animals: id ? <AnimalDetail {...p} id={id} /> : <Animals {...p} />, supplies: id ? <SupplyDetail {...p} id={id} /> : <Supplies {...p} />, settings: <Settings {...p} />,
    labour: id ? <WorkerDetail {...p} id={id} /> : <Labour {...p} />, collect: <Collect {...p} />, deleted: <RecentlyDeleted />,
  }[page] ?? <Today {...p} />
  const tab = ['animals', 'supplies', 'settings', 'labour', 'deleted', 'more'].includes(page) ? 'more' : page === 'collect' ? 'money' : ['fields', 'money', 'tasks'].includes(page) ? page : 'today'

  return (
    <div className="shell">
      <main>{screen}</main>
      <nav aria-label="AgriTracker" className="fixed inset-x-0 bottom-0 z-10 mx-auto grid max-w-[480px] grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
        {TABS.map(([path, key, Icon]) => (
          <a key={path} href={`#/${path}`} aria-current={tab === path ? 'page' : undefined}
            className={`flex min-h-16 flex-col items-center justify-center gap-0.5 border-t-3 px-0.5 text-center text-[13px] leading-tight font-semibold ${tab === path ? 'border-leaf text-leaf' : 'border-transparent text-soft'}`}>
            <Icon aria-hidden size={24} />{t(key)}
          </a>
        ))}
      </nav>
      {sheet && <SheetHost spec={sheet} onClose={() => setSheet(null)} />}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-[480px] px-4">
        {message && (
          <div className={`pointer-events-auto flex min-h-12 items-center justify-between gap-3 rounded-lg px-4 py-2 font-semibold text-white ${message.bad ? 'bg-mace' : 'bg-ink'}`}>
            {message.text}
            {message.undo && <button className="min-h-11 px-2 text-turmeric underline underline-offset-4" onClick={message.undo}>{t('undo')}</button>}
          </div>
        )}
      </div>
    </div>
  )
}
