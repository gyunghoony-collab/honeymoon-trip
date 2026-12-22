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
const CITY_LANG: Array<[RegExp, string]> = [
  [/italia|italy|milan|milano|밀라노|firenze|florence|피렌체|venezia|venice|베니스|베네치아|roma|rome|로마|napoli|나폴리|como|코모|verona|베로나|pisa|피사/i, 'it'],
  [/france|paris|파리|nice|니스|lyon|리옹|marseille|마르세유/i, 'fr'],
  [/españa|spain|madrid|마드리드|barcelona|바르셀로나|sevilla|세비야/i, 'es'],
  [/deutschland|germany|münchen|munich|뮌헨|berlin|베를린|frankfurt|프랑크푸르트|wien|vienna|비엔나|österreich|austria|zürich|zurich|취리히/i, 'de'],
  [/japan|日本|tokyo|東京|도쿄|osaka|大阪|오사카|kyoto|교토/i, 'ja'],
]
/** 좌표로 나라 짐작 (대략적인 사각형: 한국·이탈리아·프랑스) */
const inBox = (p: Place, [s, w, n, e]: [number, number, number, number]) => p.lat != null && p.lng != null && p.lat >= s && p.lat <= n && p.lng >= w && p.lng <= e
/** 장소가 있는 나라의 말: 주소 글자 → 좌표 → 일정 도시 순으로 판단 (한국 안이면 한국어) */
export function langForPlace(place: Place, city?: string): Lang {
  if (/대한민국|south korea|korea/i.test(place.address ?? '') || inBox(place, [33, 124.5, 38.7, 131])) return KO
  const byAddr = langFor(place.address)
  if (byAddr !== LANGS.en) return byAddr
  if (inBox(place, [35.4, 6.6, 47.1, 18.6])) return LANGS.it
  if (inBox(place, [41.2, -5.2, 51.2, 9.6])) return LANGS.fr
  return langFor(city, place.name)
}
export function langFor(...hints: Array<string | undefined>): Lang {
  const text = hints.filter(Boolean).join(' ')
  for (const [re, code] of CITY_LANG) if (re.test(text)) return LANGS[code]
  return LANGS.en
}

const HANGUL = /[\uac00-\ud7a3]/
/** 현지 말 이름을 받아 올 열쇠. 받을 필요가 없으면(현지 말로 적음·위치 없음·한국) 빈 글자 */
export function localNameKey(place: Place | null | undefined, city?: string): string {
  if (!place || place.lat == null || place.lng == null || !HANGUL.test(`${place.name}${place.address ?? ''}`)) return ''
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
