import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanQuery, queriesFor, rankCandidates } from '../src/lib/placeRank.ts'

const paris = { lat: 48.8566, lng: 2.3522 }
const P = (name: string, lat: number, lng: number) => ({ name, lat, lng })

test('괄호 설명은 검색어에서 뺀다', () => {
  assert.equal(cleanQuery('일산동구 경의로 29 (집)'), '일산동구 경의로 29')
  assert.equal(cleanQuery('(집)'), '(집)')
  assert.deepEqual(queriesFor('이에나 다리', '파리'), ['이에나 다리', '이에나 다리 파리'])
  assert.deepEqual(queriesFor('일산동구 경의로 29 (집)', '인천'), ['일산동구 경의로 29', '일산동구 경의로 29 인천', '일산동구 경의로 29 (집)'])
})

test('도시에서 먼 후보는 뒤로 가고 far 표시, 가까운 것이 기본(맨 앞)', () => {
  const r = rankCandidates([[P('Iéna (독일)', 50.9, 11.6), P('Pont d\'Iéna', 48.8581, 2.2926)]], paris)
  assert.equal(r[0].name, "Pont d'Iéna")
  assert.equal(r[0].far, false)
  assert.equal(r[1].far, true)
})

test('전부 멀면 모두 far (기본 체크 해제), 최대 3개, 같은 곳은 하나로', () => {
  const far = [P('A', 50.9, 11.6), P('A 같은 곳', 50.90001, 11.60001), P('B', 51.0, 11.7), P('C', 51.1, 11.8), P('D', 51.2, 11.9)]
  const r = rankCandidates([far], paris)
  assert.equal(r.length, 3)
  assert.ok(r.every((c) => c.far))
  assert.equal(r.filter((c) => c.name.startsWith('A')).length, 1)
})

test('도시 위치를 모르면 거르지 않고 위치 없는 결과는 뺀다', () => {
  const r = rankCandidates([[{ name: '좌표없음' }, P('X', 10, 10)]], null)
  assert.equal(r.length, 1)
  assert.equal(r[0].far, false)
})
