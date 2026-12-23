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

/** 6자리지만 예약번호가 아닌 흔한 낱말 (글자로만 된 예약번호와 헷갈리는 것) */
const COMMON_WORD =
  /^(KOREAN|KOREA|AIRWAYS|AIRLINES|AIRFRANCE|FRANCE|ITALY|TRAVEL|AGENCY|OFFICE|NOTICE|STATUS|TICKETS|ISSUED|PLACE|TOTAL|AMOUNT|CREDIT|PAYMENT|ECONOMY|PRESTIGE|BUSINESS|FIRST|CLASS|SEOUL|INCHEON|MILAN|MILANO|MALPENSA|PARIS|VENICE|VENEZIA|FLORENCE|FIRENZE|ADULT|CHILD|INFANT|MEMBER|SKYPASS|NAME|FARE|BASIS|TERMINAL|OPERATED|CONFIRMED|DATE|SEAT|BAGGAGE|CHECK|VALID)$/
const LABEL_WORD = /^(PNR|REFERENCE|REF|NUMBER|NO|CODE|LOCATOR|BOOKING|RESERVATION|CONFIRMATION|NAME)$/i
/** 항공 서류처럼 보이는 글 → 영문·숫자 6자리를 먼저 찾음 */
const AIRLINE = /e-?ticket|항공권|항공|airline|air france|flight|passenger|korean air|탑승/i

/** 승객 이름(성/이름 + MR·MS)을 지운 줄과, 지운 이름 낱말들 */
function dropNames(line: string): { text: string; names: string[] } {
  const names: string[] = []
  const cut = (all: string, last: string, first: string) => {
    if (LABEL_WORD.test(last)) return all // "PNR/ABCDEF"
    names.push(...`${last} ${first}`.toUpperCase().split(/[\s-]+/))
    return ' '
  }
  const text = line
    .replace(/\b([A-Z]+)\s*\/\s*([A-Z]+(?:[ -][A-Z]+){0,2}?)\s*\b(?:MR|MRS|MS|MISS|MSTR)\b\.?/gi, cut)
    .replace(/\b([A-Z]+)\s*\/\s*([A-Z]+)\b/g, cut)
    .replace(/\b(?:MR|MRS|MS|MISS|MSTR)\b\.?/g, ' ')
  return { text, names }
}

type Cand = { code: string; score: number }
/** 이 점수부터는 "항공 예약번호 모양이 확실한 값" */
const STRONG = 20

/** 글자 한 줄에서 예약번호 후보. sameLine = 라벨과 같은 줄 */
function candidates(text: string, names: Set<string>, sameLine: boolean): Cand[] {
  const out: Cand[] = []
  for (const m of text.matchAll(/[A-Z0-9][A-Z0-9-]{4,15}/gi)) {
    const code = m[0].toUpperCase()
    if (NOT_CODE.test(code) || COMMON_WORD.test(code) || names.has(code)) continue
    if (/^\d{1,2}(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{2}|\d{4})?$/.test(code)) continue // 24JAN27
    if (/^\d{3}-?\d{10}$/.test(code) || /^[A-Z]{2}\d{9,12}$/.test(code)) continue // 항공권번호, 회원번호
    const digit = /\d/.test(code)
    if (!digit && (m[0] !== code || !/^[A-Z]{5,8}$/.test(code))) continue // 글자로만 된 것은 대문자일 때만
    // 그 줄에 이 글자뿐이거나 라벨 바로 뒤
    const alone = !/[A-Z0-9]/i.test(text.slice(0, m.index)) && (sameLine || !/[A-Z0-9]/i.test(text.slice(m.index + m[0].length)))
    const flight = /^[A-Z]{2}\d{3,4}$/.test(code) // KE0927 (예약번호일 수도 있어 빼지는 않고 뒤로)
    let score = digit ? 10 : 5
    if (/^[A-Z0-9]{6}$/.test(code) && /[A-Z]/.test(code) && !flight) score = digit || alone ? 30 : 25
    if (flight) score = 7
    out.push({ code, score })
  }
  return out
}

/** PDF 하나의 예약번호 후보를 점수 높은 순으로 */
function codeCandidates(lines: string[]): Cand[] {
  const cleaned = lines.map(dropNames)
  const names = new Set(cleaned.flatMap((c) => c.names))
  const airline = AIRLINE.test(lines.join('\n'))
  const out: Cand[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = CODE_LABEL.exec(cleaned[i].text)
    if (!m) continue
    const after = cleaned[i].text.slice(m.index + m[0].length)
    const same = candidates(after, names, true)
    if (!airline) {
      // 숙소·기차 등: 번호 모양이 제각각이라 라벨에서 가장 가까운 값
      const next = candidates(cleaned[i + 1]?.text ?? '', names, false)
      const list = [...same, ...next]
      const hit = same.find((c) => c.score >= 7) ?? list.find((c) => c.score >= 7) ?? list[0]
      if (hit) out.push({ code: hit.code, score: STRONG })
      continue
    }
    // 항공: 라벨이 한 줄에 모이고 값이 아래에 오기도 해서 네 줄 아래까지 봄 (가까울수록 먼저)
    out.push(...same)
    for (let k = 1; k <= 4; k++) out.push(...candidates(cleaned[i + k]?.text ?? '', names, false).map((c) => ({ ...c, score: c.score - k })))
  }
  return out.sort((a, b) => b.score - a.score)
}

/** 예약번호: 라벨("예약번호", "Booking Reference" 등) 근처에서 찾음. 승객 이름·항공권번호·날짜는 뺌 */
export function parseCode(lines: string[]): string | null {
  return codeCandidates(lines)[0]?.code ?? null
}

/** PDF 여러 개: 모양이 확실한 값 중에서 여러 파일에 공통으로 나오는 것을 먼저 */
export function parseCodeFiles(files: string[][]): string | null {
  const words = files.map((lines) => new Set(lines.join(' ').toUpperCase().match(/[A-Z0-9][A-Z0-9-]*/g) ?? []))
  const ranked = files.flatMap(codeCandidates).map((c) => ({ ...c, strong: c.score >= STRONG, count: words.filter((w) => w.has(c.code)).length }))
  ranked.sort((a, b) => Number(b.strong) - Number(a.strong) || b.count - a.count || b.score - a.score)
  return ranked[0]?.code ?? null
}

export type Suggest = { code?: string; date?: string; time?: string }

/** 여행 날짜가 아니라 서류를 만든·결제한 날이 적힌 줄 */
const ISSUED = /발행|발권|결제|승인|issued|issue date|date of issue|payment|paid on|printed/i

/** PDF들(파일마다 줄 목록)에서 제안 만들기. 날짜는 여행 기간 안(앞뒤 3일)인 것만 (발행일을 잘못 넣지 않게) */
export function suggest(files: string[][], range?: { start: string; end: string }): Suggest {
  const out: Suggest = {}
  const lines = files.flat().filter((l) => !ISSUED.test(l))
  const code = parseCodeFiles(files)
  if (code) out.code = code
  const dated = lines.map((l) => ({ l, d: parseDate(l) })).filter((x) => x.d) as Array<{ l: string; d: string }>
  const inRange = range ? dated.filter((x) => x.d >= shift(range.start, -3) && x.d <= shift(range.end, 3)) : dated
  const pick = inRange[0]
  if (pick) {
    out.date = pick.d
    // 같은 줄(없으면 다음 줄)의 시간
    const i = lines.indexOf(pick.l)
    const t = parseTime(pick.l.replace(/(20\d\d)[-./]\d{1,2}[-./]\d{1,2}/, '')) ?? (lines[i + 1] ? parseTime(lines[i + 1]) : null)
    if (t) out.time = t
  }
  // 날짜가 여행 기간 밖의 것뿐이면 그 옆의 시간도 여행 시간이 아닐 수 있어 제안하지 않음
  if (!out.time && (pick || !dated.length)) {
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
