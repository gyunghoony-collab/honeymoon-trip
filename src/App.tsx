// 앱의 뼈대: 로그인 확인 → 여행 고르기 → 하단 탭 5개 (컴퓨터처럼 넓은 화면에서는 왼쪽 메뉴)
import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Toaster, toast } from 'sonner'
import { CalendarDays, Ellipsis, Map as MapIcon, Sun, Ticket, type LucideIcon } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { db, useActiveTrip } from './lib/db'
import { api } from './lib/api'
import { startSync, syncNow, useSyncState } from './lib/sync'
import { pushBack } from './lib/back'
import { AppUpdate } from './components/AppUpdate'
import { Sidebar } from './components/Sidebar'
import { setMorePage, type MorePage } from './lib/morePage'
import { reportTimezone } from './lib/notify'
import { TripProvider } from './lib/trip'
import { AutoOfflineMaps } from './lib/offlineMaps'
import { AutoLocalNames } from './lib/localName'
import type { Member, Place, Plan } from './lib/types'
import { AuthGate, Login, Splash } from './components/Auth'
import { Sheet, cx } from './components/ui'
import { TodayScreen } from './screens/Today'
import { PlansScreen, PlanSheet, type PlanEdit } from './screens/Plans'
import { MapScreen } from './screens/MapView'
import { BookingsScreen } from './screens/Bookings'
import { MoreScreen } from './screens/More'
import { Welcome } from './screens/Welcome'

export type Tab = 'today' | 'plans' | 'map' | 'bookings' | 'more'
const TABS: Array<{ id: Tab; label: string; icon: LucideIcon }> = [
  { id: 'today', label: '오늘', icon: Sun },
  { id: 'plans', label: '일정', icon: CalendarDays },
  { id: 'map', label: '지도', icon: MapIcon },
  { id: 'bookings', label: '예약', icon: Ticket },
  { id: 'more', label: '더보기', icon: Ellipsis },
]

export type MeInfo = { me: Member; members: Member[]; recovery?: { createdAt: number } | null }

// 구글맵 등에서 "공유 → Two Tickets"으로 들어온 내용 (주소창 /share?text=...)
const shared = (() => {
  if (location.pathname !== '/share') return null
  const p = new URLSearchParams(location.search)
  const text = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join('\n')
  history.replaceState(null, '', '/')
  return text || null
})()

export default function App() {
  const meRow = useLiveQuery(() => db.meta.get('me').then((r) => (r ? (r.value as MeInfo) : null)), [])
  return (
    <>
      {meRow === undefined ? <Splash /> : meRow === null ? <AuthGate onDone={() => {}} /> : <Main info={meRow} />}
      <UpdatePrompt />
      <AppUpdate />
      <Toaster position="top-center" richColors closeButton={false} toastOptions={{ style: { fontFamily: 'inherit', fontSize: 15 } }} offset={16} />
    </>
  )
}

let syncStarted = false

function Main({ info }: { info: MeInfo }) {
  const sync = useSyncState()
  const { trip, loading } = useActiveTrip()
  const [tab, setTab] = useState<Tab>(() => {
    const t = new URLSearchParams(location.search).get('tab') as Tab | null
    return t && TABS.some((x) => x.id === t) ? t : 'today'
  })
  const [planFocus, setPlanFocus] = useState<string | undefined>(() => new URLSearchParams(location.search).get('date') || undefined)
  const [shareEdit, setShareEdit] = useState<PlanEdit | null>(null)

  useEffect(() => {
    if (syncStarted) return
    syncStarted = true
    startSync()
    void reportTimezone()
    // 알림을 눌러 열었을 때: ?page=pack 같은 더보기 하위 화면 열기
    const page = new URLSearchParams(location.search).get('page')
    if (page) setMorePage(page as MorePage)
  }, [])

  // 화면을 옮길 때마다 뒤로가기 한 칸: 누르면 바로 직전 화면(탭·날짜)으로
  const view = useRef({ tab, planFocus })
  view.current = { tab, planFocus }
  const move = (t: Tab, focus: string | undefined) => {
    const prev = view.current
    if (prev.tab === t && prev.planFocus === focus) return
    pushBack(() => {
      setPlanFocus(prev.planFocus)
      setTab(prev.tab)
    })
    setPlanFocus(focus)
    setTab(t)
  }

  // 앱이 열려 있을 때 알림을 누르면 서비스워커가 알려 줌 → 그 화면으로 이동
  useEffect(() => {
    const sw = navigator.serviceWorker
    if (!sw) return
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== 'open') return
      const q = new URL(e.data.url, location.origin).searchParams
      const t = q.get('tab') as Tab | null
      if (!t || !TABS.some((x) => x.id === t)) return
      setMorePage((q.get('page') as MorePage) || null)
      move(t, q.get('date') || undefined)
    }
    sw.addEventListener('message', onMsg)
    return () => sw.removeEventListener('message', onMsg)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 공유로 들어온 장소 → "가고 싶은 곳"에 추가하는 창 열기
  useEffect(() => {
    if (!shared || !trip) return
    const text = shared
    ;(async () => {
      let place: Place = { name: text.split('\n')[0].slice(0, 80) }
      if (navigator.onLine) {
        try {
          place = (await api<{ place: Place }>('/api/resolve', { body: { text } })).place
        } catch {
          /* 이름만이라도 */
        }
      }
      const data: Plan = { date: '', time: '', slot: '', title: place.name, category: 'sight', place, memo: '' }
      setShareEdit({ data })
      toast('공유한 장소를 받았어요. 날짜를 정하거나 그대로 저장하세요.')
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(trip)])

  if (loading) return <Splash />
  if (!trip) return <Welcome info={info} />

  const go = (t: Tab, date?: string) => move(t, date !== undefined ? date : view.current.planFocus)

  return (
    <TripProvider trip={trip} members={info.members} me={info.me}>
      <div className="flex h-dvh">
        <Sidebar tab={tab} onTab={(t) => move(t, t === 'plans' ? undefined : view.current.planFocus)} />
        <div className="flex min-w-0 flex-1 flex-col">
        <main className="min-h-0 flex-1 overflow-y-auto" key={tab === 'plans' ? `plans-${planFocus ?? ''}` : tab}>
          {tab === 'today' && <TodayScreen go={go} />}
          {tab === 'plans' && <PlansScreen focus={planFocus} />}
          {tab === 'map' && <MapScreen />}
          {tab === 'bookings' && <BookingsScreen />}
          {tab === 'more' && <MoreScreen info={info} />}
        </main>
        <nav className="pb-safe shrink-0 border-t border-line bg-card/95 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-xl">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => {
                  setMorePage(null)
                  move(id, id === 'plans' ? undefined : view.current.planFocus)
                }}
                className={cx('flex h-[60px] flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold', tab === id ? 'text-accent' : 'text-faint')}
              >
                <span className={cx('grid h-7 w-14 place-items-center rounded-full transition-colors', tab === id && 'bg-accent-soft')}>
                  <Icon className="size-[22px]" strokeWidth={tab === id ? 2.4 : 2} />
                </span>
                {label}
              </button>
            ))}
          </div>
        </nav>
        </div>
      </div>
      <AutoOfflineMaps />
      <AutoLocalNames />
      <PlanSheet edit={shareEdit} onClose={() => setShareEdit(null)} />
      <Sheet open={sync.needLogin} onClose={() => {}} title="다시 로그인해 주세요">
        <p className="mb-4 text-[15px] text-sub">비밀번호가 바뀌었거나 로그인이 풀렸어요. 휴대폰에 저장된 내용은 그대로 있어요.</p>
        <Login members={info.members} onDone={() => void syncNow()} compact />
      </Sheet>
    </TripProvider>
  )
}

/** 새 버전이 올라오면 알려 주고, 누르면 새로고침 */
function UpdatePrompt() {
  const regRef = useRef<ServiceWorkerRegistration | undefined>(undefined)
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      regRef.current = reg
      if (!reg) return
      // 켜 둔 채로 있어도 1시간마다, 앱으로 돌아올 때마다 새 버전 확인
      const check = () => void reg.update().catch(() => {}) // 인터넷이 없으면 다음에 다시
      setInterval(check, 3600_000)
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
      check()
    },
  })
  // 새 버전이 받아지면 알아서 적용합니다. 글을 쓰는 중이거나 창이 열려 있으면 끝날 때까지 기다리고,
  // 앱을 잠시 나가 있는 동안(화면이 가려질 때)에는 바로 바꿔서 다음에 열 때 새 화면이 보이게 합니다.
  useEffect(() => {
    if (!needRefresh) return
    const busy = () => {
      const a = document.activeElement
      const typing = a instanceof HTMLElement && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)
      return typing || !!document.querySelector('[role="dialog"]')
    }
    const apply = () => void updateServiceWorker(true)
    const hidden = () => document.visibilityState === 'hidden' && apply()
    document.addEventListener('visibilitychange', hidden)
    let t = 0
    const tryNow = () => {
      if (document.visibilityState === 'hidden' || !busy()) return apply()
      t = window.setTimeout(tryNow, 4000)
    }
    t = window.setTimeout(tryNow, 1500)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      clearTimeout(t)
    }
  }, [needRefresh, updateServiceWorker])
  return null
}
