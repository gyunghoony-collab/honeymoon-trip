import { test } from 'node:test'
import assert from 'node:assert/strict'
import { familyHtml, familySettings, type FamilySettings } from '../server/family.ts'
import { DEFAULT_RULES, statusAt, dayNote } from '../server/contact.ts'
import { zonedEpoch } from '../server/widget.ts'
import type { TripBundle } from '../server/reminders.ts'

const b: TripBundle = {
  id: 't1',
  trip: { name: '유럽 신혼여행', start: '2027-01-24', end: '2027-02-02', cities: ['밀라노', '피렌체', '파리'], dayCities: { '2027-01-24': '밀라노', '2027-01-27': '피렌체', '2027-01-31': '파리' } },
  plans: [
    { date: '2027-01-31', time: '10:00', title: '루브르 박물관', category: 'sight' },
    { date: '2027-01-31', time: '12:30', title: '점심 식당', category: 'food' },
    { date: '2027-01-31', time: '14:00', title: '파리 스냅 촬영', category: 'sight', place: { name: '트로카데로 광장' }, contact: 'ok' },
    { date: '2027-01-31', time: '16:00', title: '쇼핑', category: 'shop', contact: 'busy' },
  ],
  bookings: [
    { id: 'h', type: 'hotel', title: 'Hotel Paris <b>', date: '2027-01-31', endDate: '2027-02-02', code: 'SECRET-CODE-1', place: { name: 'Hotel Paris', address: '1 Rue X, Paris' } },
    { id: 'f', type: 'flight', title: '베니스 → 파리', date: '2027-01-31', time: '07:00', code: 'PNR999' },
  ],
  packs: [{ name: '여권', owner: 'both', done: false }],
}
const S: FamilySettings = { ...familySettings(), enabled: true, token: 'x', showHotel: true, showWx: true, showStatus: true, note: '', noteAt: 0, ...DEFAULT_RULES }
const R = DEFAULT_RULES
const at = (h: number, m = 0) => new Date(zonedEpoch('2027-01-31', h * 60 + m, 'Europe/Paris'))

test('연락 상태: 자는 시간·이동·관람·문자·괜찮음, 일정별 직접 지정', () => {
  assert.equal(statusAt(b, '2027-01-31', 8 * 60, R).kind, 'flight')   // 07:00 비행 (150분)
  assert.equal(statusAt(b, '2027-01-31', 3 * 60, R).kind, 'sleep')
  assert.equal(statusAt(b, '2027-01-31', 11 * 60, R).kind, 'busy')    // 루브르 10~12
  assert.equal(statusAt(b, '2027-01-31', 13 * 60, R).kind, 'ok')      // 점심
  assert.equal(statusAt(b, '2027-01-31', 14 * 60 + 30, R).kind, 'ok') // 스냅은 "전화 OK"로 지정
  assert.equal(statusAt(b, '2027-01-31', 16 * 60 + 30, R).kind, 'busy') // 쇼핑은 "전화 어려움"으로 지정
  assert.equal(statusAt(b, '2027-01-31', 20 * 60 + 30, R).kind, 'text')
  assert.equal(statusAt(b, '2027-01-31', 23 * 60 + 10, R).kind, 'sleep')
  assert.equal(statusAt(b, '2027-01-31', 11 * 60, { ...R, autoBusy: false }).kind, 'ok')
  assert.match(dayNote(b, '2027-01-31', R), /루브르 박물관·쇼핑/)
})

test('가족 화면: 현지·한국 시각, 날씨, 연락 상태, 한마디, 예약번호는 안 보임', () => {
  const html = familyHtml([b], ['경훈', '짝꿍'], { ...S, note: '루브르 보고 저녁은 크레페!', noteAt: Date.now() }, { now: 4, code: 3, min: 1, max: 6, rain: 30 }, at(11, 5))
  assert.match(html, /경훈 ♥ 짝꿍의 유럽 신혼여행/)
  assert.match(html, /지금 · 8일차 · 프랑스/)
  assert.match(html, /현지 시각<\/div><div class="clk">오전 11:05/)
  assert.match(html, /한국 시각<\/div><div class="clk sub">오후 7:05/)
  assert.match(html, /흐림 · 4°/)
  assert.match(html, /오늘 1° ~ 6° · 비 30%/)
  assert.match(html, /지금은 전화가 어려워요/)
  assert.match(html, /루브르 박물관 중 · 문자·카톡을 남겨 주세요/)
  assert.match(html, /오늘의 한마디<\/b><br>루브르 보고 저녁은 크레페!/)
  assert.match(html, /한국 시간으로 연락하기 좋은 때/)
  assert.match(html, /급한 일이면 시간 상관없이 전화/)
  assert.doesNotMatch(html, /SECRET-CODE-1|PNR999|여권/)
  assert.match(html, /Hotel Paris &lt;b&gt;/)
})

test('가족 화면: 끄면 숨김, 자는 시간엔 문자 안내', () => {
  const off = familyHtml([b], ['경훈'], { ...S, showWx: false, showStatus: false, showHotel: false }, { now: 4, code: 3, min: 1, max: 6, rain: 30 }, at(11, 5))
  assert.doesNotMatch(off, /흐림|지금은 전화가|한국 시간으로 연락하기|1 Rue X/)
  const night = familyHtml([b], ['경훈'], S, null, at(2, 0))
  assert.match(night, /지금은 자는 시간이에요/)
  assert.match(night, /전화 대신 문자만 남겨 주세요/)
  assert.doesNotMatch(night, /class="wx"/)
})

test('날짜별 일정: 여행 중엔 오늘 일차만 펼침, 출발 전엔 첫날만, 끝난 뒤엔 모두 접힘', () => {
  const open = (html: string) => (html.match(/<details class="day[^"]*" open>/g) ?? []).length
  const mid = familyHtml([b], ['a'], S, null, new Date(zonedEpoch('2027-01-31', 11 * 60, 'Europe/Paris')))
  assert.equal(open(mid), 1)
  assert.match(mid, /<details class="day today" open>/)
  assert.equal(open(familyHtml([b], ['a'], S, null, new Date('2026-12-21T00:00:00Z'))), 1)
  assert.equal(open(familyHtml([b], ['a'], S, null, new Date('2027-03-01T00:00:00Z'))), 0)
})

test('시간 대신 오전·오후·저녁만 적은 관광 일정도 그 시간대엔 "전화 어려움"', () => {
  const b2: TripBundle = { ...b, plans: [{ date: '2027-01-31', time: '', slot: 'pm', title: '피렌체 오후 관광', category: 'sight' }, { date: '2027-01-31', time: '', slot: 'eve', title: '저녁 식사', category: 'food' }], bookings: [] }
  assert.equal(statusAt(b2, '2027-01-31', 14 * 60, R).kind, 'busy')
  assert.equal(statusAt(b2, '2027-01-31', 11 * 60, R).kind, 'ok')
  assert.equal(statusAt(b2, '2027-01-31', 19 * 60, R).kind, 'ok') // 저녁 식사(식사)는 전화 가능
  assert.match(dayNote(b2, '2027-01-31', R), /피렌체 오후 관광 일정/)
})

test('가족 화면: 출국일 — 비행기 타기 전엔 한국, 타는 동안 이동 중, 도착 후엔 새 도시', () => {
  const trip: TripBundle = {
    id: 't1',
    trip: { name: '유럽', start: '2027-01-24', end: '2027-02-02', cities: ['밀라노'], dayCities: { '2027-01-24': '밀라노' } },
    plans: [
      { date: '2027-01-24', time: '09:00', title: '인천공항 도착', category: 'etc' },
      { date: '2027-01-24', time: '12:25', endTime: '18:05', title: '비행기 탑승', category: 'flight' },
      { date: '2027-01-24', time: '20:30', title: '호텔 입실', category: 'stay' },
    ],
    bookings: [],
    packs: [],
  }
  const pre = familyHtml([trip], ['a'], S, null, new Date(zonedEpoch('2027-01-24', 10 * 60, 'Asia/Seoul')))
  assert.match(pre, /지금 · 1일차 · 한국<\/p><p class="big">인천/)
  assert.doesNotMatch(pre, /이동 중<\/p>/)
  const fly = familyHtml([trip], ['a'], S, null, new Date(zonedEpoch('2027-01-24', 15 * 60, 'Asia/Seoul')))
  assert.match(fly, /✈️ 이동 중/)
  assert.match(fly, /인천 → 밀라노/)
  assert.match(fly, /비행기 타는 중이에요/)
  assert.match(fly, /도착 예정 현지 오후 6:05 \(한국 오전 2:05\)/)
  assert.doesNotMatch(fly, /지금 하는 일정/)
  const there = familyHtml([trip], ['a'], S, null, new Date(zonedEpoch('2027-01-24', 19 * 60, 'Europe/Rome')))
  assert.match(there, /지금 · 1일차 · 이탈리아<\/p><p class="big">밀라노/)
})

test('일정 시각: 한국 시각이 크게, 현지 시각이 작은 회색 (출국일은 출발 전 일정이 한국 시간)', () => {
  const trip: TripBundle = {
    id: 't1',
    trip: { name: '유럽', start: '2027-01-24', end: '2027-02-02', cities: ['밀라노'], dayCities: { '2027-01-24': '밀라노' } },
    plans: [
      { date: '2027-01-24', time: '09:00', title: '인천공항 도착', category: 'etc' },
      { date: '2027-01-24', time: '12:25', endTime: '18:05', title: '비행기 탑승', category: 'flight' },
      { date: '2027-01-24', time: '21:00', title: '밀라노 도착', category: 'etc' },
      { date: '2027-01-25', time: '10:00', title: '밀라노 대성당', category: 'sight' },
      { date: '2027-01-25', time: '', slot: 'eve', title: '저녁', category: 'food' },
    ],
    bookings: [],
    packs: [],
  }
  const html = familyHtml([trip], ['a'], S, null, new Date(zonedEpoch('2027-01-24', 20 * 60, 'Europe/Rome')))
  assert.match(html, /<span class="w">오전 9:00<\/span>인천공항 도착/) // 출발 전 = 한국 시간 그대로
  assert.match(html, /<span class="w">오후 12:25<\/span>비행기 탑승/)
  assert.match(html, /<span class="w">오전 5:00<small>다음 날 · 현지 오후 9:00<\/small><\/span>밀라노 도착/)
  assert.match(html, /<span class="w">오후 6:00<small>현지 오전 10:00<\/small><\/span>밀라노 대성당/)
  assert.match(html, /<span class="w">현지 저녁<\/span>저녁/)
  assert.match(html, /한국 시각 · 작은 회색은 현지 시각/)
})
