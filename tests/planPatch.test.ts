// 실행: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePatch, planPatch } from '../src/lib/planPatch.ts'
import type { Booking, Plan, Trip } from '../src/lib/types.ts'

const trip: Trip = {
  name: '시험',
  start: '2027-01-24',
  end: '2027-02-02',
  cities: ['밀라노', '피렌체'],
  dayCities: { '2027-01-25': '밀라노', '2027-01-26': '피렌체' },
  currency: 'EUR',
  homeCurrency: 'KRW',
}
const plan = (date: string, title: string, extra: Partial<Plan> = {}): { id: string; data: Plan } => ({
  id: `p-${date}-${title}`,
  data: { date, time: '', slot: 'pm', title, category: 'sight', place: null, memo: '', ...extra },
})
const plans = [plan('2027-01-30', '파리 시내 관광'), plan('2027-01-30', '베르사유 궁전'), plan('2027-01-31', '미슐랭 레스토랑', { category: 'food' })]
const bookings: { id: string; data: Booking }[] = []
const ctx = { trip, plans, bookings }

test('붙여 넣은 글에 설명이 섞여 있어도 JSON 부분만 읽는다', () => {
  const p = parsePatch('아래 글을 붙이세요\n```json\n{ "version": 1, "dayCities": {"2027-01-25":"피렌체"} }\n```\n끝')
  assert.equal(p.dayCities?.['2027-01-25'], '피렌체')
})

test('잘못된 글은 한국어 안내와 함께 거절', () => {
  assert.throws(() => parsePatch('그냥 글'), /붙여 넣어/)
  assert.throws(() => parsePatch('{ "version": 1, '), /다시 복사/)
  assert.throws(() => parsePatch('{ "version": 2 }'), /읽을 수 있는/)
  assert.throws(() => parsePatch('{ "version": 1, "dayCities": {"1/25":"피렌체"} }'), /날짜/)
  assert.throws(() => parsePatch('{ "version": 1, "plans": [{"op":"add","plan":{"date":"2027-01-30","title":"a","time":"25:00"}}] }'), /14:30/)
  assert.throws(() => parsePatch('{ "version": 1, "plans": [{"op":"zap"}] }'), /add·update·delete/)
})

test('도시·지우기·바꾸기·넣기를 계산하고 앱 데이터는 건드리지 않는다', () => {
  const before = JSON.stringify(ctx)
  const patch = parsePatch(
    JSON.stringify({
      version: 1,
      dayCities: { '2027-01-25': '피렌체', '2027-01-28': '베니스' },
      plans: [
        { op: 'delete', date: '2027-01-30', title: '베르사유 궁전' },
        { op: 'update', date: '2027-01-31', title: '미슐랭 레스토랑', set: { title: 'Anne 점심', time: '12:00', category: 'food' } },
        { op: 'add', plan: { date: '2027-01-30', title: '첫 스냅', time: '10:00', category: 'sight', memo: '안내문' } },
      ],
    }),
  )
  const r = planPatch(patch, ctx)
  assert.equal(JSON.stringify(ctx), before)
  assert.equal(r.changes.length, 5)
  assert.deepEqual(r.missing, [])
  const tripWrite = r.writes.find((w) => w.type === 'trip')
  assert.ok(tripWrite && tripWrite.type === 'trip')
  assert.equal(tripWrite.data.dayCities['2027-01-25'], '피렌체')
  assert.ok(tripWrite.data.cities.includes('베니스'))
  const upd = r.writes.find((w) => w.type === 'plan' && w.id)
  assert.ok(upd && upd.type === 'plan')
  assert.equal(upd.data.time, '12:00')
  assert.equal(upd.data.slot, '', '시간을 정하면 오후 표시는 사라진다')
  assert.ok(r.writes.some((w) => w.type === 'plan-delete'))
  assert.ok(r.writes.some((w) => w.type === 'plan' && !w.id && w.data.title === '첫 스냅'))
})

test('한 번 적용한 수정안을 다시 적용해도 "이미 그렇게 됨"으로 건너뛴다', () => {
  const patch = parsePatch(
    JSON.stringify({
      version: 1,
      dayCities: { '2027-01-25': '피렌체' },
      plans: [
        { op: 'delete', date: '2027-01-30', title: '베르사유 궁전' },
        { op: 'update', date: '2027-01-31', title: '미슐랭 레스토랑', set: { title: 'Anne 점심', time: '12:00' } },
        { op: 'add', plan: { date: '2027-01-30', title: '첫 스냅', time: '10:00' } },
      ],
    }),
  )
  const first = planPatch(patch, ctx)
  // 첫 결과를 앱 데이터에 반영한 상태를 흉내 냄
  const trip2 = first.writes.find((w) => w.type === 'trip')!.data as Trip
  const plans2 = plans
    .filter((p) => p.data.title !== '베르사유 궁전')
    .map((p) => (p.data.title === '미슐랭 레스토랑' ? { ...p, data: { ...p.data, title: 'Anne 점심', time: '12:00', slot: '' as const } } : p))
  plans2.push(plan('2027-01-30', '첫 스냅', { time: '10:00', slot: '' }))
  const second = planPatch(patch, { trip: trip2, plans: plans2, bookings })
  assert.equal(second.changes.length, 0)
  assert.equal(second.writes.length, 0)
  assert.equal(second.already.length, 4)
})

test('못 찾은 일정은 건드리지 않고 알려 준다', () => {
  const patch = parsePatch(JSON.stringify({ version: 1, plans: [{ op: 'update', date: '2027-01-30', title: '없는 일정', set: { time: '09:00' } }] }))
  const r = planPatch(patch, ctx)
  assert.equal(r.writes.length, 0)
  assert.equal(r.missing.length, 1)
})

test('같은 이름이 둘이면 건드리지 않는다', () => {
  const twin = [...plans, plan('2027-01-30', '베르사유 궁전')]
  const patch = parsePatch(JSON.stringify({ version: 1, plans: [{ op: 'delete', date: '2027-01-30', title: '베르사유 궁전' }] }))
  const r = planPatch(patch, { trip, plans: twin, bookings })
  assert.equal(r.writes.length, 0)
  assert.match(r.missing[0], /2개/)
})

test('띄어쓰기·대소문자가 달라도 같은 일정으로 찾는다', () => {
  const patch = parsePatch(JSON.stringify({ version: 1, plans: [{ op: 'delete', date: '2027-01-30', title: '베르사유궁전' }] }))
  assert.equal(planPatch(patch, ctx).changes.length, 1)
})

test('예약 넣기', () => {
  const patch = parsePatch(
    JSON.stringify({
      version: 1,
      bookings: [{ op: 'add', booking: { type: 'train', title: '밀라노 → 피렌체', date: '2027-01-25', time: '14:09', endTime: '16:04', price: 55.9, currency: 'EUR' } }],
    }),
  )
  const r = planPatch(patch, ctx)
  assert.equal(r.changes[0].area, 'booking')
  assert.equal(planPatch(patch, { ...ctx, bookings: [{ id: 'b1', data: (r.writes[0] as { data: Booking }).data }] }).already.length, 1)
})

test('시작 시간만 옮기면 머무는 시간은 그대로 (끝 시간도 같이 밀림)', () => {
  const ctx2 = { trip, plans: [plan('2027-01-30', '오르세 미술관', { time: '13:30', endTime: '15:30', slot: '' })], bookings }
  const r = planPatch(parsePatch('{ "version": 1, "plans": [{"op":"update","date":"2027-01-30","title":"오르세 미술관","set":{"time":"14:20"}}] }'), ctx2)
  const w = r.writes.find((x) => x.type === 'plan')
  assert.equal(w?.data.time, '14:20')
  assert.equal(w?.data.endTime, '16:20', '2시간 머무는 일정이면 끝 시간도 2시간 뒤로')
  assert.equal(r.changes[0].before, '13:30~15:30 오르세 미술관')
  assert.equal(r.changes[0].after, '14:20~16:20 오르세 미술관')
})

test('끝 시간을 직접 적으면 그대로 따른다', () => {
  const ctx2 = { trip, plans: [plan('2027-01-30', '오르세 미술관', { time: '13:30', endTime: '15:30', slot: '' })], bookings }
  const r = planPatch(parsePatch('{ "version": 1, "plans": [{"op":"update","date":"2027-01-30","title":"오르세 미술관","set":{"time":"14:20","endTime":"17:00"}}] }'), ctx2)
  assert.equal(r.writes.find((x) => x.type === 'plan')?.data.endTime, '17:00')
})

test('끝 시간만 바꾸거나 지울 수도 있다', () => {
  const ctx2 = { trip, plans: [plan('2027-01-30', '오르세 미술관', { time: '13:30', endTime: '15:30', slot: '' })], bookings }
  const keep = planPatch(parsePatch('{ "version": 1, "plans": [{"op":"update","date":"2027-01-30","title":"오르세 미술관","set":{"endTime":"16:00"}}] }'), ctx2)
  assert.equal(keep.writes.find((x) => x.type === 'plan')?.data.time, '13:30')
  assert.equal(keep.writes.find((x) => x.type === 'plan')?.data.endTime, '16:00')
  const clear = planPatch(parsePatch('{ "version": 1, "plans": [{"op":"update","date":"2027-01-30","title":"오르세 미술관","set":{"endTime":""}}] }'), ctx2)
  assert.equal(clear.writes.find((x) => x.type === 'plan')?.data.endTime, '')
})

test('시간을 지우면 끝 시간도 지워진다', () => {
  const ctx2 = { trip, plans: [plan('2027-01-30', '오르세 미술관', { time: '13:30', endTime: '15:30', slot: '' })], bookings }
  const r = planPatch(parsePatch('{ "version": 1, "plans": [{"op":"update","date":"2027-01-30","title":"오르세 미술관","set":{"time":"","slot":"pm"}}] }'), ctx2)
  const w = r.writes.find((x) => x.type === 'plan')
  assert.equal(w?.data.time, '')
  assert.equal(w?.data.endTime, '')
})

test('끝 시간이 없던 일정은 시작만 옮긴다', () => {
  const r = planPatch(parsePatch('{ "version": 1, "plans": [{"op":"update","date":"2027-01-31","title":"미슐랭 레스토랑","set":{"time":"12:00"}}] }'), ctx)
  const w = r.writes.find((x) => x.type === 'plan')
  assert.equal(w?.data.time, '12:00')
  assert.equal(w?.data.endTime ?? '', '')
})
