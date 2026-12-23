import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cityDate, langFor, langForPlace, localNameKey, wantedLocalNames, isSaved } from '../src/lib/placeLang.ts'

const 오르세 = { name: '오르세 미술관', lat: 48.86, lng: 2.3266 }

test('한국어로 적은 외국 장소만 현지 말 이름이 필요하다', () => {
  assert.equal(localNameKey(오르세), '48.86000,2.32660,fr')
  assert.equal(localNameKey({ name: '밀라노 대성당', lat: 45.4642, lng: 9.19 }), '45.46420,9.19000,it')
  assert.equal(localNameKey({ name: "Musée d'Orsay", address: '1 Rue de la Légion, Paris', lat: 48.86, lng: 2.3266 }), '') // 이미 현지 말
  assert.equal(localNameKey({ name: "Musée d'Orsay", lat: 48.86, lng: 2.3266 }), '48.86000,2.32660,fr') // 주소가 없으면 주소를 받음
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

test('이름에 도시가 없는 숙소는 묵는 날의 도시로 말을 정한다', () => {
  const lang = (name: string, city?: string, address?: string) => langForPlace({ name, address }, city).code
  assert.equal(lang('Hotel Baglioni', '피렌체'), 'it')
  assert.equal(lang('Drawing Hotel', '파리'), 'fr')
  assert.equal(lang('Drawing Hotel', '베니스', '17 rue Richelieu, 75001 Paris'), 'fr') // 주소가 먼저
  assert.equal(lang('NYX Hotel Milan', '밀라노'), 'it')
  assert.equal(lang('NH Venezia', '베니스', 'Lista di Spagna 116/A'), 'it')
  assert.equal(lang('Venezia Santa Lucia', '파리'), 'it') // 도시를 옮기는 날 떠나는 역
  assert.equal(lang('인천공항', '밀라노'), 'ko')
  assert.equal(lang('Hotel X'), 'en')
})

test('도시 이름은 낱말로만, 주소는 뒤에 적힌 도시로 판단', () => {
  assert.equal(langFor('Promenade Plantée'), langFor('')) // rome 이 아님
  assert.equal(langFor('Venice').code, 'it')
  assert.equal(langFor('10 Rue de Rome, 75008 Paris').code, 'fr')
  assert.equal(langFor('밀라노에서').code, 'it')
  assert.equal(langFor('東京').code, 'ja')
})

test('숙소의 도시는 체크인 날이 아니라 마지막 밤으로 본다', () => {
  assert.equal(cityDate({ type: 'hotel', date: '2027-01-30', endDate: '2027-02-01' }), '2027-01-31')
  assert.equal(cityDate({ type: 'hotel', date: '2027-01-29', endDate: '2027-01-30' }), '2027-01-29')
  assert.equal(cityDate({ type: 'hotel', date: '2027-01-29' }), '2027-01-29')
  assert.equal(cityDate({ type: 'car', date: '2027-01-24', endDate: '2027-01-28' }), '2027-01-24')
})
