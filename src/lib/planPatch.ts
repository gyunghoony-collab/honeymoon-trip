// "일정 한 번에 바꾸기": 대화로 받은 수정안 글(JSON)을 읽고, 지금 일정과 비교해서
// 무엇이 지워지고·바뀌고·새로 들어가는지 계산합니다. 여기서는 계산만 하고 저장은 화면(PlanPatch.tsx)이 합니다.
// (다른 파일을 불러오지 않는 순수 계산이라 npm test 로 시험할 수 있어요)
import type { Booking, Plan, PlanCategory, Place, Slot, Trip } from './types.ts'

export type PlanSet = Partial<Pick<Plan, 'title' | 'time' | 'endTime' | 'slot' | 'category' | 'memo' | 'place' | 'contact'>> & { date?: string }
export type PlanOp =
  | { op: 'delete'; date: string; title: string }
  | { op: 'update'; date: string; title: string; set: PlanSet }
  | { op: 'add'; plan: Pick<Plan, 'date' | 'title'> & PlanSet }
export type BookingOp =
  | { op: 'add'; booking: Booking }
  | { op: 'update'; date: string; title: string; set: Partial<Booking> }
export type Patch = { version: 1; name?: string; dayCities?: Record<string, string>; plans?: PlanOp[]; bookings?: BookingOp[] }

type Row<T> = { id: string; data: T }
export type Write =
  | { type: 'trip'; data: Trip }
  | { type: 'plan'; id?: string; data: Plan }
  | { type: 'plan-delete'; id: string; data: Plan }
  | { type: 'booking'; id?: string; data: Booking }
export type Change = { action: 'add' | 'update' | 'delete'; area: 'city' | 'plan' | 'booking'; date: string; before?: string; after?: string }
export type Result = {
  changes: Change[]
  writes: Write[]
  /** 이미 그렇게 되어 있어서 건드릴 필요 없는 것 */
  already: string[]
  /** 앱에서 찾지 못해 건드리지 않은 것 */
  missing: string[]
}

const CATS: PlanCategory[] = ['sight', 'food', 'cafe', 'shop', 'stay', 'flight', 'train', 'bus', 'taxi', 'walk', 'rest', 'etc']
const SLOTS: Slot[] = ['', 'am', 'pm', 'eve']
const BOOKING_TYPES = ['flight', 'train', 'hotel', 'tour', 'ticket', 'restaurant', 'bus', 'car', 'insurance', 'etc']
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const SLOT_LABEL: Record<string, string> = { am: '오전', pm: '오후', eve: '저녁' }

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase()
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** 대화에서 복사한 글에서 JSON 부분만 꺼내 확인합니다. 문제가 있으면 한국어 안내를 던집니다. */
export function parsePatch(text: string): Patch {
  const a = text.indexOf('{')
  const b = text.lastIndexOf('}')
  if (a < 0) throw new Error('수정안 글을 붙여 넣어 주세요. { 로 시작해서 } 로 끝나는 글이에요.')
  if (b <= a) throw new Error('수정안 글이 중간에 잘렸거나 일부가 빠진 것 같아요. 처음부터 끝까지 다시 복사해 주세요.')
  let raw: unknown
  try {
    raw = JSON.parse(text.slice(a, b + 1))
  } catch {
    throw new Error('수정안 글이 중간에 잘렸거나 일부가 빠진 것 같아요. 처음부터 끝까지 다시 복사해 주세요.')
  }
  if (!isObj(raw) || raw.version !== 1) throw new Error('이 앱에서 읽을 수 있는 수정안이 아니에요. ("version": 1 이 있어야 해요)')

  const bad = (where: string, why: string): never => {
    throw new Error(`수정안의 ${where}: ${why}`)
  }
  const checkDate = (v: unknown, where: string) => {
    if (typeof v !== 'string' || !DATE_RE.test(v)) bad(where, '날짜는 2027-01-30 처럼 써야 해요')
  }
  const checkSet = (s: unknown, where: string, isPlan: boolean) => {
    if (!isObj(s)) return bad(where, '바꿀 내용이 비어 있어요')
    if ('date' in s) checkDate(s.date, where)
    for (const k of ['time', 'endTime']) if (k in s && s[k] !== '' && !(typeof s[k] === 'string' && TIME_RE.test(s[k] as string))) bad(where, `${k} 는 14:30 처럼 써야 해요`)
    if (isPlan && 'category' in s && !CATS.includes(s.category as PlanCategory)) bad(where, `분류 "${String(s.category)}" 를 알 수 없어요`)
    if (isPlan && 'slot' in s && !SLOTS.includes(s.slot as Slot)) bad(where, '시간대는 am·pm·eve 중 하나여야 해요')
    if (!isPlan && 'type' in s && !BOOKING_TYPES.includes(s.type as string)) bad(where, `예약 종류 "${String(s.type)}" 를 알 수 없어요`)
  }

  const dayCities = raw.dayCities
  if (dayCities !== undefined) {
    if (!isObj(dayCities)) bad('도시', '날짜별 도시 모양이 맞지 않아요')
    for (const [d, c] of Object.entries(dayCities as Record<string, unknown>)) {
      checkDate(d, '도시')
      if (typeof c !== 'string' || !c.trim()) bad('도시', `${d} 의 도시 이름이 비어 있어요`)
    }
  }
  const plans = raw.plans
  if (plans !== undefined) {
    if (!Array.isArray(plans)) bad('일정', '목록이 아니에요')
    ;(plans as unknown[]).forEach((p, i) => {
      const w = `일정 ${i + 1}번째`
      if (!isObj(p)) return bad(w, '모양이 맞지 않아요')
      if (p.op === 'add') {
        if (!isObj(p.plan)) return bad(w, '넣을 일정이 없어요')
        checkDate(p.plan.date, w)
        if (typeof p.plan.title !== 'string' || !p.plan.title.trim()) bad(w, '제목이 비어 있어요')
        checkSet(p.plan, w, true)
      } else if (p.op === 'update' || p.op === 'delete') {
        checkDate(p.date, w)
        if (typeof p.title !== 'string' || !p.title.trim()) bad(w, '찾을 일정 제목이 비어 있어요')
        if (p.op === 'update') checkSet(p.set, w, true)
      } else bad(w, 'op 는 add·update·delete 중 하나여야 해요')
    })
  }
  const bookings = raw.bookings
  if (bookings !== undefined) {
    if (!Array.isArray(bookings)) bad('예약', '목록이 아니에요')
    ;(bookings as unknown[]).forEach((p, i) => {
      const w = `예약 ${i + 1}번째`
      if (!isObj(p)) return bad(w, '모양이 맞지 않아요')
      if (p.op === 'add') {
        if (!isObj(p.booking)) return bad(w, '넣을 예약이 없어요')
        checkDate(p.booking.date, w)
        if (typeof p.booking.title !== 'string' || !p.booking.title.trim()) bad(w, '제목이 비어 있어요')
        if (!BOOKING_TYPES.includes(p.booking.type as string)) bad(w, '예약 종류를 알 수 없어요')
        checkSet(p.booking, w, false)
      } else if (p.op === 'update') {
        checkDate(p.date, w)
        if (typeof p.title !== 'string' || !p.title.trim()) bad(w, '찾을 예약 제목이 비어 있어요')
        checkSet(p.set, w, false)
      } else bad(w, 'op 는 add·update 중 하나여야 해요')
    })
  }
  return raw as unknown as Patch
}

const planLabel = (p: Pick<Plan, 'time' | 'endTime' | 'slot' | 'title'>) =>
  `${p.time ? `${p.time}${p.endTime ? `~${p.endTime}` : ''}` : SLOT_LABEL[p.slot ?? ''] || ''} ${p.title}`.trim()
const bookingLabel = (b: Pick<Booking, 'time' | 'title'>) => `${b.time ?? ''} ${b.title}`.trim()
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '')

const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}
const toClock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** 시간 규칙 (일정 고치기 화면과 같음): 시간을 정하면 오전/오후/저녁 표시는 지우고,
 *  시작 시간만 옮기면 머무는 시간은 그대로 둡니다 (13:30~15:30 을 14:20 으로 → 14:20~16:20). */
function withTimeRules(before: Plan, set: PlanSet): Plan {
  const next: Plan = { ...before, ...set }
  if (set.time && !('slot' in set)) next.slot = ''
  if (set.slot && !('time' in set)) {
    next.time = ''
    next.endTime = ''
  }
  if (set.time && !('endTime' in set) && before.time && before.endTime) {
    const stay = (toMin(before.endTime) - toMin(before.time) + 1440) % 1440
    next.endTime = toClock((toMin(set.time) + stay) % 1440)
  }
  if ('time' in set && !set.time) next.endTime = '' // 시작 시간을 지우면 끝 시간도
  return next
}

export function planPatch(patch: Patch, ctx: { trip: Trip; plans: Row<Plan>[]; bookings: Row<Booking>[] }): Result {
  const out: Result = { changes: [], writes: [], already: [], missing: [] }

  // 1) 날짜별 도시
  if (patch.dayCities) {
    const dayCities = { ...(ctx.trip.dayCities ?? {}) }
    let touched = false
    for (const [date, city] of Object.entries(patch.dayCities).sort()) {
      const c = city.trim()
      if (dayCities[date] === c) {
        out.already.push(`${date} 도시: 이미 ${c}`)
        continue
      }
      // 정해 두지 않은 날은 그 전에 머문 도시로 보이므로, 화면에도 그 도시를 "바뀌기 전"으로 보여 줍니다
      const prevDate = Object.keys(dayCities).filter((d) => d < date).sort().pop()
      out.changes.push({ action: 'update', area: 'city', date, before: dayCities[date] || (prevDate ? dayCities[prevDate] : '') || '(정하지 않음)', after: c })
      dayCities[date] = c
      touched = true
    }
    if (touched) {
      const cities = [...new Set([...(ctx.trip.cities ?? []), ...Object.values(dayCities)])]
      out.writes.push({ type: 'trip', data: { ...ctx.trip, dayCities, cities } })
    }
  }

  // 2) 일정 — 같은 날 안의 일정 목록을 직접 갱신하면서 순서대로 처리해서, 앞 항목의 결과를 뒤 항목이 볼 수 있게 합니다.
  const plans: Row<Plan>[] = ctx.plans.map((p) => ({ id: p.id, data: { ...p.data } }))
  const find = (date: string, title: string) => plans.filter((p) => p.data.date === date && norm(p.data.title) === norm(title))
  for (const op of patch.plans ?? []) {
    if (op.op === 'add') {
      const exists = find(op.plan.date, op.plan.title)
      if (exists.length) {
        out.already.push(`${op.plan.date} ${op.plan.title}: 이미 있어요`)
        continue
      }
      const sameDay = plans.filter((p) => p.data.date === op.plan.date)
      const data: Plan = {
        date: op.plan.date,
        time: op.plan.time ?? '',
        endTime: op.plan.endTime ?? '',
        slot: op.plan.time ? '' : (op.plan.slot ?? ''),
        title: op.plan.title.trim(),
        category: op.plan.category ?? 'etc',
        place: op.plan.place ?? null,
        memo: op.plan.memo ?? '',
        order: Math.max(-10, ...sameDay.map((p) => p.data.order ?? 0)) + 10,
      }
      if (op.plan.contact) data.contact = op.plan.contact
      plans.push({ id: '', data })
      out.writes.push({ type: 'plan', data })
      out.changes.push({ action: 'add', area: 'plan', date: data.date, after: planLabel(data) })
    } else if (op.op === 'delete') {
      const hit = find(op.date, op.title)
      if (!hit.length) {
        out.already.push(`${op.date} ${op.title}: 이미 없어요`)
        continue
      }
      if (hit.length > 1) {
        out.missing.push(`${op.date} ${op.title}: 같은 이름이 ${hit.length}개라 건드리지 않았어요`)
        continue
      }
      const [h] = hit
      plans.splice(plans.indexOf(h), 1)
      if (h.id) out.writes.push({ type: 'plan-delete', id: h.id, data: h.data })
      else out.writes.splice(out.writes.findIndex((w) => w.type === 'plan' && w.data === h.data), 1)
      out.changes.push({ action: 'delete', area: 'plan', date: op.date, before: planLabel(h.data) })
    } else {
      const hit = find(op.date, op.title)
      if (hit.length > 1) {
        out.missing.push(`${op.date} ${op.title}: 같은 이름이 ${hit.length}개라 건드리지 않았어요`)
        continue
      }
      if (!hit.length) {
        const done = op.set.title ? find(op.set.date ?? op.date, op.set.title) : []
        if (done.length) out.already.push(`${op.date} ${op.title}: 이미 바뀌어 있어요`)
        else out.missing.push(`${op.date} ${op.title}: 앱에서 찾지 못했어요`)
        continue
      }
      const [h] = hit
      const before = h.data
      const next: Plan = withTimeRules(before, op.set)
      if (typeof op.set.title === 'string') next.title = op.set.title.trim()
      if (same(before, next)) {
        out.already.push(`${op.date} ${op.title}: 이미 바뀌어 있어요`)
        continue
      }
      h.data = next
      if (h.id) out.writes.push({ type: 'plan', id: h.id, data: next })
      else {
        const i = out.writes.findIndex((w) => w.type === 'plan' && w.data === before)
        if (i >= 0) out.writes[i] = { type: 'plan', data: next }
      }
      out.changes.push({ action: 'update', area: 'plan', date: next.date, before: planLabel(before), after: planLabel(next) })
    }
  }

  // 3) 예약
  const bookings: Row<Booking>[] = ctx.bookings.map((b) => ({ id: b.id, data: { ...b.data } }))
  for (const op of patch.bookings ?? []) {
    if (op.op === 'add') {
      const b = op.booking
      if (bookings.some((x) => x.data.date === b.date && norm(x.data.title) === norm(b.title))) {
        out.already.push(`${b.date} 예약 ${b.title}: 이미 있어요`)
        continue
      }
      bookings.push({ id: '', data: b })
      out.writes.push({ type: 'booking', data: b })
      out.changes.push({ action: 'add', area: 'booking', date: b.date, after: bookingLabel(b) })
    } else {
      const hit = bookings.filter((x) => x.data.date === op.date && norm(x.data.title) === norm(op.title))
      if (hit.length !== 1) {
        out.missing.push(`${op.date} 예약 ${op.title}: ${hit.length ? '같은 이름이 여러 개라 건드리지 않았어요' : '앱에서 찾지 못했어요'}`)
        continue
      }
      const [h] = hit
      const next = { ...h.data, ...op.set } as Booking
      if (same(h.data, next)) {
        out.already.push(`${op.date} 예약 ${op.title}: 이미 바뀌어 있어요`)
        continue
      }
      out.writes.push({ type: 'booking', id: h.id, data: next })
      out.changes.push({ action: 'update', area: 'booking', date: op.date, before: bookingLabel(h.data), after: bookingLabel(next) })
      h.data = next
    }
  }

  out.changes.sort((a, b) => a.date.localeCompare(b.date) || (a.area === b.area ? 0 : a.area === 'city' ? -1 : 1))
  return out
}

export type { Place }
