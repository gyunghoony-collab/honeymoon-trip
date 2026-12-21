// 더보기 → 가족에게 보여 주기: 부모님께 보낼 보기 전용 링크 켜기·끄기
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Copy, ExternalLink, RefreshCw, Share2 } from 'lucide-react'
import { api } from '../lib/api'
import { Btn, Card, SectionTitle, SubPage } from '../components/ui'

type Fam = {
  enabled: boolean
  token: string
  showHotel: boolean
  showWx: boolean
  showStatus: boolean
  sleepFrom: number
  sleepTo: number
  textAfter: number
  autoBusy: boolean
  urgentOk: boolean
  note: string
}
type Patch = Partial<Omit<Fam, 'token'>> & { renew?: boolean }
const hourLabel = (h: number) => (h === 0 ? '밤 12시' : h < 12 ? `오전 ${h}시` : h === 12 ? '낮 12시' : `${h >= 18 ? '밤' : '오후'} ${h - 12}시`)
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)

export function FamilyPage({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState<Fam | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api<Fam>('/api/family').then(setF, () => toast.error('인터넷이 연결되면 설정할 수 있어요.'))
  }, [])
  const update = async (p: Patch) => {
    setBusy(true)
    try {
      setF(await api<Fam>('/api/family', { body: p }))
    } catch {
      toast.error('바꾸지 못했어요. 인터넷 연결을 확인해 주세요.')
    } finally {
      setBusy(false)
    }
  }
  const [note, setNote] = useState('')
  const noteInit = useRef(false)
  useEffect(() => {
    if (f && !noteInit.current) {
      noteInit.current = true
      setNote(f.note)
    }
  }, [f])
  const link = f?.token ? `${location.origin}/family/${f.token}` : ''
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast.success('링크를 복사했어요. 카톡으로 보내 주세요.')
    } catch {
      toast.error('복사하지 못했어요')
    }
  }
  const share = async () => {
    try {
      await navigator.share({ title: '우리 여행 일정', text: '우리 여행 일정이에요. 지금 어디서 뭘 하는지 볼 수 있어요.', url: link })
    } catch {
      /* 닫음 */
    }
  }

  return (
    <SubPage title="가족에게 보여 주기" onClose={onClose}>
      <Card className="mb-3">
        <p className="text-[14.5px] leading-relaxed">
          부모님께 보낼 <b>보기 전용 링크</b>예요. 로그인 없이 링크만 누르면 <b>며칠째·어느 도시, 현지 시각, 지금 하는 일정, 날짜별 일정</b>이 보여요.
        </p>
        <p className="mt-2 text-[13px] text-sub">예약번호·메모·사진·경비·준비물은 보이지 않아요. 끄면 링크가 바로 막혀요.</p>
      </Card>
      {f && (
        <>
          <Card className="mb-3">
            <label className="flex items-center gap-3">
              <input type="checkbox" className="size-6 accent-[var(--accent)]" checked={f.enabled} disabled={busy} onChange={(e) => update({ enabled: e.target.checked })} />
              <span className="flex-1 font-bold">{f.enabled ? '링크 켜짐 · 가족이 볼 수 있어요' : '링크 꺼짐'}</span>
            </label>
            <label className="mt-3 flex items-center gap-3 text-[15px]">
              <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={f.showHotel} disabled={busy} onChange={(e) => update({ showHotel: e.target.checked })} />
              <span>숙소 이름·주소도 보여 주기</span>
            </label>
          </Card>
          {f.enabled && link && (
            <>
              <SectionTitle>보낼 링크</SectionTitle>
              <Card className="mb-3">
                <p className="mb-3 rounded-xl bg-card2 p-3 font-mono text-[13px] break-all select-all">{link}</p>
                <div className="flex gap-2">
                  {'share' in navigator && (
                    <Btn className="flex-1" icon={Share2} onClick={share}>
                      카톡 등으로 보내기
                    </Btn>
                  )}
                  <Btn className="flex-1" variant="line" icon={Copy} onClick={copy}>
                    복사
                  </Btn>
                </div>
                <div className="mt-2 flex gap-2">
                  <a href={link} target="_blank" rel="noreferrer" className="press flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-line font-semibold">
                    <ExternalLink className="size-[18px]" /> 미리 보기
                  </a>
                  <Btn
                    className="flex-1"
                    variant="line"
                    icon={RefreshCw}
                    disabled={busy}
                    onClick={() => confirm('새 링크로 바꿀까요? 예전에 보낸 링크는 더 이상 열리지 않아요.') && update({ renew: true })}
                  >
                    새 링크로
                  </Btn>
                </div>
              </Card>
            </>
          )}
          <SectionTitle>연락 상태 (전화·문자 안내)</SectionTitle>
          <Card className="mb-3">
            <Check label="현지 시각·날씨 보여 주기" on={f.showWx} busy={busy} onChange={(v) => update({ showWx: v })} />
            <Check label="연락 상태 보여 주기 (전화/문자)" on={f.showStatus} busy={busy} onChange={(v) => update({ showStatus: v })} />
            <div className={f.showStatus ? '' : 'pointer-events-none opacity-40'}>
              <HourPick label="자는 시간 시작 (현지)" value={f.sleepFrom} options={range(20, 23).concat([0, 1])} busy={busy} onChange={(v) => update({ sleepFrom: v })} />
              <HourPick label="자는 시간 끝 (현지)" value={f.sleepTo} options={range(5, 10)} busy={busy} onChange={(v) => update({ sleepTo: v })} />
              <HourPick label="이 시각 이후엔 문자 부탁 (현지)" value={f.textAfter} options={range(17, 22)} busy={busy} onChange={(v) => update({ textAfter: v })} />
              <Check label={'이동·관람 중엔 "전화 어려움" 자동'} on={f.autoBusy} busy={busy} onChange={(v) => update({ autoBusy: v })} />
              <Check label={'"급한 일은 전화 주세요" 안내'} on={f.urgentOk} busy={busy} onChange={(v) => update({ urgentOk: v })} />
            </div>
            <p className="mt-2 text-[12.5px] leading-snug text-sub">
              일정마다 "전화 OK / 전화 어려움"을 따로 정할 수도 있어요 (일정 고치기 → 연락 표시). 일정에 시간을 안 적으면 바쁜지 알 수 없어요.
            </p>
          </Card>

          <SectionTitle>오늘의 한마디</SectionTitle>
          <Card className="mb-3">
            <textarea
              className="field"
              rows={2}
              maxLength={200}
              value={note}
              placeholder="예: 우피치 보고 저녁엔 티본스테이크 먹으러 가요 🥩"
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="mt-2 flex items-center gap-2">
              <Btn small className="flex-1" disabled={busy || note === f.note} onClick={() => update({ note: note.trim() })}>
                저장
              </Btn>
              {f.note && (
                <Btn
                  small
                  variant="line"
                  onClick={() => {
                    setNote('')
                    void update({ note: '' })
                  }}
                >
                  지우기
                </Btn>
              )}
            </div>
            <p className="mt-2 text-[12.5px] text-sub">가족 화면 위쪽에 하루 동안 보여요 (쓴 지 36시간 뒤엔 자동으로 사라져요).</p>
          </Card>

        </>
      )}
    </SubPage>
  )
}

function Check({ label, on, busy, onChange }: { label: string; on: boolean; busy: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-3 border-b border-line py-2.5 text-[15px] last:border-0">
      <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={on} disabled={busy} onChange={(e) => onChange(e.target.checked)} />
      <span className="flex-1">{label}</span>
    </label>
  )
}

function HourPick({ label, value, options, busy, onChange }: { label: string; value: number; options: number[]; busy: boolean; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-3 border-b border-line py-2 text-[15px] last:border-0">
      <span className="flex-1">{label}</span>
      <select className="field !h-10 !w-auto !py-0" value={value} disabled={busy} onChange={(e) => onChange(Number(e.target.value))}>
        {options.map((h) => (
          <option key={h} value={h}>
            {hourLabel(h)}
          </option>
        ))}
      </select>
    </label>
  )
}
