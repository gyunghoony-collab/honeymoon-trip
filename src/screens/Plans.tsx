// 일정: 날짜를 고르고, 그날 할 일을 시간(또는 오전·오후·저녁) 순서로 봅니다.
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Backpack, CalendarDays, Check, GripVertical, Maximize2, Heart, MapPin, Navigation, Pencil, Plus, Trash2, X } from 'lucide-react'
import { newId, patchItem, removeItem, restoreItem, saveItem, useItems } from '../lib/db'
import { SLOT_LABEL, longDate, prettyTime, shortDate, sortMinutes } from '../lib/dates'
import { BOOKING_TYPES, DAY_COLORS, PLAN_CATS, cityColor, directionsUrl } from '../lib/labels'
import { cityCenter } from '../lib/live'
import { useTrip } from '../lib/trip'
import { useBackSteps } from '../lib/back'
import { useWide } from '../lib/wide'
import { numberPins } from '../lib/pins'
import { DayMap } from '../components/DayMap'
import type { Item, Place, Plan, PlanCategory, Prep, Slot } from '../lib/types'
import { Header } from '../components/Header'
import { PlacePicker } from '../components/PlacePicker'
import { Btn, CatDot, Chips, Empty, Fab, Field, Segmented, Sheet, FormActions, cx, useLast } from '../components/ui'
import { BookingDetailSheet } from './Bookings'
import { PlanDetail } from '../components/PlanDetail'
import { ShowCard } from '../components/ShowCard'
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

const slotOfTime = (t: string): Slot => (t < '12:00' ? 'am' : t < '17:00' ? 'pm' : 'eve')

/** 끌어서 놓은 순서를 저장. 오전/오후/저녁 일정은 놓은 자리의 시간대로 바뀌고, 시간이 정해진 일정은 시간 순서를 지킵니다. */
async function reorder(list: Item<'plan'>[], from: number, to: number) {
  const next = arrayMove(list, from, to)
  const moved = next[to]
  const prev = next[to - 1]
  const after = next[to + 1]
  const m = sortMinutes(moved.data)
  let patch: Partial<Plan> = {}
  if (moved.data.time) {
    if ((prev && sortMinutes(prev.data) > m) || (after && sortMinutes(after.data) < m)) {
      toast('시간이 정해진 일정은 시간 순서대로 놓여요. 옮기려면 시간을 바꿔 주세요.')
      return
    }
  } else {
    const ref = prev ?? after
    const slot: Slot = ref ? (ref.data.time ? slotOfTime(ref.data.time) : (ref.data.slot ?? '')) : (moved.data.slot ?? '')
    if (slot !== (moved.data.slot ?? '')) patch = { slot }
  }
  for (let i = 0; i < next.length; i++) {
    const it = next[i]
    const extra = it.id === moved.id ? patch : {}
    if ((it.data.order ?? -1) !== i * 10 || Object.keys(extra).length) await patchItem(it, { order: i * 10, ...extra })
  }
  if (patch.slot !== undefined) toast.success(`${patch.slot ? SLOT_LABEL[patch.slot] : '시간 미정'}으로 옮겼어요`)
}

const SKIP_SHORT: Record<string, string> = { sick: '몸이 안 좋아서', traffic: '길이 막혀서', closed: '휴무·마감', time: '시간이 부족해서', weather: '날씨 때문에', other: '사정이 생겨서' }
/** 체크아웃·출발처럼 "여기를 떠나는" 일정에는 '여기로 가 주세요' 카드가 맞지 않아 보여 주기 버튼을 숨깁니다 */
const LEAVING = /체크\s?아웃|check\s?-?out|출발|떠나|퇴실/i
const WISH = 'wish'
let lastSel: string | undefined

export function sortPlans(list: Item<'plan'>[]) {
  return [...list].sort((a, b) => sortMinutes(a.data) - sortMinutes(b.data) || (a.data.order ?? 0) - (b.data.order ?? 0))
}

export function whenLabel(p: Plan) {
  if (p.time) return p.endTime ? `${p.time}–${p.endTime}` : p.time
  if (p.slot) return SLOT_LABEL[p.slot]
  return ''
}

export function PlansScreen({ focus }: { focus?: string }) {
  const { tripId, days, today, phase, dayNo, cityOf } = useTrip()
  const plans = useItems('plan', tripId)
  const bookings = useItems('booking', tripId)
  const [sel, setSel] = useState<string>(() => {
    if (focus !== undefined) return focus || WISH
    if (lastSel && (lastSel === WISH || days.includes(lastSel))) return lastSel
    return phase === 'during' ? today : (days[0] ?? WISH)
  })
  const step = useBackSteps()
  const pick = (d: string) => {
    if (d === sel) return
    const prev = sel
    step(() => setSel(prev))
    setSel(d)
  }
  useEffect(() => {
    lastSel = sel
  }, [sel])
  const [edit, setEdit] = useState<PlanEdit | null>(null)
  const [cityDay, setCityDay] = useState<string | null>(null)
  const [booking, setBooking] = useState<Item<'booking'> | null>(null)
  const [showPlace, setShowPlace] = useState<Place | null>(null)
  const wide = useWide()
  const [hover, setHover] = useState<string | null>(null)
  const addNew = () =>
    setEdit({ data: { date, time: '', slot: '', title: '', category: date ? 'sight' : 'food', place: null, memo: '', order: list.length } })

  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const p of plans ?? []) m[p.data.date || WISH] = (m[p.data.date || WISH] ?? 0) + 1
    return m
  }, [plans])

  const date = sel === WISH ? '' : sel
  const list = useMemo(() => sortPlans((plans ?? []).filter((p) => p.data.date === date)), [plans, date])
  const pinNo = useMemo(() => numberPins(list), [list])
  const pinColor = date ? DAY_COLORS[(dayNo(date) - 1 + DAY_COLORS.length) % DAY_COLORS.length] : '#7a6d5e'
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    const from = list.findIndex((p) => p.id === e.active.id)
    const to = list.findIndex((p) => p.id === e.over!.id)
    if (from >= 0 && to >= 0) void reorder(list, from, to)
  }
  const dayBookings = useMemo(
    () =>
      (bookings ?? [])
        .filter((b) => date && (b.data.date === date || (b.data.type === 'hotel' && b.data.date < date && (b.data.endDate ?? '') > date) || (b.data.endDate === date && b.data.type === 'hotel')))
        .sort((a, b) => (a.data.time ?? '').localeCompare(b.data.time ?? '')),
    [bookings, date],
  )

  // 선택한 날짜 칩이 보이도록 스크롤
  const chipsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    chipsRef.current?.querySelector('[data-on="1"]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [sel])

  return (
    <div className="pb-32 lg:flex lg:h-full lg:pb-0">
      {/* 컴퓨터 화면: 왼쪽 날짜 목록 */}
      <aside className="hidden w-[228px] shrink-0 flex-col overflow-y-auto border-r border-line/70 px-3 pt-6 pb-6 lg:flex">
        <p className="px-2 text-[13px] font-semibold text-faint">
          {days.length}일 · 일정 {plans?.length ?? 0}개
        </p>
        <h2 className="mb-3 px-2 text-[26px] font-extrabold">일정</h2>
        {days.map((d) => {
          const on = d === sel
          return (
            <button
              key={d}
              onClick={() => pick(d)}
              className={cx('flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left', on ? 'bg-card shadow-card ring-1 ring-line' : 'hover:bg-card/70')}
            >
              <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: cityColor(cityOf(d)) ?? 'var(--line)' }} />
              <span className="min-w-0 flex-1">
                <b className={cx('block text-[15px] tabular', d === today && 'text-accent')}>
                  {dayNo(d)}일차 · {shortDate(d).split(' ')[0]}
                </b>
                <span className="block truncate text-[12.5px] text-sub">
                  {cityOf(d) || '도시 미정'} · {counts[d] ? `일정 ${counts[d]}개` : <span className="text-warn">비어 있음</span>}
                </span>
              </span>
            </button>
          )
        })}
        <button
          onClick={() => pick(WISH)}
          className={cx('mt-2 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left', sel === WISH ? 'bg-card shadow-card ring-1 ring-line' : 'hover:bg-card/70')}
        >
          <Heart className="ml-0.5 size-5 shrink-0 text-accent" />
          <span className="flex-1 text-[15px] font-bold">가고 싶은 곳</span>
          <span className="text-[12px] text-faint">{counts[WISH] ?? 0}곳</span>
        </button>
      </aside>

      <div className="lg:min-w-0 lg:flex-1 lg:overflow-y-auto lg:pb-16">
      <Header
        title={wide ? (date ? longDate(date) : '가고 싶은 곳') : '일정'}
        sub={date ? `${dayNo(date)}일차 · ${cityOf(date) || '도시 미정'}` : '날짜 안 정한 곳'}
        right={
          <div className="hidden lg:block">
            <Btn icon={Plus} onClick={addNew}>
              {date ? '일정 추가' : '장소 추가'}
            </Btn>
          </div>
        }
      />
      <div ref={chipsRef} className="no-scrollbar sticky top-[calc(60px+env(safe-area-inset-top))] z-10 flex lg:hidden gap-2 overflow-x-auto bg-bg/95 px-5 pt-1 pb-3 backdrop-blur">
        {days.map((d) => {
          const on = d === sel
          return (
            <button
              key={d}
              data-on={on ? '1' : '0'}
              onClick={() => pick(d)}
              className={cx(
                'press relative flex w-[68px] shrink-0 flex-col items-center rounded-2xl border py-2',
                on ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-card',
                d === today && !on && 'border-accent',
              )}
            >
              <span className={cx('text-[12px] font-semibold', on ? 'opacity-90' : 'text-faint')}>{dayNo(d)}일차</span>
              <span className="text-[16px] font-bold tabular">{shortDate(d).split(' ')[0]}</span>
              <span className={cx('max-w-full truncate px-1 text-[11px]', on ? 'opacity-90' : 'text-sub')}>{cityOf(d) || shortDate(d).split(' ')[1]}</span>
              {!counts[d] && <span className={cx('absolute top-1.5 right-1.5 size-1.5 rounded-full', on ? 'bg-accent-ink/60' : 'bg-warn')} />}
            </button>
          )
        })}
        <button
          data-on={sel === WISH ? '1' : '0'}
          onClick={() => pick(WISH)}
          className={cx(
            'press flex w-[78px] shrink-0 flex-col items-center justify-center rounded-2xl border py-2',
            sel === WISH ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-card',
          )}
        >
          <Heart className="size-5" />
          <span className="mt-0.5 text-[12px] font-semibold">가고 싶은 곳</span>
          <span className="text-[11px] opacity-80">{counts[WISH] ?? 0}곳</span>
        </button>
      </div>

      <div className="mx-auto max-w-xl px-4 lg:mx-0 lg:max-w-3xl lg:px-8">
        {date ? (
          <button onClick={() => setCityDay(date)} className="press mb-3 flex items-center gap-1.5 px-1 text-[15px] font-semibold text-sub">
            {wide ? '머무는 도시' : longDate(date)} · <span className="text-ink">{cityOf(date) || '도시 정하기'}</span>
            <Pencil className="size-3.5 text-faint" />
          </button>
        ) : (
          <p className="mb-3 px-1 text-[15px] text-sub">구글맵에서 “공유 → Two Tickets”으로 넣거나, 여기에 적어 두고 나중에 날짜를 정하세요.</p>
        )}

        {dayBookings.length > 0 && (
          <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4">
            {dayBookings.map((b) => {
              const t = BOOKING_TYPES[b.data.type]
              const sub =
                b.data.type === 'hotel'
                  ? b.data.date === date
                    ? '체크인'
                    : b.data.endDate === date
                      ? '체크아웃'
                      : '숙박 중'
                  : prettyTime(b.data.time) || t.label
              return (
                <button key={b.id} onClick={() => setBooking(b)} className="press flex max-w-[260px] shrink-0 items-center gap-2 rounded-2xl bg-card px-3 py-2 shadow-card">
                  <CatDot icon={t.icon} color={t.color} size={30} />
                  <span className="min-w-0 text-left">
                    <span className="block truncate text-[14px] font-semibold">{b.data.title}</span>
                    <span className="block text-[12px] text-sub">{sub}</span>
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {plans && list.length === 0 ? (
          <Empty
            icon={date ? CalendarDays : Heart}
            title={date ? '아직 일정이 없어요' : '가고 싶은 곳이 없어요'}
            desc={date ? '아래 버튼으로 이 날 할 일을 추가하세요.' : '맛집·카페·구경거리를 모아 두면 나중에 날짜에 넣기 쉬워요.'}
          />
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={list.map((p) => p.id)} strategy={verticalListSortingStrategy}>
              <ol className="relative">
                {list.map((p, i) => (
                  <PlanRow
                    key={p.id}
                    item={p}
                    last={i === list.length - 1}
                    pinNo={date ? pinNo.get(p.id) : undefined}
                    pinColor={pinColor}
                    hot={hover === p.id}
                    onClick={() => setEdit({ id: p.id, data: p.data })}
                    onHover={wide ? (on) => setHover(on ? p.id : null) : undefined}
                    onShow={LEAVING.test(p.data.title) ? undefined : () => setShowPlace(p.data.place ?? null)}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
        {wide && list.length > 1 && <p className="mt-2 px-1 text-[13px] text-faint">끌어서 순서를 바꾸고, 일정에 마우스를 올리면 지도에서 그 장소가 커져요.</p>}
      </div>
      </div>

      {/* 컴퓨터 화면: 오른쪽 그날 지도 */}
      {wide && (
        <div className="w-[36%] max-w-[600px] min-w-[340px] shrink-0 py-5 pr-5">
          <DayMap
            list={list}
            color={date ? DAY_COLORS[(dayNo(date) - 1 + DAY_COLORS.length) % DAY_COLORS.length] : '#7a6d5e'}
            hoverId={hover}
            onHover={setHover}
            onPick={(p) => setEdit({ id: p.id, data: p.data })}
            label={date ? `${dayNo(date)}일차 ${cityOf(date)}`.trim() : '가고 싶은 곳'}
          />
        </div>
      )}

      <div className="lg:hidden">
        <Fab icon={Plus} label={date ? '일정 추가' : '장소 추가'} onClick={addNew} />
      </div>
      <PlanSheet edit={edit} onClose={() => setEdit(null)} />
      <DayCitySheet date={cityDay} onClose={() => setCityDay(null)} />
      <BookingDetailSheet item={booking} onClose={() => setBooking(null)} />
      <ShowCard place={showPlace} city={cityOf(sel)} label="일정 장소" onClose={() => setShowPlace(null)} />
    </div>
  )
}

function PlanRow({ item, last, pinNo, pinColor, hot, onClick, onHover, onShow }: { item: Item<'plan'>; last: boolean; pinNo?: number; pinColor?: string; hot?: boolean; onClick: () => void; onHover?: (on: boolean) => void; onShow?: () => void }) {
  const p = item.data
  const cat = PLAN_CATS[p.category] ?? PLAN_CATS.etc
  const when = whenLabel(p)
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  return (
    <li
      ref={setNodeRef}
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cx('relative flex gap-3', isDragging && 'z-20 opacity-90 [&_.plan-card]:shadow-lg [&_.plan-card]:ring-2 [&_.plan-card]:ring-accent')}
    >
      <div className="flex w-[52px] shrink-0 flex-col items-end pt-3.5">
        <span className={cx('text-[14px] font-bold tabular', p.time ? 'text-ink' : 'text-faint')}>{when || '·'}</span>
      </div>
      <div className="relative flex w-3 shrink-0 justify-center">
        <span className="absolute top-[18px] z-[1] size-3 rounded-full ring-4 ring-bg" style={{ background: cat.color }} />
        {!last && <span className="absolute top-6 bottom-[-18px] w-0.5 bg-line" />}
      </div>
      <div onClick={onClick} className={cx('plan-card press mb-2.5 min-w-0 flex-1 cursor-pointer rounded-[20px] bg-card p-3.5 shadow-card', hot && 'ring-2 ring-accent')}>
        <div className="flex items-start gap-2">
          <button
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            aria-label="끌어서 순서 바꾸기"
            className="-my-1 -ml-1.5 grid w-6 shrink-0 cursor-grab touch-none place-items-center self-stretch text-faint active:text-accent"
          >
            <GripVertical className="size-4" />
          </button>
          {pinNo != null && (
            <span className="num-pin mt-px shrink-0" title={`지도 ${pinNo}번 핀`} aria-label={`지도 ${pinNo}번`} style={{ background: pinColor, width: 24, height: 24, fontSize: 12 }}>
              {pinNo}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className={cx('text-[16px] leading-snug font-bold', (p.done || p.skip) && 'text-faint line-through')}>{p.title || p.place?.name || '제목 없음'}</p>
            {p.place?.name && p.place.name !== p.title && (
              <p className="mt-0.5 flex items-center gap-1 text-[14px] text-sub">
                <MapPin className="size-3.5 shrink-0" />
                <span className="truncate">{p.place.name}</span>
              </p>
            )}
          </div>
          <span className="shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ background: cat.color + '18', color: cat.color }}>
            {cat.label}
          </span>
        </div>
        {p.skip && <p className="mt-1.5 text-[13px] font-bold text-warn">못 갔어요 · {p.skip.note || SKIP_SHORT[p.skip.reason]}</p>}
        {!!p.prep?.length && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Backpack className="size-4 text-faint" aria-label="챙길 것" />
            {p.prep.map((x) => (
              <button
                key={x.id}
                onClick={(e) => {
                  e.stopPropagation()
                  void patchItem(item, { prep: p.prep!.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)) })
                }}
                className={cx(
                  'press inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold',
                  x.done ? 'bg-ok/10 text-ok line-through' : 'bg-warn-soft text-warn',
                )}
              >
                {x.done && <Check className="size-3.5" strokeWidth={3} />}
                {x.text}
              </button>
            ))}
          </div>
        )}
        {p.memo && <p className="mt-1.5 line-clamp-2 text-[14px] leading-relaxed whitespace-pre-line text-sub">{p.memo}</p>}
        {p.place && (p.place.lat != null || p.place.address) && (
          <a
            href={directionsUrl(p.place)}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="press mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-sky-soft px-3 text-[14px] font-semibold text-sky"
          >
            <Navigation className="size-4" /> 길찾기
          </a>
        )}
        {p.place?.name && onShow && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              onShow()
            }}
            className="press mt-2.5 ml-1.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-[14px] font-semibold text-accent"
          >
            <Maximize2 className="size-4" /> 보여 주기
          </button>
        )}
      </div>
    </li>
  )
}

// ── 일정 편집 시트 ────────────────────────────────────────
export type PlanEdit = { id?: string; data: Plan }
type When = 'time' | Slot | 'none'

export function PlanSheet({ edit, onClose }: { edit: PlanEdit | null; onClose: () => void }) {
  const shown = useLast(edit)
  // 기존 일정은 먼저 "상세 보기"로 열고, '일정 고치기'를 누르면 편집 화면으로 바뀝니다
  const [editFor, setEditFor] = useState<PlanEdit | null>(null)
  const viewing = !!shown?.id && editFor !== shown
  return (
    <Sheet
      open={!!edit}
      onClose={onClose}
      title={viewing ? '일정 보기' : shown?.id ? '일정 고치기' : shown?.data.date === '' ? '가고 싶은 곳 추가' : '일정 추가'}
      full
    >
      {shown && viewing && <PlanDetail key={'v' + shown.id} id={shown.id!} onEdit={() => setEditFor(shown)} onClose={onClose} />}
      {shown && !viewing && <PlanForm key={shown.id ?? 'new' + shown.data.date + shown.data.place?.name} edit={shown} onClose={onClose} />}
    </Sheet>
  )
}

function PlanForm({ edit, onClose }: { edit: PlanEdit; onClose: () => void }) {
  const { tripId, days, dayNo, cityOf } = useTrip()
  const plans = useItems('plan', tripId)
  const bookings = useItems('booking', tripId)
  const [f, setF] = useState<Plan>(edit.data)
  const set = (patch: Partial<Plan>) => setF((x) => ({ ...x, ...patch }))
  const [when, setWhen] = useState<When>(f.time ? 'time' : f.slot ? f.slot : 'none')
  const [picking, setPicking] = useState(false)

  const bias = useMemo(() => {
    const city = cityOf(f.date)
    return cityCenter(plans, city ? days.filter((d) => cityOf(d) === city) : [f.date])
  }, [plans, f.date, days, cityOf])

  const save = async () => {
    const data: Plan = {
      ...f,
      title: f.title.trim() || f.place?.name || '',
      time: when === 'time' ? f.time : '',
      endTime: when === 'time' ? f.endTime : '',
      slot: when === 'time' || when === 'none' ? '' : when,
    }
    if (!data.title) return toast.error('제목이나 장소를 넣어 주세요.')
    await saveItem('plan', tripId, data, edit.id)
    onClose()
  }
  const del = async () => {
    if (!edit.id) return
    const item = { id: edit.id, tripId, kind: 'plan' as const, data: edit.data }
    await removeItem(item)
    onClose()
    toast('일정을 지웠어요', { action: { label: '되돌리기', onClick: () => void restoreItem(item) } })
  }

  const catOptions = (Object.keys(PLAN_CATS) as PlanCategory[]).map((k) => ({ value: k, label: PLAN_CATS[k].label, icon: PLAN_CATS[k].icon, color: PLAN_CATS[k].color }))

  return (
    <div className="flex flex-1 flex-col">
      <Field label="무엇을 하나요?">
        <input className="field" value={f.title} placeholder={f.place?.name || '예: 두오모 구경, 점심'} onChange={(e) => set({ title: e.target.value })} />
      </Field>

      <Field label="장소">
        {f.place ? (
          <div className="flex items-center gap-2 rounded-2xl border border-line bg-card2 p-3">
            <MapPin className="size-5 shrink-0 text-accent" />
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setPicking(true)}>
              <span className="block truncate font-semibold">{f.place.name}</span>
              <span className="block truncate text-[13px] text-sub">{f.place.address || (f.place.lat != null ? '위치 있음' : '위치 없음 · 눌러서 찾기')}</span>
            </button>
            <button type="button" aria-label="장소 빼기" onClick={() => set({ place: null })} className="grid size-9 place-items-center text-faint">
              <X className="size-5" />
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setPicking(true)} className="field flex items-center gap-2 text-left text-faint">
            <MapPin className="size-5" /> 장소 찾기 (이름 또는 구글맵 링크)
          </button>
        )}
      </Field>

      <Field label="언제">
        <select className="field mb-2" value={f.date} onChange={(e) => set({ date: e.target.value })}>
          <option value="">날짜 미정 (가고 싶은 곳)</option>
          {days.map((d) => (
            <option key={d} value={d}>
              {dayNo(d)}일차 · {shortDate(d)} {cityOf(d) && `· ${cityOf(d)}`}
            </option>
          ))}
        </select>
        {f.date && (
          <>
            <Segmented<When>
              value={when}
              onChange={setWhen}
              options={[
                { value: 'time', label: '시간' },
                { value: 'am', label: '오전' },
                { value: 'pm', label: '오후' },
                { value: 'eve', label: '저녁' },
                { value: 'none', label: '미정' },
              ]}
            />
            {when === 'time' && (
              <div className="mt-2 flex items-center gap-2">
                <input type="time" className="field" value={f.time} onChange={(e) => set({ time: e.target.value })} aria-label="시작 시간" />
                <span className="text-faint">~</span>
                <input type="time" className="field" value={f.endTime ?? ''} onChange={(e) => set({ endTime: e.target.value })} aria-label="끝 시간" />
              </div>
            )}
          </>
        )}
      </Field>

      <Field label="종류">
        <Chips value={f.category} options={catOptions} onChange={(v) => set({ category: v })} />
      </Field>

      <Field label="연락 표시" hint="가족 화면에 ‘지금 전화 가능한지’로 보여요. 자동은 이동·관람만 전화 어려움">
        <Segmented<string>
          value={f.contact ?? 'auto'}
          onChange={(v) => set({ contact: v === 'auto' ? undefined : (v as 'busy' | 'ok') })}
          options={[{ value: 'auto', label: '자동' }, { value: 'busy', label: '전화 어려움' }, { value: 'ok', label: '전화 OK' }]}
        />
      </Field>

      <Field label="메모">
        <textarea className="field" value={f.memo ?? ''} placeholder="예약 여부, 꼭 먹을 메뉴, 가는 방법 등" onChange={(e) => set({ memo: e.target.value })} />
      </Field>

      <Field label={<>챙길 것 <span className="font-normal text-faint">(알림에서 확인해 드려요)</span></>}>
        <PrepField value={f.prep ?? []} onChange={(prep) => set({ prep })} />
      </Field>

      {!!bookings?.length && (
        <Field label="연결된 예약">
          <select className="field" value={f.bookingId ?? ''} onChange={(e) => set({ bookingId: e.target.value || undefined })}>
            <option value="">없음</option>
            {bookings.map((b) => (
              <option key={b.id} value={b.id}>
                {BOOKING_TYPES[b.data.type].label} · {b.data.title} {b.data.date && `(${shortDate(b.data.date)})`}
              </option>
            ))}
          </select>
        </Field>
      )}

      {edit.id && f.date && (
        <label className="mb-4 flex items-center gap-3 px-1">
          <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={!!f.done} onChange={(e) => set({ done: e.target.checked })} />
          <span>다녀왔어요</span>
        </label>
      )}

      <FormActions>
        {edit.id && <Btn variant="danger" icon={Trash2} onClick={del} aria-label="삭제" />}
        <Btn block onClick={save}>
          저장
        </Btn>
      </FormActions>
      <PlacePicker
        open={picking}
        onClose={() => setPicking(false)}
        initial={f.place?.name ?? f.title}
        bias={bias}
        onPick={(place: Place) => set({ place, title: f.title || place.name })}
      />
    </div>
  )
}

// ── 일정의 챙길 것 ────────────────────────────────────────
const PREP_QUICK = ['여권', '예약 확인서', '카드', '충전기', '우산', '커플룩']

function PrepField({ value, onChange }: { value: Prep[]; onChange: (v: Prep[]) => void }) {
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const has = (t: string) => value.some((x) => x.text === t)
  const add = (t: string) => {
    const v = t.trim()
    if (!v || has(v)) return
    onChange([...value, { id: newId('p'), text: v }])
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {PREP_QUICK.map((t) => (
          <button
            type="button"
            key={t}
            onClick={() => (has(t) ? onChange(value.filter((x) => x.text !== t)) : add(t))}
            className={cx('press h-9 rounded-full border px-3 text-[14px] font-medium', has(t) ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-card text-ink')}
          >
            {t}
          </button>
        ))}
        {!typing && (
          <button type="button" onClick={() => setTyping(true)} className="press h-9 rounded-full border border-dashed border-line px-3 text-[14px] font-medium text-sub">
            + 직접 적기
          </button>
        )}
      </div>
      {typing && (
        <div className="mt-2 flex gap-2">
          <input
            className="field"
            autoFocus
            placeholder="예: 커플룩 B세트, 꽃다발"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                add(text)
                setText('')
              }
            }}
            enterKeyHint="done"
          />
          <Btn
            icon={Plus}
            onClick={() => {
              add(text)
              setText('')
            }}
            disabled={!text.trim()}
            aria-label="챙길 것 추가"
          />
        </div>
      )}
      {value.length > 0 && (
        <ul className="mt-3 overflow-hidden rounded-2xl border border-line">
          {value.map((x) => (
            <li key={x.id} className="flex items-center border-b border-line last:border-0">
              <button
                type="button"
                onClick={() => onChange(value.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)))}
                className="flex min-h-[46px] flex-1 items-center gap-3 px-3 text-left"
              >
                <span className={cx('grid size-6 shrink-0 place-items-center rounded-full border-2', x.done ? 'border-ok bg-ok text-white' : 'border-line')}>
                  {x.done && <Check className="size-4" strokeWidth={3} />}
                </span>
                <span className={cx(x.done && 'text-faint line-through')}>{x.text}</span>
              </button>
              <button type="button" aria-label={`${x.text} 빼기`} onClick={() => onChange(value.filter((y) => y.id !== x.id))} className="grid size-11 place-items-center text-faint">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── 날짜별 도시 정하기 ───────────────────────────────────
function DayCitySheet({ date, onClose }: { date: string | null; onClose: () => void }) {
  const { trip, dayNo, cityOf } = useTrip()
  const shown = useLast(date)
  const [custom, setCustom] = useState('')
  if (!shown) return <Sheet open={false} onClose={onClose}>{null}</Sheet>
  const pick = async (city: string) => {
    const dayCities = { ...trip.data.dayCities }
    if (city) dayCities[shown] = city
    else delete dayCities[shown]
    const cities = city && !trip.data.cities.includes(city) ? [...trip.data.cities, city] : trip.data.cities
    await patchItem(trip, { dayCities, cities })
    setCustom('')
    onClose()
  }
  const cur = trip.data.dayCities?.[shown] ?? ''
  return (
    <Sheet open={!!date} onClose={onClose} title={`${dayNo(shown)}일차 머무는 도시`}>
      <p className="mb-3 text-[14px] text-sub">이동하는 날은 도착하는 도시를 고르세요. 안 정하면 전날 도시를 이어서 써요 (지금: {cityOf(shown) || '없음'}).</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {trip.data.cities.map((c) => (
          <Btn key={c} variant={cur === c ? 'primary' : 'line'} small onClick={() => pick(c)}>
            {c}
          </Btn>
        ))}
        {cur && (
          <Btn variant="ghost" small onClick={() => pick('')}>
            지정 안 함
          </Btn>
        )}
      </div>
      <div className="flex gap-2">
        <input className="field" placeholder="다른 도시 이름" value={custom} onChange={(e) => setCustom(e.target.value)} />
        <Btn variant="soft" disabled={!custom.trim()} onClick={() => pick(custom.trim())}>
          추가
        </Btn>
      </div>
    </Sheet>
  )
}
