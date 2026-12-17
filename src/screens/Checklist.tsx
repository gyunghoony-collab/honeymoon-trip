// 설치 점검표: 실제 휴대폰에서 한 번씩 눌러 확인하는 항목. 결과는 이 휴대폰에만 저장됩니다.
import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Copy } from 'lucide-react'
import { Btn, Card, Progress, Sheet, SubPage, cx } from '../components/ui'

type Item = { id: string; title: string; how: string }
const ITEMS: Item[] = [
  { id: 'nobar', title: '주소창 없이 열려요', how: '홈 화면의 "Two Tickets" 아이콘으로 열었을 때 위쪽에 인터넷 주소가 안 보이면 성공' },
  { id: 'weather', title: '날씨가 보여요', how: '여행 기간에 오늘 탭 위쪽에 기온·날씨가 보이면 성공 (여행 전에는 미리보기 주소로 확인)' },
  { id: 'map', title: '지도 그림이 보여요', how: '지도 탭에 길·건물 그림이 보이면 성공' },
  { id: 'share', title: '구글맵 → 공유 → Two Tickets', how: '구글맵에서 장소를 열고 공유 → "Two Tickets"를 눌러 "가고 싶은 곳"에 들어오면 성공' },
  { id: 'offline', title: '비행기 모드에서 열려요', how: '비행기 모드를 켜고 앱을 열어 일정·예약 사진이 보이면 성공' },
]
type State = Record<string, 'ok' | 'bad' | undefined>
const KEY = 'hm-checklist'
const load = (): State => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

export function checklistDone() {
  const s = load()
  return ITEMS.filter((i) => s[i.id] === 'ok').length
}
export const CHECKLIST_TOTAL = ITEMS.length

function deviceInfo() {
  const ua = navigator.userAgent
  const android = ua.match(/Android [\d.]+/)?.[0] ?? '안드로이드 아님'
  const chrome = ua.match(/Chrome\/[\d.]+/)?.[0] ?? ''
  const model = ua.match(/Android [\d.]+; ([^;)]+)/)?.[1] ?? ''
  const standalone = matchMedia('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://')
  return `${model} · ${android} · ${chrome} · ${standalone ? '앱으로 실행' : '브라우저로 실행'} · 화면 ${innerWidth}×${innerHeight}`
}

export function ChecklistPage({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<State>(load)
  const [report, setReport] = useState<Item | null>(null)
  const [memo, setMemo] = useState('')
  const set = (id: string, v: State[string]) => {
    const next = { ...state, [id]: v }
    setState(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {}
  }
  const done = ITEMS.filter((i) => state[i.id] === 'ok').length
  const copy = async () => {
    if (!report) return
    const text = `[Two Tickets 앱 점검] "${report.title}" 이(가) 안 돼요.\n증상: ${memo || '(적지 않음)'}\n기기: ${deviceInfo()}\n시각: ${new Date().toLocaleString('ko-KR')}`
    try {
      await navigator.clipboard.writeText(text)
      toast.success('복사했어요. Claude 대화에 붙여 넣어 주세요.')
      set(report.id, 'bad')
      setReport(null)
      setMemo('')
    } catch {
      toast.error('복사하지 못했어요')
    }
  }

  return (
    <SubPage title="설치 점검" onClose={onClose}>
      <Card className="mb-4">
        <Progress value={done / ITEMS.length} />
        <p className="mt-2 text-[14px] text-sub">
          {ITEMS.length}개 중 <b className="text-ink">{done}개</b> 확인 {done === ITEMS.length && '· 모두 잘 돼요 🎉'}
        </p>
      </Card>
      <div className="space-y-2">
        {ITEMS.map((it) => {
          const v = state[it.id]
          return (
            <Card key={it.id}>
              <div className="flex items-start gap-3">
                <button
                  aria-label="확인함"
                  onClick={() => set(it.id, v === 'ok' ? undefined : 'ok')}
                  className={cx('press mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg border-2', v === 'ok' ? 'border-ok bg-ok text-white' : 'border-line')}
                >
                  {v === 'ok' && <Check className="size-4" strokeWidth={3} />}
                </button>
                <div className="min-w-0 flex-1">
                  <b className="block text-[15px]">{it.title}</b>
                  <span className="text-[13px] leading-snug text-sub">{it.how}</span>
                  {v === 'bad' && <span className="mt-1 block text-[12px] font-semibold text-[#c0392b]">안 됨으로 표시함 · 고쳐지면 체크해 주세요</span>}
                </div>
              </div>
              {v !== 'ok' && (
                <button onClick={() => setReport(it)} className="press mt-2 ml-10 text-[13px] font-semibold text-accent">
                  안 돼요 →
                </button>
              )}
            </Card>
          )
        })}
      </div>
      <Sheet open={!!report} onClose={() => setReport(null)} title="안 되는 게 있나요?">
        <p className="mb-2 font-semibold">{report?.title}</p>
        <textarea className="field mb-3 min-h-20" placeholder="어떻게 보이는지 짧게 적어 주세요 (예: 공유 목록에 Two Tickets가 없어요)" value={memo} onChange={(e) => setMemo(e.target.value)} />
        <p className="mb-3 rounded-2xl bg-card2 p-3 text-[12px] text-sub">{deviceInfo()}</p>
        <Btn block icon={Copy} onClick={copy}>
          Claude에게 보낼 내용 복사
        </Btn>
      </Sheet>
    </SubPage>
  )
}
