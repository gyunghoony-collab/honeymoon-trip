// 가족 화면의 "연락 상태": 현지 시각과 그 시각의 일정으로 "지금 전화해도 되는지"를 계산합니다.
// (계산만 하는 부분이라 따로 시험할 수 있게 분리)
import { addDays, type PlanData, type TripBundle } from './reminders.ts'

export type ContactRules = {
  sleepFrom: number // 자는 시간 시작 (시, 0~23)
  sleepTo: number // 자는 시간 끝 (시)
  textAfter: number // 이 시각(시) 이후엔 문자 부탁
  autoBusy: boolean // 이동·관람 중엔 "전화 어려움" 자동
  urgentOk: boolean // "급한 일은 전화 OK" 안내
}
export const DEFAULT_RULES: ContactRules = { sleepFrom: 23, sleepTo: 7, textAfter: 20, autoBusy: true, urgentOk: true }

export type Kind = 'ok' | 'text' | 'busy' | 'move' | 'flight' | 'sleep'
export type Status = { kind: Kind; icon: string; title: string; sub: string; until?: number }

const MOVE = new Set(['flight', 'train', 'bus', 'car'])
const MOVE_LABEL: Record<string, [string, string, number]> = {
  flight: ['✈️', '비행기 타는 중이에요', 150],
  train: ['🚄', '이동 중이라 연락이 늦을 수 있어요', 120],
  bus: ['🚌', '이동 중이라 연락이 늦을 수 있어요', 120],
  car: ['🚗', '이동 중이라 연락이 늦을 수 있어요', 90],
}
const SLOT_MIN: Record<string, number> = { am: 9 * 60, pm: 13 * 60, eve: 18 * 60 }
const SLOT_WIN: Record<string, [number, number]> = { am: [9 * 60, 12 * 60], pm: [13 * 60, 17 * 60], eve: [18 * 60, 21 * 60] }
const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}
export const fmtClock = (min: number) => {
  const h = Math.floor(min / 60) % 24
  const m = min % 60
  return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')}`
}

export type Span = { start: number; end: number; kind: 'busy' | 'move'; title: string; icon: string; head: string }

/** 그날의 "연락이 어려운 구간" (시간이 정해진 일정만) */
export function busySpans(b: TripBundle, date: string, rules: ContactRules): Span[] {
  const out: Span[] = []
  for (const p of b.plans as PlanData[]) {
    if (p.date !== date || p.done || p.skip) continue
    // 시간 대신 오전·오후·저녁만 적은 일정은 대략의 시간대로 (오전 9~12시, 오후 1~5시, 저녁 6~9시)
    const win = !p.time && p.slot ? SLOT_WIN[p.slot] : undefined
    if (!p.time && !win) continue
    const start = p.time ? toMin(p.time) : win![0]
    const cat = p.category ?? 'etc'
    const name = p.title || p.place?.name || '일정'
    if (p.contact === 'ok') continue
    const forced = p.contact === 'busy'
    if (win && MOVE.has(cat)) continue // 이동은 시간이 있어야 계산
    if (MOVE.has(cat) && (rules.autoBusy || forced)) {
      const [icon, head, dur] = MOVE_LABEL[cat]
      out.push({ start, end: p.endTime ? toMin(p.endTime) : start + dur, kind: 'move', title: name, icon, head })
    } else if ((cat === 'sight' && rules.autoBusy) || forced) {
      out.push({ start, end: p.endTime ? toMin(p.endTime) : win ? win[1] : start + 120, kind: 'busy', title: name, icon: '📵', head: '지금은 전화가 어려워요' })
    }
  }
  // 예약(비행기·기차)은 일정에 안 넣었어도 이동으로 봄
  for (const bk of b.bookings) {
    if (bk.date !== date || !bk.time || !MOVE.has(bk.type) || !rules.autoBusy) continue
    const start = toMin(bk.time)
    if (out.some((s) => s.kind === 'move' && Math.abs(s.start - start) < 60)) continue
    const [icon, head, dur] = MOVE_LABEL[bk.type]
    out.push({ start, end: start + dur, kind: 'move', title: bk.title, icon, head })
  }
  return out.sort((x, y) => x.start - y.start)
}

export const inSleep = (min: number, r: ContactRules) => {
  const h = min / 60
  return r.sleepFrom > r.sleepTo ? h >= r.sleepFrom || h < r.sleepTo : h >= r.sleepFrom && h < r.sleepTo
}

/** 그 시각(현지 날짜·분)의 연락 상태 */
export function statusAt(b: TripBundle, date: string, min: number, rules: ContactRules): Status {
  if (inSleep(min, rules)) {
    return { kind: 'sleep', icon: '😴', title: '지금은 자는 시간이에요', sub: `현지 ${rules.sleepFrom < 12 ? '오전' : '밤'} ${rules.sleepFrom % 12 || 12}시 ~ 오전 ${rules.sleepTo}시는 수면 시간\n전화 대신 문자만 남겨 주세요 (아침에 답할게요)` }
  }
  const span = busySpans(b, date, rules).find((s) => s.start <= min && min < s.end)
  if (span) {
    const tail = span.kind === 'busy' ? `${span.title} 중 · 문자·카톡을 남겨 주세요\n예상 종료 현지 ${fmtClock(span.end)}` : `${span.title} (${fmtClock(span.start)} ~ ${fmtClock(span.end)})\n${span.icon === '✈️' ? '도착하면 먼저 연락할게요' : '문자는 괜찮지만 전화는 끊길 수 있어요'}`
    return { kind: span.kind === 'busy' ? 'busy' : span.icon === '✈️' ? 'flight' : 'move', icon: span.icon, title: span.head, sub: tail, until: span.end }
  }
  if (min >= rules.textAfter * 60) {
    return { kind: 'text', icon: '🌙', title: `밤 ${rules.textAfter % 12 || 12}시 이후엔 문자 부탁해요`, sub: `현지 밤 ${rules.textAfter % 12 || 12}시가 넘었어요 · 급한 일이 아니면 전화보다 문자가 좋아요` }
  }
  return { kind: 'ok', icon: '📞', title: '지금 전화 괜찮아요', sub: `현지 ${fmtClock(min)} · 지금은 바쁜 일정이 없어요` }
}

/** 하루를 시간별(한국 시각 기준 표를 만들 때) 분류하기 위한 간단 분류 */
export function barKind(s: Status): 'sleep' | 'busy' | 'free' | 'text' {
  return s.kind === 'sleep' ? 'sleep' : s.kind === 'ok' ? 'free' : s.kind === 'text' ? 'text' : 'busy'
}

/** 그날 일정 요약 문장 */
export function dayNote(b: TripBundle, date: string, rules: ContactRules): string {
  const spans = busySpans(b, date, rules)
  if (!spans.length) return '오늘은 큰 일정이 없어서 비교적 연락이 편해요.'
  const names = [...new Set(spans.map((s) => s.title))].slice(0, 3).join('·')
  const from = spans[0].start
  const to = spans[spans.length - 1].end
  return `오늘은 ${names} 일정이 있어 현지 ${fmtClock(from)}~${fmtClock(to)}쯤엔 바쁠 것 같아요.`
}

export { addDays, SLOT_MIN }
