import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCode, parseCodeFiles, parseDate, parseTime, suggest } from '../src/lib/pdfParse.ts'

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
  assert.deepEqual(suggest([lines], { start: '2027-01-24', end: '2027-02-02' }), { code: 'K7XQ2P', date: '2027-01-24', time: '10:30' })
})

test('대한항공 e-티켓: 라벨 글자를 예약번호로 잘못 읽지 않는다', () => {
  assert.equal(parseCode(['예약번호 (Booking Reference)', 'K7XQ2P']), 'K7XQ2P')
  assert.equal(parseCode(['예약번호(Booking Reference) : ABCDEF']), 'ABCDEF')
  assert.equal(parseCode(['Booking Reference / 예약번호', 'QRSTUV']), 'QRSTUV')
  assert.equal(parseCode(['Reservation Number', 'Confirmation', 'ABCDEF']), 'ABCDEF')
  assert.equal(parseCode(['예약번호 (Booking Reference)', '항공권번호 (Ticket Number)']), null)
})

test('대한항공 e-티켓 한 장에서 제안', () => {
  const lines = ['KOREAN AIR', '전자항공권 확인증 / e-Ticket Itinerary & Receipt', '예약번호 (Booking Reference)', 'K7XQ2P', 'KE902  01FEB27  CDG PARIS  21:00  ICN SEOUL  17:20+1']
  assert.deepEqual(suggest([lines], { start: '2027-01-24', end: '2027-02-02' }), { code: 'K7XQ2P', date: '2027-02-01', time: '21:00' })
})

// ── KE927 예약에 붙은 PDF 4개와 같은 모양 (이름·번호는 e-Ticket_1 의 실제 배열을 따름, 나머지는 짐작한 모양) ──
const RANGE = { start: '2027-01-24', end: '2027-02-02' }
const E_TICKET = ['KOREAN AIR', '전자항공권 확인증 / e-Ticket Itinerary & Receipt', '승객성명 (Passenger Name) KIM/YEEUN MS', '예약번호 (Booking Reference) F3YXVR', '항공권번호 (Ticket Number) 1802345678901', 'KE0927 24JAN27 ICN SEOUL 10:30 MXP MILANO']
const E_TICKET_1 = ['KOREAN AIR', 'e-Ticket Itinerary', '승객성명 Passenger Name 항공권번호 Ticket Number 예약번호 Booking Reference', 'KIM/YEEUN MS (KE123456789012) 1802345678901 F3YXVR', 'KE0927 24JAN27 ICN SEOUL 10:30 MXP MILANO']
const RECEIPT = ['KOREAN AIR', 'Passenger Receipt', '예약번호 Booking Reference', 'KIM/YEEUN MS', '1802345678901', 'F3YXVR', 'Fare KRW 1,234,500']
const RECEIPT_1 = ['대한항공 영수증', '승객성명 KIM/YEEUN MS 예약번호 F3YXVR', '발행일 11DEC26']

test('KE927 PDF 4개: 하나씩 넣어도 F3YXVR', () => {
  for (const f of [E_TICKET, E_TICKET_1, RECEIPT, RECEIPT_1]) assert.equal(suggest([f], RANGE).code, 'F3YXVR', f.join(' / '))
})

test('KE927 PDF 4개: 어떤 순서로 함께 넣어도 F3YXVR', () => {
  const all = [E_TICKET, E_TICKET_1, RECEIPT, RECEIPT_1]
  for (let i = 0; i < 4; i++) assert.equal(suggest([...all.slice(i), ...all.slice(0, i)], RANGE).code, 'F3YXVR')
  assert.deepEqual(suggest(all, RANGE), { code: 'F3YXVR', date: '2027-01-24', time: '10:30' })
})

test('승객 이름은 어떤 모양이어도 예약번호가 아니다', () => {
  for (const n of ['KIM/YEEUN MS', 'KIM/YEEUN', 'KIM / YE EUN MS', 'HONG/GILDONG MR', 'KIM/YEEUNA MS']) {
    assert.equal(parseCode(['항공권 예약번호 Booking Reference', n]), null, n)
    assert.equal(parseCode(['항공권 예약번호 Booking Reference', `${n} QRSTUV`]), 'QRSTUV', n)
  }
  // 슬래시 없이 다시 나온 이름도
  assert.equal(parseCode(['Passenger KIM/YEEUNA MS', '예약번호', 'YEEUNA']), null)
})

test('글자로만 된 6자리 예약번호도 찾고, 회사 이름·항공편·날짜는 고르지 않는다', () => {
  assert.equal(parseCode(['e-Ticket', '예약번호 Booking Reference', 'KIM/YEEUN MS QRSTUV']), 'QRSTUV')
  assert.equal(parseCode(['예약번호 (Booking Reference)', 'KOREAN AIR', 'ABC123']), 'ABC123')
  assert.equal(parseCode(['e-Ticket 예약번호', 'KE0927 1FEB27', 'F3YXVR']), 'F3YXVR')
  assert.equal(parseCode(['예약번호 (Booking Reference)', 'Korean Air']), null)
})

test('여러 PDF에 공통으로 나오는 값을 먼저 고른다', () => {
  const odd = ['e-Ticket', 'Booking Reference Z9Z9Z9', '제휴사 참고 F3YXVR']
  assert.equal(parseCode(odd), 'Z9Z9Z9')
  assert.equal(parseCodeFiles([odd, E_TICKET]), 'F3YXVR')
  assert.equal(parseCodeFiles([['아무 글자 없음'], E_TICKET_1]), 'F3YXVR')
  assert.equal(parseCodeFiles([]), null)
})

test('숙소처럼 항공이 아닌 예약번호는 라벨 바로 뒤 값을 그대로 쓴다', () => {
  assert.equal(parseCode(['Hotel Brunelleschi', 'Confirmation number: 4829301847', 'Room 2BEDRM', 'W1A1AA']), '4829301847')
})

test('영수증의 발행일·결제 시각은 여행 날짜·시간으로 제안하지 않는다', () => {
  assert.deepEqual(suggest([RECEIPT_1], RANGE), { code: 'F3YXVR' })
  assert.deepEqual(suggest([['예약번호 F3YXVR', '발행일', '11DEC26 14:03']], RANGE), { code: 'F3YXVR' })
  // 여행 직전에 발행돼 날짜가 여행 기간 근처여도
  assert.deepEqual(suggest([['Issued 22JAN27 14:03', 'KE0927 24JAN27 10:30']], RANGE), { date: '2027-01-24', time: '10:30' })
  // 여행 날짜가 있으면 발행일이 먼저 나와도 여행 날짜
  assert.deepEqual(suggest([RECEIPT_1, E_TICKET], RANGE), { code: 'F3YXVR', date: '2027-01-24', time: '10:30' })
  // 날짜 없이 시간만 있는 입장권은 그대로 제안
  assert.deepEqual(suggest([['Entry 09:15']], RANGE), { time: '09:15' })
})
