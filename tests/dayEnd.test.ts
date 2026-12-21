import { test } from 'node:test'
import assert from 'node:assert/strict'
import { closesDay } from '../src/lib/dayEnd.ts'
import type { Plan, PlanCategory } from '../src/lib/types.ts'

const P = (title: string, category: PlanCategory, place?: Plan['place']): Plan => ({ date: '2027-01-31', time: '', slot: '', title, category, place: place ?? null, memo: '' })
const hotel = [{ lat: 48.87, lng: 2.33 }]

test('숙소·공항·집으로 끝나면 하루가 닫힌다', () => {
  assert.equal(closesDay(P('호텔로 귀가', 'etc'), hotel), true)
  assert.equal(closesDay(P('숙소로 돌아오기', 'taxi'), hotel), true)
  assert.equal(closesDay(P('KE902편 파리 → 인천 출발', 'flight'), hotel), true)
  assert.equal(closesDay(P('택시로 집 가기', 'taxi', { name: '일산동구 경의로 29 (집)' }), hotel), true)
  assert.equal(closesDay(P('에펠탑 야경', 'sight', { name: 'Drawing Hotel', lat: 48.87005, lng: 2.33 }), hotel), true) // 숙소 150m 안
})

test('저녁 식사·관광으로 끝나면 닫히지 않는다', () => {
  assert.equal(closesDay(P('파리 석식', 'food'), hotel), false)
  assert.equal(closesDay(P('에펠탑 야경', 'sight', { name: '에펠탑', lat: 48.8584, lng: 2.2945 }), hotel), false)
  assert.equal(closesDay(P('집합', 'sight'), hotel), false)
})
