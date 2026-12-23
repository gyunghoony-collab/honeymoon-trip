import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SETTINGS, dueReminders, localNow, type TripBundle } from '../server/reminders.ts'

const bundle: TripBundle = {
  id: 't1',
  trip: { name: '유럽 신혼여행', start: '2027-01-24', end: '2027-02-02', cities: ['밀라노', '파리'], dayCities: { '2027-01-24': '밀라노', '2027-01-30': '파리' } },
  plans: [
    { date: '2027-01-24', time: '07:00', title: '인천공항 도착', category: 'flight' },
    { date: '2027-01-31', time: '14:00', title: '파리 스냅 촬영', category: 'sight', place: { name: '트로카데로 광장' }, prep: [{ id: '1', text: '커플룩 B세트' }, { id: '2', text: '꽃다발', done: true }] },
    { date: '2027-01-31', time: '', slot: 'am', title: '루브르', category: 'sight', prep: [{ id: '3', text: '예약 QR' }] },
    { date: '2027-01-26', time: '00:10', title: '야간 산책', category: 'walk' },
  ],
  bookings: [
    { type: 'flight', title: '인천→밀라노', date: '2027-01-24', code: 'AB12' },
    { type: 'hotel', title: '밀라노 호텔', date: '2027-01-24', endDate: '2027-01-30', code: 'H1' },
  ],
  packs: [
    { name: '여권', owner: 'both', done: false, must: true },
    { name: '카드', owner: 'a', done: true, must: true },
    { name: '보조배터리', owner: 'a', done: false },
    { name: '짝꿍 잠옷', owner: 'b', done: false },
  ],
}

test('D-7 오전 9시: 회원별 안 챙긴 준비물·숙소 없는 밤·교통편 없는 이동일', () => {
  const r = dueReminders([bundle], 'a', DEFAULT_SETTINGS, { date: '2027-01-17', min: 9 * 60 + 1 })
  assert.equal(r.length, 1)
  assert.match(r[0].title, /7일 남았어요/)
  assert.match(r[0].body, /준비물 2개: 여권, 보조배터리/)
  assert.doesNotMatch(r[0].body, /짝꿍 잠옷/)
  assert.match(r[0].body, /숙소 없는 밤 3일: 1\/30, 1\/31, 2\/1/)
  assert.match(r[0].body, /교통편 없는 이동일 2일: 1\/30, 2\/2/)
})

test('고르지 않은 D-day 는 안 보냄, 10분 지나면 안 보냄', () => {
  const s = { ...DEFAULT_SETTINGS, dday: [7, 1] }
  assert.equal(dueReminders([bundle], 'a', s, { date: '2027-01-21', min: 9 * 60 }).length, 0)
  assert.equal(dueReminders([bundle], 'a', DEFAULT_SETTINGS, { date: '2027-01-17', min: 9 * 60 + 15 }).length, 0)
})

test('첫날 첫 일정 30분 전: 꼭 챙길 것 확인', () => {
  const r = dueReminders([bundle], 'a', DEFAULT_SETTINGS, { date: '2027-01-24', min: 6 * 60 + 30 })
  const d = r.find((x) => x.key.startsWith('depart'))!
  assert.match(d.title, /출발 30분 전/)
  assert.match(d.body, /꼭 챙길 것: 여권 · 카드/)
  assert.match(d.body, /아직 체크 안 한 것 1개: 여권/)
})

test('일정 15분 전 + 챙길 것 남은 것', () => {
  const r = dueReminders([bundle], 'a', DEFAULT_SETTINGS, { date: '2027-01-31', min: 13 * 60 + 45 })
  const p = r.find((x) => x.key.startsWith('plan'))!
  assert.equal(p.title, '⏰ 15분 뒤 파리 스냅 촬영')
  assert.match(p.body, /14:00 · 트로카데로 광장/)
  assert.match(p.body, /챙길 것 중 아직: 커플룩 B세트/)
  assert.doesNotMatch(p.body, /꽃다발/)
})

test('자정 넘는 일정: 00:10 일정의 15분 전 = 전날 23:55', () => {
  const r = dueReminders([bundle], 'a', DEFAULT_SETTINGS, { date: '2027-01-25', min: 23 * 60 + 55 })
  assert.ok(r.some((x) => x.title.includes('야간 산책')))
})

test('전날 밤 9시: 내일 챙길 것이 있는 일정', () => {
  const r = dueReminders([bundle], 'a', DEFAULT_SETTINGS, { date: '2027-01-30', min: 21 * 60 })
  const e = r.find((x) => x.key.startsWith('eve'))!
  assert.match(e.title, /내일 챙길 것이 있는 일정 2개/)
  assert.match(e.body, /루브르 — 예약 QR\n· 14:00 파리 스냅 촬영 — 커플룩 B세트/)
})

test('2시간 전 (오전으로만 정한 일정은 9시 기준)', () => {
  const s = { ...DEFAULT_SETTINGS, prep: '2h' as const }
  const r = dueReminders([bundle], 'a', s, { date: '2027-01-31', min: 7 * 60 })
  assert.ok(r.some((x) => x.title === '🎒 루브르 챙길 것 확인'))
})

test('시간대별 지금 시각', () => {
  const at = new Date('2027-01-24T00:30:00Z')
  assert.deepEqual(localNow('Asia/Seoul', at), { date: '2027-01-24', min: 9 * 60 + 30 })
  assert.deepEqual(localNow('Europe/Rome', at), { date: '2027-01-24', min: 90 })
  assert.deepEqual(localNow('잘못된/시간대', at), { date: '2027-01-24', min: 9 * 60 + 30 })
})

test('예약 알림: 2시간 전 + 예약번호 + 바우처, 체크아웃 아침 9시', () => {
  const b2: TripBundle = {
    ...bundle,
    bookings: [
      { id: 'f1', type: 'flight', title: '인천 → 밀라노', date: '2027-01-24', time: '10:30', code: 'ABC123', files: ['x'] },
      { id: 'h1', type: 'hotel', title: 'NYX Hotel Milan', date: '2027-01-24', endDate: '2027-01-27', endTime: '11:00' },
      { id: 'h2', type: 'hotel', title: 'Hotel Brunelleschi', date: '2027-01-27', endDate: '2027-01-29' },
    ],
  }
  const r = dueReminders([b2], 'a', DEFAULT_SETTINGS, { date: '2027-01-24', min: 8 * 60 + 30 })
  const f = r.find((x) => x.key.startsWith('booking'))!
  assert.equal(f.title, '✈️ 2시간 뒤 출발 · 인천 → 밀라노')
  assert.match(f.body, /10:30 출발 · 예약번호 ABC123/)
  assert.match(f.body, /바우처·PDF 있음/)
  assert.equal(f.url, '/?tab=bookings&booking=f1')
  const c = dueReminders([b2], 'a', DEFAULT_SETTINGS, { date: '2027-01-27', min: 9 * 60 }).find((x) => x.key.startsWith('checkout'))!
  assert.equal(c.title, '🏨 오늘 체크아웃 · NYX Hotel Milan')
  assert.match(c.body, /체크아웃 11:00\n오늘 밤은 Hotel Brunelleschi/)
  const off = dueReminders([b2], 'a', { ...DEFAULT_SETTINGS, booking: 0, checkout: false }, { date: '2027-01-24', min: 8 * 60 + 30 })
  assert.ok(!off.some((x) => x.key.startsWith('booking') || x.key.startsWith('checkout')))
})

test('야간비행으로 돌아오는 밤·도착일은 알림에서 경고하지 않는다', () => {
  const b: TripBundle = {
    id: 't2',
    trip: { name: '유럽 신혼여행', start: '2027-01-30', end: '2027-02-02', cities: ['파리'], dayCities: { '2027-01-30': '파리' } },
    plans: [
      { date: '2027-02-01', time: '21:00', title: 'KE902 파리 → 인천 출발', category: 'flight' },
      { date: '2027-02-02', time: '17:20', title: '인천공항 도착', category: 'flight' },
    ],
    bookings: [
      { type: 'flight', title: '인천→파리', date: '2027-01-30', time: '13:00', code: 'A1' },
      { type: 'hotel', title: '파리 호텔', date: '2027-01-30', endDate: '2027-02-01', code: 'H2' },
      { type: 'flight', title: 'KE902 파리 → 인천', date: '2027-02-01', time: '21:00', code: 'B2' },
    ],
    packs: [],
  }
  const [r] = dueReminders([b], 'a', DEFAULT_SETTINGS, { date: '2027-01-23', min: 9 * 60 + 1 })
  assert.doesNotMatch(r.body, /숙소 없는 밤/, '2/1 밤은 비행기 안이에요')
  assert.doesNotMatch(r.body, /교통편 없는 이동일/, '2/2 도착은 전날 밤 KE902 예약으로 됐어요')
})

test('체크아웃 알림: 그날 밤 비행기로 떠나면 숙소가 없다고 경고하지 않는다', () => {
  const b: TripBundle = {
    id: 't3',
    trip: { name: '유럽 신혼여행', start: '2027-01-30', end: '2027-02-02', cities: ['파리'], dayCities: {} },
    plans: [{ date: '2027-02-02', time: '17:20', title: '인천공항 도착', category: 'flight' }],
    bookings: [
      { id: 'h', type: 'hotel', title: '파리 호텔', date: '2027-01-30', endDate: '2027-02-01' },
      { id: 'f', type: 'flight', title: 'KE902', date: '2027-02-01', time: '21:00' },
    ],
    packs: [],
  }
  const at = (x: TripBundle) => dueReminders([x], 'a', DEFAULT_SETTINGS, { date: '2027-02-01', min: 9 * 60 }).find((r) => r.key.startsWith('checkout'))!
  assert.doesNotMatch(at(b).body, /숙소 예약이 아직 없어요/)
  assert.match(at({ ...b, plans: [], bookings: [b.bookings[0]] }).body, /숙소 예약이 아직 없어요/)
})
