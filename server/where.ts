// "지금 우리는 어디에?": 비행기·기차 시간표에 맞춰 도시·시간대를 정합니다.
// - 도시가 바뀌는 날(날짜별 도시가 어제와 다른 날)에 그날의 비행기/기차(/버스/차) 일정을 찾아서
//   출발 시각부터 "이동 중", 도착 시각부터 새 도시로 봅니다. 끝 시간은 "도착지 현지 시각"으로 읽어요.
// - 이동 일정이 없으면 그날 자정(새 도시 기준)에 바뀌어요. 첫날은 한국(인천)에서 출발, 마지막 날은 한국으로 돌아와요.
import { addDays, localNow, type TripBundle } from './reminders.ts'
import { cityOf, zonedEpoch } from './widget.ts'

const TZ: Array<[RegExp, string, string]> = [
  [/italia|italy|milan|milano|밀라노|firenze|florence|피렌체|venezia|venice|베니스|베네치아|roma|rome|로마|napoli|나폴리|como|코모|verona|베로나|pisa|피사/i, 'Europe/Rome', '이탈리아'],
  [/france|paris|파리|nice|니스|lyon|리옹|marseille|마르세유/i, 'Europe/Paris', '프랑스'],
  [/españa|spain|madrid|마드리드|barcelona|바르셀로나|sevilla|세비야/i, 'Europe/Madrid', '스페인'],
  [/münchen|munich|뮌헨|berlin|베를린|frankfurt|프랑크푸르트/i, 'Europe/Berlin', '독일'],
  [/london|런던/i, 'Europe/London', '영국'],
  [/zürich|zurich|취리히|interlaken|인터라켄/i, 'Europe/Zurich', '스위스'],
  [/wien|vienna|비엔나|빈/i, 'Europe/Vienna', '오스트리아'],
  [/tokyo|도쿄|osaka|오사카|kyoto|교토|fukuoka|후쿠오카/i, 'Asia/Tokyo', '일본'],
  [/인천|서울|incheon|seoul/i, 'Asia/Seoul', '한국'],
]
export function zoneOf(city: string, domestic: boolean): { tz: string; flag: string } {
  if (domestic) return { tz: 'Asia/Seoul', flag: '' }
  const hit = TZ.find(([re]) => re.test(city))
  return hit ? { tz: hit[1], flag: hit[2] } : { tz: '', flag: '' }
}

export type Where =
  | { phase: 'there'; city: string; tz: string; country: string }
  | { phase: 'moving'; city: string; tz: string; country: string; from: string; to: string; kind: Kind; departAt: number; arriveAt: number; fromTz: string }
type Kind = 'flight' | 'train' | 'bus' | 'car'

const PRIORITY: Kind[] = ['flight', 'train', 'bus', 'car']
const DUR: Record<Kind, number> = { flight: 150, train: 120, bus: 120, car: 90 }
const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}
const HOME = '인천'

/** 그날의 이동 일정: 비행기 > 기차 > 버스 > 차 순으로 하나 (같은 종류 안에서는 가장 이른 출발, 가장 늦은 도착) */
/** 제목에 '도착'이 들어간 일정은 출발이 아니라 "도착 표시" — 시각은 도착지 현지 시각 */
const isArrival = (title: string) => /도착|arriv/i.test(title)

function pickMove(b: TripBundle, d: string, arrival = false): { kind: Kind; start: number; end?: number } | null {
  type Ev = { kind: Kind; start: number; end?: number }
  const evs: Ev[] = []
  for (const p of b.plans) {
    if (p.date === d && p.time && PRIORITY.includes(p.category as Kind) && isArrival(p.title || '') === arrival) evs.push({ kind: p.category as Kind, start: toMin(p.time), end: p.endTime ? toMin(p.endTime) : undefined })
  }
  if (!arrival) for (const bk of b.bookings) {
    if (bk.date === d && bk.time && PRIORITY.includes(bk.type as Kind) && !evs.some((e) => e.kind === bk.type && Math.abs(e.start - toMin(bk.time!)) < 90)) evs.push({ kind: bk.type as Kind, start: toMin(bk.time) })
  }
  for (const k of PRIORITY) {
    const list = evs.filter((e) => e.kind === k)
    if (!list.length) continue
    const start = Math.min(...list.map((e) => e.start))
    const ends = list.filter((e) => e.end != null).map((e) => e.end!)
    return { kind: k, start, end: ends.length ? Math.max(...ends) : undefined }
  }
  return null
}

const offsetMin = (tz: string, epoch: number) => {
  const l = localNow(tz, new Date(epoch))
  return Date.parse(l.date + 'T00:00:00Z') / 60000 + l.min - epoch / 60000
}

type Leg = { from: string; to: string; fromTz: string; toTz: string; toCountry: string; kind: Kind | null; departAt: number; arriveAt: number }

export function legsOf(b: TripBundle, domestic: boolean): Leg[] {
  const t = b.trip
  const days: string[] = []
  for (let d = t.start; d <= t.end && days.length < 61; d = addDays(d, 1)) days.push(d)
  const legs: Leg[] = []
  days.forEach((d, i) => {
    const to = cityOf(b, d)
    const from = i === 0 ? (domestic ? to : HOME) : cityOf(b, days[i - 1])
    if (!to || !from || from === to) return
    const fz = zoneOf(from, domestic)
    const tz = zoneOf(to, domestic)
    if (!fz.tz || !tz.tz) return // 시간대를 모르는 도시는 날짜 기준으로만
    let mv = pickMove(b, d)
    let dd = d
    // 그날 출발 일정이 없는데 전날 밤 비행기가 있으면 그 비행기로 본다 (밤 비행기로 다음 날 도착)
    // 단, 전날이 이미 도시가 바뀐 날(그 비행기가 전날 도착 쪽)이면 쓰지 않음
    if (!mv && i > 1 && cityOf(b, days[i - 2]) === cityOf(b, days[i - 1])) {
      const pv = pickMove(b, days[i - 1])
      if (pv && pv.kind === 'flight') {
        mv = pv
        dd = days[i - 1]
      }
    }
    if (!mv) {
      const at = zonedEpoch(d, 0, tz.tz)
      legs.push({ from, to, fromTz: fz.tz, toTz: tz.tz, toCountry: tz.flag, kind: null, departAt: at, arriveAt: at })
      return
    }
    const departAt = zonedEpoch(dd, mv.start, fz.tz)
    // 도착 시각: 일정의 끝 시간 > 도착 표시 일정(도착지 현지 시각) > 기본값
    const arr = mv.end == null ? pickMove(b, d, true) : null
    let arriveAt: number
    if (mv.end != null) {
      arriveAt = zonedEpoch(dd, mv.end, tz.tz)
      if (arriveAt <= departAt) arriveAt = zonedEpoch(addDays(dd, 1), mv.end, tz.tz)
    } else if (arr && arr.kind === mv.kind && zonedEpoch(d, arr.start, tz.tz) > departAt) {
      arriveAt = zonedEpoch(d, arr.start, tz.tz)
    } else {
      const far = mv.kind === 'flight' && Math.abs(offsetMin(tz.tz, departAt) - offsetMin(fz.tz, departAt)) >= 300
      arriveAt = departAt + (far ? 13 * 60 : DUR[mv.kind]) * 60000
    }
    legs.push({ from, to, fromTz: fz.tz, toTz: tz.tz, toCountry: tz.flag, kind: mv.kind, departAt, arriveAt })
  })
  return legs.sort((x, y) => x.departAt - y.departAt)
}

export function whereAt(b: TripBundle, at: Date, domestic: boolean): Where {
  const now = at.getTime()
  const legs = legsOf(b, domestic)
  if (legs.length) {
    const first = legs[0]
    let cur = { city: first.from, ...zoneOfLeg(first.from, first.fromTz, domestic) }
    for (const l of legs) {
      if (now < l.departAt) break
      if (now < l.arriveAt && l.kind) {
        return { phase: 'moving', city: l.to, tz: l.toTz, country: l.toCountry, from: l.from, to: l.to, kind: l.kind, departAt: l.departAt, arriveAt: l.arriveAt, fromTz: l.fromTz }
      }
      cur = { city: l.to, tz: l.toTz, country: l.toCountry }
    }
    return { phase: 'there', ...cur }
  }
  // 이동 정보가 없으면 날짜별 도시 기준 (한국 날짜 → 도시 → 그 도시의 날짜)
  const seoul = localNow('Asia/Seoul', at)
  const z0 = zoneOf(cityOf(b, seoul.date) || b.trip.cities?.[0] || '', domestic)
  const local = z0.tz ? localNow(z0.tz, at) : seoul
  const city = cityOf(b, local.date)
  const z = zoneOf(city, domestic)
  return { phase: 'there', city, tz: z.tz, country: z.flag }
}
const zoneOfLeg = (city: string, tz: string, domestic: boolean) => ({ tz, country: zoneOf(city, domestic).flag })

/** 그 날짜·시각(분)에 적힌 일정 시간이 어느 시간대 기준인지. 이동하는 날엔 출발 전은 출발지, 이후는 도착지 */
export function tzOfPlan(b: TripBundle, date: string, min: number, domestic: boolean): string {
  const t = b.trip
  const to = cityOf(b, date)
  const tz = zoneOf(to, domestic).tz
  if (domestic) return tz
  const prev = date <= t.start ? HOME : cityOf(b, addDays(date, -1))
  if (prev && to && prev !== to) {
    const fz = zoneOf(prev, domestic).tz
    const mv = pickMove(b, date)
    if (fz && tz && mv && min <= mv.start) return fz
  }
  return tz
}
