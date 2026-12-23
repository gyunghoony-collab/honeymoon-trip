// 예약: 숙소·교통·입장권을 날짜순으로. 예약번호 복사, 바우처 사진 크게 보기(오프라인 보관)
import { useMemo, useState, useEffect } from 'react'
import { toast } from 'sonner'
import { Copy, MapPin, Maximize2, Navigation, Pencil, Plus, Ticket, Trash2, TriangleAlert, Wallet } from 'lucide-react'
import { patchItem, removeItem, restoreItem, saveItem, useItems } from '../lib/db'
import { addDays, nightsBetween, prettyTime, shortDate } from '../lib/dates'
import { nightsWithoutStay } from '../lib/overnight'
import { BOOKING_TYPES, CURRENCIES, directionsUrl, mapsUrl, money } from '../lib/labels'
import { cityDate } from '../lib/placeLang'
import { useTrip } from '../lib/trip'
import { takeParam } from '../lib/deeplink'
import type { Booking, BookingType, Item, Place } from '../lib/types'
import { Header } from '../components/Header'
import { PlacePicker } from '../components/PlacePicker'
import { OnsiteCard } from '../components/Onsite'
import { PhotoEditor, PhotoViewer, Thumb } from '../components/Photos'
import { ShowCard } from '../components/ShowCard'
import { PdfFill } from '../components/PdfFill'
import { Btn, Card, CatDot, Chips, Empty, Fab, Field, SectionTitle, Sheet, FormActions, useLast } from '../components/ui'

/** 숙소 예약이 없는 밤. 야간비행처럼 이동하며 보내는 밤은 뺍니다. 아직 읽는 중이면 빈 목록 */
export function missingNights(bookings: Item<'booking'>[] | undefined, plans: Item<'plan'>[] | undefined, start: string, end: string) {
  if (!bookings || !plans) return []
  return nightsWithoutStay(plans.map((p) => p.data), bookings.map((b) => b.data), start, end)
}

export function bookingWhen(b: Booking) {
  if (b.type === 'hotel' && b.date) {
    const n = b.endDate ? nightsBetween(b.date, b.endDate) : 0
    return `${shortDate(b.date)}${b.endDate ? ` → ${shortDate(b.endDate)}` : ''}${n ? ` · ${n}박` : ''}`
  }
  return [shortDate(b.date), prettyTime(b.time)].filter(Boolean).join(' ') || '날짜 미정'
}

export async function copyText(text: string, what = '예약번호') {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what}를 복사했어요`)
  } catch {
    toast.error('복사하지 못했어요')
  }
}

export function BookingsScreen() {
  const { trip, tripId, today } = useTrip()
  const bookings = useItems('booking', tripId)
  const plans = useItems('plan', tripId)
  const [detail, setDetail] = useState<Item<'booking'> | null>(null)
  // 위젯의 [바우처]로 열었을 때: 그 예약 상세 바로 열기
  const [want, setWant] = useState(() => takeParam('booking'))
  useEffect(() => {
    if (!want || !bookings) return
    const b = bookings.find((x) => x.id === want)
    if (b) setDetail(b)
    setWant(null)
  }, [want, bookings])
  const [edit, setEdit] = useState<BookingEdit | null>(null)

  const sorted = useMemo(
    () => [...(bookings ?? [])].sort((a, b) => (a.data.date || '9999').localeCompare(b.data.date || '9999') || (a.data.time ?? '').localeCompare(b.data.time ?? '')),
    [bookings],
  )
  const isPast = (b: Booking) => (b.endDate || b.date) !== '' && (b.endDate || b.date) < today
  const upcoming = sorted.filter((b) => !isPast(b.data))
  const past = sorted.filter((b) => isPast(b.data))
  const missing = missingNights(bookings, plans, trip.data.start, trip.data.end)

  return (
    <div className="pb-32">
      <Header title="예약" sub={`${bookings?.length ?? 0}건 · 사진은 휴대폰에도 저장돼요`} />
      <div className="mx-auto max-w-xl px-4 lg:mx-0 lg:max-w-[1180px] lg:px-8">
        {missing.length > 0 && (
          <div className="mb-3 flex gap-3 rounded-[20px] bg-warn-soft p-4 text-warn">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" />
            <div className="text-[14px]">
              <b className="block text-[15px]">숙소가 비어 있는 밤 {missing.length}일</b>
              {missing.map((d) => shortDate(d)).join(', ')}
            </div>
          </div>
        )}
        <OnsiteCard bookings={bookings} today={today} />
        {bookings && bookings.length === 0 && (
          <Empty icon={Ticket} title="아직 예약이 없어요" desc="숙소·기차·입장권 바우처를 사진으로 넣어 두면 인터넷이 없어도 바로 꺼내 볼 수 있어요." />
        )}
        <div className="space-y-2.5 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
          {upcoming.map((b) => (
            <BookingCard key={b.id} item={b} onClick={() => setDetail(b)} />
          ))}
        </div>
        {past.length > 0 && (
          <>
            <SectionTitle>지난 예약</SectionTitle>
            <div className="space-y-2.5 opacity-70 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
              {past.map((b) => (
                <BookingCard key={b.id} item={b} onClick={() => setDetail(b)} />
              ))}
            </div>
          </>
        )}
      </div>
      <Fab
        icon={Plus}
        label="예약 추가"
        onClick={() => setEdit({ data: { type: 'hotel', title: '', date: '', endDate: '', time: '', code: '', place: null, memo: '', files: [], currency: trip.data.currency } })}
      />
      <BookingDetailSheet item={detail} onClose={() => setDetail(null)} onEdit={(b) => setEdit({ id: b.id, data: b.data })} />
      <BookingSheet edit={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

export function BookingCard({ item, onClick }: { item: Item<'booking'>; onClick: () => void }) {
  const b = item.data
  const t = BOOKING_TYPES[b.type] ?? BOOKING_TYPES.etc
  return (
    <Card onClick={onClick}>
      <div className="flex gap-3">
        <CatDot icon={t.icon} color={t.color} size={44} />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold" style={{ color: t.color }}>
            {t.label}
          </p>
          <p className="text-[17px] leading-snug font-bold">{b.title}</p>
          <p className="mt-0.5 text-[14px] text-sub tabular">{bookingWhen(b)}</p>
        </div>
        {!!b.files?.length && <Thumb id={b.files[0]} name={b.fileNames?.[b.files[0]]} size={56} />}
      </div>
      {(b.code || b.payAtPlace) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {b.code && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                void copyText(b.code!)
              }}
              className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-card2 px-3 text-[14px] ring-1 ring-line"
            >
              <span className="text-faint">예약번호</span>
              <b className="tabular">{b.code}</b>
              <Copy className="size-3.5 text-faint" />
            </button>
          )}
          {b.payAtPlace && (
            <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-warn-soft px-3 text-[13px] font-semibold text-warn">
              <Wallet className="size-3.5" /> {b.payAtPlace}
            </span>
          )}
        </div>
      )}
    </Card>
  )
}

// ── 예약 자세히 보기 ───────────────────────────────────────
export function BookingDetailSheet({ item, onClose, onEdit }: { item: Item<'booking'> | null; onClose: () => void; onEdit?: (b: Item<'booking'>) => void }) {
  const { cityOf } = useTrip()
  const shown = useLast(item)
  const [view, setView] = useState<number | null>(null)
  const [localEdit, setLocalEdit] = useState<BookingEdit | null>(null)
  const [show, setShow] = useState(false)
  // 최신 내용으로 보여 주기 (고친 뒤 바로 반영)
  const all = useItems('booking', shown?.tripId)
  const cur = all?.find((x) => x.id === shown?.id) ?? shown
  const b = cur?.data
  const t = b ? (BOOKING_TYPES[b.type] ?? BOOKING_TYPES.etc) : null
  const edit = () => {
    if (!shown) return
    const cur = all?.find((x) => x.id === shown.id) ?? shown
    onClose()
    if (onEdit) onEdit(cur)
    else setLocalEdit({ id: cur.id, data: cur.data })
  }
  return (
    <>
      {/* 사진·PDF를 크게 보는 동안엔 상세 창을 잠깐 내림 (창이 뷰어의 터치를 막지 않게) */}
      <Sheet open={!!item} hidden={view != null || show} onClose={onClose} title={b?.title}>
        {b && t && (
          <div>
            <div className="mb-4 flex items-center gap-3">
              <CatDot icon={t.icon} color={t.color} size={44} />
              <div>
                <p className="text-[14px] font-semibold" style={{ color: t.color }}>
                  {t.label}
                </p>
                <p className="text-[16px] font-semibold tabular">{bookingWhen(b)}</p>
                {b.type === 'hotel' && (b.time || b.endTime) && (
                  <p className="text-[14px] text-sub">
                    {b.time && `체크인 ${prettyTime(b.time)}`} {b.endTime && `· 체크아웃 ${prettyTime(b.endTime)}`}
                  </p>
                )}
              </div>
            </div>
            {b.code && (
              <button onClick={() => copyText(b.code!)} className="press mb-3 flex w-full items-center justify-between rounded-2xl bg-card2 p-4 ring-1 ring-line">
                <span className="text-left">
                  <span className="block text-[13px] text-faint">예약번호 (눌러서 복사)</span>
                  <b className="text-[22px] tracking-wide tabular">{b.code}</b>
                </span>
                <Copy className="size-5 text-faint" />
              </button>
            )}
            {b.payAtPlace && (
              <p className="mb-3 flex items-center gap-2 rounded-2xl bg-warn-soft p-3.5 text-[15px] font-semibold text-warn">
                <Wallet className="size-5 shrink-0" /> 현장 결제: {b.payAtPlace}
              </p>
            )}
            {b.price != null && b.price > 0 && <p className="mb-3 px-1 text-[15px] text-sub">금액 {money(b.price, b.currency || 'EUR')}</p>}
            {b.place && (
              <div className="mb-3 flex items-center gap-2 rounded-2xl border border-line p-3">
                <MapPin className="size-5 shrink-0 text-accent" />
                <a href={mapsUrl(b.place)} target="_blank" rel="noreferrer" className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{b.place.name}</span>
                  {b.place.address && <span className="block truncate text-[13px] text-sub">{b.place.address}</span>}
                </a>
                <a href={directionsUrl(b.place)} target="_blank" rel="noreferrer" className="press inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-sky-soft px-3 text-[14px] font-semibold text-sky">
                  <Navigation className="size-4" /> 길찾기
                </a>
              </div>
            )}
            {b.place && (
              <button onClick={() => setShow(true)} className="press mb-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-accent-soft text-[15px] font-semibold text-accent">
                <Maximize2 className="size-4" /> 택시·길 물을 때 보여 주기
              </button>
            )}
            {b.memo && <p className="mb-4 rounded-2xl bg-card2 p-4 text-[15px] leading-relaxed whitespace-pre-line">{b.memo}</p>}
            {!!b.files?.length && (
              <div className="mb-4 grid grid-cols-3 gap-2">
                {b.files.map((id, i) => (
                  <Thumb key={id} id={id} name={b.fileNames?.[id]} size={104} className="!h-auto !w-full aspect-square" onClick={() => setView(i)} />
                ))}
              </div>
            )}
            <Btn block variant="line" icon={Pencil} onClick={edit}>
              고치기
            </Btn>
          </div>
        )}
      </Sheet>
      <ShowCard place={show && b?.place ? b.place : null} city={b && cityOf(cityDate(b))} label={b?.type === 'hotel' ? '숙소' : undefined} onClose={() => setShow(false)} />
      <PhotoViewer
        ids={b?.files ?? []}
        index={view}
        onClose={() => setView(null)}
        names={b?.fileNames}
        // 상세 화면에서도 바로 이름 바꾸기·빼기 (바로 저장)
        onRename={cur ? (id, name) => void patchItem(cur, { fileNames: { ...(cur.data.fileNames ?? {}), [id]: name } }) : undefined}
        onDelete={
          cur
            ? (id) => {
                const { [id]: _gone, ...rest } = cur.data.fileNames ?? {}
                void patchItem(cur, { files: (cur.data.files ?? []).filter((x) => x !== id), fileNames: rest })
                setView(null)
                toast('파일을 뺐어요', { action: { label: '되돌리기', onClick: () => void patchItem(cur, { files: cur.data.files, fileNames: cur.data.fileNames }) } })
              }
            : undefined
        }
      />
      {!onEdit && <BookingSheet edit={localEdit} onClose={() => setLocalEdit(null)} />}
    </>
  )
}

// ── 예약 추가·고치기 ───────────────────────────────────────
type BookingEdit = { id?: string; data: Booking }

export function BookingSheet({ edit, onClose }: { edit: BookingEdit | null; onClose: () => void }) {
  const shown = useLast(edit)
  return (
    <Sheet open={!!edit} onClose={onClose} title={shown?.id ? '예약 고치기' : '예약 추가'} full>
      {shown && <BookingForm key={shown.id ?? 'new'} edit={shown} onClose={onClose} />}
    </Sheet>
  )
}

function BookingForm({ edit, onClose }: { edit: BookingEdit; onClose: () => void }) {
  const { tripId, trip } = useTrip()
  const [f, setF] = useState<Booking>(edit.data)
  const set = (p: Partial<Booking>) => setF((x) => ({ ...x, ...p }))
  const [picking, setPicking] = useState(false)
  const isHotel = f.type === 'hotel'
  const ranged = isHotel || f.type === 'car' || f.type === 'insurance'

  const save = async () => {
    const place = f.place && { ...f.place, address: f.place.address?.trim() || undefined }
    const data = { ...f, place, title: f.title.trim() || f.place?.name || BOOKING_TYPES[f.type].label }
    await saveItem('booking', tripId, data, edit.id)
    onClose()
  }
  const del = async () => {
    if (!edit.id) return
    const item = { id: edit.id, tripId, kind: 'booking' as const, data: edit.data }
    await removeItem(item)
    onClose()
    toast('예약을 지웠어요', { action: { label: '되돌리기', onClick: () => void restoreItem(item) } })
  }

  return (
    <div className="flex flex-1 flex-col">
      <Field label="종류">
        <Chips<BookingType>
          value={f.type}
          onChange={(type) => set({ type })}
          options={(Object.keys(BOOKING_TYPES) as BookingType[]).map((k) => ({ value: k, label: BOOKING_TYPES[k].label, icon: BOOKING_TYPES[k].icon, color: BOOKING_TYPES[k].color }))}
        />
      </Field>
      <Field label="이름">
        <input className="field" value={f.title} placeholder={isHotel ? '예: 호텔 이름' : '예: 밀라노 → 피렌체 기차'} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={isHotel ? '체크인 날짜' : ranged ? '시작 날짜' : '날짜'}>
          <input type="date" className="field" value={f.date} min={trip.data.start ? addDays(trip.data.start, -3) : undefined} onChange={(e) => set({ date: e.target.value })} />
        </Field>
        {ranged ? (
          <Field label={isHotel ? '체크아웃 날짜' : '끝 날짜'}>
            <input type="date" className="field" value={f.endDate ?? ''} min={f.date || undefined} onChange={(e) => set({ endDate: e.target.value })} />
          </Field>
        ) : (
          <Field label="출발·시작 시간">
            <input type="time" className="field" value={f.time ?? ''} onChange={(e) => set({ time: e.target.value })} />
          </Field>
        )}
      </div>
      {isHotel && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="체크인 시간">
            <input type="time" className="field" value={f.time ?? ''} onChange={(e) => set({ time: e.target.value })} />
          </Field>
          <Field label="체크아웃 시간">
            <input type="time" className="field" value={f.endTime ?? ''} onChange={(e) => set({ endTime: e.target.value })} />
          </Field>
        </div>
      )}
      <Field label="예약번호">
        <input className="field tabular" value={f.code ?? ''} autoCapitalize="characters" onChange={(e) => set({ code: e.target.value })} />
      </Field>
      <Field label="장소">
        <button type="button" onClick={() => setPicking(true)} className="field flex items-center gap-2 text-left">
          <MapPin className="size-5 shrink-0 text-accent" />
          <span className={f.place ? 'truncate' : 'text-faint'}>{f.place?.name ?? '장소 찾기'}</span>
        </button>
      </Field>
      {f.place && (
        <Field label="주소" hint="“보여 주기” 카드에 크게 나와요. 바우처에 적힌 대로 현지 말로 적어 주세요">
          <input className="field" value={f.place.address ?? ''} placeholder="예: Via Roma 1, 50123 Firenze" onChange={(e) => set({ place: { ...f.place!, address: e.target.value } })} />
        </Field>
      )}
      <PhotoEditor value={f.files ?? []} onChange={(files) => set({ files })} names={f.fileNames} onNames={(fileNames) => set({ fileNames })} />
      <PdfFill files={f.files ?? []} value={f} range={{ start: trip.data.start, end: trip.data.end }} onApply={set} />
      <Field label="현장에서 낼 돈" hint="예: 도시세 20유로 현장 결제">
        <input className="field" value={f.payAtPlace ?? ''} onChange={(e) => set({ payAtPlace: e.target.value })} />
      </Field>
      <div className="grid grid-cols-[1fr_110px] gap-3">
        <Field label="금액 (선택)">
          <input
            className="field tabular"
            inputMode="decimal"
            value={f.price ?? ''}
            onChange={(e) => {
              const n = parseFloat(e.target.value.replace(',', '.'))
              set({ price: Number.isFinite(n) ? n : undefined })
            }}
          />
        </Field>
        <Field label="통화">
          <select className="field" value={f.currency ?? trip.data.currency} onChange={(e) => set({ currency: e.target.value })}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="메모">
        <textarea className="field" value={f.memo ?? ''} placeholder="취소 가능 기한, 조식 포함 여부 등" onChange={(e) => set({ memo: e.target.value })} />
      </Field>
      <FormActions>
        {edit.id && <Btn variant="danger" icon={Trash2} onClick={del} aria-label="삭제" />}
        <Btn block onClick={save}>
          저장
        </Btn>
      </FormActions>
      <PlacePicker open={picking} onClose={() => setPicking(false)} initial={f.place?.name ?? f.title} onPick={(place: Place) => set({ place, title: f.title || place.name })} />
    </div>
  )
}

