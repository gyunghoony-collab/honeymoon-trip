// 더보기 → 알림: 이 휴대폰에서 알림 켜기, 시험 알림, 언제 알릴지 고르기
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Bell, BellOff, BellRing, Send } from 'lucide-react'
import { useTrip } from '../lib/trip'
import {
  DDAY_CHOICES, disablePush, enablePush, localSettings, pushSupported, saveSettings, sendTestPush, serverSettings, tz, tzLabel, type NotifySettings,
} from '../lib/notify'
import { Btn, Card, SectionTitle, Segmented, SubPage, cx } from '../components/ui'

export function NotifyPage({ onClose }: { onClose: () => void }) {
  const { me } = useTrip()
  const [on, setOn] = useState<boolean | null>(null)
  const [s, setS] = useState<NotifySettings>(localSettings)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(pushSupported() && Notification.permission === 'denied')
  const supported = pushSupported()

  useEffect(() => {
    if (!supported) return setOn(false)
    serverSettings()
      .then((r) => {
        setOn(r.on && Notification.permission === 'granted')
        setS(r.settings)
      })
      .catch(() => setOn(false))
  }, [supported])

  const update = async (patch: Partial<NotifySettings>) => {
    const next = { ...s, ...patch }
    setS(next)
    try {
      setS(await saveSettings(next))
    } catch {
      toast.error('설정을 저장하지 못했어요. 인터넷 연결을 확인해 주세요.')
    }
  }

  const turnOn = async () => {
    setBusy(true)
    try {
      setS(await enablePush(s))
      setOn(true)
      toast.success('알림을 켰어요')
    } catch (e) {
      if (e instanceof Error && e.message === 'denied') setDenied(true)
      else toast.error(e instanceof Error ? e.message : '알림을 켜지 못했어요')
    } finally {
      setBusy(false)
    }
  }
  const turnOff = async () => {
    if (!confirm('이 휴대폰에서 알림을 끌까요?')) return
    setBusy(true)
    await disablePush()
    setOn(false)
    setBusy(false)
  }
  const test = async () => {
    setBusy(true)
    try {
      await sendTestPush()
      toast.success('시험 알림을 보냈어요. 몇 초 안에 와요.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '보내지 못했어요')
    } finally {
      setBusy(false)
    }
  }

  const toggleDay = (n: number) => update({ dday: s.dday.includes(n) ? s.dday.filter((x) => x !== n) : [...s.dday, n].sort((a, b) => b - a) })

  return (
    <SubPage title="알림" onClose={onClose}>
      {!supported ? (
        <Card className="mb-4">
          <p className="font-bold">이 화면에서는 알림을 받을 수 없어요</p>
          <p className="mt-1 text-[14px] text-sub">휴대폰에 설치한 Two Tickets 앱(또는 크롬)에서 열어 주세요.</p>
        </Card>
      ) : on ? (
        <Card className="mb-4 bg-accent-soft">
          <div className="flex items-center gap-3">
            <BellRing className="size-6 shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">이 휴대폰에서 알림 받는 중</p>
              <p className="text-[13px] text-sub">
                {me?.name} · {tzLabel(tz())} 시간 기준 (여행 중엔 현지 시간으로 자동)
              </p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Btn variant="line" icon={Send} block onClick={test} loading={busy}>
              시험 알림 보내기
            </Btn>
            <Btn variant="line" icon={BellOff} onClick={turnOff} aria-label="알림 끄기" />
          </div>
        </Card>
      ) : (
        <Card className="mb-4">
          <div className="flex items-center gap-3">
            <Bell className="size-6 shrink-0 text-sub" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">알림이 꺼져 있어요</p>
              <p className="text-[13px] text-sub">둘이 각자 휴대폰에서 한 번씩 켜 주세요.</p>
            </div>
          </div>
          {denied ? (
            <p className="mt-3 rounded-2xl bg-warn-soft p-3 text-[14px] leading-relaxed text-warn">
              알림이 막혀 있어요. 휴대폰 <b>설정 → 애플리케이션 → Two Tickets → 알림</b>을 켠 뒤 다시 눌러 주세요.
            </p>
          ) : null}
          <Btn block className="mt-3" icon={Bell} onClick={turnOn} loading={busy || on === null} disabled={on === null}>
            알림 켜기
          </Btn>
        </Card>
      )}

      <div className={cx(!on && 'opacity-60')}>
        <SectionTitle>여행 시작 알림</SectionTitle>
        <Card className="mb-2">
          <p className="mb-2 text-[14px] text-sub">받을 날을 눌러 고르세요. 아직 안 된 준비(준비물·숙소·교통편 등)를 함께 알려 줘요.</p>
          <div className="flex flex-wrap gap-2">
            {DDAY_CHOICES.map((n) => {
              const sel = s.dday.includes(n)
              return (
                <button
                  key={n}
                  onClick={() => toggleDay(n)}
                  aria-pressed={sel}
                  className={cx('press h-10 min-w-[64px] rounded-full border px-3.5 text-[15px] font-semibold', sel ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-card text-sub')}
                >
                  {n === 0 ? '당일' : `D-${n}`}
                </button>
              )
            })}
          </div>
          <label className="mt-3 flex items-center gap-2 text-[15px]">
            <span className="text-sub">알림 시각</span>
            <select className="field !h-10 !w-auto !py-0" value={s.ddayHour} onChange={(e) => update({ ddayHour: Number(e.target.value) })}>
              {Array.from({ length: 17 }, (_, i) => i + 6).map((h) => (
                <option key={h} value={h}>
                  {h < 12 ? `오전 ${h}시` : h === 12 ? '낮 12시' : `오후 ${h - 12}시`}
                </option>
              ))}
            </select>
          </label>
          {s.dday.length === 0 && <p className="mt-2 text-[13px] text-warn">고른 날이 없어서 여행 시작 알림은 오지 않아요.</p>}
        </Card>

        <SectionTitle>출발 전 꼭 챙길 것 확인</SectionTitle>
        <Card className="mb-2">
          <p className="mb-2 text-[14px] text-sub">첫날 첫 일정(공항 도착 등) 기준으로, 준비물의 <b>★ 꼭 챙길 것</b>을 다시 물어봐요.</p>
          <Segmented<string> value={String(s.depart)} onChange={(v) => update({ depart: Number(v) as 0 | 15 | 30 })} options={[{ value: '0', label: '끔' }, { value: '15', label: '15분 전' }, { value: '30', label: '30분 전' }]} />
        </Card>

        <SectionTitle>일정 알림</SectionTitle>
        <Card className="mb-2">
          <p className="mb-2 text-[14px] text-sub">시간이 정해진 일정만 알려 줘요 (오전·오후로만 정한 일정은 제외).</p>
          <Segmented<string> value={String(s.plan)} onChange={(v) => update({ plan: Number(v) as 0 | 15 | 30 })} options={[{ value: '0', label: '끔' }, { value: '15', label: '15분 전' }, { value: '30', label: '30분 전' }]} />
        </Card>

        <SectionTitle>예약 알림</SectionTitle>
        <Card className="mb-2">
          <p className="mb-2 text-[14px] text-sub">비행기·기차·버스·투어처럼 시간이 적힌 예약을 예약번호와 함께 알려 줘요.</p>
          <Segmented<string> value={String(s.booking)} onChange={(v) => update({ booking: Number(v) as 0 | 60 | 120 })} options={[{ value: '0', label: '끔' }, { value: '60', label: '1시간 전' }, { value: '120', label: '2시간 전' }]} />
          <label className="mt-3 flex items-center gap-3 text-[15px]">
            <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={s.checkout} onChange={(e) => update({ checkout: e.target.checked })} />
            <span>
              숙소 체크아웃 날 아침 9시 <span className="text-[13px] text-sub">(오늘 밤 숙소도 함께)</span>
            </span>
          </label>
        </Card>

        <SectionTitle>챙길 것이 있는 일정 미리</SectionTitle>
        <Card className="mb-6">
          <p className="mb-2 text-[14px] text-sub">일정에 적은 "챙길 것" 중 체크 안 한 게 있을 때만 알려 줘요.</p>
          <Segmented<NotifySettings['prep']>
            value={s.prep}
            onChange={(prep) => update({ prep })}
            options={[{ value: 'off', label: '끔' }, { value: '1h', label: '1시간 전' }, { value: '2h', label: '2시간 전' }, { value: 'eve', label: '전날 밤 9시' }]}
          />
        </Card>
      </div>
    </SubPage>
  )
}
