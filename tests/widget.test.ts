import { test } from 'node:test'
import assert from 'node:assert/strict'
import { widgetData, zonedEpoch } from '../server/widget.ts'
import type { TripBundle } from '../server/reminders.ts'

const b: TripBundle = {
  id: 't1',
  trip: { name: '유럽 신혼여행', start: '2027-01-24', end: '2027-02-02', cities: ['밀라노', '파리'], dayCities: { '2027-01-24': '밀라노', '2027-01-30': '파리' } },
  plans: [
    { date: '2027-01-31', time: '14:00', title: '파리 스냅 촬영', place: { name: '트로카데로 광장', lat: 48.86, lng: 2.29 } as never, prep: [{ id: '1', text: '커플룩 B세트' }] },
    { date: '2027-01-31', time: '', slot: 'eve', title: '식당', category: 'food' },
    { date: '2027-01-31', time: '', title: '시간 미정 일정' },
    { date: '2027-02-01', time: '09:30', title: '오르세 미술관' },
  ],
  bookings: [
    { id: 'b1', type: 'tour', title: '바토무슈 유람선', date: '2027-01-31', time: '17:30', code: 'BM29-3184' },
    { id: 'b2', type: 'hotel', title: '파리 호텔', date: '2027-01-30', endDate: '2027-02-01', code: 'H9' },
    { id: 'b3', type: 'hotel', title: '마지막 숙소', date: '2027-02-01', endDate: '2027-02-02' },
  ],
  packs: [{ name: '여권', owner: 'both', done: false, must: true }],
}

test('여행 중: 8일차 · 파리, 오늘·내일 일정, 오늘 예약', () => {
  const at = new Date(zonedEpoch('2027-01-31', 13 * 60 + 20, 'Europe/Paris'))
  const d = widgetData([b], 'a', 'Europe/Paris', at) as any
  assert.equal(d.phase, 'during')
  assert.equal(d.dayLabel, '8일차 · 파리')
  assert.deepEqual(d.plans.map((p: any) => p.title), ['파리 스냅 촬영', '식당', '오르세 미술관'])
  assert.equal(d.plans[0].prep, '아직: 커플룩 B세트')
  assert.match(d.plans[0].nav, /destination=48.86,2.29/)
  assert.equal(d.plans[0].at - at.getTime(), 40 * 60000)
  assert.equal(d.plans[1].time, '저녁')
  assert.equal(d.plans[2].tomorrow, true)
  assert.equal(d.bookings.length, 1)
  assert.equal(d.bookings[0].title, '바토무슈 유람선 17:30')
  assert.equal(d.bookings[0].url, '/?tab=bookings&booking=b1')
  assert.match(d.nextBooking, /2\/1 \(월\) 마지막 숙소/)
})

test('여행 전: D-day 와 안 된 준비', () => {
  const d = widgetData([b], 'a', 'Asia/Seoul', new Date('2027-01-10T03:00:00Z')) as any
  assert.equal(d.phase, 'before')
  assert.equal(d.before.dday, 14)
  assert.equal(d.before.start, '1/24 (일) 출발')
  assert.ok(d.before.gaps.some((g: string) => g.startsWith('준비물 1개 (여권)')))
  assert.equal(d.before.foot, '밀라노 → 파리 · 9박 10일')
})

test('시간대 변환: 서울 09:00 = UTC 00:00', () => {
  assert.equal(zonedEpoch('2027-01-24', 9 * 60, 'Asia/Seoul'), Date.parse('2027-01-24T00:00:00Z'))
})
