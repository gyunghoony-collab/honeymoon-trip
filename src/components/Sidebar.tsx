// 컴퓨터 화면(넓은 화면)에서만 보이는 왼쪽 메뉴. 휴대폰에서는 아래쪽 탭을 그대로 씁니다.
import { useState } from 'react'
import { CalendarDays, ChevronDown, Ellipsis, Luggage, Map as MapIcon, Settings, Shirt, StickyNote, Sun, Ticket, Wallet, type LucideIcon } from 'lucide-react'
import type { Tab } from '../App'
import { useItems } from '../lib/db'
import { diffDays, shortDate } from '../lib/dates'
import { setMorePage, useMorePage, type MorePage } from '../lib/morePage'
import { useSyncState } from '../lib/sync'
import { useTrip } from '../lib/trip'
import { TripPicker } from '../screens/TripPicker'
import { TripSheet } from '../screens/TripSettings'
import { Wordmark } from './Wordmark'
import { cx } from './ui'

type Entry = { label: string; icon: LucideIcon; tab: Tab; page?: MorePage; count?: string }

export function Sidebar({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  const { trip, tripId, today, phase, days, dayNo } = useTrip()
  const page = useMorePage()
  const sync = useSyncState()
  const plans = useItems('plan', tripId)
  const bookings = useItems('booking', tripId)
  const packs = useItems('pack', tripId)
  const [picker, setPicker] = useState(false)
  const [settings, setSettings] = useState(false)
  const t = trip.data

  const main: Entry[] = [
    { label: '오늘', icon: Sun, tab: 'today' },
    { label: '일정', icon: CalendarDays, tab: 'plans', count: plans ? String(plans.length) : undefined },
    { label: '지도', icon: MapIcon, tab: 'map' },
    { label: '예약', icon: Ticket, tab: 'bookings', count: bookings ? String(bookings.length) : undefined },
  ]
  const prep: Entry[] = [
    { label: '준비물', icon: Luggage, tab: 'more', page: 'pack', count: packs?.length ? `${packs.filter((p) => p.data.done).length}/${packs.length}` : undefined },
    { label: '경비', icon: Wallet, tab: 'more', page: 'expense' },
    { label: '커플 OOTD', icon: Shirt, tab: 'more', page: 'outfit' },
    { label: '메모·연락처', icon: StickyNote, tab: 'more', page: 'note' },
  ]

  const isOn = (e: Entry) => (e.tab === 'more' ? tab === 'more' && page === (e.page ?? null) : tab === e.tab)
  const open = (e: Entry) => {
    setMorePage(e.tab === 'more' ? (e.page ?? null) : null)
    onTab(e.tab)
  }

  const badge = !t.start ? '' : phase === 'before' ? `D-${diffDays(today, t.start)}` : phase === 'during' ? `${dayNo(today)}일차` : '다녀옴'
  const status = !sync.online
    ? `오프라인 · 대기 ${sync.pending}개`
    : sync.error
      ? '동기화 오류'
      : sync.lastSync
        ? `${new Date(sync.lastSync).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })} 맞춤`
        : '맞추는 중'

  const item = (e: Entry) => {
    const on = isOn(e)
    return (
      <button
        key={e.label}
        onClick={() => open(e)}
        className={cx('flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold transition-colors', on ? 'bg-accent-soft text-accent' : 'text-sub hover:bg-card hover:text-ink')}
      >
        <e.icon className="size-[19px]" strokeWidth={on ? 2.4 : 2} />
        <span className="flex-1">{e.label}</span>
        {e.count && <span className="text-[12px] font-medium text-faint tabular">{e.count}</span>}
      </button>
    )
  }

  return (
    <aside className="hidden w-[248px] shrink-0 flex-col border-r border-line bg-card2 px-3 pt-5 pb-4 lg:flex">
      <div className="mb-4 flex items-center gap-2.5 px-2">
        <img src="/icon.svg" alt="" className="size-9 rounded-[10px]" />
        <Wordmark className="h-[19px] w-auto text-[var(--brand)]" />
      </div>

      <button onClick={() => setPicker(true)} className="mb-4 flex w-full items-center gap-2 rounded-2xl border border-line bg-card px-3.5 py-3 text-left hover:border-accent">
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[15px]">{t.name}</b>
          <span className="block truncate text-[12px] text-sub">
            {shortDate(t.start).split(' ')[0]} ~ {shortDate(t.end).split(' ')[0]} · {days.length}일
          </span>
        </span>
        {badge && <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-accent-ink">{badge}</span>}
        <ChevronDown className="size-4 shrink-0 text-faint" />
      </button>

      <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {main.map(item)}
        <p className="px-3 pt-4 pb-1 text-[12px] font-bold text-faint">준비</p>
        {prep.map(item)}
        <p className="px-3 pt-4 pb-1 text-[12px] font-bold text-faint">설정</p>
        <button onClick={() => setSettings(true)} className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold text-sub hover:bg-card hover:text-ink">
          <Settings className="size-[19px]" />
          여행 설정
        </button>
        {item({ label: '더보기 · 백업', icon: Ellipsis, tab: 'more' })}
      </nav>

      <p className="mt-3 flex items-center gap-2 px-3 text-[12px] text-faint">
        <span className={cx('size-2 rounded-full', !sync.online || sync.error ? 'bg-warn' : 'bg-ok')} />
        {status}
      </p>

      <TripPicker open={picker} onClose={() => setPicker(false)} currentId={tripId} />
      <TripSheet open={settings} trip={trip} onClose={() => setSettings(false)} />
    </aside>
  )
}
