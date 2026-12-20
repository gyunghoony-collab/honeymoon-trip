import { test } from 'node:test'
import assert from 'node:assert/strict'
import { familyHtml } from '../server/family.ts'
import { zonedEpoch } from '../server/widget.ts'
import type { TripBundle } from '../server/reminders.ts'

const b: TripBundle = {
  id: 't1',
  trip: { name: '유럽 신혼여행', start: '2027-01-24', end: '2027-02-02', cities: ['밀라노', '피렌체', '파리'], dayCities: { '2027-01-24': '밀라노', '2027-01-27': '피렌체', '2027-01-31': '파리' } },
  plans: [
    { date: '2027-01-31', time: '10:00', title: '루브르 박물관', category: 'sight' },
    { date: '2027-01-31', time: '14:00', title: '파리 스냅 촬영', category: 'sight', place: { name: '트로카데로 광장' } },
  ],
  bookings: [
    { id: 'h', type: 'hotel', title: 'Hotel Paris <b>', date: '2027-01-31', endDate: '2027-02-02', code: 'SECRET-CODE-1', place: { name: 'Hotel Paris', address: '1 Rue X, Paris' } },
    { id: 'f', type: 'flight', title: '베니스 → 파리', date: '2027-01-31', time: '07:00', code: 'PNR999' },
  ],
  packs: [{ name: '여권', owner: 'both', done: false }],
}

test('가족 화면: 지금 하는 일정·현지 시각, 예약번호는 안 보임, 글자 안전하게', () => {
  const at = new Date(zonedEpoch('2027-01-31', 11 * 60 + 5, 'Europe/Paris'))
  const html = familyHtml([b], ['경훈', '짝꿍'], true, at)
  assert.match(html, /경훈 ♥ 짝꿍의 유럽 신혼여행/)
  assert.match(html, /8일차 · 파리 🇫🇷/)
  assert.match(html, /현지 시각 오전 11:05 \(한국 오후 7:05\)/)
  assert.match(html, /지금 하는 일정<\/p><p class="now-t">루브르 박물관/)
  assert.match(html, /다음<\/p><p class="nx">14:00 파리 스냅 촬영/)
  assert.match(html, /✈️ 비행기 베니스 → 파리/)
  assert.doesNotMatch(html, /SECRET-CODE-1|PNR999|여권/)
  assert.match(html, /Hotel Paris &lt;b&gt;/)
  const noHotel = familyHtml([b], ['경훈', '짝꿍'], false, at)
  assert.doesNotMatch(noHotel, /1 Rue X/)
})
