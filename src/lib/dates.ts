// 날짜는 모두 'YYYY-MM-DD' 문자열(여행지 현지 날짜)로 다룹니다. 시차 계산 실수를 피하기 위함.
const WD = ['일', '월', '화', '수', '목', '금', '토']

export function todayStr(): string {
  const override = new URLSearchParams(location.search).get('today') // 미리보기용: ?today=2027-01-26
  if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) return override
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function nowMinutes(): number {
  const override = new URLSearchParams(location.search).get('now') // 미리보기용: ?now=13:30
  if (override && /^\d{1,2}:\d{2}$/.test(override)) return toMinutes(override)
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)
}

export function tripDates(start: string, end: string): string[] {
  if (!start || !end) return []
  const n = Math.max(0, Math.min(60, diffDays(start, end)))
  return Array.from({ length: n + 1 }, (_, i) => addDays(start, i))
}

export function weekday(date: string) {
  return WD[new Date(date + 'T00:00:00Z').getUTCDay()]
}

/** 1/24 (일) */
export function shortDate(date: string) {
  if (!date) return ''
  const [, m, d] = date.split('-').map(Number)
  return `${m}/${d} (${weekday(date)})`
}

/** 1월 24일 일요일 */
export function longDate(date: string) {
  const [, m, d] = date.split('-').map(Number)
  return `${m}월 ${d}일 ${weekday(date)}요일`
}

export function toMinutes(t: string) {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}

export const SLOT_LABEL: Record<string, string> = { am: '오전', pm: '오후', eve: '저녁' }
const SLOT_MIN: Record<string, number> = { am: 9 * 60, pm: 13 * 60, eve: 18 * 60 }

/** 정렬용 시각(분). 시간이 없으면 오전/오후/저녁 대표 시각, 그것도 없으면 맨 뒤 */
export function sortMinutes(p: { time?: string; slot?: string }) {
  if (p.time) return toMinutes(p.time)
  if (p.slot && SLOT_MIN[p.slot] != null) return SLOT_MIN[p.slot]
  return 24 * 60 + 1
}

/** 오후 2:30 */
export function prettyTime(t?: string) {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  const ap = h < 12 ? '오전' : '오후'
  const hh = h % 12 === 0 ? 12 : h % 12
  return `${ap} ${hh}:${String(m).padStart(2, '0')}`
}

export function nightsBetween(a: string, b: string) {
  return Math.max(0, diffDays(a, b))
}
