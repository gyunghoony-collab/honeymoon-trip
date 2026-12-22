import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupLabel, groupPins, meters, numberPins, type Pin } from '../src/lib/pins.ts'
import type { Item } from '../src/lib/types.ts'

const plan = (id: string, date: string, lat?: number, lng?: number, title = id): Item<'plan'> =>
  ({ id, tripId: 't', kind: 'plan', data: { date, time: '', slot: '', title, category: 'sight', place: lat == null ? null : { name: title, lat, lng }, memo: '' } }) as Item<'plan'>
const pin = (item: Item<'plan'>, n: number): Pin => ({ item, n, color: '#000', lat: item.data.place!.lat!, lng: item.data.place!.lng! })

test('핀 번호는 위치 있는 일정만 순서대로 센다', () => {
  const l = [plan('a', '2027-01-24', 37.46, 126.44), plan('b', '2027-01-24'), plan('c', '2027-01-24', 45.63, 8.72)]
  const m = numberPins(l)
  assert.equal(m.get('a'), 1)
  assert.equal(m.has('b'), false)
  assert.equal(m.get('c'), 2)
})

test('같은 공항의 일정 두 개는 한 묶음 "1·2" (1/24 인천공항 도착·비행기 탑승)', () => {
  const a = plan('a', '2027-01-24', 37.4602, 126.4407, '인천공항 도착')
  const b = plan('b', '2027-01-24', 37.4602, 126.4407, '비행기 탑승')
  const c = plan('c', '2027-01-24', 45.63, 8.72, '밀라노 공항')
  const g = groupPins([pin(a, 1), pin(b, 2), pin(c, 3)])
  assert.equal(g.length, 2)
  assert.equal(groupLabel(g[0]), '1·2')
  assert.deepEqual(g[0].pins.map((p) => p.item.id), ['a', 'b'])
  assert.equal(groupLabel(g[1]), '3')
})

test('호텔 아침(1)과 호텔 귀가(6)는 "1·6"으로 묶이고, 20m 밖은 따로', () => {
  const h1 = plan('h1', '2027-01-31', 48.8700, 2.3300)
  const mid = plan('m', '2027-01-31', 48.8800, 2.3500)
  const h6 = plan('h6', '2027-01-31', 48.87008, 2.33005) // 약 6m
  const far = plan('f', '2027-01-31', 48.8704, 2.3300) // 약 44m
  const g = groupPins([pin(h1, 1), pin(mid, 2), pin(h6, 6), pin(far, 7)])
  assert.deepEqual(g.map(groupLabel), ['1·6', '2', '7'])
  assert.ok(meters(48.87, 2.33, 48.87008, 2.33005) < 20)
  assert.ok(meters(48.87, 2.33, 48.8704, 2.33) > 20)
})

test('전체 보기: 다른 날짜의 같은 장소도 한 묶음, 많으면 줄여서 쓴다', () => {
  const ps = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => pin(plan(id, i < 3 ? '2027-01-24' : '2027-01-25', 45, 9), i + 1))
  const g = groupPins(ps)
  assert.equal(g.length, 1)
  assert.equal(groupLabel(g[0]), '1·2·3·4 +3')
})

test('날짜 없는 "가고 싶은 곳"은 ♥', () => {
  const g = groupPins([pin(plan('w', '', 45, 9), 1)])
  assert.equal(groupLabel(g[0]), '♥')
})

test('공항 도착·탑승이 600m 안이면 한 묶음, 일반 관광지는 20m 밖이면 따로, 같은 묶음 안은 선을 안 그림', async () => {
  const { routePoints } = await import('../src/lib/pins.ts')
  const a = plan('a', '2027-01-24', 37.4602, 126.4407, '인천공항 2터미널 도착')
  const b = plan('b', '2027-01-24', 37.4640, 126.4440, '비행기 탑승')
  const c = plan('c', '2027-01-25', 45.4642, 9.19, '두오모')
  const d = plan('d', '2027-01-25', 45.4655, 9.1905, '갈레리아')
  const pins = [pin(a, 1), pin(b, 2), pin(c, 3), pin(d, 4)]
  const g = groupPins(pins)
  assert.deepEqual(g.map((x) => x.pins.length), [2, 1, 1])
  assert.equal(routePoints(g, pins.slice(0, 2)).length, 1)
  assert.equal(routePoints(g, pins.slice(2)).length, 2)
})
