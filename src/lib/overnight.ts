// 밤을 새워 이동하는 구간(야간비행·야간열차) 찾기.
// 귀국편처럼 "2/1 21:00 파리 출발 → 2/2 17:20 인천 도착"이면
// ① 그 밤에는 숙소가 필요 없고 ② 도착일(2/2)의 교통편도 그 예약 하나로 해결됩니다.
// (화면·서버가 같이 쓰므로 아무것도 불러오지 않는 순수 계산으로 둡니다)

export type TravelKind = 'flight' | 'train' | 'bus' | 'car'
const KINDS = ['flight', 'train', 'bus', 'car'] as const
const isKind = (s?: string): s is TravelKind => !!s && (KINDS as readonly string[]).includes(s)
/** 제목에 '도착'이 들어간 일정은 출발이 아니라 도착 표시 (가족 화면 계산과 같은 규칙) */
const ARRIVAL = /도착|arriv/i

export type PlanLike = { date: string; time?: string; endTime?: string; title?: string; category?: string; skip?: unknown }
export type BookingLike = { date: string; time?: string; endTime?: string; endDate?: string; type?: string }

/** 이동 하나. endDate 가 date 보다 뒤면 밤을 새워 가는 이동이에요. booked = 예약으로 적어 둔 것 */
export type Travel = { kind: TravelKind; date: string; endDate: string; booked: boolean; arrival: boolean }

function nextDay(date: string) {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** 이동 목록. 도착 날짜는 ① 적어 둔 도착일 ② 도착 시각이 출발보다 이르면 다음 날 ③ 다음 날의 '도착' 일정 순으로 봅니다. */
export function travels(plans?: PlanLike[], bookings?: BookingLike[]): Travel[] {
  type Raw = Travel & { time: string; endTime: string; given: string }
  const list: Raw[] = []
  for (const p of plans ?? []) {
    if (!p.date || p.skip || !isKind(p.category)) continue
    list.push({ kind: p.category, date: p.date, endDate: p.date, given: '', time: p.time || '', endTime: p.endTime || '', booked: false, arrival: ARRIVAL.test(p.title || '') })
  }
  for (const b of bookings ?? []) {
    if (!b.date || !isKind(b.type)) continue
    list.push({ kind: b.type, date: b.date, endDate: b.date, given: b.endDate || '', time: b.time || '', endTime: b.endTime || '', booked: true, arrival: false })
  }
  // 다음 날 "○○ 도착" 일정이 있는 교통수단
  const arrivals = new Set(list.filter((r) => r.arrival).map((r) => `${r.kind}|${r.date}`))
  return list.map(({ time, endTime, given, ...t }) => {
    if (given > t.date) t.endDate = given
    else if (!t.arrival && ((time && endTime && endTime <= time) || arrivals.has(`${t.kind}|${nextDay(t.date)}`))) t.endDate = nextDay(t.date)
    return t
  })
}

/** 이동하며 보내는 밤 (숙소 예약이 필요 없는 밤) */
export function nightsInTransit(plans?: PlanLike[], bookings?: BookingLike[]): string[] {
  const out = new Set<string>()
  for (const t of travels(plans, bookings)) for (let d = t.date; d < t.endDate; d = nextDay(d)) out.add(d)
  return [...out].sort()
}

/** 숙소가 비어 있는 밤 (start 부터 end 전날 밤까지). 예약 탭·오늘 화면·알림·위젯이 모두 이 계산 하나를 씁니다.
 *  일정(plans)을 빠뜨리면 야간비행을 못 알아보므로 꼭 넘기게 되어 있어요. */
export function nightsWithoutStay(plans: PlanLike[], bookings: BookingLike[], start: string, end: string): string[] {
  if (!start || !end) return []
  const covered = new Set(nightsInTransit(plans, bookings))
  for (const b of bookings) {
    if (b.type !== 'hotel' || !b.date) continue
    covered.add(b.date) // 체크아웃을 안 적었으면 하룻밤
    for (let d = nextDay(b.date); b.endDate && d < b.endDate; d = nextDay(d)) covered.add(d)
  }
  const out: string[] = []
  for (let d = start; d < end; d = nextDay(d)) if (!covered.has(d)) out.push(d)
  return out
}

/** 그날 움직이는 교통편 "예약"이 있나요? (전날 밤에 떠나 그날 도착하는 예약도 포함) */
export function moveDayBooked(plans: PlanLike[] | undefined, bookings: BookingLike[] | undefined, date: string): boolean {
  return travels(plans, bookings).some((t) => t.booked && t.date <= date && date <= t.endDate)
}
