// "보여 주기" 카드: 택시 기사·현지 사람에게 휴대폰을 내밀 때 쓰는 큰 글씨 주소 화면.
// 그 나라 말로 "여기로 가 주세요" + 장소 이름·주소·전화. 보는 동안 화면이 꺼지지 않게 해요.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Navigation, X } from 'lucide-react'
import { useBackHandler } from '../lib/back'
import { directionsUrl } from '../lib/labels'
import type { Place } from '../lib/types'

type Lang = { flag: string; name: string; ask: string }
const LANGS: Record<string, Lang> = {
  it: { flag: '🇮🇹', name: '이탈리아어', ask: 'Per favore, mi porti a:' },
  fr: { flag: '🇫🇷', name: '프랑스어', ask: "S'il vous plaît, emmenez-moi à :" },
  es: { flag: '🇪🇸', name: '스페인어', ask: 'Por favor, lléveme a:' },
  de: { flag: '🇩🇪', name: '독일어', ask: 'Bitte bringen Sie mich zu:' },
  ja: { flag: '🇯🇵', name: '일본어', ask: 'ここまでお願いします：' },
  en: { flag: '🌐', name: '영어', ask: 'Please take me to:' },
}
const CITY_LANG: Array<[RegExp, string]> = [
  [/italia|italy|milan|milano|밀라노|firenze|florence|피렌체|venezia|venice|베니스|베네치아|roma|rome|로마|napoli|나폴리|como|코모|verona|베로나|pisa|피사/i, 'it'],
  [/france|paris|파리|nice|니스|lyon|리옹|marseille|마르세유/i, 'fr'],
  [/españa|spain|madrid|마드리드|barcelona|바르셀로나|sevilla|세비야/i, 'es'],
  [/deutschland|germany|münchen|munich|뮌헨|berlin|베를린|frankfurt|프랑크푸르트|wien|vienna|비엔나|österreich|austria|zürich|zurich|취리히/i, 'de'],
  [/japan|日本|tokyo|東京|도쿄|osaka|大阪|오사카|kyoto|교토/i, 'ja'],
]
export function langFor(...hints: Array<string | undefined>): Lang {
  const text = hints.filter(Boolean).join(' ')
  for (const [re, code] of CITY_LANG) if (re.test(text)) return LANGS[code]
  return LANGS.en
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

  if (!place) return null
  const lang = langFor(place.address, city, place.name)
  const lines = (place.address || '').split(/,\s*/).filter(Boolean)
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
        <p className="mt-1 text-[15px] text-[#888]">
          {lang.flag !== '🌐' && 'Please take me to: · '}
          뜻: “여기로 데려다 주세요”
        </p>
        <p className={big ? 'mt-8 text-[56px] leading-[1.08] font-black break-words lg:text-[48px]' : 'mt-7 text-[42px] leading-[1.1] font-black break-words lg:text-[36px]'}>{place.name}</p>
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
