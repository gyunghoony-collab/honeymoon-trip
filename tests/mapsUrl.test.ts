import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseGoogleUrl, safeDecode } from '../server/mapsUrl.ts'

test('구글맵 주소의 이름은 원문 그대로 (+는 공백, %XX는 글자)', () => {
  const a = parseGoogleUrl('https://www.google.com/maps/place/Hotel+NH+Venezia+Santa+Lucia/@45.4417,12.3211,17z/data=!3m1!4b1!4m9!3m8!1s0x0:0x1!5m2!4m1!1i2!8m2!3d45.4420123!4d12.3210456')
  assert.equal(a.name, 'Hotel NH Venezia Santa Lucia')
  assert.equal(a.lat, 45.4420123) // !3d!4d(정확한 핀)가 @(화면 중심)보다 우선
  assert.equal(a.lng, 12.3210456)
  assert.equal(parseGoogleUrl('https://www.google.com/maps/place/Lista+di+Spagna/@45.44,12.32,17z').name, 'Lista di Spagna')
  assert.equal(parseGoogleUrl('https://www.google.com/maps/place/Caf%C3%A9+de+Flore/@48.85,2.33,17z').name, 'Café de Flore')
  assert.equal(parseGoogleUrl('https://www.google.com/maps/place/%EC%9A%B0%ED%94%BC%EC%B9%98+%EB%AF%B8%EC%88%A0%EA%B4%80/@43.77,11.25,17z').name, '우피치 미술관')
  assert.equal(parseGoogleUrl('https://www.google.com/maps/place/Pont+d%27I%C3%A9na/@48.8582,2.2925,17z').name, "Pont d'Iéna")
})

test('깨진 % 가 있어도 에러 없이 이름과 좌표를 읽는다', () => {
  const r = parseGoogleUrl('https://www.google.com/maps/place/100%+Pasta/@41.9,12.5,17z')
  assert.equal(r.name, '100% Pasta')
  assert.equal(r.lat, 41.9)
  assert.equal(safeDecode('A%2BB+C%E0%A4%A'), 'A+B C%E0%A4%A')
})

test('좌표만 있는 링크·q= 링크·소수점 없는 좌표', () => {
  assert.deepEqual(parseGoogleUrl('https://www.google.com/maps/place/45.4642,9.1900/@45.4642,9.1900,17z'), { lat: 45.4642, lng: 9.19 })
  assert.deepEqual(parseGoogleUrl('https://www.google.com/maps?q=48.8584,2.2945'), { lat: 48.8584, lng: 2.2945 })
  assert.equal(parseGoogleUrl('https://www.google.com/maps?q=Eiffel+Tower').name, 'Eiffel Tower')
  assert.equal(parseGoogleUrl('https://www.google.com/maps/place/X/@45,9,17z').lat, 45)
})

test('동의 화면(consent) 주소는 continue 값을 읽는다', () => {
  const inner = encodeURIComponent('https://www.google.com/maps/place/Duomo/@43.77,11.26,17z')
  assert.equal(parseGoogleUrl(`https://consent.google.com/m?continue=${inner}`).name, 'Duomo')
})
