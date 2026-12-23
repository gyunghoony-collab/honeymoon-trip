// PDF 글자에서 예약번호·날짜·시간 찾기 (휴대폰 안에서만 계산, 밖으로 보내지 않음)
// 자동으로 못 찾을 때는 화면에서 글자를 직접 골라 넣을 수 있어요(BookingForm → 글자에서 직접 고르기).

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  gen: 1, febb: 2, mag: 5, giu: 6, lug: 7, ago: 8, set: 9, ott: 10, dic: 12, // 이탈리아어
  janv: 1, févr: 2, fevr: 2, mars: 3, avr: 4, mai: 5, juin: 6, juil: 7, août: 8, aout: 8, sept: 9, déc: 12, // 프랑스어
}
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y < 100 ? 2000 + y : y}-${pad(m)}-${pad(d)}` : null)

/** 글자 한 덩어리에서 날짜 하나 → 'YYYY-MM-DD' */
export function parseDate(s: string): string | null {
  let m = /(20\d\d)[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})/.exec(s)
  if (m) return iso(+m[1], +m[2], +m[3])
  m = /\b(\d{1,2})[./-](\d{1,2})[./-](20\d\d|\d\d)\b/.exec(s) // 유럽식 일/월/년
  if (m) return iso(+m[3], +m[2], +m[1])
  m = /\b(\d{1,2})\s*([A-Za-zéû]{3,5})\.?\s*(20\d\d|\d\d)\b/.exec(s) // 24 Jan 2027, 24JAN27
  if (m && MONTHS[m[2].toLowerCase()]) return iso(+m[3], MONTHS[m[2].toLowerCase()], +m[1])
  m = /\b([A-Za-z]{3,5})\.?\s+(\d{1,2}),?\s+(20\d\d)\b/.exec(s) // Jan 24, 2027
  if (m && MONTHS[m[1].toLowerCase()]) return iso(+m[3], MONTHS[m[1].toLowerCase()], +m[2])
  return null
}

/** 'HH:mm' (오후 2:30, 14h30, 2:30 PM 도) */
export function parseTime(s: string): string | null {
  let m = /\b([01]?\d|2[0-3])\s*[:h]\s*([0-5]\d)\s*(am|pm|AM|PM)?/.exec(s)
  if (m) {
    let h = +m[1]
    if (m[3]?.toLowerCase() === 'pm' && h < 12) h += 12
    if (m[3]?.toLowerCase() === 'am' && h === 12) h = 0
    if (/오후/.test(s.slice(0, m.index)) && h < 12) h += 12
    return `${pad(h)}:${m[2]}`
  }
  return null
}

const CODE_LABEL =
  /(booking\s*(reference|ref\.?|number|no\.?|code)|reservation\s*(number|no\.?|code)|confirmation\s*(number|no\.?|code)?|record\s*locator|pnr|예약\s*번호|예약\s*코드|확인\s*번호|codice\s*(di\s*)?(prenotazione|biglietto)|n\.?\s*prenotazione|référence|numéro\s*de\s*réservation|buchungsnummer)/i

/** 예약번호가 아니라 라벨·설명인 글자 (대한항공 e-티켓의 "예약번호 (Booking Reference)" 처럼 괄호 안 설명) */
const NOT_CODE =
  /^(BOOKING|REFERENCE|RESERVATION|RESERVATIONS|CONFIRMATION|NUMBER|CODE|RECORD|LOCATOR|TICKET|ETICKET|ITINERARY|RECEIPT|PASSENGER|FLIGHT|AIRLINE|DEPARTURE|ARRIVAL|CODICE|PRENOTAZIONE|BIGLIETTO|NUMERO|REFERENCIA|BUCHUNGSNUMMER)$/

const codeTokens = (s: string) => [...s.matchAll(/[A-Z0-9][A-Z0-9-]{4,15}/gi)].map((m) => m[0].toUpperCase())

/** 예약번호: "Booking Reference: K7XQ2P" 같은 줄에서 라벨 뒤 글자 (라벨 글자 자체는 건너뜀) */
export function parseCode(lines: string[]): string | null {
  for (let i = 0; i < lines.length; i++) {
    const m = CODE_LABEL.exec(lines[i])
    if (!m) continue
    const after = lines[i].slice(m.index + m[0].length)
    for (const cand of [...codeTokens(after), ...codeTokens(lines[i + 1] ?? '')]) {
      if (NOT_CODE.test(cand)) continue
      if (/\d|^[A-Z]{5,8}$/.test(cand)) return cand
    }
  }
  return null
}

export type Suggest = { code?: string; date?: string; time?: string }

/** 여러 줄에서 제안 만들기. 날짜는 여행 기간 안(앞뒤 3일)인 것을 먼저 */
export function suggest(lines: string[], range?: { start: string; end: string }): Suggest {
  const out: Suggest = {}
  const code = parseCode(lines)
  if (code) out.code = code
  const dated = lines.map((l) => ({ l, d: parseDate(l) })).filter((x) => x.d) as Array<{ l: string; d: string }>
  const inRange = range ? dated.filter((x) => x.d >= shift(range.start, -3) && x.d <= shift(range.end, 3)) : dated
  const pick = inRange[0] ?? dated[0]
  if (pick) {
    out.date = pick.d
    // 같은 줄(없으면 다음 줄)의 시간
    const i = lines.indexOf(pick.l)
    const t = parseTime(pick.l.replace(/(20\d\d)[-./]\d{1,2}[-./]\d{1,2}/, '')) ?? (lines[i + 1] ? parseTime(lines[i + 1]) : null)
    if (t) out.time = t
  }
  if (!out.time) {
    for (const l of lines) {
      const t = parseTime(l)
      if (t) {
        out.time = t
        break
      }
    }
  }
  return out
}

function shift(date: string, n: number) {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
