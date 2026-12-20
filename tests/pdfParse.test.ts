import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCode, parseDate, parseTime, suggest } from '../src/lib/pdfParse.ts'

test('날짜 여러 모양', () => {
  assert.equal(parseDate('2027-01-24'), '2027-01-24')
  assert.equal(parseDate('2027년 1월 24일'), '2027-01-24')
  assert.equal(parseDate('Date: 24/01/2027'), '2027-01-24')
  assert.equal(parseDate('ICN → MXP · KE927 · 24JAN27 10:30'), '2027-01-24')
  assert.equal(parseDate('Sunday, Jan 24, 2027'), '2027-01-24')
  assert.equal(parseDate('dom 24 gen 2027'), '2027-01-24')
  assert.equal(parseDate('lundi 1 févr. 2027'), '2027-02-01')
  assert.equal(parseDate('Baggage: 1PC 23KG'), null)
})

test('시간', () => {
  assert.equal(parseTime('Departure 10:30'), '10:30')
  assert.equal(parseTime('2:30 PM'), '14:30')
  assert.equal(parseTime('départ 14h10'), '14:10')
  assert.equal(parseTime('오후 2:30'), '14:30')
})

test('예약번호 라벨 뒤 글자', () => {
  assert.equal(parseCode(['KOREAN AIR', 'Booking Reference: K7XQ2P']), 'K7XQ2P')
  assert.equal(parseCode(['PNR 8KX2M']), '8KX2M')
  assert.equal(parseCode(['예약번호', 'HB-2931-77']), 'HB-2931-77')
  assert.equal(parseCode(['Codice prenotazione: ABC123']), 'ABC123')
  assert.equal(parseCode(['Thank you for booking with us']), null)
})

test('전자항공권 한 장에서 제안', () => {
  const lines = ['KOREAN AIR · E-TICKET RECEIPT', 'Issued 12/11/2026', 'Booking Reference: K7XQ2P', 'ICN → MXP · KE927 · 24JAN27 10:30', 'Baggage: 1PC 23KG']
  assert.deepEqual(suggest(lines, { start: '2027-01-24', end: '2027-02-02' }), { code: 'K7XQ2P', date: '2027-01-24', time: '10:30' })
})
