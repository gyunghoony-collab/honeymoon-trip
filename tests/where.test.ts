import { test } from 'node:test'
import assert from 'node:assert/strict'
import { whereAt } from '../server/where.ts'
import { zonedEpoch } from '../server/widget.ts'
import type { TripBundle } from '../server/reminders.ts'

const b: TripBundle = {
  id: 't1',
  trip: { name: '유럽', start: '2027-01-24', end: '2027-02-02', cities: ['밀라노', '피렌체', '베니스', '파리', '인천'], dayCities: { '2027-01-24': '밀라노', '2027-01-27': '피렌체', '2027-01-30': '베니스', '2027-01-31': '파리', '2027-02-02': '인천' } },
  plans: [
    { date: '2027-01-24', time: '12:25', endTime: '18:05', title: '비행기 탑승 (KE927)', category: 'flight' },
    { date: '2027-01-24', time: '19:24', title: '공항 → 중앙역', category: 'bus' },
    { date: '2027-01-27', time: '14:10', endTime: '16:00', title: '밀라노 → 피렌체 기차', category: 'train' },
    { date: '2027-01-31', time: '07:00', endTime: '09:00', title: '베니스 → 파리', category: 'flight' },
    { date: '2027-02-02', time: '11:00', endTime: '05:50', title: '파리 → 인천', category: 'flight' },
  ],
  bookings: [],
  packs: [],
}
const W = (date: string, h: number, m: number, tz: string) => whereAt(b, new Date(zonedEpoch(date, h * 60 + m, tz)), false)

test('출국일: 비행기 타기 전엔 한국, 타는 동안 이동 중, 도착하면 밀라노', () => {
  const pre = W('2027-01-24', 10, 0, 'Asia/Seoul')
  assert.equal(pre.phase, 'there')
  assert.equal(pre.city, '인천')
  assert.equal(pre.tz, 'Asia/Seoul')
  const fly = W('2027-01-24', 15, 0, 'Asia/Seoul')
  assert.equal(fly.phase, 'moving')
  if (fly.phase === 'moving') assert.deepEqual([fly.from, fly.to, fly.kind], ['인천', '밀라노', 'flight'])
  const land = W('2027-01-24', 18, 30, 'Europe/Rome')
  assert.deepEqual([land.phase, land.city, land.tz, land.country], ['there', '밀라노', 'Europe/Rome', '이탈리아'])
})

test('기차: 출발 전엔 이전 도시, 타는 동안 이동 중, 도착하면 새 도시', () => {
  assert.equal(W('2027-01-27', 9, 0, 'Europe/Rome').city, '밀라노')
  assert.equal(W('2027-01-27', 15, 0, 'Europe/Rome').phase, 'moving')
  assert.equal(W('2027-01-27', 16, 30, 'Europe/Rome').city, '피렌체')
})

test('이동 일정이 없는 날은 자정에 바뀜 (1/30 베니스)', () => {
  assert.equal(W('2027-01-29', 23, 0, 'Europe/Rome').city, '피렌체')
  assert.equal(W('2027-01-30', 1, 0, 'Europe/Rome').city, '베니스')
})

test('귀국일: 파리 11:00 출발 → 한국 05:50(다음 날) 도착', () => {
  assert.equal(W('2027-02-02', 9, 0, 'Europe/Paris').city, '파리')
  assert.equal(W('2027-02-02', 20, 0, 'Europe/Paris').phase, 'moving')
  const home = whereAt(b, new Date(zonedEpoch('2027-02-03', 8 * 60, 'Asia/Seoul')), false)
  assert.deepEqual([home.phase, home.city, home.tz], ['there', '인천', 'Asia/Seoul'])
})

// 실제 귀국편: 2/1 21:00 파리 출발 → 2/2 17:20 인천 도착(한국 시각). 2/2에는 "도착" 일정만 있음
const home: TripBundle = {
  id: 't2',
  trip: { name: '유럽', start: '2027-01-30', end: '2027-02-02', cities: ['파리', '인천'], dayCities: { '2027-01-30': '파리', '2027-02-02': '인천' } },
  plans: [
    { date: '2027-02-01', time: '16:30', title: '파리 공항 이동', category: 'bus' },
    { date: '2027-02-01', time: '21:00', title: 'KE902편 파리 → 인천 출발', category: 'flight' },
    { date: '2027-02-02', time: '17:20', title: '인천공항 도착', category: 'flight' },
  ],
  bookings: [],
  packs: [],
}
const H = (date: string, h: number, m: number, tz: string) => whereAt(home, new Date(zonedEpoch(date, h * 60 + m, tz)), false)

test('밤 비행기 귀국: 2/1 21:00(파리) 출발, 2/2 17:20(한국) 도착', () => {
  assert.equal(H('2027-02-01', 20, 0, 'Europe/Paris').phase, 'there')
  assert.equal(H('2027-02-01', 20, 0, 'Europe/Paris').city, '파리')
  const fly = H('2027-02-02', 10, 0, 'Asia/Seoul')
  assert.equal(fly.phase, 'moving')
  if (fly.phase === 'moving') {
    assert.equal(fly.departAt, zonedEpoch('2027-02-01', 21 * 60, 'Europe/Paris'))
    assert.equal(fly.arriveAt, zonedEpoch('2027-02-02', 17 * 60 + 20, 'Asia/Seoul'))
  }
  assert.equal(H('2027-02-02', 17, 0, 'Asia/Seoul').phase, 'moving')
  const land = H('2027-02-02', 17, 30, 'Asia/Seoul')
  assert.deepEqual([land.phase, land.city, land.tz], ['there', '인천', 'Asia/Seoul'])
})

test('2/2 "도착" 일정의 시각은 한국 시각으로 읽음', async () => {
  const { tzOfPlan } = await import('../server/where.ts')
  assert.equal(tzOfPlan(home, '2027-02-02', 17 * 60 + 20, false), 'Asia/Seoul')
  assert.equal(tzOfPlan(home, '2027-02-01', 21 * 60, false), 'Europe/Paris')
})
