// 더보기: 준비물·경비·OOTD·메모로 가는 메뉴와 설정
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  ChevronRight, Download, KeyRound, LogOut, Luggage, type LucideIcon, Plane, RefreshCw, Settings, Shirt, StickyNote, Users, Wallet,
} from 'lucide-react'
import type { MeInfo } from '../App'
import { api } from '../lib/api'
import { db, setMeta, useItems, useTrips } from '../lib/db'
import { shortDate } from '../lib/dates'
import { refreshMe, resetLocal, syncNow, useSyncState } from '../lib/sync'
import { useTrip } from '../lib/trip'
import { Header } from '../components/Header'
import { Btn, Field, SectionTitle, Sheet, cx } from '../components/ui'
import { PackingPage } from './Packing'
import { ExpensesPage } from './Expenses'
import { OutfitsPage } from './Outfits'
import { NotesPage } from './Notes'
import { TripSheet } from './TripSettings'

type Page = 'pack' | 'expense' | 'outfit' | 'note' | null
let lastPage: Page = null

export function MoreScreen({ info }: { info: MeInfo }) {
  const { trip, tripId } = useTrip()
  const [page, setPageState] = useState<Page>(lastPage)
  const setPage = (p: Page) => {
    lastPage = p
    setPageState(p)
  }
  const [sheet, setSheet] = useState<'trip' | 'newTrip' | 'account' | 'trips' | null>(null)
  const sync = useSyncState()
  const packs = useItems('pack', tripId)
  const expenses = useItems('expense', tripId)
  const notes = useItems('note', tripId)
  const outfits = useItems('outfit', tripId)
  const trips = useTrips()

  const importLegacy = async () => {
    if (!confirm('예전 앱의 일정·예약·준비물을 새 여행으로 가져올까요?')) return
    try {
      const r = await api<{ count?: Record<string, number>; activeTripId?: string }>('/api/import-legacy', { body: {} })
      await syncNow()
      if (r.activeTripId) await setMeta('activeTripId', r.activeTripId)
      await refreshMe()
      if (r.count) toast.success(`가져왔어요: 일정 ${r.count.plan}개, 예약 ${r.count.booking}개`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '가져오지 못했어요')
    }
  }

  const logout = async () => {
    const pending = await db.outbox.count()
    if (pending && !confirm(`아직 서버에 안 올라간 변경이 ${pending}개 있어요. 로그아웃하면 사라져요. 계속할까요?`)) return
    if (!pending && !confirm('로그아웃할까요? 다시 들어오려면 여행 비밀번호가 필요해요.')) return
    await api('/api/logout', { body: {} }).catch(() => {})
    await resetLocal()
  }

  return (
    <div className="pb-10">
      <Header title="더보기" sub={`${info.me.name}님으로 로그인`} />
      <div className="mx-auto max-w-xl px-4">
        <div className="grid grid-cols-2 gap-2.5">
          <Tile icon={Luggage} color="#3b7a57" title="준비물" sub={`${packs?.filter((p) => p.data.done).length ?? 0}/${packs?.length ?? 0} 챙김`} onClick={() => setPage('pack')} />
          <Tile icon={Wallet} color="#c48a1a" title="경비" sub={`${expenses?.length ?? 0}건`} onClick={() => setPage('expense')} />
          <Tile icon={Shirt} color="#a63d6b" title="커플 OOTD" sub={`${outfits?.length ?? 0}일 정함`} onClick={() => setPage('outfit')} />
          <Tile icon={StickyNote} color="#2f5d8a" title="메모·연락처" sub={`${notes?.length ?? 0}개`} onClick={() => setPage('note')} />
        </div>

        <SectionTitle>여행</SectionTitle>
        <List>
          <Row icon={Settings} title="여행 설정" sub={`${trip.data.name} · ${shortDate(trip.data.start)}~${shortDate(trip.data.end)}`} onClick={() => setSheet('trip')} />
          <Row icon={Plane} title="여행 바꾸기·새로 만들기" sub={`여행 ${trips?.length ?? 0}개`} onClick={() => setSheet('trips')} />
        </List>

        <SectionTitle>동기화·백업</SectionTitle>
        <List>
          <Row
            icon={RefreshCw}
            title="지금 맞추기"
            sub={
              !sync.online
                ? `오프라인 · 대기 ${sync.pending}개 (연결되면 자동으로 보내요)`
                : sync.error
                  ? `오류: ${sync.error}`
                  : sync.lastSync
                    ? `마지막 동기화 ${new Date(sync.lastSync).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}${sync.pending ? ` · 대기 ${sync.pending}개` : ''}`
                    : '아직 안 맞춤'
            }
            onClick={() => syncNow().then(() => toast.success('최신 상태예요'))}
          />
          {!info.legacyImported && <Row icon={Download} title="예전 앱에서 가져오기" sub="예전 앱 데이터는 읽기만 하고 바꾸지 않아요" onClick={importLegacy} />}
          <a href="/api/export" download className="block">
            <Row icon={Download} title="백업 내려받기" sub="모든 일정·예약·사진을 파일 하나로 저장" />
          </a>
        </List>

        <SectionTitle>계정</SectionTitle>
        <List>
          <Row icon={Users} title="이름·비밀번호" sub={info.members.map((m) => m.name).join(' ♥ ')} onClick={() => setSheet('account')} />
          <Row icon={LogOut} title="로그아웃" sub="이 휴대폰에서 나가기" onClick={logout} danger />
        </List>
        <p className="mt-8 text-center text-[12px] text-faint">우리의 신혼여행 · 인터넷이 없어도 모든 내용을 보고 고칠 수 있어요</p>
      </div>

      {page === 'pack' && <PackingPage onClose={() => setPage(null)} />}
      {page === 'expense' && <ExpensesPage onClose={() => setPage(null)} />}
      {page === 'outfit' && <OutfitsPage onClose={() => setPage(null)} />}
      {page === 'note' && <NotesPage onClose={() => setPage(null)} />}

      <TripSheet open={sheet === 'trip'} trip={trip} onClose={() => setSheet(null)} />
      <TripSheet open={sheet === 'newTrip'} onClose={() => setSheet(null)} />
      <Sheet open={sheet === 'trips'} onClose={() => setSheet(null)} title="여행 고르기">
        <div className="space-y-2">
          {trips?.map((t) => (
            <button
              key={t.id}
              onClick={async () => {
                await setMeta('activeTripId', t.id)
                setSheet(null)
              }}
              className={cx('press flex w-full items-center gap-3 rounded-2xl border p-4 text-left', t.id === trip.id ? 'border-accent bg-accent-soft' : 'border-line bg-card')}
            >
              <Plane className="size-5 text-accent" />
              <span className="flex-1">
                <b className="block">{t.data.name}</b>
                <span className="text-[13px] text-sub">
                  {shortDate(t.data.start)} ~ {shortDate(t.data.end)}
                </span>
              </span>
            </button>
          ))}
          <Btn block variant="line" onClick={() => setSheet('newTrip')}>
            새 여행 만들기
          </Btn>
        </div>
      </Sheet>
      <AccountSheet open={sheet === 'account'} onClose={() => setSheet(null)} info={info} />
    </div>
  )
}

function Tile({ icon: Icon, color, title, sub, onClick }: { icon: LucideIcon; color: string; title: string; sub: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="press rounded-[22px] bg-card p-4 text-left shadow-card">
      <span className="mb-3 grid size-11 place-items-center rounded-2xl" style={{ background: color + '1f', color }}>
        <Icon className="size-6" />
      </span>
      <b className="block text-[16px]">{title}</b>
      <span className="text-[13px] text-sub">{sub}</span>
    </button>
  )
}

function List({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-[22px] bg-card shadow-card [&>*:not(:last-child)]:border-b [&>*]:border-line">{children}</div>
}

function Row({ icon: Icon, title, sub, onClick, danger }: { icon: LucideIcon; title: string; sub?: string; onClick?: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left active:bg-card2">
      <Icon className={cx('size-5 shrink-0', danger ? 'text-[#c0392b]' : 'text-sub')} />
      <span className="min-w-0 flex-1">
        <span className={cx('block font-semibold', danger && 'text-[#c0392b]')}>{title}</span>
        {sub && <span className="block truncate text-[13px] text-sub">{sub}</span>}
      </span>
      <ChevronRight className="size-5 shrink-0 text-faint" />
    </button>
  )
}

function AccountSheet({ open, onClose, info }: { open: boolean; onClose: () => void; info: MeInfo }) {
  const [names, setNames] = useState<[string, string]>([info.members[0]?.name ?? '', info.members[1]?.name ?? ''])
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const saveNames = async () => {
    setBusy(true)
    try {
      await api('/api/names', { body: { names } })
      await refreshMe()
      toast.success('이름을 바꿨어요')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '바꾸지 못했어요')
    } finally {
      setBusy(false)
    }
  }
  const savePw = async () => {
    setBusy(true)
    try {
      await api('/api/password', { body: { current: cur, next } })
      setCur('')
      setNext('')
      toast.success('비밀번호를 바꿨어요. 짝꿍 휴대폰은 새 비밀번호로 다시 들어가야 해요.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '바꾸지 못했어요')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="이름·비밀번호">
      <p className="mb-2 text-[14px] font-bold text-sub">이름</p>
      <div className="mb-2 grid grid-cols-2 gap-2">
        {[0, 1].map((i) => (
          <input
            key={i}
            className="field"
            value={names[i]}
            maxLength={20}
            onChange={(e) => setNames((n) => (i === 0 ? [e.target.value, n[1]] : [n[0], e.target.value]))}
          />
        ))}
      </div>
      <Btn block variant="soft" loading={busy} disabled={!names[0].trim() || !names[1].trim()} onClick={saveNames} className="mb-6">
        이름 저장
      </Btn>
      <p className="mb-2 flex items-center gap-1.5 text-[14px] font-bold text-sub">
        <KeyRound className="size-4" /> 여행 비밀번호 바꾸기
      </p>
      <Field>
        <input className="field" type="password" placeholder="지금 비밀번호" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" />
      </Field>
      <Field>
        <input className="field" type="password" placeholder="새 비밀번호 (4자 이상)" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
      </Field>
      <Btn block variant="line" loading={busy} disabled={!cur || next.length < 4} onClick={savePw}>
        비밀번호 바꾸기
      </Btn>
    </Sheet>
  )
}
