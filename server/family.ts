// 가족용 보기 전용 페이지 (/family/<열쇠>): 로그인 없이 "지금 어디서 뭘 하는지"만 보는 화면.
// 보여 주는 것: 며칠째·도시, 현지 시각, 오늘 일정(지금 하는 것 표시), 날짜별 일정 제목·시간, (고르면) 숙소.
// 보여 주지 않는 것: 예약번호, 메모, 사진·파일, 경비, 준비물.
// 켜고 끄기는 앱의 더보기 → 가족에게 보여 주기. 끄거나 새 링크로 바꾸면 예전 링크는 바로 막혀요.
import { randomBytes } from 'node:crypto'
import { getMeta, setMeta } from './db.ts'
import { addDays, diffDays, localNow, type PlanData, type TripBundle } from './reminders.ts'
import { cityOf, pickTrip, zonedEpoch } from './widget.ts'
import { tzOfPlan, whereAt, type Where } from './where.ts'
import { DEFAULT_RULES, barKind, busySpans, dayNote, fmtClock, statusAt, type ContactRules, type Status } from './contact.ts'

export type FamilySettings = ContactRules & {
  enabled: boolean
  token: string
  showHotel: boolean
  showWx: boolean // 현지 날씨 보여 주기
  showStatus: boolean // 연락 상태(전화/문자) 보여 주기
  note: string // 오늘의 한마디
  noteAt: number
}
const DEFAULTS: FamilySettings = { enabled: false, token: '', showHotel: true, showWx: true, showStatus: true, note: '', noteAt: 0, ...DEFAULT_RULES }
export function familySettings(): FamilySettings {
  return { ...DEFAULTS, ...(getMeta<Partial<FamilySettings>>('family') ?? {}) }
}
export type FamilyPatch = Partial<Omit<FamilySettings, 'token' | 'noteAt'>> & { renew?: boolean }
export function updateFamily(p: FamilyPatch) {
  const cur = familySettings()
  const { renew, ...rest } = p
  const next: FamilySettings = { ...cur, ...rest }
  if ('note' in rest && rest.note !== cur.note) next.noteAt = Date.now()
  if (!next.token || renew) next.token = randomBytes(18).toString('base64url')
  setMeta('family', next)
  return next
}
export function familyOk(token: string) {
  const f = familySettings()
  return f.enabled && !!f.token && token.length === f.token.length && token === f.token
}

// ── 화면 ──────────────────────────────────────────────────
const SLOT: Record<string, [number, string]> = { am: [9 * 60, '오전'], pm: [13 * 60, '오후'], eve: [18 * 60, '저녁'] }
const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}
const startOf = (p: PlanData) => (p.time ? toMin(p.time) : p.slot && SLOT[p.slot] ? SLOT[p.slot][0] : 24 * 60 + 1)
/** 일정 시각: 한국 시각을 크게(main), 현지 시각은 작은 회색(sub). 한국에 있을 땐 그대로, 시간이 없으면 오전·오후·저녁만 */
function timeCell(b: TripBundle, p: PlanData, domestic: boolean): { main: string; sub: string; day: string } {
  if (!p.time) {
    const w = (p.slot && SLOT[p.slot]?.[1]) || ''
    return { main: w && !domestic ? `현지 ${w}` : w, sub: '', day: '' }
  }
  const min = toMin(p.time)
  const tz = tzOfPlan(b, p.date, min, domestic)
  if (!tz || tz === 'Asia/Seoul') return { main: fmtClock(min), sub: '', day: '' }
  const k = localNow('Asia/Seoul', new Date(zonedEpoch(p.date, min, tz)))
  const day = k.date > p.date ? '다음 날 ' : k.date < p.date ? '전날 ' : ''
  return { main: fmtClock(k.min), day: day.trim(), sub: `현지 ${fmtClock(min)}` }
}
const WD = ['일', '월', '화', '수', '목', '금', '토']
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))} (${WD[new Date(d + 'T00:00:00Z').getUTCDay()]})`
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const nl = (s: string) => esc(s).replace(/\n/g, '<br>')
const MOVE: Record<string, string> = { flight: '✈️ 비행기', train: '🚄 기차', bus: '🚌 버스', car: '🚗 차' }
const hourWord = (h: number) => (h === 0 ? '밤 12시' : h < 6 ? `새벽 ${h}시` : h < 12 ? `오전 ${h}시` : h === 12 ? '낮 12시' : h < 18 ? `오후 ${h - 12}시` : `저녁 ${h - 12}시`)

// ── 날씨 (open-meteo, 도시별로 30분 기억) ───────────────────
export type Wx = { now: number; code: number; min: number; max: number; rain: number }
const WX_LABEL = (c: number): [string, string] =>
  c === 0 ? ['☀️', '맑음'] : c <= 2 ? ['⛅', '구름 조금'] : c === 3 ? ['☁️', '흐림'] : c <= 48 ? ['🌫️', '안개'] : c <= 57 ? ['🌦️', '이슬비'] : c <= 67 ? ['🌧️', '비'] : c <= 77 ? ['❄️', '눈'] : c <= 82 ? ['🌦️', '소나기'] : c <= 86 ? ['🌨️', '눈 소나기'] : ['⛈️', '천둥번개']
const wxCache = new Map<string, { at: number; wx: Wx | null }>()
export async function fetchWeather(lat: number, lng: number): Promise<Wx | null> {
  const key = `${lat.toFixed(1)},${lng.toFixed(1)}`
  const hit = wxCache.get(key)
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.wx
  let wx: Wx | null = hit?.wx ?? null
  try {
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`,
      { signal: AbortSignal.timeout(6000) },
    )
    if (r.ok) {
      const j = (await r.json()) as { current: { temperature_2m: number; weather_code: number }; daily: { temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: number[] } }
      wx = { now: Math.round(j.current.temperature_2m), code: j.current.weather_code, max: Math.round(j.daily.temperature_2m_max[0]), min: Math.round(j.daily.temperature_2m_min[0]), rain: j.daily.precipitation_probability_max?.[0] ?? 0 }
    }
  } catch {
    /* 날씨는 못 가져오면 그 줄만 숨김 */
  }
  wxCache.set(key, { at: Date.now(), wx })
  return wx
}
/** 그 도시의 날씨 좌표: 그 도시 날의 일정·예약 중 좌표가 있는 첫 곳 */
export function cityPoint(b: TripBundle, city: string): { lat: number; lng: number } | null {
  const days: string[] = []
  for (let d = b.trip.start; d <= b.trip.end && days.length < 61; d = addDays(d, 1)) if (cityOf(b, d) === city) days.push(d)
  for (const p of b.plans) if (days.includes(p.date) && p.place?.lat != null && p.place.lng != null) return { lat: p.place.lat, lng: p.place.lng }
  for (const bk of b.bookings) if (days.includes(bk.date) && bk.place && (bk.place as { lat?: number }).lat != null) return { lat: (bk.place as { lat: number }).lat, lng: (bk.place as unknown as { lng: number }).lng }
  return null
}

function movingStatus(m: Extract<Where, { phase: 'moving' }>, at: Date): Status {
  const arrL = localNow(m.tz, new Date(m.arriveAt))
  const arrK = localNow('Asia/Seoul', new Date(m.arriveAt))
  const left = Math.max(0, Math.round((m.arriveAt - at.getTime()) / 60000))
  const hh = left >= 60 ? `${Math.floor(left / 60)}시간${left % 60 ? ` ${left % 60}분` : ''}` : `${left}분`
  const word = m.kind === 'flight' ? '비행기 타는 중이에요' : '이동 중이라 연락이 늦을 수 있어요'
  return {
    kind: m.kind === 'flight' ? 'flight' : 'move',
    icon: m.kind === 'flight' ? '✈️' : '🚄',
    title: word,
    sub: `${m.from} → ${m.to}\n도착 예정 현지 ${fmtClock(arrL.min)}${m.tz !== 'Asia/Seoul' ? ` (한국 ${fmtClock(arrK.min)})` : ''} · 약 ${hh} 남았어요\n${m.kind === 'flight' ? '도착하면 먼저 연락할게요' : '문자는 괜찮지만 전화는 끊길 수 있어요'}`,
  }
}

const BADGE: Record<string, string> = { ok: 'g', text: 'blue', busy: 'y', move: 'y', flight: 'r', sleep: 'z' }

export function familyHtml(bundles: TripBundle[], names: string[], set: FamilySettings, wx: Wx | null = null, at = new Date()) {
  const rules: ContactRules = set
  const seoul = localNow('Asia/Seoul', at)
  const pick = pickTrip(bundles, seoul.date)
  if (!pick) return page('여행 정보가 아직 없어요', '<p class="empty">아직 여행 정보가 없어요.</p>')
  const { b } = pick
  const t = b.trip
  const domestic = t.currency === 'KRW'
  // 지금 어디에? 비행기·기차 시간에 맞춰 도시·시간대를 정함 (server/where.ts)
  const W = whereAt(b, at, domestic)
  const z = { tz: W.tz, flag: W.country }
  const nowL = W.tz ? localNow(W.tz, at) : seoul
  const today = nowL.date
  const during = today >= t.start && today <= t.end
  const city = W.city
  const moving = W.phase === 'moving' ? W : null
  const couple = names.filter(Boolean).join(' ♥ ') || '우리'
  const nights = Math.max(0, diffDays(t.start, t.end))
  const route = [...new Set(t.cities ?? [])].join(' → ')
  const days: string[] = []
  for (let d = t.start; d <= t.end && days.length < 61; d = addDays(d, 1)) days.push(d)
  const hotelOf = (d: string) => b.bookings.find((x) => x.type === 'hotel' && x.date <= d && (x.endDate || x.date) > d)
  const plansOf = (d: string) => b.plans.filter((p) => p.date === d).sort((x, y) => startOf(x) - startOf(y))
  const abroad = !!z.tz && z.tz !== 'Asia/Seoul'
  const korea = localNow('Asia/Seoul', at)
  const tc = (p: PlanData) => timeCell(b, p, domestic)
  const tcText = (p: PlanData) => { const c = tc(p); return c.sub ? `한국 ${c.day ? `${c.day} ` : ''}${c.main} (${c.sub})` : c.main }
  const small = (p: PlanData) => { const c = tc(p); return c.sub ? `<small>${esc(c.day ? `${c.day} · ${c.sub}` : c.sub)}</small>` : '' }
  const skipTag = (p: PlanData) => (p.skip ? ` <span class="pill p-y">못 갔어요 · ${esc(SKIP_WORD[p.skip.reason] ?? SKIP_WORD.other)}</span>${p.skip.note ? `<small>${esc(p.skip.note)}</small>` : ''}` : '')
  const KIND_ICON = { flight: '✈️', train: '🚄', bus: '🚌', car: '🚗' } as const

  let head = ''
  if (during) {
    const list = plansOf(today)
    const timed = list.filter((p) => (p.time || p.slot) && !p.skip)
    const spans = busySpans(b, today, rules)
    const cur = [...timed].reverse().find((p) => startOf(p) <= nowL.min && !p.done && (p.time ? startOf(p) + 120 > nowL.min : true))
    const next = timed.find((p) => startOf(p) > nowL.min)
    const isDone = (p: PlanData) => p.done || !!p.skip || (p.time ? (p.endTime ? toMin(p.endTime) : startOf(p) + 60) <= nowL.min : false)
    const st: Status | null = !set.showStatus || !z.tz ? null : moving ? movingStatus(moving, at) : statusAt(b, today, nowL.min, rules)
    const shortSpan = (name: string) => spans.find((s) => s.title === name)

    const dayN = diffDays(t.start, today) + 1
    head = `<section class="hero">${
      moving
        ? `<p class="sm">지금 · ${dayN}일차</p><p class="big">${KIND_ICON[moving.kind]} 이동 중</p><p class="sm" style="font-size:15px;font-weight:700;color:var(--ink)">${esc(moving.from)} → ${esc(moving.to)}</p>`
        : `<p class="sm">지금 · ${dayN}일차${z.flag ? ` · ${z.flag}` : ''}</p><p class="big">${esc(city || '여행 중')}</p>`
    }
      <div class="clocks"><div><div class="sm">${moving ? `${esc(moving.to)} 현지 시각` : '현지 시각'}</div><div class="clk">${fmtClock(nowL.min)}</div></div>${abroad ? `<div><div class="sm">한국 시각</div><div class="clk sub">${korea.date !== nowL.date ? (korea.date > nowL.date ? '다음 날 ' : '전날 ') : ''}${fmtClock(korea.min)}</div></div>` : ''}</div>
      ${set.showWx && wx && !moving ? `<div class="wx"><span class="e">${WX_LABEL(wx.code)[0]}</span><div><div class="b">${WX_LABEL(wx.code)[1]} · ${wx.now}°</div><div class="sm">오늘 ${wx.min}° ~ ${wx.max}° · 비 ${wx.rain}%</div></div></div>` : ''}</section>`
    if (st) {
      head += `<section class="badge ${BADGE[st.kind]}"><span class="ic">${st.icon}</span><div><div class="bt">${esc(st.title)}</div><div class="bs">${nl(st.sub)}</div></div></section>`
      if (set.urgentOk && st.kind !== 'ok') head += `<p class="urgent">🚨 급한 일이면 시간 상관없이 전화 주세요. 계속 오면 확인할 수 있어요.</p>`
    }
    const noteFresh = set.note.trim() && Date.now() - set.noteAt < 36 * 3600_000
    if (noteFresh) head += `<section class="msg">💬 <b>오늘의 한마디</b><br>${nl(set.note.trim())}</section>`
    if (!moving && (cur || next)) {
      const tag = (p?: PlanData) => {
        const sp = p && shortSpan(p.title || p.place?.name || '일정')
        return sp ? `<span class="pill ${sp.kind === 'move' ? 'p-y' : 'p-y'}">${sp.kind === 'move' ? '이동' : '관람'} 중에는 전화 어려워요</span>` : ''
      }
      head += `<section class="card now">${cur ? `<p class="lab">지금 하는 일정</p><p class="now-t">${esc(cur.title || cur.place?.name)}</p><p class="sm">${esc(tcText(cur))}${cur.place?.name && cur.place.name !== cur.title ? ` · ${esc(cur.place.name)}` : ''}</p>` : ''}${next ? `<p class="lab" ${cur ? 'style="margin-top:12px"' : ''}>다음</p><p class="nx">${esc(tcText(next))} ${esc(next.title || next.place?.name)} ${tag(next)}</p>` : ''}</section>`
    }
    // 오늘 하루 흐름
    if (list.length) {
      head += `<section class="card"><p class="lab" style="margin-bottom:6px">오늘 하루${domestic ? '' : ' <span class="hint">한국 시각 · 작은 회색은 현지 시각</span>'}</p><div class="tl">${list
        .map((p) => `<div class="t">${esc(tc(p).main)}${small(p)}</div><div class="x${isDone(p) ? ' done' : p === cur ? ' cur' : ''}">${p === cur ? '<b>' : ''}${esc(p.title || p.place?.name)}${p === cur ? '</b>' : ''}${skipTag(p)}</div>`)
        .join('')}</div>${set.showStatus ? `<p class="sm" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--line)">📌 ${esc(dayNote(b, today, rules))}</p>` : ''}</section>`
    }
    // 한국 시간으로 연락하기 좋은 때
    if (set.showStatus && abroad) {
      const kd = korea.date
      const hours: Array<'sleep' | 'busy' | 'free' | 'text' | 'knight'> = []
      const locals: Array<{ date: string; min: number }> = []
      for (let h = 0; h < 24; h++) {
        const l = localNow(z.tz, new Date(zonedEpoch(kd, h * 60 + 30, 'Asia/Seoul')))
        locals.push(l)
        hours.push(h < 7 ? 'knight' : barKind(statusAt(b, l.date, l.min, rules))) // 한국이 새벽이면 전화하기 어려운 시간
      }
      const COL = { sleep: '#6b63b5', busy: '#d9a441', free: '#3b7a57', text: '#8a93b5', knight: '#b9b2a8' }
      const LAB = { sleep: '자는 중', busy: '바쁨', free: '가능', text: '문자', knight: '한국 새벽' }
      const runs: Array<{ k: keyof typeof COL; n: number }> = []
      hours.forEach((k) => (runs.length && runs[runs.length - 1].k === k ? runs[runs.length - 1].n++ : runs.push({ k, n: 1 })))
      // 한국 낮 8시~밤 11시 사이 "가능" 가장 긴 구간
      let best: [number, number] | null = null
      for (let h = 8; h < 23; ) {
        if (hours[h] !== 'free') { h++; continue }
        let e = h
        while (e < 23 && hours[e] === 'free') e++
        if (!best || e - h > best[1] - best[0]) best = [h, e]
        h = e
      }
      head += `<section class="card"><p class="lab" style="margin-bottom:2px">한국 시간으로 연락하기 좋은 때</p><p class="sm">오늘 (${esc(city)} 기준 · 한국이 ${Math.round((Date.parse(korea.date + 'T00:00:00Z') + korea.min * 60000 - (Date.parse(nowL.date + 'T00:00:00Z') + nowL.min * 60000)) / 3600000)}시간 빠름)</p>
        <div class="bar">${runs.map((r) => `<span style="flex:${r.n};background:${COL[r.k]}">${r.n >= 3 ? LAB[r.k] : ''}</span>`).join('')}</div><div class="hrs"><span>한국 0시</span><span>정오</span><span>밤 12시</span></div>
        ${best ? `<section class="badge g" style="margin:10px 0 0"><span class="ic">✅</span><div class="bs"><b>한국 ${hourWord(best[0])}~${hourWord(best[1]).replace(/^(저녁|오후|오전|낮|밤|새벽) /, '')}</b>가 연락하기 가장 좋아요<br>(현지 ${fmtClock(locals[best[0]].min)} ~ ${fmtClock(locals[best[1] - 1].min + 60)})</div></section>` : '<p class="sm" style="margin-top:8px">오늘은 전화하기 좋은 시간이 많지 않아요. 문자 부탁해요.</p>'}</section>`
    }
    // 내일 미리 보기
    const tomorrow = addDays(today, 1)
    if (tomorrow <= t.end && set.showStatus) {
      const sp = busySpans(b, tomorrow, rules)
      head += `<section class="card"><p class="lab" style="margin-bottom:4px">내일 미리 보기 · ${md(tomorrow)} ${esc(cityOf(b, tomorrow))}</p><p class="sm" style="color:var(--ink);font-size:14px">${
        sp.length ? `📌 ${esc(dayNote(b, tomorrow, rules).replace('오늘은', '내일은'))}` : '내일은 큰 일정이 없어서 비교적 연락이 편해요.'
      }</p></section>`
    }
  } else if (today < t.start) {
    head = `<section class="hero"><p class="sm">출발까지</p><p class="big">D-${diffDays(today, t.start)}</p><p class="sm">${md(t.start)} 출발</p></section>`
  } else {
    head = `<section class="hero"><p class="big">여행을 마쳤어요 💕</p><p class="sm">무사히 다녀왔어요</p></section>`
  }

  const dayHtml = days
    .map((d, i) => {
      const ps = plansOf(d)
      const h = set.showHotel ? hotelOf(d) : undefined
      const mv = b.bookings.filter((x) => MOVE[x.type] && x.date === d)
      const isToday = d === today
      const prev = i > 0 ? cityOf(b, days[i - 1]) : ''
      const c = cityOf(b, d)
      return `<details class="day${isToday ? ' today' : ''}" ${(during ? isToday : i === 0 && today < t.start) ? 'open' : ''}>
        <summary><span class="dn">${i + 1}일차</span> ${md(d)} <b>${esc(c)}</b>${prev && c && prev !== c ? ` <span class="mv">← ${esc(prev)}</span>` : ''}${isToday ? ' <span class="tg">오늘</span>' : ''}</summary>
        ${mv.map((x) => `<p class="row move">${MOVE[x.type]} ${esc(x.title)}${x.time ? ` · ${esc(x.time)}` : ''}</p>`).join('')}
        ${ps.length ? ps.map((p) => `<p class="row${p.done || p.skip ? ' done' : ''}"><span class="w">${esc(tc(p).main)}${small(p)}</span>${esc(p.title || p.place?.name)}${skipTag(p)}</p>`).join('') : '<p class="row empty">자유 시간</p>'}
        ${h ? `<p class="row hotel">🏨 ${esc(h.title)}${h.place?.address ? ` <span class="sm">${esc(h.place.address)}</span>` : ''}</p>` : ''}
      </details>`
    })
    .join('')

  const body = `<header><div class="logo">🎟️</div><h1>${esc(couple)}의 ${esc(t.name)}</h1><p class="sm">${md(t.start)} ~ ${md(t.end)} · ${nights}박 ${nights + 1}일${route ? ` · ${esc(route)}` : ''}</p></header>
    ${head}<h2>날짜별 일정${domestic ? '' : ' <span class="hint">한국 시각 · 작은 회색은 현지 시각</span>'}</h2>${dayHtml}
    <p class="foot">보기 전용 화면이에요 · 예약번호·경비 등은 보이지 않아요<br>5분마다 새로 고쳐져요</p>`
  return page(`${couple}의 ${t.name}`, body)
}

const SKIP_WORD: Record<string, string> = { sick: '몸이 안 좋아서', traffic: '길이 막혀서', closed: '휴무·마감', time: '시간이 부족해서', weather: '날씨 때문에', other: '사정이 생겨서' }

function page(title: string, body: string) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta http-equiv="refresh" content="300"><title>${esc(title)}</title>
<style>
:root{--bg:#f7f3ee;--card:#fff;--ink:#221c16;--sub:#6c6359;--line:#ece4da;--ac:#b4513a;--acs:#f6e6de}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;padding:24px 16px 40px;max-width:560px;margin:0 auto;line-height:1.5}
header{text-align:center;margin-bottom:16px}.logo{font-size:34px}h1{font-size:21px;margin:6px 0 2px}h2{font-size:15px;color:var(--sub);margin:22px 4px 8px}
.sm{font-size:13px;color:var(--sub);margin:0}.b{font-weight:800}
.hero{background:var(--card);border-radius:22px;padding:18px;text-align:center;box-shadow:0 2px 12px #3c281412;margin-bottom:10px}
.big{font-size:30px;font-weight:900;color:var(--ac);margin:2px 0}.clocks{display:flex;justify-content:center;gap:22px;margin-top:6px}.clk{font-size:21px;font-weight:800}.clk.sub{color:var(--sub)}
.wx{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line);text-align:left}.wx .e{font-size:30px}
.badge{display:flex;align-items:center;gap:12px;border-radius:18px;padding:14px 15px;margin-bottom:10px}.badge .ic{font-size:27px}.badge .bt{font-weight:800;font-size:16px}.badge .bs{font-size:13.5px;line-height:1.5;margin-top:2px}
.g{background:#e3f0e8;color:#1f5a3a}.y{background:#fbf0dc;color:#7a5210}.r{background:#fdecea;color:#8e2a20}.z{background:#e9e6f4;color:#3f3a78}.blue{background:#eef1f7;color:#31405f}
.urgent{margin:-2px 4px 10px;font-size:12.5px;color:#8e2a20}.msg{background:#fff8e8;border:1px dashed #e1c37a;border-radius:16px;padding:12px 14px;font-size:14.5px;margin-bottom:10px}
.card{background:var(--card);border-radius:20px;padding:15px;margin-bottom:10px;box-shadow:0 2px 12px #3c281412}
.now{border:2px solid var(--ac)}.lab{font-size:12.5px;font-weight:700;color:var(--ac);margin:0}.now-t{font-size:20px;font-weight:800;margin:2px 0}.nx{font-weight:700;margin:2px 0}
.pill{display:inline-block;font-size:11.5px;font-weight:700;border-radius:99px;padding:2px 8px;margin-left:4px}.p-y{background:#fbf0dc;color:#b7791f}
.tl{display:grid;grid-template-columns:142px 1fr;font-size:14px}.tl .t{white-space:nowrap}.tl .t small,.row .w small{display:block;font-size:11.5px;font-weight:500;color:#a1978b;margin-top:-1px}.hint{font-size:11.5px;font-weight:500;color:#a1978b;margin-left:4px}.tl .t{color:var(--sub);font-weight:700;padding:6px 0}.tl .x{padding:6px 0 6px 14px;border-left:2px solid var(--line);position:relative}
.tl .x:before{content:'';position:absolute;left:-6px;top:11px;width:10px;height:10px;border-radius:50%;background:#d8cfc3}.tl .cur:before{background:var(--ac);box-shadow:0 0 0 4px var(--acs)}.tl .done{color:#a1978b;text-decoration:line-through}.tl .done:before{background:#3b7a57}
.bar{display:flex;height:26px;border-radius:9px;overflow:hidden;margin:8px 0 4px;font-size:10.5px;font-weight:700;color:#fff}.bar span{display:grid;place-items:center}.hrs{display:flex;justify-content:space-between;font-size:10.5px;color:#a1978b}
.day{background:var(--card);border-radius:16px;margin-bottom:8px;padding:0 14px;box-shadow:0 1px 6px #3c28140d}.day.today{outline:2px solid var(--ac)}
summary{padding:12px 0;font-size:15px;cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}.dn{color:var(--sub);font-size:13px;margin-right:4px}
.mv{color:var(--sub);font-size:12.5px}.tg{background:var(--ac);color:#fff;font-size:11.5px;font-weight:700;border-radius:8px;padding:2px 7px;margin-left:4px}
.row{margin:0;padding:7px 0;border-top:1px solid var(--line);font-size:14.5px;display:flex;gap:10px;align-items:flex-start}.row .w{flex:none;width:136px;color:var(--sub);font-weight:700}.row:last-child{padding-bottom:12px}
.done{color:#a1978b;text-decoration:line-through}.move{color:#1f7f86;font-weight:700}.hotel{color:#5b4fa3}.empty{color:#a1978b}.foot{text-align:center;color:#a1978b;font-size:12px;margin-top:22px}
</style></head><body>${body}</body></html>`
}
