// "보여 주기" 카드의 나라 말 판단과, 현지 말 이름을 미리 받아 둘 장소 고르기 (화면과 상관없는 부분)
import type { Place } from './types'

export type Lang = { code: string; flag: string; name: string; ask: string }
export const LANGS: Record<string, Lang> = {
  it: { code: 'it', flag: '🇮🇹', name: '이탈리아어', ask: 'Per favore, mi porti a:' },
  fr: { code: 'fr', flag: '🇫🇷', name: '프랑스어', ask: "S'il vous plaît, emmenez-moi à :" },
  es: { code: 'es', flag: '🇪🇸', name: '스페인어', ask: 'Por favor, lléveme a:' },
  de: { code: 'de', flag: '🇩🇪', name: '독일어', ask: 'Bitte bringen Sie mich zu:' },
  ja: { code: 'ja', flag: '🇯🇵', name: '일본어', ask: 'ここまでお願いします：' },
  en: { code: 'en', flag: '🌐', name: '영어', ask: 'Please take me to:' },
}
const KO: Lang = { code: 'ko', flag: '🇰🇷', name: '한국어', ask: '여기로 가 주세요:' }
/** 낱말 전체가 맞을 때만 ("Promenade" 안의 rome, "Venice" 안의 nice 는 아님) */
const words = (latin: string, local: string) => new RegExp(`(?<!\\p{L})(?:${latin})(?!\\p{L})|${local}`, 'giu')
const CITY_LANG: Array<[RegExp, string]> = [
  [words('italia|italy|milan|milano|firenze|florence|venezia|venice|roma|rome|napoli|como|verona|pisa', '이탈리아|밀라노|피렌체|베니스|베네치아|로마|나폴리|코모|베로나|피사'), 'it'],
  [words('france|paris|nice|lyon|marseille', '프랑스|파리|니스|리옹|마르세유'), 'fr'],
  [words('españa|spain|madrid|barcelona|sevilla', '스페인|마드리드|바르셀로나|세비야'), 'es'],
  [words('deutschland|germany|münchen|munich|berlin|frankfurt|wien|vienna|österreich|austria|zürich|zurich', '독일|뮌헨|베를린|프랑크푸르트|비엔나|취리히'), 'de'],
  [words('japan|tokyo|osaka|kyoto', '日本|東京|도쿄|大阪|오사카|京都|교토'), 'ja'],
]
const KOREA = /대한민국|한국|인천|김포|서울|(?<!\p{L})(korea|incheon|seoul)(?!\p{L})/iu
/** 좌표로 나라 짐작 (대략적인 사각형: 한국·이탈리아·프랑스) */
const inBox = (p: Place, [s, w, n, e]: [number, number, number, number]) => p.lat != null && p.lng != null && p.lat >= s && p.lat <= n && p.lng >= w && p.lng <= e
/** 장소가 있는 나라의 말: 주소 글자 → 좌표 → 이름 → 그날 머무는 도시 순으로 판단 (한국 안이면 한국어) */
export function langForPlace(place: Place, city?: string): Lang {
  if (KOREA.test(place.address ?? '') || inBox(place, [33, 124.5, 38.7, 131])) return KO
  const byAddr = langFor(place.address)
  if (byAddr !== LANGS.en) return byAddr
  if (inBox(place, [35.4, 6.6, 47.1, 18.6])) return LANGS.it
  if (inBox(place, [41.2, -5.2, 51.2, 9.6])) return LANGS.fr
  if (place.lat == null && KOREA.test(place.name)) return KO // 위치 없이 "인천공항"이라고만 적은 곳
  const byName = langFor(place.name)
  return byName !== LANGS.en ? byName : langFor(city)
}
/** 글자 속 도시·나라 이름으로 판단. 여러 개면 맨 뒤 것 (주소는 "Rue de Rome, Paris"처럼 도시가 뒤에 옴) */
export function langFor(...hints: Array<string | undefined>): Lang {
  const text = hints.filter(Boolean).join(' ')
  let best = LANGS.en
  let at = -1
  for (const [re, code] of CITY_LANG) for (const m of text.matchAll(re)) if (m.index > at) [best, at] = [LANGS[code], m.index]
  return best
}

/** 예약 장소가 있는 도시를 알아볼 날짜. 숙소는 마지막 밤 (체크인 날은 도시를 옮기는 날이라 앞 도시로 적혀 있을 수 있음) */
export function cityDate(b: { type?: string; date: string; endDate?: string }): string {
  if (b.type !== 'hotel' || !b.endDate || b.endDate <= b.date) return b.date
  const d = new Date(b.endDate + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

const HANGUL = /[\uac00-\ud7a3]/
export const isHangul = (s?: string) => HANGUL.test(s ?? '')
/** 현지 말 이름·주소를 받아 올 열쇠. 한국어로 적었거나 주소가 없는 곳만. 받을 수 없으면(위치 없음·한국) 빈 글자 */
export function localNameKey(place: Place | null | undefined, city?: string): string {
  if (!place || place.lat == null || place.lng == null || (place.address && !isHangul(place.name + place.address))) return ''
  const { code } = langForPlace(place, city)
  return code === 'ko' || code === 'en' ? '' : `${place.lat.toFixed(5)},${place.lng.toFixed(5)},${code}`
}

export type Wanted = { key: string; lat: number; lng: number; lang: string }
/** 일정·예약 가운데 현지 말 이름이 필요한 장소 (같은 장소는 한 번만) */
export function wantedLocalNames(list: Array<{ place?: Place | null; city?: string }>): Wanted[] {
  const out = new Map<string, Wanted>()
  for (const { place, city } of list) {
    const key = localNameKey(place, city)
    if (key) out.set(key, { key, lat: place!.lat!, lng: place!.lng!, lang: key.split(',')[2] })
  }
  return [...out.values()]
}

export type SavedName = { name: string; address: string; at: number }
/** 저장해 둔 것을 그대로 써도 되는지. 이름을 못 찾았던 곳은 일주일 뒤 다시 시도 */
export const isSaved = (s: SavedName | undefined, now: number) => !!s && (!!(s.name || s.address) || now - s.at < 7 * 86400_000)
