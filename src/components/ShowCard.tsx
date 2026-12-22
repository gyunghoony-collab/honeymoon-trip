// "보여 주기" 카드: 택시 기사·현지 사람에게 휴대폰을 내밀 때 쓰는 큰 글씨 주소 화면.
// 그 나라 말로 "여기로 가 주세요" + 장소 이름·주소·전화. 보는 동안 화면이 꺼지지 않게 해요.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Navigation, X } from 'lucide-react'
import { useBackHandler } from '../lib/back'
import { api } from '../lib/api'
import { directionsUrl } from '../lib/labels'
import type { Place } from '../lib/types'

type Lang = { code: string; flag: string; name: string; ask: string }
const LANGS: Record<string, Lang> = {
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
/** 이름·주소가 한국어로만 적혀 있고 외국 장소면, 그 나라 말 이름·주소를 서버에서 받아 옵니다 (실패하면 적어 둔 그대로 보여 줌) */
function useLocalName(place: Place | null, lang: Lang) {
  const [res, setRes] = useState<{ key: string; name: string; address: string } | null>(null)
  const need = !!place && lang.code !== 'ko' && lang.code !== 'en' && place.lat != null && place.lng != null && HANGUL.test(`${place.name}${place.address ?? ''}`)
  const key = need ? `${place!.lat},${place!.lng},${lang.code}` : ''
  useEffect(() => {
    if (!need) return
    let live = true
    api<{ name: string; address: string }>(`/api/localname?lat=${place!.lat}&lon=${place!.lng}&lang=${lang.code}`)
      .then((r) => live && setRes({ key, ...r }))
      .catch(() => {})
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return { loading: need && res?.key !== key, name: res?.key === key ? res.name : '', address: res?.key === key ? res.address : '' }
}

export function ShowCard({ place, city, phone, label, onClose }: { place: Place | null; city?: string; phone?: string; label?: string; onClose: () => void }) {
  const open = !!place
  useBackHandler(open, onClose)
  const [big, setBig] = useState(false)

  // 보는 동안 화면 꺼짐 막기 (지원하는 휴대폰만)
  useEffect(() => {
    if (!open) return
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {})
    return () => void lock?.release().catch(() => {})
  }, [open])

  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])

  const lang = place ? langForPlace(place, city) : LANGS.en
  const local = useLocalName(place, lang)
  if (!place) return null
  const shownName = local.name || place.name
  const shownAddr = local.address || place.address || ''
  const lines = shownAddr.split(/,\s*/).filter(Boolean)
  return createPortal(
    <div className="fixed inset-0 z-[80] flex lg:items-center lg:justify-center lg:bg-black/50 lg:p-8" onClick={onClose}>
      <div className="flex h-full w-full flex-col overflow-y-auto bg-white text-[#111] lg:h-auto lg:max-h-[88vh] lg:max-w-2xl lg:rounded-[28px] lg:shadow-2xl" onClick={(e) => e.stopPropagation()}>
      <div className="pt-safe flex items-center justify-between px-4 pt-3">
        <span className="text-[14px] text-[#666]">
          {lang.flag} {lang.name}
          {label ? ` · ${label}` : ''}
        </span>
        <button aria-label="닫기" onClick={onClose} className="grid size-12 place-items-center rounded-full bg-[#f2f2f2]">
          <X className="size-6" />
        </button>
      </div>
      <div className="flex-1 px-6 pt-6 pb-6">
        <p className="mb-4 rounded-xl bg-[#f6f3ee] px-3 py-2 text-[13px] text-[#6c6359]">택시 기사님이나 현지 분께 이 화면을 보여 주세요. 가고 싶은 곳을 그 나라 말로 크게 보여 드려요.</p>
        <p className={big ? 'text-[34px] font-bold text-[#444]' : 'text-[26px] font-bold text-[#444]'}>{lang.ask}</p>
        {lang.code !== 'ko' && (
          <p className="mt-1 text-[15px] text-[#888]">
            {lang.code !== 'en' && 'Please take me to: · '}
            뜻: “여기로 데려다 주세요”
          </p>
        )}
        <p className={big ? 'mt-8 text-[56px] leading-[1.08] font-black break-words lg:text-[48px]' : 'mt-7 text-[42px] leading-[1.1] font-black break-words lg:text-[36px]'}>{shownName}</p>
        {local.loading && <p className="mt-2 text-[14px] text-[#888]">현지 말 이름을 찾는 중이에요…</p>}
        {!local.loading && shownName !== place.name && <p className="mt-2 text-[15px] text-[#888]">내 일정에 적은 이름: {place.name}</p>}
        {lines.length > 0 && (
          <p className={big ? 'mt-6 text-[32px] leading-snug font-semibold' : 'mt-5 text-[25px] leading-snug font-semibold'}>
            {lines.map((l, i) => (
              <span key={i} className="block">
                {l}
              </span>
            ))}
          </p>
        )}
        {phone && <p className="mt-6 text-[22px] text-[#555]">☎ {phone}</p>}
      </div>
      <div className="pb-safe flex gap-2 px-4 pt-2 pb-4">
        <a href={directionsUrl(place)} target="_blank" rel="noreferrer" className="press flex h-14 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[#ddd] text-[16px] font-semibold">
          <Navigation className="size-5" /> 길찾기
        </a>
        <button onClick={() => setBig((v) => !v)} className="press h-14 flex-1 rounded-2xl border border-[#ddd] text-[16px] font-semibold">
          {big ? '글자 보통' : '글자 크게'}
        </button>
        <button onClick={onClose} className="press h-14 flex-1 rounded-2xl bg-accent text-[16px] font-semibold text-accent-ink">
          닫기
        </button>
      </div>
      </div>
    </div>,
    document.body,
  )
}
