// 가족용 보기 전용 페이지 (/family/<열쇠>): 부모님이 로그인 없이 "지금 어디서 뭘 하는지"만 보는 화면.
// 보여 주는 것: 며칠째·도시, 현지 시각, 오늘 일정(지금 하는 것 표시), 날짜별 일정 제목·시간, (고르면) 숙소.
// 보여 주지 않는 것: 예약번호, 메모, 사진·파일, 경비, 준비물.
// 켜고 끄기는 앱의 더보기 → 가족에게 보여 주기. 끄거나 새 링크로 바꾸면 예전 링크는 바로 막혀요.
import { randomBytes } from 'node:crypto'
import { getMeta, setMeta } from './db.ts'
import { addDays, diffDays, localNow, type PlanData, type TripBundle } from './reminders.ts'
import { cityOf, pickTrip } from './widget.ts'

export type FamilySettings = { enabled: boolean; token: string; showHotel: boolean }
export function familySettings(): FamilySettings {
  return getMeta<FamilySettings>('family') ?? { enabled: false, token: '', showHotel: true }
}
export function updateFamily(p: { enabled?: boolean; showHotel?: boolean; renew?: boolean }) {
  const cur = familySettings()
  const next = { ...cur, ...('enabled' in p && p.enabled != null ? { enabled: p.enabled } : {}), ...('showHotel' in p && p.showHotel != null ? { showHotel: p.showHotel } : {}) }
  if (!next.token || p.renew) next.token = randomBytes(18).toString('base64url')
  setMeta('family', next)
  return next
}
export function familyOk(token: string) {
  const f = familySettings()
  return f.enabled && !!f.token && token.length === f.token.length && token === f.token
}

// ── 화면 ──────────────────────────────────────────────────
const TZ: Array<[RegExp, string, string]> = [
  [/italia|italy|milan|milano|밀라노|firenze|florence|피렌체|venezia|venice|베니스|베네치아|roma|rome|로마|napoli|나폴리|como|코모|verona|베로나|pisa|피사/i, 'Europe/Rome', '🇮🇹'],
  [/france|paris|파리|nice|니스|lyon|리옹|marseille|마르세유/i, 'Europe/Paris', '🇫🇷'],
  [/españa|spain|madrid|마드리드|barcelona|바르셀로나|sevilla|세비야/i, 'Europe/Madrid', '🇪🇸'],
  [/münchen|munich|뮌헨|berlin|베를린|frankfurt|프랑크푸르트/i, 'Europe/Berlin', '🇩🇪'],
  [/london|런던/i, 'Europe/London', '🇬🇧'],
  [/zürich|zurich|취리히|interlaken|인터라켄/i, 'Europe/Zurich', '🇨🇭'],
  [/wien|vienna|비엔나|빈/i, 'Europe/Vienna', '🇦🇹'],
  [/tokyo|도쿄|osaka|오사카|kyoto|교토|fukuoka|후쿠오카/i, 'Asia/Tokyo', '🇯🇵'],
  [/인천|서울|incheon|seoul/i, 'Asia/Seoul', '🇰🇷'],
]
function zoneOf(city: string, domestic: boolean): { tz: string; flag: string } {
  if (domestic) return { tz: 'Asia/Seoul', flag: '' }
  const hit = TZ.find(([re]) => re.test(city))
  return hit ? { tz: hit[1], flag: hit[2] } : { tz: '', flag: '' }
}

const SLOT: Record<string, [number, string]> = { am: [9 * 60, '오전'], pm: [13 * 60, '오후'], eve: [18 * 60, '저녁'] }
const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}
const startOf = (p: PlanData) => (p.time ? toMin(p.time) : p.slot && SLOT[p.slot] ? SLOT[p.slot][0] : 24 * 60 + 1)
const whenOf = (p: PlanData) => p.time || (p.slot && SLOT[p.slot]?.[1]) || ''
const WD = ['일', '월', '화', '수', '목', '금', '토']
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))} (${WD[new Date(d + 'T00:00:00Z').getUTCDay()]})`
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const hm = (min: number) => {
  const h = Math.floor(min / 60), m = min % 60
  return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')}`
}
const MOVE: Record<string, string> = { flight: '✈️ 비행기', train: '🚄 기차', bus: '🚌 버스', car: '🚗 차' }

export function familyHtml(bundles: TripBundle[], names: string[], showHotel: boolean, at = new Date()) {
  const seoul = localNow('Asia/Seoul', at)
  const pick = pickTrip(bundles, seoul.date)
  if (!pick) return page('여행 정보가 아직 없어요', '<p class="empty">아직 여행 정보가 없어요.</p>')
  const { b } = pick
  const t = b.trip
  const domestic = t.currency === 'KRW'
  // 여행지 시간 기준 "오늘"
  const z0 = zoneOf(cityOf(b, seoul.date) || t.cities?.[0] || '', domestic)
  const local = z0.tz ? localNow(z0.tz, at) : seoul
  const today = local.date
  const during = today >= t.start && today <= t.end
  const city = cityOf(b, today)
  const z = zoneOf(city, domestic)
  const nowL = z.tz ? localNow(z.tz, at) : local
  const couple = names.filter(Boolean).join(' ♥ ') || '우리'
  const nights = Math.max(0, diffDays(t.start, t.end))
  const route = [...new Set(t.cities ?? [])].join(' → ')
  const days: string[] = []
  for (let d = t.start; d <= t.end && days.length < 61; d = addDays(d, 1)) days.push(d)
  const hotelOf = (d: string) => b.bookings.find((x) => x.type === 'hotel' && x.date <= d && (x.endDate || x.date) > d)
  const plansOf = (d: string) => b.plans.filter((p) => p.date === d).sort((x, y) => startOf(x) - startOf(y) || ((x as { order?: number }).order ?? 0) - ((y as { order?: number }).order ?? 0))

  let head = ''
  if (during) {
    const list = plansOf(today)
    const timed = list.filter((p) => p.time || p.slot)
    const cur = [...timed].reverse().find((p) => startOf(p) <= nowL.min)
    const next = timed.find((p) => startOf(p) > nowL.min)
    const korea = localNow('Asia/Seoul', at)
    head = `<section class="hero"><p class="sm">지금</p><p class="big">${diffDays(t.start, today) + 1}일차 · ${esc(city || '여행 중')} ${z.flag}</p>
      ${z.tz && z.tz !== 'Asia/Seoul' ? `<p class="sm">현지 시각 ${hm(nowL.min)} (한국 ${korea.date !== nowL.date ? (korea.date > nowL.date ? '다음 날 ' : '전날 ') : ''}${hm(korea.min)})</p>` : ''}</section>
      ${cur || next ? `<section class="card now">${cur ? `<p class="lab">지금 하는 일정</p><p class="now-t">${esc(cur.title || cur.place?.name)}</p><p class="sm">${esc(whenOf(cur))}${cur.place?.name && cur.place.name !== cur.title ? ` · ${esc(cur.place.name)}` : ''}</p>` : ''}
      ${next ? `<p class="lab" ${cur ? 'style="margin-top:12px"' : ''}>다음</p><p class="nx">${esc(whenOf(next))} ${esc(next.title || next.place?.name)}</p>` : ''}</section>` : ''}`
  } else if (today < t.start) {
    head = `<section class="hero"><p class="sm">출발까지</p><p class="big">D-${diffDays(today, t.start)}</p><p class="sm">${md(t.start)} 출발</p></section>`
  } else {
    head = `<section class="hero"><p class="big">여행을 마쳤어요 💕</p><p class="sm">무사히 다녀왔어요</p></section>`
  }

  const dayHtml = days
    .map((d, i) => {
      const ps = plansOf(d)
      const h = showHotel ? hotelOf(d) : undefined
      const mv = b.bookings.filter((x) => MOVE[x.type] && x.date === d)
      const isToday = d === today
      const prev = i > 0 ? cityOf(b, days[i - 1]) : ''
      const c = cityOf(b, d)
      return `<details class="day${isToday ? ' today' : ''}" ${isToday || (!during && i === 0) ? 'open' : ''}>
        <summary><span class="dn">${i + 1}일차</span> ${md(d)} <b>${esc(c)}</b>${prev && c && prev !== c ? ` <span class="mv">← ${esc(prev)}</span>` : ''}${isToday ? ' <span class="tg">오늘</span>' : ''}</summary>
        ${mv.map((x) => `<p class="row move">${MOVE[x.type]} ${esc(x.title)}${x.time ? ` · ${esc(x.time)}` : ''}</p>`).join('')}
        ${ps.length ? ps.map((p) => `<p class="row${p.done ? ' done' : ''}"><span class="w">${esc(whenOf(p))}</span>${esc(p.title || p.place?.name)}</p>`).join('') : '<p class="row empty">자유 시간</p>'}
        ${h ? `<p class="row hotel">🏨 ${esc(h.title)}${h.place?.address ? ` <span class="sm">${esc(h.place.address)}</span>` : ''}</p>` : ''}
      </details>`
    })
    .join('')

  const body = `<header><div class="logo">🎟️</div><h1>${esc(couple)}의 ${esc(t.name)}</h1><p class="sm">${md(t.start)} ~ ${md(t.end)} · ${nights}박 ${nights + 1}일${route ? ` · ${esc(route)}` : ''}</p></header>
    ${head}<h2>날짜별 일정</h2>${dayHtml}
    <p class="foot">보기 전용 화면이에요 · 예약번호·경비 등은 보이지 않아요<br>5분마다 새로 고쳐져요</p>`
  return page(`${couple}의 ${t.name}`, body)
}

function page(title: string, body: string) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta http-equiv="refresh" content="300"><title>${esc(title)}</title>
<style>
:root{--bg:#f7f3ee;--card:#fff;--ink:#221c16;--sub:#6c6359;--line:#ece4da;--ac:#b4513a;--acs:#f6e6de}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;padding:24px 16px 40px;max-width:560px;margin:0 auto;line-height:1.5}
header{text-align:center;margin-bottom:16px}.logo{font-size:34px}h1{font-size:21px;margin:6px 0 2px}h2{font-size:15px;color:var(--sub);margin:22px 4px 8px}
.sm{font-size:13px;color:var(--sub);margin:0}.hero{background:var(--card);border-radius:22px;padding:18px;text-align:center;box-shadow:0 2px 12px #3c281412}
.big{font-size:30px;font-weight:900;color:var(--ac);margin:2px 0}.card{background:var(--card);border-radius:20px;padding:16px;margin-top:10px;box-shadow:0 2px 12px #3c281412}
.now{border:2px solid var(--ac)}.lab{font-size:12.5px;font-weight:700;color:var(--ac);margin:0}.now-t{font-size:20px;font-weight:800;margin:2px 0}.nx{font-weight:700;margin:2px 0}
.day{background:var(--card);border-radius:16px;margin-bottom:8px;padding:0 14px;box-shadow:0 1px 6px #3c28140d}.day.today{outline:2px solid var(--ac)}
summary{padding:12px 0;font-size:15px;cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}.dn{color:var(--sub);font-size:13px;margin-right:4px}
.mv{color:var(--sub);font-size:12.5px}.tg{background:var(--ac);color:#fff;font-size:11.5px;font-weight:700;border-radius:8px;padding:2px 7px;margin-left:4px}
.row{margin:0;padding:7px 0;border-top:1px solid var(--line);font-size:14.5px}.row .w{display:inline-block;min-width:52px;color:var(--sub);font-weight:700}.row:last-child{padding-bottom:12px}
.done{color:#a1978b;text-decoration:line-through}.move{color:#1f7f86;font-weight:700}.hotel{color:#5b4fa3}.empty{color:#a1978b}.foot{text-align:center;color:#a1978b;font-size:12px;margin-top:22px}
</style></head><body>${body}</body></html>`
}
