// 더보기: 준비물·경비·OOTD·메모로 가는 메뉴와 설정
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  Bell, BookHeart, ClipboardPaste, ChevronRight, HeartHandshake, LayoutGrid, Siren, ClipboardCheck, Copy, Download, Map as MapIcon, ShieldCheck, KeyRound, LogOut, Luggage, type LucideIcon, Plane, RefreshCw, Settings, Shirt, Smartphone, StickyNote, Users, Wallet,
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
import { TripPicker } from './TripPicker'
import { BackupsPage } from './Backups'
import { manualCheck, readUpdate, useAppUpdate } from '../lib/appUpdate'
import { CHECKLIST_TOTAL, ChecklistPage, checklistDone } from './Checklist'
import { OfflineMapsPage } from './OfflineMaps'
import { takeParam } from '../lib/deeplink'
import { compareVersions } from '../lib/version'
import { NotifyPage } from './Notify'
import { EmergencyPage } from './Emergency'
import { FamilyPage } from './Family'
import { AlbumPage } from './Album'
import { PlanPatchPage } from './PlanPatch'
import { setMorePage, useMorePage } from '../lib/morePage'


export function MoreScreen({ info }: { info: MeInfo }) {
  const { trip, tripId } = useTrip()
  const page = useMorePage()
  const setPage = setMorePage
  // 위젯의 "눌러서 연결"로 열었으면 위젯 연결 창부터
  const [sheet, setSheet] = useState<'trip' | 'account' | 'trips' | 'apk' | 'widget' | null>(() => (takeParam('widget') === 'link' ? 'widget' : null))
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
      <div className="mx-auto max-w-xl px-4 lg:mx-0 lg:max-w-4xl lg:px-8">
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Tile icon={Luggage} color="#3b7a57" title="준비물" sub={`${packs?.filter((p) => p.data.done).length ?? 0}/${packs?.length ?? 0} 챙김`} onClick={() => setPage('pack')} />
          <Tile icon={Wallet} color="#c48a1a" title="경비" sub={`${expenses?.length ?? 0}건`} onClick={() => setPage('expense')} />
          <Tile icon={Shirt} color="#a63d6b" title="커플 OOTD" sub={`${outfits?.length ?? 0}일 정함`} onClick={() => setPage('outfit')} />
          <Tile icon={StickyNote} color="#2f5d8a" title="메모·연락처" sub={`${notes?.length ?? 0}개`} onClick={() => setPage('note')} />
        </div>

        <SectionTitle>여행</SectionTitle>
        <List>
          <Row icon={BookHeart} title="우리 여행 앨범" sub="날마다 사진 몇 장과 한 줄" onClick={() => setPage('album')} />
          <Row icon={Siren} title="비상 정보" sub="긴급 112 · 영사콜센터 · 대사관 · 카드 분실신고" onClick={() => setPage('emergency')} />
          <Row icon={HeartHandshake} title="가족에게 보여 주기" sub="링크만 누르면 우리 일정·현재 상황을 볼 수 있어요" onClick={() => setPage('family')} />
          <Row icon={Bell} title="알림" sub="여행 시작·출발 전·일정 전에 휴대폰으로 알려 줘요" onClick={() => setPage('notify')} />
          <Row icon={Settings} title="여행 설정"sub={`${trip.data.name} · ${shortDate(trip.data.start)}~${shortDate(trip.data.end)}`} onClick={() => setSheet('trip')} />
          <Row icon={MapIcon} title="도시별 지도 미리 받기" sub="인터넷 없이도 지도가 보이게" onClick={() => setPage('maps')} />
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
          <Row icon={ClipboardPaste} title="일정 한 번에 바꾸기" sub="받은 수정안을 붙여 넣으면 바뀌는 곳을 먼저 보여 줘요" onClick={() => setPage('patch')} />
          <Row icon={ShieldCheck} title="자동 백업 · 되돌리기" sub="매일 새벽 4시 · 7일치 보관" onClick={() => setPage('backup')} />
          {!info.legacyImported && <Row icon={Download} title="예전 앱에서 가져오기" sub="예전 앱 데이터는 읽기만 하고 바꾸지 않아요" onClick={importLegacy} />}
          <a href="/api/export" download className="block">
            <Row icon={Download} title="백업 내려받기" sub="모든 일정·예약·사진을 파일 하나로 저장" />
          </a>
        </List>

        <SectionTitle>휴대폰 앱</SectionTitle>
        <List>
          <Row
            icon={Smartphone}
            title="안드로이드 앱 설치 파일"
            sub={IN_APP ? '설치되어 있어요 · 짝꿍에게 보낼 때 여기서' : '내려받아 설치하면 주소창 없이 앱처럼 열려요'}
            onClick={() => setSheet('apk')}
          />
          <Row icon={LayoutGrid} title="홈 화면 위젯" sub="다음 일정 · 오늘 예약을 홈 화면에" onClick={() => setSheet('widget')} />
          <UpdateCheckRow />
          <Row icon={ClipboardCheck} title="설치 점검표" sub={`${CHECKLIST_TOTAL}개 중 ${checklistDone()}개 확인`} onClick={() => setPage('check')} />
        </List>

        <SectionTitle>계정</SectionTitle>
        <List>
          <Row icon={Users} title="이름·비밀번호" sub={info.members.map((m) => m.name).join(' ♥ ')} onClick={() => setSheet('account')} />
          <Row icon={LogOut} title="로그아웃" sub="이 휴대폰에서 나가기" onClick={logout} danger />
        </List>
        <p className="mt-8 text-center text-[12px] text-faint">Two Tickets · 인터넷이 없어도 모든 내용을 보고 고칠 수 있어요</p>
      </div>

      {page === 'pack' && <PackingPage onClose={() => setPage(null)} />}
      {page === 'expense' && <ExpensesPage onClose={() => setPage(null)} />}
      {page === 'outfit' && <OutfitsPage onClose={() => setPage(null)} />}
      {page === 'note' && <NotesPage onClose={() => setPage(null)} />}
      {page === 'backup' && <BackupsPage onClose={() => setPage(null)} />}
      {page === 'check' && <ChecklistPage onClose={() => setPage(null)} />}
      {page === 'maps' && <OfflineMapsPage onClose={() => setPage(null)} />}
      {page === 'notify' && <NotifyPage onClose={() => setPage(null)} />}
      {page === 'emergency' && <EmergencyPage onClose={() => setPage(null)} />}
      {page === 'family' && <FamilyPage onClose={() => setPage(null)} />}
      {page === 'album' && <AlbumPage onClose={() => setPage(null)} />}
      {page === 'patch' && <PlanPatchPage onClose={() => setPage(null)} />}

      <TripSheet open={sheet === 'trip'} trip={trip} onClose={() => setSheet(null)} />
      <TripPicker open={sheet === 'trips'} onClose={() => setSheet(null)} currentId={trip.id} />
      <ApkSheet open={sheet === 'apk'} onClose={() => setSheet(null)} />
      <WidgetSheet open={sheet === 'widget'} onClose={() => setSheet(null)} />
      <AccountSheet open={sheet === 'account'} onClose={() => setSheet(null)} info={info} />
    </div>
  )
}

// 안드로이드 앱(TWA)으로 열렸는지 (앱이 열 때 알려 준 값을 기억해 둠)
const IN_APP = readUpdate().inApp

/** 더보기 → 새 버전 확인: 결과를 문장으로 보여 줌 */
function UpdateCheckRow() {
  const s = useAppUpdate()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const sub = busy ? '확인하는 중…' : (result ?? (s.installed ? `지금 버전 v${s.installed}` : IN_APP ? '앱 버전 정보 없음 (예전 앱)' : '웹으로 보는 중'))
  return (
    <Row
      icon={RefreshCw}
      title="새 버전 확인"
      sub={sub}
      onClick={async () => {
        if (busy) return
        setBusy(true)
        const r = await manualCheck()
        setBusy(false)
        setResult(r.text)
      }}
    />
  )
}
const APK_PATH = '/honeymoon-trip.apk'

function ApkSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const link = location.origin + APK_PATH
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast.success('주소를 복사했어요. 카톡으로 짝꿍에게 보내 주세요.')
    } catch {
      toast.error('복사하지 못했어요')
    }
  }
  const steps: Array<[string, string]> = [
    ['아래 버튼으로 내려받기', '"이 파일은 위험할 수 있어요" 안내가 나오면 "무시하고 다운로드"를 눌러요.'],
    ['다운로드한 파일 열기', '처음 한 번은 "출처를 알 수 없는 앱" 설정 화면이 떠요. Chrome(또는 내 파일)에서 "이 출처 허용"을 켜고 뒤로 가기.'],
    ['설치 누르기', 'Play 프로텍트 안내가 나오면 "설치 계속" 또는 "무시하고 설치"를 눌러요.'],
    ['홈 화면의 "Two Tickets" 아이콘으로 열기', '로그인은 처음 한 번만. 앱 내용은 서버에서 자동으로 새로워져서 다시 설치할 필요가 없어요.'],
  ]
  return (
    <Sheet open={open} onClose={onClose} title="안드로이드 앱 설치">
      <ol className="mb-5 space-y-3">
        {steps.map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-[14px] font-bold text-accent">{i + 1}</span>
            <span>
              <b className="block text-[15px]">{t}</b>
              <span className="text-[13px] leading-snug text-sub">{d}</span>
            </span>
          </li>
        ))}
      </ol>
      <a href={APK_PATH} download="honeymoon-trip.apk" className="press mb-2 flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl bg-accent font-semibold text-accent-ink">
        <Download className="size-[18px]" /> 설치 파일 내려받기
      </a>
      <Btn block variant="line" icon={Copy} onClick={copy}>
        짝꿍에게 보낼 주소 복사
      </Btn>
      <p className="mt-4 text-[12px] leading-snug text-faint">
        안드로이드 전용이에요. 이미 홈 화면에 추가한 아이콘이 있다면 앱 설치 후 그 아이콘은 지워도 돼요(데이터는 서버에 있어 그대로예요).
      </p>
    </Sheet>
  )
}

// 홈 화면 위젯: 위젯 전용 열쇠를 받아 안드로이드 앱에 넘김 (honeymoontrip://widget)
const WIDGET_MIN = '1.2.4'
function WidgetSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const installed = readUpdate().installed
  const ready = IN_APP && !!installed && compareVersions(installed, WIDGET_MIN) >= 0
  const link = async () => {
    setBusy(true)
    try {
      const { token } = await api<{ token: string }>('/api/widget/token', { body: {} })
      location.href = `intent://widget?token=${encodeURIComponent(token)}#Intent;scheme=honeymoontrip;package=app.honeymoon.trip;end`
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '연결하지 못했어요. 인터넷 연결을 확인해 주세요.')
    } finally {
      setBusy(false)
    }
  }
  const steps: Array<[string, string]> = [
    ['홈 화면 빈 곳을 꾹 누르기', '"위젯"을 누르고 Two Tickets를 찾아요.'],
    ['위젯 고르기', '"다음 일정"(큰 것)이나 "오늘 예약"(가로로 긴 것)을 끌어다 놓아요.'],
    ['아래 "위젯 연결하기" 누르기', '한 번만 하면 돼요. 위젯을 눌러도 여기로 와요. 위젯은 30분마다 새로 고쳐져요.'],
  ]
  return (
    <Sheet open={open} onClose={onClose} title="홈 화면 위젯">
      <ol className="mb-5 space-y-3">
        {steps.map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-[14px] font-bold text-accent">{i + 1}</span>
            <span>
              <b className="block text-[15px]">{t}</b>
              <span className="text-[13px] leading-snug text-sub">{d}</span>
            </span>
          </li>
        ))}
      </ol>
      {ready ? (
        <Btn block icon={LayoutGrid} onClick={link} loading={busy}>
          위젯 연결하기
        </Btn>
      ) : (
        <p className="rounded-2xl bg-warn-soft p-3 text-[14px] leading-relaxed text-warn">
          {IN_APP ? `위젯은 안드로이드 앱 ${WIDGET_MIN} 이상에서 돼요. 더보기 → 새 버전 확인으로 먼저 업데이트해 주세요.` : '위젯은 휴대폰에 설치한 Two Tickets 앱에서만 연결할 수 있어요.'}
        </p>
      )}
      <p className="mt-4 text-[12px] leading-snug text-faint">
        위젯에는 다음 일정·오늘 예약(예약번호 포함)만 보여요. 홈 화면 아이콘을 꾹 누르면 오늘·예약·경비 적기·준비물로 바로 가는 메뉴도 있어요.
      </p>
    </Sheet>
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
  const [next, setNext] = useState('')
  const [code, setCode] = useState('')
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
      await api('/api/password', { body: { next } })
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
      <p className="mb-2 text-[13px] text-sub">로그인된 휴대폰에서는 지금 비밀번호를 몰라도 바꿀 수 있어요 (짝꿍이 잊었을 때 대신 정해 주기).</p>
      <Field>
        <input className="field" type="password" placeholder="새 비밀번호 (4자 이상)" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
      </Field>
      <Btn block variant="line" loading={busy} disabled={next.length < 4} onClick={savePw}>
        비밀번호 바꾸기
      </Btn>
      <p className="mt-7 mb-2 flex items-center gap-1.5 text-[14px] font-bold text-sub">🔑 복구 코드</p>
      <p className="mb-3 text-[13px] leading-snug text-sub">
        둘 다 비밀번호를 잊었을 때 로그인 화면의 "비밀번호를 잊었어요"에서 써요. 만들면 한 번만 보여 드려요 — <b>종이나 사진으로 꼭 보관</b>하세요.
        {info.recovery ? ` (${new Date(info.recovery.createdAt).toLocaleDateString('ko-KR')}에 만듦 · 새로 만들면 예전 코드는 못 써요)` : ''}
      </p>
      {code ? (
        <div className="rounded-2xl border-2 border-dashed border-accent bg-accent-soft p-4 text-center">
          <p className="font-mono text-[24px] font-bold tracking-widest text-accent">{code}</p>
          <button className="press mt-2 text-[14px] font-semibold text-accent" onClick={() => navigator.clipboard.writeText(code).then(() => toast.success('복사했어요'))}>
            복사하기
          </button>
        </div>
      ) : (
        <Btn
          block
          variant="soft"
          onClick={async () => {
            if (info.recovery && !confirm('새로 만들면 예전 복구 코드는 더 이상 쓸 수 없어요. 만들까요?')) return
            try {
              const r = await api<{ code: string }>('/api/recovery-code', { body: {} })
              setCode(r.code)
              await refreshMe()
            } catch (e) {
              toast.error(e instanceof Error ? e.message : '만들지 못했어요')
            }
          }}
        >
          {info.recovery ? '복구 코드 새로 만들기' : '복구 코드 만들기'}
        </Btn>
      )}
    </Sheet>
  )
}
