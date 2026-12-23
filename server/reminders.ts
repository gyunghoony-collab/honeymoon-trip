// 알림 내용 정하기 (계산만 하는 부분이라 따로 시험할 수 있게 분리)
// "지금 이 휴대폰(회원·시간대·설정) 기준으로 보낼 알림"을 돌려줍니다. 실제 보내기는 notify.ts.
import { moveDayBooked, nightsInTransit } from '../src/lib/overnight.ts'

export type MemberId = 'a' | 'b'
export type NotifySettings = {
  /** 여행 시작 며칠 전에 알릴지 (0 = 당일) */
  dday: number[]
  /** 여행 시작 알림 시각 (시) */
  ddayHour: number
  /** 첫날 첫 일정 몇 분 전에 "다 챙겼나요?" (0 = 끔) */
  depart: 0 | 15 | 30
  /** 일정 시작 몇 분 전 (0 = 끔) */
  plan: 0 | 15 | 30
  /** 챙길 것이 남은 일정 미리 알림 */
  prep: 'off' | '1h' | '2h' | 'eve'
  /** 예약(비행기·기차·버스·투어 등) 몇 분 전 (0 = 끔) */
  booking: 0 | 60 | 120
  /** 숙소 체크아웃 날 아침 9시 알림 */
  checkout: boolean
}
export const DEFAULT_SETTINGS: NotifySettings = { dday: [7, 3, 1, 0], ddayHour: 9, depart: 30, plan: 15, prep: 'eve', booking: 120, checkout: true }
export const DDAY_CHOICES = [14, 7, 5, 3, 1, 0]

type Place = { name?: string }
export type Prep = { id: string; text: string; done?: boolean }
export type TripData = { name: string; start: string; end: string; cities?: string[]; dayCities?: Record<string, string>; currency?: string }
export type PlanData = { date: string; time: string; endTime?: string; slot?: string; title: string; category?: string; place?: (Place & { lat?: number; lng?: number }) | null; done?: boolean; prep?: Prep[]; contact?: 'busy' | 'ok'; skip?: { reason: string; note?: string; at?: number } }
export type BookingData = { type: string; title: string; date: string; endDate?: string; time?: string; endTime?: string; code?: string; files?: string[]; place?: (Place & { address?: string }) | null }
export type PackData = { name: string; owner: MemberId | 'both'; done: boolean; must?: boolean }
export type TripBundle = { id: string; trip: TripData; plans: PlanData[]; bookings: Array<BookingData & { id?: string }>; packs: PackData[] }

export type Reminder = { key: string; title: string; body: string; url: string; tag: string }

// ── 날짜 도우미 ('YYYY-MM-DD' 문자열, 분 단위) ──────────────
export function addDays(date: string, n: number) {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export function diffDays(a: string, b: string) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)
}
const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}
const SLOT_MIN: Record<string, number> = { am: 9 * 60, pm: 13 * 60, eve: 18 * 60 }
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
/** 날짜+분을 하나의 숫자(분)로: 자정을 넘는 계산(00:10 일정의 30분 전 = 전날 23:40)을 쉽게 */
const idx = (date: string, min: number) => Math.round(Date.parse(date + 'T00:00:00Z') / 60000) + min
const list = (names: string[], n = 3) => names.slice(0, n).join(', ') + (names.length > n ? ` 외 ${names.length - n}개` : '')

/** 그 기기 시간대의 지금 날짜·분 */
export function localNow(tz: string, at = new Date()): { date: string; min: number } {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at)
  } catch {
    return localNow('Asia/Seoul', at)
  }
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return { date: `${g('year')}-${g('month')}-${g('day')}`, min: Number(g('hour')) * 60 + Number(g('minute')) }
}

// ── 아직 안 된 준비 (오늘 화면의 "준비 현황"과 같은 규칙) ─────
export function tripGaps(b: TripBundle, member: MemberId) {
  const t = b.trip
  const days: string[] = []
  for (let d = t.start; d && d <= t.end && days.length < 61; d = addDays(d, 1)) days.push(d)
  const cityOf = (date: string) => {
    if (t.dayCities?.[date]) return t.dayCities[date]
    let last = ''
    for (const d of days) {
      if (d > date) break
      if (t.dayCities?.[d]) last = t.dayCities[d]
    }
    return last || t.cities?.[0] || ''
  }
  // 숙소 없는 밤
  const covered = new Set<string>()
  for (const bk of b.bookings) {
    if (bk.type !== 'hotel' || !bk.date) continue
    const n = Math.max(1, diffDays(bk.date, bk.endDate || bk.date))
    for (let i = 0; i < n; i++) covered.add(addDays(bk.date, i))
  }
  for (const d of nightsInTransit(b.plans, b.bookings)) covered.add(d) // 야간비행 하는 밤은 숙소가 필요 없음
  const nights = days.filter((d) => d < t.end && !covered.has(d))
  // 교통편 없는 이동일 (첫날·마지막 날·도시가 바뀌는 날)
  const moveDays = days.filter((d, i) => i === 0 || (i === days.length - 1 && d === t.end) || (i > 0 && cityOf(d) && cityOf(days[i - 1]) && cityOf(d) !== cityOf(days[i - 1])))
  const moves = moveDays.filter((d) => !moveDayBooked(b.plans, b.bookings, d))
  const food = b.plans.filter((p) => p.date && p.category === 'food' && !p.place?.name).length
  const docs = b.bookings.filter((bk) => bk.type !== 'insurance' && !bk.code?.trim() && !(bk.files ?? []).length).length
  const packs = b.packs.filter((p) => !p.done && (p.owner === member || p.owner === 'both'))
  // 꼭 챙길 것을 앞에
  packs.sort((x, y) => Number(!!y.must) - Number(!!x.must))
  return { packs: packs.map((p) => p.name), nights, moves, food, docs }
}

function ddayReminder(b: TripBundle, member: MemberId, n: number): Omit<Reminder, 'key'> {
  const g = tripGaps(b, member)
  const lines: string[] = []
  if (g.packs.length) lines.push(`· 준비물 ${g.packs.length}개: ${list(g.packs)}`)
  if (g.nights.length) lines.push(`· 숙소 없는 밤 ${g.nights.length}일: ${list(g.nights.map(md))}`)
  if (g.moves.length) lines.push(`· 교통편 없는 이동일 ${g.moves.length}일: ${list(g.moves.map(md))}`)
  if (g.food) lines.push(`· 식당 안 정한 끼니 ${g.food}개`)
  if (g.docs) lines.push(`· 예약번호·바우처 없는 예약 ${g.docs}개`)
  const title = n === 0 ? `✈️ 오늘 ${b.trip.name} 출발이에요!` : `✈️ ${b.trip.name} ${n}일 남았어요`
  const body = lines.length ? `아직 준비가 덜 됐어요\n${lines.join('\n')}` : '준비가 모두 끝났어요 👍 즐거운 여행 되세요!'
  return { title, body, url: '/?tab=today', tag: `dday-${b.id}` }
}

const prepLeft = (p: PlanData) => (p.prep ?? []).filter((x) => !x.done && x.text.trim()).map((x) => x.text.trim())
const planName = (p: PlanData) => p.title || p.place?.name || '일정'
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

/**
 * 지금(now) 보내야 할 알림들. 정해진 시각부터 10분 안일 때만 보냅니다
 * (서버가 잠깐 꺼졌다 켜져도 지난 알림을 몰아서 보내지 않게).
 * key 는 중복 방지용 — 같은 key 는 한 번만 보냅니다.
 */
export function dueReminders(bundles: TripBundle[], member: MemberId, s: NotifySettings, now: { date: string; min: number }, window = 10): Reminder[] {
  const nowI = idx(now.date, now.min)
  const out: Reminder[] = []
  const due = (date: string, min: number) => {
    const i = idx(date, min)
    return i <= nowI && nowI - i < window
  }
  for (const b of bundles) {
    const t = b.trip
    if (!t.start || !t.end) continue
    if (now.date < addDays(t.start, -15) || now.date > t.end) continue

    // ① 여행 시작 D-n 요약
    for (const n of s.dday) {
      const day = addDays(t.start, -n)
      if (due(day, s.ddayHour * 60)) out.push({ key: `dday|${b.id}|${n}|${t.start}`, ...ddayReminder(b, member, n) })
    }

    const plans = b.plans.filter((p) => p.date >= t.start && p.date <= t.end && !p.done && !p.skip)

    // ② 첫날 출발 전 "다 챙겼나요?"
    if (s.depart) {
      const first = plans.filter((p) => p.date === t.start && p.time).sort((x, y) => toMin(x.time) - toMin(y.time))[0]
      if (first && due(t.start, toMin(first.time) - s.depart)) {
        const mine = b.packs.filter((p) => p.owner === member || p.owner === 'both')
        const must = mine.filter((p) => p.must)
        const left = (must.length ? must : mine).filter((p) => !p.done).map((p) => p.name)
        const lines: string[] = []
        if (must.length) lines.push(`꼭 챙길 것: ${must.map((p) => p.name).join(' · ')}`)
        lines.push(left.length ? `아직 체크 안 한 것 ${left.length}개: ${list(left, 4)}` : '모두 체크했어요 👍')
        lines.push(`${first.time} ${planName(first)}`)
        out.push({ key: `depart|${b.id}|${t.start}|${first.time}`, title: `🧳 출발 ${s.depart}분 전, 다 챙겼나요?`, body: lines.join('\n'), url: '/?tab=more&page=pack', tag: `depart-${b.id}` })
      }
    }

    // ③ 일정 시작 15·30분 전 (시간이 정해진 일정만)
    if (s.plan) {
      for (const p of plans) {
        if (!p.time || !due(p.date, toMin(p.time) - s.plan)) continue
        const left = prepLeft(p)
        const lines = [[p.time, p.place?.name && p.place.name !== p.title ? p.place.name : ''].filter(Boolean).join(' · ')]
        if (left.length) lines.push(`챙길 것 중 아직: ${list(left, 4)}`)
        out.push({ key: `plan|${b.id}|${p.date}|${p.time}|${planName(p)}`, title: `⏰ ${s.plan}분 뒤 ${planName(p)}`, body: lines.join('\n'), url: `/?tab=plans&date=${p.date}`, tag: `plan-${p.date}-${p.time}` })
      }
    }

    // ④ 챙길 것이 남은 일정 미리 (1·2시간 전 / 전날 밤 9시)
    if (s.prep === '1h' || s.prep === '2h') {
      const before = s.prep === '1h' ? 60 : 120
      for (const p of plans) {
        const left = prepLeft(p)
        const start = p.time ? toMin(p.time) : p.slot ? SLOT_MIN[p.slot] : undefined
        if (!left.length || start == null || !due(p.date, start - before)) continue
        out.push({
          key: `prep|${b.id}|${p.date}|${start}|${planName(p)}`,
          title: `🎒 ${planName(p)} 챙길 것 확인`,
          body: `${before / 60}시간 뒤 (${p.time || hhmm(start)})\n아직: ${list(left, 5)}`,
          url: `/?tab=plans&date=${p.date}`,
          tag: `prep-${p.date}-${start}`,
        })
      }
    } else if (s.prep === 'eve') {
      const tomorrow = addDays(now.date, 1)
      if (due(now.date, 21 * 60)) {
        const items = plans
          .filter((p) => p.date === tomorrow && prepLeft(p).length)
          .sort((x, y) => (x.time ? toMin(x.time) : SLOT_MIN[x.slot ?? ''] ?? 1500) - (y.time ? toMin(y.time) : SLOT_MIN[y.slot ?? ''] ?? 1500))
        if (items.length)
          out.push({
            key: `eve|${b.id}|${tomorrow}`,
            title: `🎒 내일 챙길 것이 있는 일정 ${items.length}개`,
            body: items.map((p) => `· ${p.time ? p.time + ' ' : ''}${planName(p)} — ${list(prepLeft(p), 3)}`).join('\n'),
            url: `/?tab=plans&date=${tomorrow}`,
            tag: `eve-${tomorrow}`,
          })
      }
    }

    // ⑤ 예약 시간 알림 (비행기·기차·버스·투어·입장권·식당·렌터카)
    const TIMED: Record<string, string> = { flight: '✈️', train: '🚄', bus: '🚌', tour: '🎫', ticket: '🎟️', restaurant: '🍽️', car: '🚗' }
    const WORD: Record<string, string> = { flight: '출발', train: '기차', bus: '버스', tour: '투어', ticket: '입장', restaurant: '식당 예약', car: '렌터카 픽업' }
    if (s.booking) {
      for (const bk of b.bookings) {
        if (!TIMED[bk.type] || !bk.date || !bk.time || !due(bk.date, toMin(bk.time) - s.booking)) continue
        const lines = [[`${bk.time} ${WORD[bk.type]}`, bk.code?.trim() ? `예약번호 ${bk.code.trim()}` : ''].filter(Boolean).join(' · ')]
        if (bk.files?.length) lines.push('📎 바우처·PDF 있음 — 누르면 바로 열려요')
        out.push({
          key: `booking|${b.id}|${bk.id ?? bk.title}|${bk.date}|${bk.time}`,
          title: `${TIMED[bk.type]} ${s.booking / 60}시간 뒤 ${WORD[bk.type]} · ${bk.title}`,
          body: lines.join('\n'),
          url: `/?tab=bookings&booking=${bk.id ?? ''}`,
          tag: `booking-${bk.id ?? bk.title}`,
        })
      }
    }
    // ⑥ 체크아웃 날 아침 9시
    if (s.checkout) {
      for (const bk of b.bookings) {
        if (bk.type !== 'hotel' || !bk.endDate || !due(bk.endDate, 9 * 60)) continue
        const next = b.bookings.find((x) => x !== bk && x.type === 'hotel' && x.date === bk.endDate)
        const lines = [bk.endTime ? `체크아웃 ${bk.endTime}` : '체크아웃 시간을 확인하세요']
        if (next) lines.push(`오늘 밤은 ${next.title}`)
        else if (bk.endDate < t.end) lines.push('⚠️ 오늘 밤 숙소 예약이 아직 없어요')
        out.push({ key: `checkout|${b.id}|${bk.id ?? bk.title}|${bk.endDate}`, title: `🏨 오늘 체크아웃 · ${bk.title}`, body: lines.join('\n'), url: `/?tab=bookings&booking=${bk.id ?? ''}`, tag: `checkout-${bk.endDate}` })
      }
    }
  }
  return out
}
