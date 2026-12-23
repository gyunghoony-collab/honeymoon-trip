// 오늘: 여행 전엔 D-day와 준비 현황, 여행 중엔 지금·다음 일정과 오늘 필요한 것만 모아서
import { useMemo, useState } from 'react'
import { ArrowRight, BedDouble, MoonStar, CalendarDays, ChevronDown, ChevronRight, FileWarning, BookHeart, Luggage, Maximize2, TrainFront, Utensils, MapPin, Navigation, Plane, Shirt, TriangleAlert } from 'lucide-react'
import type { Tab } from '../App'
import { useItems, useTrips } from '../lib/db'
import { addDays, diffDays, longDate, nowMinutes, shortDate, sortMinutes } from '../lib/dates'
import { moveDayBooked } from '../lib/overnight'
import { cityDate } from '../lib/placeLang'
import { PLAN_CATS, cityColor, directionsUrl, money } from '../lib/labels'
import { cityCenter, toKrw, useFx, useWeather, weatherLabel, type DayWeather } from '../lib/live'
import { useTrip } from '../lib/trip'
import type { Item } from '../lib/types'
import { Header } from '../components/Header'
import { Card, CatDot, Progress, SectionTitle, cx } from '../components/ui'
import { OnsiteCard } from '../components/Onsite'
import { FxCalc } from '../components/FxCalc'
import { DiarySheet } from './Album'
import { setMorePage } from '../lib/morePage'
import { ShowCard } from '../components/ShowCard'
import { BookingCard, BookingDetailSheet, missingNights } from './Bookings'
import { PlanSheet, sortPlans, whenLabel, type PlanEdit } from './Plans'
import { TripPicker } from './TripPicker'
import { closesDay } from '../lib/dayEnd'

export function TodayScreen({ go }: { go: (t: Tab, date?: string) => void }) {
  const ctx = useTrip()
  const { trip, tripId, phase, today, days, dayNo, cityOf } = ctx
  const plans = useItems('plan', tripId)
  const bookings = useItems('booking', tripId)
  const packs = useItems('pack', tripId)
  const outfits = useItems('outfit', tripId)
  const expenses = useItems('expense', tripId)
  const [edit, setEdit] = useState<PlanEdit | null>(null)
  const [booking, setBooking] = useState<Item<'booking'> | null>(null)
  const [picker, setPicker] = useState(false)
  const trips = useTrips()
  const t = trip.data
  const route = t.cities.join(' → ')

  // 날씨: 오늘(여행 중) 또는 첫날(여행 전) 도시
  const wxDate = phase === 'during' ? today : t.start
  const wxCity = cityOf(wxDate) || t.cities[0] || ''
  const center = useMemo(() => cityCenter(plans, days.filter((d) => cityOf(d) === wxCity)), [plans, days, cityOf, wxCity])
  const weather = useWeather(wxCity || 'trip', center)

  return (
    <div className="pb-10">
      <Header
        title={phase === 'during' ? `${dayNo(today)}일차 · ${cityOf(today) || '여행 중'}` : t.name}
        sub={phase === 'during' ? longDate(today) : '우리 둘의 여행'}
        right={
          <button onClick={() => setPicker(true)} className="press flex h-9 shrink-0 items-center gap-1 rounded-full bg-card px-3 text-[13px] font-semibold text-sub ring-1 ring-line lg:hidden" aria-label="여행 바꾸기">
            <Plane className="size-4 text-accent" />
            {(trips?.length ?? 0) > 1 ? `여행 ${trips!.length}개` : '여행'}
            <ChevronDown className="size-3.5" />
          </button>
        }
      />
      <TripPicker open={picker} onClose={() => setPicker(false)} currentId={tripId} />
      <div className="mx-auto max-w-xl px-4 lg:mx-0 lg:max-w-[1280px] lg:px-8">
        {phase === 'before' && <Before plans={plans} bookings={bookings} packs={packs} weather={weather} wxCity={wxCity} go={go} route={route} onBooking={setBooking} />}
        {phase === 'during' && (
          <During
            plans={plans}
            bookings={bookings}
            outfits={outfits}
            weather={weather?.find((w) => w.date === today)}
            go={go}
            onPlan={(p) => setEdit({ id: p.id, data: p.data })}
            onBooking={setBooking}
          />
        )}
        {phase === 'after' && <After plans={plans} expenses={expenses} go={go} />}
      </div>
      <PlanSheet edit={edit} onClose={() => setEdit(null)} />
      <BookingDetailSheet item={booking} onClose={() => setBooking(null)} />
    </div>
  )
}

// ── 여행 전 ──────────────────────────────────────────────
function Before({
  plans, bookings, packs, weather, wxCity, go, route, onBooking,
}: {
  plans?: Item<'plan'>[]
  bookings?: Item<'booking'>[]
  packs?: Item<'pack'>[]
  weather?: DayWeather[]
  wxCity: string
  go: (t: Tab, date?: string) => void
  route: string
  onBooking: (b: Item<'booking'>) => void
}) {
  const { trip, today, days, members, dayNo } = useTrip()
  const t = trip.data
  const gaps = useGaps(plans, bookings)
  const dday = diffDays(today, t.start)
  const missing = missingNights(bookings, plans, t.start, t.end)
  const emptyDays = days.filter((d) => !(plans ?? []).some((p) => p.data.date === d))
  // 마지막 일정이 숙소(·공항·집)가 아닌 날: 동선이 숙소로 끝나야 하루가 닫힌다고 봄
  const openDays = useMemo(() => {
    const lodgings: Array<{ lat: number; lng: number }> = []
    for (const b of bookings ?? []) if (b.data.type === 'hotel' && b.data.place?.lat != null && b.data.place?.lng != null) lodgings.push({ lat: b.data.place.lat, lng: b.data.place.lng })
    for (const p of plans ?? []) if (p.data.category === 'stay' && p.data.place?.lat != null && p.data.place?.lng != null) lodgings.push({ lat: p.data.place.lat, lng: p.data.place.lng })
    const out: Array<{ date: string; plan: Item<'plan'> }> = []
    for (const d of days) {
      const list = sortPlans((plans ?? []).filter((p) => p.data.date === d && !p.data.skip))
      const last = list[list.length - 1]
      if (last && !closesDay(last.data, lodgings)) out.push({ date: d, plan: last })
    }
    return out
  }, [plans, bookings, days])
  const packDone = (packs ?? []).filter((p) => p.data.done).length
  const toBuy = (packs ?? []).filter((p) => p.data.toBuy && !p.data.done).length
  const next = [...(bookings ?? [])].filter((b) => b.data.date >= today).sort((a, b) => a.data.date.localeCompare(b.data.date))[0]
  const tripWx = (weather ?? []).filter((w) => w.date >= t.start && w.date <= t.end)
  const firstDay = sortPlans((plans ?? []).filter((p) => p.data.date === t.start))

  // 데이터를 아직 읽는 중이면 "일정 0개·비어 있는 날" 같은 잘못된 경고 대신 자리만 보여 줍니다
  if (!plans || !bookings || !packs) {
    return (
      <div>
        <div className="relative mt-1 overflow-hidden rounded-[26px] bg-accent p-5 text-accent-ink shadow-card lg:p-7">
          <p className="text-[15px] font-semibold opacity-90">출발까지</p>
          <p className="text-[56px] leading-none font-black tabular lg:text-[72px]">D-{dday}</p>
          <p className="mt-3 text-[15px] font-semibold opacity-95">
            {shortDate(t.start)} ~ {shortDate(t.end)}
          </p>
        </div>
        <SectionTitle>준비 현황</SectionTitle>
        <Card>
          <p className="animate-pulse py-6 text-center text-[14px] text-sub">일정과 예약을 불러오는 중이에요…</p>
        </Card>
      </div>
    )
  }

  return (
    <TwoCols>
      <div>
      <div className="relative mt-1 overflow-hidden rounded-[26px] bg-accent p-5 text-accent-ink shadow-card lg:p-7">
        <div className="absolute -top-10 -right-8 size-40 rounded-full bg-white/10" />
        <div className="absolute -right-2 -bottom-14 size-32 rounded-full bg-white/10" />
        <p className="text-[15px] font-semibold opacity-90">출발까지</p>
        <p className="text-[56px] leading-none font-black tabular lg:text-[72px]">D-{dday}</p>
        <p className="mt-3 text-[15px] font-semibold opacity-95">
          {shortDate(t.start)} ~ {shortDate(t.end)} · {days.length - 1}박 {days.length}일
        </p>
        {route && <p className="mt-1 text-[15px] opacity-90">{route}</p>}
      </div>

      <SectionTitle>준비 현황</SectionTitle>
      <Card className="divide-y divide-line !py-1">
        <button onClick={() => go('more')} className="flex w-full items-center gap-3 py-3 text-left">
          <CatDot icon={Luggage} color="#3b7a57" size={38} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              준비물 {packDone}/{packs?.length ?? 0}
              {toBuy > 0 && <span className="ml-2 text-[13px] font-semibold text-warn">살 것 {toBuy}개</span>}
            </p>
            <div className="mt-1.5 flex gap-3">
              {members.map((m) => {
                const mine = (packs ?? []).filter((p) => p.data.owner === m.id)
                return (
                  <div key={m.id} className="flex-1">
                    <p className="mb-1 text-[12px] text-sub">
                      {m.name} {mine.filter((p) => p.data.done).length}/{mine.length}
                    </p>
                    <Progress value={mine.length ? mine.filter((p) => p.data.done).length / mine.length : 0} />
                  </div>
                )
              })}
            </div>
          </div>
          <ChevronRight className="size-5 text-faint" />
        </button>
        <button onClick={() => go('bookings')} className="flex w-full items-center gap-3 py-3 text-left">
          <CatDot icon={BedDouble} color={missing.length ? '#b7791f' : '#5b4fa3'} size={38} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{missing.length ? `숙소 없는 밤 ${missing.length}일` : '숙소 예약 모두 완료'}</p>
            <p className="truncate text-[13px] text-sub">{missing.length ? missing.map((d) => shortDate(d)).join(', ') : `예약 ${bookings?.length ?? 0}건`}</p>
          </div>
          {missing.length > 0 && <TriangleAlert className="size-5 text-warn" />}
          <ChevronRight className="size-5 text-faint" />
        </button>
        <button onClick={() => go('plans', emptyDays[0] ?? t.start)} className="flex w-full items-center gap-3 py-3 text-left">
          <CatDot icon={CalendarDays} color="#2f5d8a" size={38} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">일정 {plans?.length ?? 0}개</p>
            <p className="truncate text-[13px] text-sub">{emptyDays.length ? `비어 있는 날: ${emptyDays.map((d) => `${dayNo(d)}일차`).join(', ')}` : '모든 날에 일정이 있어요'}</p>
          </div>
          <ChevronRight className="size-5 text-faint" />
        </button>
        <button onClick={() => go('bookings')} className="flex w-full items-center gap-3 py-3 text-left">
          <CatDot icon={TrainFront} color={gaps.moves.length ? '#b7791f' : '#1f7f86'} size={38} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{gaps.moves.length ? `교통편 예약 없는 이동일 ${gaps.moves.length}일` : '이동일 교통편 예약 모두 있음'}</p>
            {gaps.moves.length ? (
              <ul className="mt-0.5 text-[13px] text-sub">
                {gaps.moves.map((m) => (
                  <li key={m.date}>
                    {shortDate(m.date)} · {m.label}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-sub">이동하는 날 {gaps.moveDays}일</p>
            )}
          </div>
          {gaps.moves.length > 0 && <TriangleAlert className="size-5 text-warn" />}
          <ChevronRight className="size-5 text-faint" />
        </button>
        <button onClick={() => go('plans', openDays[0]?.date || t.start)} className="flex w-full items-center gap-3 py-3 text-left">
          <CatDot icon={MoonStar} color={openDays.length ? '#b7791f' : '#5b4fa3'} size={38} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{openDays.length ? `마지막 일정이 숙소가 아닌 날 ${openDays.length}일` : '모든 날이 숙소(공항·집)로 끝나요'}</p>
            {openDays.length ? (
              <ul className="mt-0.5 text-[13px] text-sub">
                {openDays.slice(0, 4).map((o) => (
                  <li key={o.date} className="truncate">
                    {shortDate(o.date)} · {o.plan.data.title || o.plan.data.place?.name}
                  </li>
                ))}
                {openDays.length > 4 && <li>외 {openDays.length - 4}일</li>}
              </ul>
            ) : (
              <p className="text-[13px] text-sub">하루의 동선이 숙소로 닫혀요</p>
            )}
          </div>
          {openDays.length > 0 && <TriangleAlert className="size-5 text-warn" />}
          <ChevronRight className="size-5 text-faint" />
        </button>
        <button onClick={() => go('plans', gaps.food[0]?.data.date || t.start)} className="flex w-full items-center gap-3 py-3 text-left">
          <CatDot icon={Utensils} color="#b4513a" size={38} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{gaps.food.length ? `아직 안 정한 식당 ${gaps.food.length}곳` : '식당 모두 정함'}</p>
            <p className="text-[13px] text-sub">
              {gaps.food.length
                ? gaps.food.slice(0, 3).map((p) => `${dayNo(p.data.date)}일차 ${p.data.title}`).join(' · ') + (gaps.food.length > 3 ? ` 외 ${gaps.food.length - 3}곳` : '')
                : '식사 일정마다 장소가 있어요'}
            </p>
          </div>
          <ChevronRight className="size-5 text-faint" />
        </button>
        <button onClick={() => go('bookings')} className="flex w-full items-center gap-3 py-3 text-left">
          <CatDot icon={FileWarning} color={gaps.docs.length ? '#b7791f' : '#5b4fa3'} size={38} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{gaps.docs.length ? `예약번호·바우처 없는 예약 ${gaps.docs.length}건` : '예약 서류 모두 있음'}</p>
            <p className="text-[13px] text-sub">
              {gaps.docs.length ? gaps.docs.map((b) => b.data.title).join(' · ') : '인터넷 없이도 바우처를 꺼내 볼 수 있어요'}
            </p>
          </div>
          {gaps.docs.length > 0 && <TriangleAlert className="size-5 text-warn" />}
          <ChevronRight className="size-5 text-faint" />
        </button>
      </Card>
      {t.currency !== 'KRW' && <FxCalc currency={t.currency} onExpense={() => go('more')} className="mt-3" />}
      </div>

      <div>
      {tripWx.length > 0 && (
        <>
          <SectionTitle>{wxCity} 날씨 예보</SectionTitle>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
            {tripWx.map((w) => (
              <WeatherChip key={w.date} w={w} />
            ))}
          </div>
        </>
      )}

      {next && (
        <>
          <SectionTitle>다가오는 예약</SectionTitle>
          <BookingCard item={next} onClick={() => onBooking(next)} />
        </>
      )}

      {firstDay.length > 0 && (
        <>
          <SectionTitle right={<MoreLink onClick={() => go('plans', t.start)} />}>첫날 일정</SectionTitle>
          <Card className="!py-1">
            {firstDay.slice(0, 5).map((p) => (
              <MiniPlan key={p.id} item={p} onClick={() => go('plans', t.start)} />
            ))}
          </Card>
        </>
      )}
      </div>
    </TwoCols>
  )
}

/** 휴대폰에서는 위아래로 차례대로, 컴퓨터에서는 왼쪽·오른쪽 두 칸으로 */
function TwoCols({ children }: { children: React.ReactNode }) {
  return <div className="lg:grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:[&>div>*:first-child]:mt-1">{children}</div>
}

/** 빠진 준비 찾기: 교통편 없는 이동일, 장소 안 정한 식사, 서류 없는 예약 */
function useGaps(plans?: Item<'plan'>[], bookings?: Item<'booking'>[]) {
  const { trip, days, cityOf } = useTrip()
  const t = trip.data
  return useMemo(() => {
    const list: Array<{ date: string; label: string }> = []
    days.forEach((d, i) => {
      const prev = i === 0 ? '' : cityOf(days[i - 1])
      const cur = cityOf(d)
      let label = ''
      // 국내여행(원화)은 출발·집으로, 해외여행은 출국·귀국
      const home = t.currency === 'KRW' ? ['출발', '집으로'] : ['출국', '귀국']
      if (i === 0) label = `${home[0]} → ${cur || t.cities[0] || ''}`
      else if (i === days.length - 1 && d === t.end) label = `${cur || prev || t.cities[t.cities.length - 1] || ''} → ${home[1]}`
      else if (cur && prev && cur !== prev) label = `${prev} → ${cur}`
      if (label) list.push({ date: d, label })
    })
    const planData = (plans ?? []).map((p) => p.data)
    const bookingData = (bookings ?? []).map((b) => b.data)
    const moves = list.filter((m) => !moveDayBooked(planData, bookingData, m.date))
    const food = sortPlans((plans ?? []).filter((p) => p.data.date && p.data.category === 'food' && !p.data.place?.name)).sort((a, b) => a.data.date.localeCompare(b.data.date))
    const docs = (bookings ?? []).filter((b) => b.data.type !== 'insurance' && !b.data.code?.trim() && !(b.data.files ?? []).length)
    return { moves, moveDays: list.length, food, docs }
  }, [plans, bookings, days, cityOf, t.cities, t.end])
}

// ── 여행 중 ──────────────────────────────────────────────
function During({
  plans, bookings, outfits, weather, go, onPlan, onBooking,
}: {
  plans?: Item<'plan'>[]
  bookings?: Item<'booking'>[]
  outfits?: Item<'outfit'>[]
  weather?: DayWeather
  go: (t: Tab, date?: string) => void
  onPlan: (p: Item<'plan'>) => void
  onBooking: (b: Item<'booking'>) => void
}) {
  const { today, cityOf, members, days, dayNo, trip } = useTrip()
  const city = cityOf(today)
  const [show, setShow] = useState(false)
  const [diary, setDiary] = useState(false)
  const list = sortPlans((plans ?? []).filter((p) => p.data.date === today))
  const now = nowMinutes()
  const timed = list.filter((p) => p.data.time || p.data.slot)
  const current = [...timed].reverse().find((p) => sortMinutes(p.data) <= now)
  const next = timed.find((p) => sortMinutes(p.data) > now)
  const stay = (bookings ?? []).find((b) => b.data.type === 'hotel' && b.data.date <= today && (b.data.endDate ?? b.data.date) > today)
  const todayBookings = (bookings ?? []).filter((b) => b !== stay && (b.data.date === today || (b.data.type === 'hotel' && b.data.endDate === today)))
  const outfit = (outfits ?? []).find((o) => o.data.date === today)
  const tomorrow = addDays(today, 1)
  const tomorrowCity = cityOf(tomorrow)
  const moving = tomorrowCity && tomorrowCity !== cityOf(today)

  const done = list.filter((p) => p.data.done).length
  return (
    <TwoCols>
      <div>
      <div className="relative mt-1 overflow-hidden rounded-[26px] p-5 text-white shadow-card" style={{ background: cityColor(city) ?? 'var(--accent)' }}>
        <div className="absolute -top-10 -right-8 size-40 rounded-full bg-white/10" />
        <div className="absolute -right-2 -bottom-14 size-32 rounded-full bg-white/10" />
        <p className="text-[15px] font-semibold opacity-90">
          {dayNo(today)}일차 / {days.length}일
        </p>
        <p className="text-[40px] leading-tight font-black">{city || '여행 중'}</p>
        <p className="mt-1 text-[15px] opacity-90">
          {list.length ? `오늘 일정 ${list.length}개${done ? ` · 다녀옴 ${done}` : ''}` : '오늘은 쉬는 날'}
          {moving ? ` · 내일 ${tomorrowCity}로` : ''}
        </p>
        <div className="mt-3 flex gap-1">
          {days.map((d) => (
            <span key={d} className={cx('h-1.5 flex-1 rounded-full', d <= today ? 'bg-white' : 'bg-white/30')} />
          ))}
        </div>
      </div>

      {weather && (
        <div className="mt-3 flex items-center gap-3 rounded-[22px] bg-sky-soft p-4 text-sky">
          <span className="text-[34px] leading-none">{weatherLabel(weather.code).emoji}</span>
          <div className="flex-1">
            <p className="text-[17px] font-bold">
              {weatherLabel(weather.code).text} · {weather.min}° / {weather.max}°
            </p>
            <p className="text-[14px] opacity-80">{weather.rain >= 40 ? `비 올 확률 ${weather.rain}% · 우산 챙기세요` : `비 올 확률 ${weather.rain}%`}</p>
          </div>
        </div>
      )}

      {(current || next) && (
        <div className="mt-3 space-y-2.5">
          {current && <NowCard label="지금" item={current} onClick={() => onPlan(current)} highlight={!next} />}
          {next && <NowCard label="다음" item={next} onClick={() => onPlan(next)} highlight />}
        </div>
      )}

      {trip.data.currency !== 'KRW' && <FxCalc currency={trip.data.currency} onExpense={() => go('more')} className="mt-3" />}

      <OnsiteCard bookings={bookings} today={today} only="today" className="mt-3" />

      <button onClick={() => setDiary(true)} className="press mt-3 flex w-full items-center gap-3 rounded-[22px] bg-card p-4 text-left shadow-card">
        <BookHeart className="size-6 shrink-0 text-accent" />
        <span className="flex-1">
          <b className="block">오늘 한 줄 남기기</b>
          <span className="text-[13px] text-sub">사진 몇 장과 한 줄 → 날짜별 앨범</span>
        </span>
        <ChevronRight className="size-5 text-faint" />
      </button>
      <DiarySheet date={diary ? today : null} onClose={() => setDiary(false)} />

      {stay && (
        <>
          <SectionTitle
            right={
              stay.data.place && (
                <button onClick={() => setShow(true)} className="press flex h-8 items-center gap-1 rounded-full bg-accent-soft px-3 text-[13px] font-semibold text-accent">
                  <Maximize2 className="size-3.5" /> 보여 주기
                </button>
              )
            }
          >
            오늘 묵는 곳
          </SectionTitle>
          <BookingCard item={stay} onClick={() => onBooking(stay)} />
          <ShowCard place={show ? (stay.data.place ?? null) : null} city={cityOf(cityDate(stay.data))} label="오늘 묵는 곳" onClose={() => setShow(false)} />
        </>
      )}

      {todayBookings.length > 0 && (
        <>
          <SectionTitle>오늘 예약</SectionTitle>
          <div className="space-y-2.5">
            {todayBookings.map((b) => (
              <BookingCard key={b.id} item={b} onClick={() => onBooking(b)} />
            ))}
          </div>
        </>
      )}

      </div>

      <div>
      <SectionTitle right={<MoreLink onClick={() => go('plans', today)} />}>오늘 일정 {list.length}개</SectionTitle>
      {list.length ? (
        <Card className="!py-1">
          {list.map((p) => (
            <MiniPlan key={p.id} item={p} onClick={() => onPlan(p)} />
          ))}
        </Card>
      ) : (
        <Card onClick={() => go('plans', today)} className="text-center text-sub">
          오늘은 일정이 없어요. 자유롭게 쉬어요 🙂
        </Card>
      )}

      {outfit && (
        <>
          <SectionTitle>오늘의 커플룩</SectionTitle>
          <Card onClick={() => go('more')} className="flex items-center gap-3">
            <CatDot icon={Shirt} color="#a63d6b" size={40} />
            <div className="min-w-0 flex-1 text-[14px]">
              {outfit.data.title && <p className="font-bold">{outfit.data.title}</p>}
              {members.map((m) => {
                const l = outfit.data[m.id]
                const txt = [l?.top, l?.bottom, l?.shoes, l?.acc].filter(Boolean).join(' · ')
                return txt ? (
                  <p key={m.id} className="truncate text-sub">
                    <b className="text-ink">{m.name}</b> {txt}
                  </p>
                ) : null
              })}
            </div>
          </Card>
        </>
      )}

      {moving && (
        <>
          <SectionTitle>내일</SectionTitle>
          <Card onClick={() => go('plans', tomorrow)} className="flex items-center gap-3">
            <CatDot icon={ArrowRight} color="#1f7f86" size={40} />
            <p className="font-semibold">
              {cityOf(today)} → {tomorrowCity} 이동하는 날이에요
            </p>
          </Card>
        </>
      )}
      </div>
    </TwoCols>
  )
}

function NowCard({ label, item, onClick, highlight }: { label: string; item: Item<'plan'>; onClick: () => void; highlight?: boolean }) {
  const p = item.data
  const cat = PLAN_CATS[p.category] ?? PLAN_CATS.etc
  return (
    <Card onClick={onClick} className={cx(highlight && 'ring-2 ring-accent')}>
      <div className="flex items-center gap-3">
        <CatDot icon={cat.icon} color={cat.color} size={44} />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-accent">
            {label} · {whenLabel(p)}
          </p>
          <p className="truncate text-[17px] font-bold">{p.title}</p>
          {p.place?.name && p.place.name !== p.title && <p className="truncate text-[14px] text-sub">{p.place.name}</p>}
        </div>
      </div>
      {p.place && (
        <a
          href={directionsUrl(p.place)}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="press mt-3 flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-sky text-[15px] font-semibold text-white"
        >
          <Navigation className="size-4" /> 구글맵으로 길찾기
        </a>
      )}
    </Card>
  )
}

// ── 여행 후 ──────────────────────────────────────────────
function After({ plans, expenses, go }: { plans?: Item<'plan'>[]; expenses?: Item<'expense'>[]; go: (t: Tab, date?: string) => void }) {
  const { trip, days } = useTrip()
  const fx = useFx(trip.data.currency)
  const total = (expenses ?? []).reduce((s, e) => s + (e.data.krw ?? toKrw(e.data.amount, e.data.currency, fx) ?? 0), 0)
  const done = (plans ?? []).filter((p) => p.data.done).length
  return (
    <div className="mt-2 rounded-[26px] bg-card p-6 text-center shadow-card">
      <p className="mb-2 text-[40px]">💐</p>
      <p className="text-[20px] font-extrabold">여행을 무사히 마쳤어요</p>
      <p className="mt-2 text-sub">
        {days.length}일 동안 {trip.data.cities.length}개 도시, 일정 {plans?.length ?? 0}개{done ? ` (다녀옴 ${done})` : ''}
      </p>
      {total > 0 && <p className="mt-1 text-sub">쓴 돈 약 {money(total, 'KRW')}</p>}
      <button onClick={() => { setMorePage('album'); go('more') }} className="press mt-5 inline-flex h-12 items-center gap-2 rounded-2xl bg-accent px-5 font-semibold text-accent-ink">
        <BookHeart className="size-5" /> 우리 여행 앨범 보기
      </button>
    </div>
  )
}

// ── 작은 부품 ────────────────────────────────────────────
function MiniPlan({ item, onClick }: { item: Item<'plan'>; onClick: () => void }) {
  const p = item.data
  const cat = PLAN_CATS[p.category] ?? PLAN_CATS.etc
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 border-b border-line py-2.5 text-left last:border-0">
      <span className="w-12 shrink-0 text-right text-[13px] font-bold text-sub tabular">{whenLabel(p) || '·'}</span>
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: cat.color }} />
      <span className={cx('min-w-0 flex-1 truncate font-semibold', p.done && 'text-faint line-through')}>{p.title}</span>
      {p.place?.lat != null && <MapPin className="size-4 shrink-0 text-faint" />}
    </button>
  )
}

function MoreLink({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center text-[14px] font-semibold text-accent">
      전체 보기 <ChevronRight className="size-4" />
    </button>
  )
}

function WeatherChip({ w }: { w: DayWeather }) {
  const l = weatherLabel(w.code)
  return (
    <div className="flex w-[84px] shrink-0 flex-col items-center rounded-2xl bg-card py-2.5 shadow-card">
      <span className="text-[12px] font-semibold text-sub">{shortDate(w.date).split(' ')[0]}</span>
      <span className="my-0.5 text-[24px]">{l.emoji}</span>
      <span className="text-[13px] font-bold tabular">
        {w.min}° / {w.max}°
      </span>
    </div>
  )
}

