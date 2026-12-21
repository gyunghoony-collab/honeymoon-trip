// 일정을 누르면 열리는 "상세 보기": 지도 확대, 길찾기, 구글 정보, 설명, 그리고 현장에서 "못 감"을 기록하는 곳.
import { useState } from 'react'
import { toast } from 'sonner'
import { CalendarClock, Check, ExternalLink, MapPin, Navigation, Pencil, Star, Undo2, Ban } from 'lucide-react'
import L from 'leaflet'
import { MapContainer, Marker, TileLayer } from 'react-leaflet'
import { patchItem, useItems } from '../lib/db'
import { useTiles } from '../lib/tiles'
import { useTrip } from '../lib/trip'
import { PLAN_CATS, directionsUrl, mapsUrl } from '../lib/labels'
import { longDate } from '../lib/dates'
import { whenLabel } from '../screens/Plans'
import { Btn, Field, cx } from './ui'
import type { Plan, SkipReason } from '../lib/types'

export const SKIP_REASONS: Record<SkipReason, { label: string; emoji: string; short: string }> = {
  sick: { label: '몸이 안 좋아요', emoji: '🤒', short: '몸이 안 좋아서' },
  traffic: { label: '길이 막혀요', emoji: '🚧', short: '길이 막혀서' },
  closed: { label: '휴무·마감', emoji: '🚪', short: '휴무·마감' },
  time: { label: '시간이 부족해요', emoji: '⏳', short: '시간이 부족해서' },
  weather: { label: '날씨 때문에', emoji: '🌧️', short: '날씨 때문에' },
  other: { label: '다른 사정', emoji: '📝', short: '사정이 생겨서' },
}

const dot = L.divIcon({ className: '', html: '<span class="num-pin" style="width:30px;height:30px;background:#b4513a">📍</span>', iconSize: [30, 30], iconAnchor: [15, 15] })

/** 식당·카페는 구글 후기·사진을 볼 수 있는 검색 링크를 만들어 줍니다 */
const googleSearch = (name: string, city: string) => `https://www.google.com/search?q=${encodeURIComponent([name, city, '후기'].filter(Boolean).join(' '))}`

export function PlanDetail({ id, onEdit, onClose }: { id: string; onEdit: () => void; onClose: () => void }) {
  const { tripId, dayNo, cityOf } = useTrip()
  const plans = useItems('plan', tripId)
  const bookings = useItems('booking', tripId)
  const tiles = useTiles()
  const item = plans?.find((p) => p.id === id)
  const [skipping, setSkipping] = useState(false)
  const [reason, setReason] = useState<SkipReason>('other')
  const [note, setNote] = useState('')
  if (!item) return null
  const p: Plan = item.data
  const cat = PLAN_CATS[p.category] ?? PLAN_CATS.etc
  const pl = p.place
  const hasPos = pl?.lat != null && pl?.lng != null
  const when = whenLabel(p)
  const city = cityOf(p.date)
  const booking = p.bookingId ? bookings?.find((b) => b.id === p.bookingId) : undefined
  const eat = p.category === 'food' || p.category === 'cafe'

  const markSkip = async () => {
    await patchItem(item, { skip: { reason, note: note.trim() || undefined, at: Date.now() } })
    setSkipping(false)
    setNote('')
    toast('못 간 일정으로 표시했어요. 가족 화면에도 반영돼요')
  }
  const undoSkip = async () => {
    await patchItem(item, { skip: undefined })
    toast.success('다시 가는 일정으로 되돌렸어요')
  }

  return (
    <div className="flex flex-1 flex-col pb-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full px-2.5 py-1 text-[13px] font-semibold" style={{ background: cat.color + '18', color: cat.color }}>
          {cat.label}
        </span>
        {p.skip && <span className="rounded-full bg-warn-soft px-2.5 py-1 text-[13px] font-bold text-warn">못 갔어요 · {SKIP_REASONS[p.skip.reason].short}</span>}
        {p.done && !p.skip && <span className="rounded-full bg-ok/10 px-2.5 py-1 text-[13px] font-bold text-ok">다녀왔어요</span>}
      </div>
      <h2 className={cx('text-[22px] leading-snug font-extrabold', p.skip && 'text-faint line-through')}>{p.title || pl?.name}</h2>
      <p className="mt-1 flex items-center gap-1.5 text-[14px] text-sub">
        <CalendarClock className="size-4 shrink-0" />
        {p.date ? `${dayNo(p.date)}일차 · ${longDate(p.date)}` : '날짜 미정'}
        {when && ` · ${when}`}
        {city && ` · ${city}`}
      </p>

      {hasPos && (
        <div className="relative isolate mt-4 h-[190px] overflow-hidden rounded-[20px] ring-1 ring-line">
          <MapContainer center={[pl!.lat!, pl!.lng!]} zoom={16} zoomControl={false} scrollWheelZoom={false} className="h-full w-full" attributionControl>
            <TileLayer key={tiles.url} url={tiles.url} subdomains={tiles.subdomains} crossOrigin="anonymous" maxZoom={tiles.maxZoom} attribution={tiles.attribution} />
            <Marker position={[pl!.lat!, pl!.lng!]} icon={dot} />
          </MapContainer>
        </div>
      )}

      {pl && (
        <div className="mt-3 rounded-2xl border border-line bg-card2 p-3">
          <p className="flex items-center gap-1.5 font-semibold">
            <MapPin className="size-4 shrink-0 text-accent" />
            {pl.name}
          </p>
          {pl.address && <p className="mt-0.5 pl-[22px] text-[14px] text-sub">{pl.address}</p>}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <a href={directionsUrl(pl)} target="_blank" rel="noreferrer" className="press inline-flex h-10 items-center gap-1.5 rounded-full bg-sky-soft px-4 text-[14px] font-semibold text-sky">
              <Navigation className="size-4" /> 길찾기
            </a>
            <a href={mapsUrl(pl)} target="_blank" rel="noreferrer" className="press inline-flex h-10 items-center gap-1.5 rounded-full bg-accent-soft px-4 text-[14px] font-semibold text-accent">
              <ExternalLink className="size-4" /> 구글맵에서 보기
            </a>
            {eat && (
              <a href={googleSearch(pl.name, city)} target="_blank" rel="noreferrer" className="press inline-flex h-10 items-center gap-1.5 rounded-full bg-warn-soft px-4 text-[14px] font-semibold text-warn">
                <Star className="size-4" /> 후기·사진 보기
              </a>
            )}
          </div>
        </div>
      )}

      {p.memo && (
        <Field label="설명·메모">
          <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink">{p.memo}</p>
        </Field>
      )}

      {booking && (
        <Field label="연결된 예약">
          <p className="rounded-2xl border border-line bg-card2 p-3 text-[15px] font-semibold">{booking.data.title}</p>
        </Field>
      )}

      {p.skip?.note && (
        <Field label="못 간 이유 메모">
          <p className="mt-1 text-[15px] whitespace-pre-line">{p.skip.note}</p>
        </Field>
      )}

      {/* 현장 사정 */}
      {p.date && (
        <div className="mt-5 rounded-2xl border border-line p-3.5">
          {p.skip ? (
            <Btn block variant="line" icon={Undo2} onClick={undoSkip}>
              다시 가기로 되돌리기
            </Btn>
          ) : skipping ? (
            <div>
              <p className="mb-2 font-bold">왜 못 가게 됐나요?</p>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(SKIP_REASONS) as SkipReason[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setReason(k)}
                    className={cx('press h-10 rounded-full border px-3.5 text-[14px] font-semibold', reason === k ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-card text-ink')}
                  >
                    {SKIP_REASONS[k].emoji} {SKIP_REASONS[k].label}
                  </button>
                ))}
              </div>
              <textarea className="field mt-3" rows={2} value={note} placeholder="메모 (선택) 예: 컨디션이 안 좋아 숙소에서 쉬기로 했어요" onChange={(e) => setNote(e.target.value)} />
              <p className="mt-1.5 text-[13px] text-sub">가족 공유 화면에 이유까지 보여요.</p>
              <div className="mt-3 flex gap-2">
                <Btn variant="ghost" onClick={() => setSkipping(false)}>
                  취소
                </Btn>
                <Btn block icon={Check} onClick={markSkip}>
                  못 간 일정으로 표시
                </Btn>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <Btn block className="whitespace-nowrap" variant="line" icon={Ban} onClick={() => setSkipping(true)}>
                못 가게 됐어요
              </Btn>
              <Btn className="shrink-0 whitespace-nowrap" variant={p.done ? 'soft' : 'line'} icon={Check} onClick={() => patchItem(item, { done: !p.done })}>
                {p.done ? '다녀옴 취소' : '다녀왔어요'}
              </Btn>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <Btn variant="ghost" className="shrink-0 whitespace-nowrap" onClick={onClose}>
          닫기
        </Btn>
        <Btn block variant="soft" icon={Pencil} onClick={onEdit}>
          일정 고치기
        </Btn>
      </div>
    </div>
  )
}
