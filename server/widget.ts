// 홈 화면 위젯용 내용 (안드로이드 앱의 위젯이 30분마다 읽어 감)
// - 위젯은 로그인 쿠키가 없어서, 앱에서 한 번 "위젯 연결"을 하면 위젯 전용 열쇠(토큰)를 줍니다.
//   열쇠로는 이 요약(다음 일정·오늘 예약)만 읽을 수 있고, 서버에는 열쇠의 지문(해시)만 저장합니다.
// - 시간 계산은 위젯이 있는 휴대폰의 시간대 기준입니다.
import { createHash, randomBytes } from 'node:crypto'
import { db } from './db.ts'
import { addDays, diffDays, localNow, tripGaps, type MemberId, type TripBundle } from './reminders.ts'

db.exec(`
  CREATE TABLE IF NOT EXISTS widget_tokens (
    hash TEXT PRIMARY KEY,
    member TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_seen INTEGER NOT NULL
  );
`)
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export function createWidgetToken(member: MemberId) {
  const token = randomBytes(24).toString('base64url')
  db.prepare('INSERT INTO widget_tokens(hash, member, created_at, last_seen) VALUES(?, ?, ?, ?)').run(sha(token), member, Date.now(), Date.now())
  // 한 사람당 최근 3개만 남김 (위젯을 여러 번 연결해도 쌓이지 않게)
  db.prepare('DELETE FROM widget_tokens WHERE member = ? AND hash NOT IN (SELECT hash FROM widget_tokens WHERE member = ? ORDER BY created_at DESC LIMIT 3)').run(member, member)
  return token
}

export function widgetMember(token: string | undefined): MemberId | null {
  if (!token || token.length > 100) return null
  const h = sha(token)
  const row = db.prepare('SELECT member FROM widget_tokens WHERE hash = ?').get(h) as { member: string } | undefined
  if (!row) return null
  db.prepare('UPDATE widget_tokens SET last_seen = ? WHERE hash = ?').run(Date.now(), h)
  return row.member as MemberId
}

// ── 위젯에 보일 내용 계산 ──────────────────────────────────
const WD = ['일', '월', '화', '수', '목', '금', '토']
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
const mdw = (d: string) => `${md(d)} (${WD[new Date(d + 'T00:00:00Z').getUTCDay()]})`
const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}
const SLOT: Record<string, [number, string]> = { am: [9 * 60, '오전'], pm: [13 * 60, '오후'], eve: [18 * 60, '저녁'] }
const BOOKING_LABEL: Record<string, string> = { hotel: '숙소', flight: '항공', train: '기차', bus: '버스', car: '렌터카', tour: '투어', ticket: '입장권', restaurant: '식당', insurance: '보험', etc: '예약' }

/** 그 시간대의 날짜·분 → 실제 시각(밀리초) */
export function zonedEpoch(date: string, min: number, tz: string) {
  const guess = Date.parse(date + 'T00:00:00Z') + min * 60000
  const l = localNow(tz, new Date(guess))
  const shown = Date.parse(l.date + 'T00:00:00Z') + l.min * 60000
  return guess - (shown - guess)
}

export function cityOf(b: TripBundle, date: string) {
  const t = b.trip
  if (t.dayCities?.[date]) return t.dayCities[date]
  let last = ''
  for (let d = t.start; d <= date && d <= t.end; d = addDays(d, 1)) if (t.dayCities?.[d]) last = t.dayCities[d]
  return last || t.cities?.[0] || ''
}

export function pickTrip(bundles: TripBundle[], today: string) {
  const valid = bundles.filter((b) => b.trip.start && b.trip.end)
  const during = valid.find((b) => b.trip.start <= today && today <= b.trip.end)
  if (during) return { b: during, phase: 'during' as const }
  const next = valid.filter((b) => b.trip.start > today).sort((x, y) => x.trip.start.localeCompare(y.trip.start))[0]
  if (next) return { b: next, phase: 'before' as const }
  const last = valid.sort((x, y) => y.trip.end.localeCompare(x.trip.end))[0]
  return last ? { b: last, phase: 'after' as const } : null
}

function navUrl(place?: { name?: string; lat?: number; lng?: number; address?: string } | null) {
  if (!place) return ''
  if (place.lat != null && place.lng != null) return `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}`
  const q = [place.name, place.address].filter(Boolean).join(' ')
  return q ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}` : ''
}

export function widgetData(bundles: TripBundle[], member: MemberId, tz: string, at = new Date()) {
  const now = localNow(tz, at)
  const pick = pickTrip(bundles, now.date)
  if (!pick) return { ok: true, phase: 'none', now: at.getTime(), title: '여행을 만들어 주세요' }
  const { b, phase } = pick
  const t = b.trip
  const nights = Math.max(0, diffDays(t.start, t.end))
  const route = [...new Set(t.cities ?? [])].join(' → ')
  const base = { ok: true, now: at.getTime(), trip: t.name, phase }

  if (phase === 'before') {
    const g = tripGaps(b, member)
    const gaps: string[] = []
    if (g.packs.length) gaps.push(`준비물 ${g.packs.length}개${g.packs[0] ? ` (${g.packs[0]}${g.packs.length > 1 ? ' 외' : ''})` : ''}`)
    if (g.nights.length) gaps.push(`숙소 없는 밤 ${g.nights.length}일 (${g.nights.slice(0, 2).map(md).join(', ')})`)
    if (g.moves.length) gaps.push(`교통편 없는 이동일 ${g.moves.length}일`)
    if (g.food) gaps.push(`식당 안 정한 끼니 ${g.food}개`)
    if (g.docs) gaps.push(`예약번호 없는 예약 ${g.docs}개`)
    return {
      ...base,
      before: { dday: diffDays(now.date, t.start), start: `${mdw(t.start)} 출발`, gaps, foot: [route, `${nights}박 ${nights + 1}일`].filter(Boolean).join(' · ') },
      bookings: [],
      nextBooking: nextBookingText(b, now.date),
    }
  }

  const dayNo = diffDays(t.start, now.date) + 1
  const dayLabel = phase === 'during' ? [`${dayNo}일차`, cityOf(b, now.date)].filter(Boolean).join(' · ') : t.name

  // 오늘·내일 일정 (시간이나 오전/오후/저녁이 정해진 것만, 다녀온 것 빼고)
  const days = [now.date, addDays(now.date, 1)]
  const plans = b.plans
    .filter((p) => days.includes(p.date) && !p.done && !(p as { skip?: unknown }).skip && (p.time || (p.slot && SLOT[p.slot])))
    .map((p) => {
      const min = p.time ? toMin(p.time) : SLOT[p.slot!][0]
      const left = (p.prep ?? []).filter((x) => !x.done && x.text.trim()).map((x) => x.text.trim())
      const place = p.place as { name?: string; lat?: number; lng?: number; address?: string } | null | undefined
      return {
        at: zonedEpoch(p.date, min, tz),
        tomorrow: p.date !== now.date,
        time: p.time || SLOT[p.slot!][1],
        title: p.title || place?.name || '일정',
        place: place?.name && place.name !== p.title ? place.name : '',
        prep: left.length ? `아직: ${left.slice(0, 3).join(', ')}${left.length > 3 ? ' 외' : ''}` : '',
        nav: navUrl(place),
        url: `/?tab=plans&date=${p.date}`,
      }
    })
    .sort((x, y) => x.at - y.at)

  // 오늘 쓰는 예약 (오늘 날짜이거나, 숙소는 오늘 체크인·체크아웃)
  const bookings = b.bookings
    .filter((bk) => bk.type !== 'insurance' && (bk.date === now.date || (bk.type === 'hotel' && bk.endDate === now.date)))
    .sort((x, y) => (x.time ?? '').localeCompare(y.time ?? ''))
    .map((bk) => {
      const checkout = bk.type === 'hotel' && bk.endDate === now.date && bk.date !== now.date
      const what = bk.type === 'hotel' ? (checkout ? '체크아웃' : '체크인') : ''
      return {
        title: [bk.title, bk.time, what].filter(Boolean).join(' '),
        sub: bk.code?.trim() ? `예약번호 ${bk.code.trim()}` : (bk.files?.length ? '바우처 사진 있음' : BOOKING_LABEL[bk.type] ?? '예약'),
        voucher: Boolean(bk.files?.length),
        url: `/?tab=bookings&booking=${bk.id ?? ''}`,
      }
    })

  return { ...base, dayLabel, plans: phase === 'during' ? plans : [], bookings: phase === 'during' ? bookings : [], nextBooking: phase === 'during' ? nextBookingText(b, now.date) : '' }
}

function nextBookingText(b: TripBundle, today: string) {
  const n = b.bookings
    .filter((bk) => bk.type !== 'insurance' && bk.date > today)
    .sort((x, y) => x.date.localeCompare(y.date) || (x.time ?? '').localeCompare(y.time ?? ''))[0]
  return n ? `다음 예약: ${mdw(n.date)} ${n.title}` : ''
}
