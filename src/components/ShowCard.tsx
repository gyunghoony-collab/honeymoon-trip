// "보여 주기" 카드: 택시 기사·현지 사람에게 휴대폰을 내밀 때 쓰는 큰 글씨 주소 화면.
// 그 나라 말로 "여기로 가 주세요" + 장소 이름·주소·전화. 보는 동안 화면이 꺼지지 않게 해요.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Navigation, X } from 'lucide-react'
import { useBackHandler } from '../lib/back'
import { fetchLocalName, useSavedNames } from '../lib/localName'
import { LANGS, isHangul, isSaved, langForPlace, wantedLocalNames } from '../lib/placeLang'
import { directionsUrl } from '../lib/labels'
import type { Place } from '../lib/types'

/** 이름·주소가 한국어로만 적혀 있고 외국 장소면 그 나라 말 이름·주소를 보여 줍니다. 저장해 둔 것이 있으면 인터넷 없이도 */
function useLocalName(place: Place | null, city?: string) {
  const saved = useSavedNames()
  const [failed, setFailed] = useState('')
  const [w] = wantedLocalNames([{ place, city }])
  const hit = w ? saved[w.key] : undefined
  const need = !!w && !isSaved(hit, Date.now())
  useEffect(() => {
    if (need) void fetchLocalName(w).then((ok) => !ok && setFailed(w.key))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w?.key, need])
  return { loading: need && failed !== w.key, name: hit?.name ?? '', address: hit?.address ?? '' }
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
  const local = useLocalName(place, city)
  if (!place) return null
  // 현지 말로 적어 둔 것은 그대로 쓰고, 한국어로 적었거나 비어 있을 때만 받아 온 것으로
  const shownName = (isHangul(place.name) && local.name) || place.name
  const shownAddr = (place.address && !isHangul(place.address) ? place.address : local.address) || place.address || ''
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
        {local.loading && <p className="mt-2 text-[14px] text-[#888]">현지 말 이름·주소를 찾는 중이에요…</p>}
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
        {!shownAddr && !local.loading && <p className="mt-5 text-[14px] text-[#888]">주소가 아직 없어요. {label === '일정 장소' ? '장소를 검색해서 고르면' : '예약 → 고치기 → 주소에 적으면'} 여기에 크게 나와요.</p>}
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
