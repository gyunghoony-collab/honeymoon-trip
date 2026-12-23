// 밤을 새워 이동하는 구간(야간비행) 찾기
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { travels, nightsInTransit, nightsWithoutStay, moveDayBooked } from '../src/lib/overnight.ts'
import type { Booking, Plan } from '../src/lib/types.ts'

const P = (date: string, title: string, extra: Partial<Plan> = {}): Plan => ({ date, time: '', slot: '', title, category: 'etc', place: null, memo: '', ...extra })
const B = (date: string, title: string, extra: Partial<Booking> = {}): Booking => ({ date, title, type: 'etc', ...extra })

// 귀국편 KE902: 2/1 21:00 파리 출발 → 2/2 17:20 인천 도착
const 출발 = P('2027-02-01', 'KE902 파리 → 인천 출발', { category: 'flight', time: '21:00' })
const 도착 = P('2027-02-02', '인천공항 도착', { category: 'flight', time: '17:20' })
const 예약 = B('2027-02-01', 'KE902 파리 → 인천', { type: 'flight', time: '21:00' })

test('도착 시각이 출발 시각보다 이르면 다음 날 도착으로 본다', () => {
  const [t] = travels([P('2027-02-01', 'KE902 출발', { category: 'flight', time: '21:00', endTime: '17:20' })], [])
  assert.equal(t.date, '2027-02-01')
  assert.equal(t.endDate, '2027-02-02')
})

test('도착 일정이 다음 날에 따로 있으면 그 예약도 다음 날 도착으로 본다', () => {
  const list = travels([출발, 도착], [예약])
  const 비행 = list.find((t) => t.booked)
  assert.equal(비행?.endDate, '2027-02-02', '예약이 도착 일정과 짝지어져야 해요')
  assert.equal(list.find((t) => !t.booked && t.date === '2027-02-01')?.endDate, '2027-02-02')
})

test('같은 날 안에 끝나는 기차는 야간 이동이 아니다', () => {
  const [t] = travels([P('2027-01-25', '밀라노 → 피렌체', { category: 'train', time: '14:09', endTime: '16:04' })], [])
  assert.equal(t.endDate, '2027-01-25')
})

test('야간비행 하는 밤은 숙소가 필요 없다', () => {
  assert.deepEqual(nightsInTransit([출발, 도착], [예약]), ['2027-02-01'])
  assert.deepEqual(nightsInTransit([], []), [])
})

test('전날 밤에 떠난 예약은 도착일의 교통편 예약으로 친다', () => {
  assert.equal(moveDayBooked([출발, 도착], [예약], '2027-02-02'), true)
  assert.equal(moveDayBooked([출발, 도착], [예약], '2027-02-01'), true)
  assert.equal(moveDayBooked([출발, 도착], [예약], '2027-01-30'), false)
})

test('예약 없이 일정만 있으면 교통편 예약이 있다고 하지 않는다', () => {
  assert.equal(moveDayBooked([출발, 도착], [], '2027-02-02'), false)
})

test('여러 날 묵는 숙소 예약은 이동 수단으로 보지 않는다', () => {
  assert.deepEqual(travels([], [B('2027-01-24', '호텔', { type: 'hotel', endDate: '2027-01-28' })]), [])
})

test('숙소가 비어 있는 밤: 야간비행 밤은 빼고, 진짜 빈 밤은 알려 준다', () => {
  const 호텔 = B('2027-01-30', '파리 호텔', { type: 'hotel', endDate: '2027-02-01' })
  assert.deepEqual(nightsWithoutStay([출발, 도착], [예약, 호텔], '2027-01-30', '2027-02-02'), [])
  assert.deepEqual(nightsWithoutStay([출발, 도착], [예약, 호텔], '2027-01-29', '2027-02-02'), ['2027-01-29'])
  assert.deepEqual(nightsWithoutStay([], [], '', ''), [])
})
