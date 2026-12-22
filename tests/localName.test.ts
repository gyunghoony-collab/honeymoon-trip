import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localNameKey, wantedLocalNames, isSaved } from '../src/lib/placeLang.ts'

const 오르세 = { name: '오르세 미술관', lat: 48.86, lng: 2.3266 }

test('한국어로 적은 외국 장소만 현지 말 이름이 필요하다', () => {
  assert.equal(localNameKey(오르세), '48.86000,2.32660,fr')
  assert.equal(localNameKey({ name: '밀라노 대성당', lat: 45.4642, lng: 9.19 }), '45.46420,9.19000,it')
  assert.equal(localNameKey({ name: "Musée d'Orsay", lat: 48.86, lng: 2.3266 }), '') // 이미 현지 말
  assert.equal(localNameKey({ name: '오르세 미술관' }), '') // 위치가 없으면 못 찾음
  assert.equal(localNameKey({ name: '인천공항', lat: 37.46, lng: 126.44 }), '') // 한국 안
})

test('미리 받을 목록은 같은 장소를 한 번만 담는다', () => {
  const list = wantedLocalNames([{ place: 오르세 }, { place: 오르세 }, { place: null }, {}])
  assert.deepEqual(list, [{ key: '48.86000,2.32660,fr', lat: 48.86, lng: 2.3266, lang: 'fr' }])
})

test('이름을 못 찾은 결과는 일주일 뒤 다시 받는다', () => {
  const day = 86400_000
  assert.equal(isSaved(undefined, 0), false)
  assert.equal(isSaved({ name: "Musée d'Orsay", address: '', at: 0 }, 400 * day), true)
  assert.equal(isSaved({ name: '', address: '', at: 0 }, 6 * day), true)
  assert.equal(isSaved({ name: '', address: '', at: 0 }, 8 * day), false)
})
