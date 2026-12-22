// 지도: 일차별 색깔 번호 핀과 이동 순서 선. 핀을 누르면 아래에 카드 → 구글맵 길찾기
import { useEffect, useMemo, useState } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Polyline, TileLayer, CircleMarker, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { ChevronLeft, LocateFixed, MapPinOff, Navigation, Pencil, X } from 'lucide-react'
import { toast } from 'sonner'
import { useItems } from '../lib/db'
import { shortDate } from '../lib/dates'
import { DAY_COLORS, directionsUrl } from '../lib/labels'
import { useTrip } from '../lib/trip'
import type { Item } from '../lib/types'
import { groupLabel, groupPins, routePoints, type Pin, type PinGroup } from '../lib/pins'
import { Header } from '../components/Header'
import { useTiles } from '../lib/tiles'
import { Btn, Chips, Sheet } from '../components/ui'
import { PlanSheet, sortPlans, whenLabel, type PlanEdit } from './Plans'
import { AutoPlacesSheet, usePlacesToFind } from '../components/AutoPlaces'

export type { Pin }
// 마우스를 쓸 수 있는 화면(컴퓨터)에서만 말풍선을 띄움 (휴대폰은 눌러서 아래 카드로 봄)
const canHover = () => typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches
let lastFilter: string | undefined

export function MapScreen() {
  const tiles = useTiles()
  const { tripId, days, today, phase, dayNo, cityOf } = useTrip()
  const plans = useItems('plan', tripId)
  const [filter, setFilter] = useState<string>(() => lastFilter ?? (phase === 'during' ? today : 'all'))
  useEffect(() => {
    lastFilter = filter
  }, [filter])
  const [sel, setSel] = useState<Pin | null>(null)
  const [selGroup, setSelGroup] = useState<PinGroup | null>(null)
  const [edit, setEdit] = useState<PlanEdit | null>(null)
  const [me, setMe] = useState<[number, number] | null>(null)

  const colorOf = (date: string) => (date ? DAY_COLORS[(dayNo(date) - 1 + DAY_COLORS.length) % DAY_COLORS.length] : '#7a6d5e')

  const [missingOpen, setMissingOpen] = useState(false)
  const [autoOpen, setAutoOpen] = useState(false)
  const toFind = usePlacesToFind(plans)
  const { pins, groups, lines, noPlace } = useMemo(() => {
    const pins: Pin[] = []
    const dayPins: Array<{ color: string; pins: Pin[] }> = []
    const noPlace: Item<'plan'>[] = []
    const groups = filter === 'all' ? [...days, ''] : [filter === 'wish' ? '' : filter]
    for (const d of groups) {
      const list = sortPlans((plans ?? []).filter((p) => p.data.date === d))
      const mine: Pin[] = []
      let n = 0
      for (const p of list) {
        const pl = p.data.place
        if (pl?.lat == null || pl?.lng == null) {
          if (pl?.name && !['flight', 'train', 'bus', 'taxi'].includes(p.data.category)) noPlace.push(p)
          continue
        }
        n++
        const pin = { item: p, n, color: colorOf(d), lat: pl.lat, lng: pl.lng }
        pins.push(pin)
        mine.push(pin)
      }
      if (d && mine.length > 1) dayPins.push({ color: colorOf(d), pins: mine })
    }
    const grouped = groupPins(pins)
    const lines = dayPins.map((x) => ({ color: x.color, pts: routePoints(grouped, x.pins) })).filter((l) => l.pts.length > 1)
    return { pins, groups: grouped, lines, noPlace }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, filter, days])

  const locate = () => {
    if (!navigator.geolocation) return toast.error('위치를 쓸 수 없어요')
    navigator.geolocation.getCurrentPosition(
      (pos) => setMe([pos.coords.latitude, pos.coords.longitude]),
      () => toast.error('위치 권한을 허용해 주세요'),
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const options = [
    { value: 'all', label: '전체' },
    ...days.map((d) => ({ value: d, label: `${dayNo(d)}일차` })),
    { value: 'wish', label: '가고 싶은 곳' },
  ]

  return (
    <div className="flex h-full flex-col">
      <Header title="지도" sub={filter === 'all' ? '모든 일정' : filter === 'wish' ? '날짜 안 정한 곳' : shortDate(filter)} />
      <div className="shrink-0 px-5 pb-2 lg:px-8">
        <Chips value={filter} options={options} onChange={(v) => (setFilter(v), setSel(null), setSelGroup(null))} scroll />
      </div>
      <div className="relative isolate min-h-0 flex-1">
        <MapContainer center={[45.46, 9.19]} zoom={5} zoomControl={false} className="h-full w-full" attributionControl>
          <TileLayer key={tiles.url} url={tiles.url} subdomains={tiles.subdomains} crossOrigin="anonymous" maxZoom={tiles.maxZoom} attribution={tiles.attribution} />
          {lines.map((l, i) => (
            <Polyline key={i} positions={l.pts} pathOptions={{ color: l.color, weight: 3, opacity: 0.7, dashArray: '6 6' }} />
          ))}
          <PinLayer cityOf={cityOf} groups={groups} selId={selGroup?.id} onPick={(g) => (setSelGroup(g), setSel(g.pins.length === 1 ? g.pins[0] : null))} />
          {me && <CircleMarker center={me} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2f7cf6', fillOpacity: 1 }} />}
          <FitBounds pins={pins} me={me} filter={filter} />
        </MapContainer>

        <button
          aria-label="내 위치"
          onClick={locate}
          className="press absolute top-3 right-3 z-[500] grid size-11 place-items-center rounded-full bg-card text-sky shadow-card"
        >
          <LocateFixed className="size-5" />
        </button>
        {(noPlace.length > 0 || toFind.length > 0) && !sel && !selGroup && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-[500] flex justify-center">
            <button onClick={() => setMissingOpen(true)} className="press pointer-events-auto flex h-10 items-center gap-1.5 rounded-full bg-card px-4 text-[14px] font-semibold text-ink shadow-card">
              <MapPinOff className="size-4 text-warn" /> 위치 없는 장소 {Math.max(noPlace.length, toFind.length)}곳 · 찾아 넣기
            </button>
          </div>
        )}
        {!sel && selGroup && selGroup.pins.length > 1 && (
          <div className="absolute inset-x-3 bottom-3 z-[500] mx-auto max-h-[60%] max-w-xl overflow-y-auto rounded-[22px] bg-card p-4 shadow-lg fade-up">
            <div className="mb-2 flex items-center gap-2">
              <p className="flex-1 text-[15px] font-bold">같은 장소 일정 {selGroup.pins.length}개 · {groupLabel(selGroup)}번</p>
              <button aria-label="닫기" onClick={() => setSelGroup(null)} className="grid size-9 place-items-center text-faint">
                <X className="size-5" />
              </button>
            </div>
            <ul className="divide-y divide-line">
              {selGroup.pins.map((p) => (
                <li key={p.item.id}>
                  <button onClick={() => setSel(p)} className="press flex w-full items-center gap-3 py-2.5 text-left">
                    <span className="num-pin shrink-0" style={{ background: p.color }}>
                      {p.item.data.date ? p.n : '♥'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{p.item.data.title || p.item.data.place?.name}</span>
                      <span className="block text-[13px] text-sub">{pinMeta(p, spansDays(selGroup))}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {sel && (
          <div className="absolute inset-x-3 bottom-3 z-[500] mx-auto max-w-xl rounded-[22px] bg-card p-4 shadow-lg fade-up">
            {selGroup && selGroup.pins.length > 1 && (
              <button onClick={() => setSel(null)} className="press mb-2 flex items-center gap-1 text-[13px] font-semibold text-accent">
                <ChevronLeft className="size-4" /> 같은 장소 일정 {selGroup.pins.length}개 · {groupLabel(selGroup)}번 목록
              </button>
            )}
            <div className="flex items-start gap-3">
              <span className="num-pin shrink-0" style={{ background: sel.color }}>
                {sel.item.data.date ? sel.n : '♥'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-sub">
                  {sel.item.data.date ? `${dayNo(sel.item.data.date)}일차 · ${shortDate(sel.item.data.date)}` : '가고 싶은 곳'} {whenLabel(sel.item.data) && `· ${whenLabel(sel.item.data)}`}
                </p>
                <p className="truncate text-[17px] font-bold">{sel.item.data.title}</p>
                {sel.item.data.place?.name !== sel.item.data.title && <p className="truncate text-[14px] text-sub">{sel.item.data.place?.name}</p>}
              </div>
              <button aria-label="닫기" onClick={() => (setSel(null), setSelGroup(null))} className="grid size-9 place-items-center text-faint">
                <X className="size-5" />
              </button>
            </div>
            <div className="mt-3 flex gap-2">
              <a
                href={directionsUrl(sel.item.data.place!)}
                target="_blank"
                rel="noreferrer"
                className="press flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-sky font-semibold text-white"
              >
                <Navigation className="size-4" /> 길찾기
              </a>
              <button
                onClick={() => setEdit({ id: sel.item.id, data: sel.item.data })}
                className="press flex h-11 items-center gap-1.5 rounded-2xl border border-line px-4 font-semibold"
              >
                <Pencil className="size-4" /> 일정
              </button>
            </div>
          </div>
        )}
      </div>
      <Sheet open={missingOpen} onClose={() => setMissingOpen(false)} title="위치 없는 장소">
        {toFind.length > 0 && (
          <Btn block className="mb-3" onClick={() => (setMissingOpen(false), setAutoOpen(true))}>
            ✨ 자동으로 한 번에 찾기 ({toFind.length}곳)
          </Btn>
        )}
        <p className="mb-3 text-[14px] text-sub">하나씩 고르려면 눌러서 장소를 다시 고르세요. 구글맵 링크를 붙여 넣어도 돼요.</p>
        <ul className="overflow-hidden rounded-2xl bg-card2 ring-1 ring-line">
          {noPlace.map((p) => (
            <li key={p.id} className="border-b border-line last:border-0">
              <button
                onClick={() => {
                  setMissingOpen(false)
                  setEdit({ id: p.id, data: p.data })
                }}
                className="flex w-full items-center gap-3 px-4 py-3 text-left"
              >
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{p.data.place?.name}</b>
                  <span className="text-[13px] text-sub">
                    {p.data.date ? `${dayNo(p.data.date)}일차 · ` : ''}
                    {p.data.title}
                  </span>
                </span>
                <span className="text-[13px] font-semibold text-accent">찾기</span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
      <PlanSheet edit={edit} onClose={() => setEdit(null)} />
      <AutoPlacesSheet open={autoOpen} onClose={() => setAutoOpen(false)} targets={toFind} />
    </div>
  )
}

const iconCache = new Map<string, L.DivIcon>()
/** 핀 모양: 하나면 동그라미 "3", 겹치면 알약 모양 "1·2". 날짜가 섞이면 색을 나란히 칠함 */
export function groupIcon(g: PinGroup, on: boolean) {
  const label = groupLabel(g)
  const colors = [...new Set(g.pins.map((p) => p.color))]
  const bg = colors.length > 1 ? `linear-gradient(90deg,${colors.map((c, i) => `${c} ${(i / colors.length) * 100}% ${((i + 1) / colors.length) * 100}%`).join(',')})` : colors[0]
  const key = `${bg}-${label}-${on}`
  let icon = iconCache.get(key)
  if (!icon) {
    const h = on ? 36 : 28
    const w = Math.max(h, Math.round(14 + label.length * (on ? 9.5 : 8)))
    icon = L.divIcon({
      className: '',
      html: `<div class="num-pin" style="background:${bg};width:${w}px;height:${h}px;font-size:${on ? 15 : 13}px;white-space:nowrap">${label}</div>`,
      iconSize: [w, h],
      iconAnchor: [w / 2, h / 2],
    })
    iconCache.set(key, icon)
  }
  return icon
}

export const spansDays = (g: PinGroup) => new Set(g.pins.map((p) => p.item.data.date)).size > 1
/** "10:00 · 인천공항" 같은 보조 줄 (날짜가 섞인 묶음이면 앞에 날짜) */
export function pinMeta(p: Pin, withDay: boolean) {
  const d = p.item.data
  return [withDay ? (d.date ? shortDate(d.date) : '날짜 미정') : '', whenLabel(d) || '시간 미정'].filter(Boolean).join(' · ')
}
/** 말풍선 한 줄씩: "1번 · 10:00 · 제목" */
export function PinLines({ group }: { group: PinGroup }) {
  const withDay = spansDays(group)
  return (
    <div className="space-y-0.5 text-[13px]">
      {group.pins.map((p) => (
        <div key={p.item.id} className="whitespace-nowrap">
          <b>{p.item.data.date ? `${p.n}번` : '♥'}</b> · {pinMeta(p, withDay)} · {p.item.data.title || p.item.data.place?.name}
        </div>
      ))}
    </div>
  )
}

export type Cluster = { id: string; groups: PinGroup[]; lat: number; lng: number }

/** 화면에서 서로 가까운(약 44픽셀) 핀 묶음들을 하나로 합칩니다 (지도 컴포넌트 안에서만 사용) */
export function useClusters(groups: PinGroup[]): Cluster[] {
  const map = useMap()
  const [zoom, setZoom] = useState(map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  return useMemo(() => {
    const out: Cluster[] = []
    const pts = new Map<string, L.Point>()
    for (const g of groups) pts.set(g.id, map.project([g.lat, g.lng], zoom))
    for (const g of groups) {
      const pt = pts.get(g.id)!
      const c = zoom >= 18 ? undefined : out.find((x) => x.groups.some((m) => pts.get(m.id)!.distanceTo(pt) < 44))
      if (c) c.groups.push(g)
      else out.push({ id: g.id, groups: [g], lat: g.lat, lng: g.lng })
    }
    for (const c of out) c.id = c.groups.map((g) => g.id).join('|')
    return out
  }, [groups, zoom, map])
}

/** 여러 곳이 모인 묶음: "N" 동그라미 + 도시별 개수 이름표. 누르면 그 부분으로 확대 */
export function ClusterMarker({ c, cityOf }: { c: Cluster; cityOf: (d: string) => string }) {
  const map = useMap()
  const total = c.groups.reduce((n, g) => n + g.pins.length, 0)
  return (
    <Marker
      position={[c.groups.reduce((a, g) => a + g.lat, 0) / c.groups.length, c.groups.reduce((a, g) => a + g.lng, 0) / c.groups.length]}
      icon={clusterIcon(total, cityCaption(c, cityOf))}
      eventHandlers={{ click: () => map.fitBounds(L.latLngBounds(c.groups.map((g) => [g.lat, g.lng] as [number, number])), { padding: [60, 60], maxZoom: 18 }) }}
    >
      {canHover() && <Tooltip direction="top" offset={[0, -18]}>일정 {total}곳이 모여 있어요 · 누르면 확대</Tooltip>}
    </Marker>
  )
}

function PinLayer({ groups, selId, onPick, cityOf }: { groups: PinGroup[]; selId?: string; onPick: (g: PinGroup) => void; cityOf: (d: string) => string }) {
  const items = useClusters(groups)
  return (
    <>
      {items.map((c) => {
        if (c.groups.length > 1) return <ClusterMarker key={'c' + c.id} c={c} cityOf={cityOf} />
        const g = c.groups[0]
        return (
          <Marker key={g.id} position={[g.lat, g.lng]} icon={groupIcon(g, selId === g.id)} eventHandlers={{ click: () => onPick(g) }} zIndexOffset={selId === g.id ? 1000 : 0}>
            {g.pins.length > 1 && canHover() && (
              <Tooltip direction="top" offset={[0, -16]}>
                <PinLines group={g} />
              </Tooltip>
            )}
          </Marker>
        )
      })}
    </>
  )
}

/** 묶음 아래에 붙일 글자: "밀라노 · 6곳" (도시가 여럿이면 가장 많은 도시 + 외) */
function cityCaption(c: Cluster, cityOf: (d: string) => string) {
  const count = new Map<string, number>()
  let total = 0
  for (const g of c.groups)
    for (const p of g.pins) {
      const k = cityOf(p.item.data.date)
      total++
      if (k) count.set(k, (count.get(k) ?? 0) + 1)
    }
  const list = [...count.entries()].sort((x, y) => y[1] - x[1])
  if (!list.length) return `${total}곳`
  const names = list.length > 2 ? `${list[0][0]} 외 ${list.length - 1}곳` : list.map(([k, v]) => (list.length > 1 ? `${k} ${v}` : k)).join(' · ')
  return `${names} · ${total}곳`
}

function clusterIcon(n: number, caption: string) {
  const w = n >= 100 ? 52 : 44
  return L.divIcon({
    className: '',
    html: `<div style="position:relative;width:${w}px;height:${w}px"><div class="num-pin" style="background:#3d342c;width:${w}px;height:${w}px;font-size:16px;box-shadow:0 0 0 6px rgba(61,52,44,.22),0 2px 6px rgba(0,0,0,.3)">${n}</div><div style="position:absolute;left:50%;top:${w + 8}px;transform:translateX(-50%);white-space:nowrap;background:#fff;color:#3d342c;font-size:12px;font-weight:700;padding:2px 8px;border-radius:99px;box-shadow:0 1px 4px rgba(0,0,0,.25)">${caption.replace(/[<>&]/g, '')}</div></div>`,
    iconSize: [w, w],
    iconAnchor: [w / 2, w / 2],
  })
}

function FitBounds({ pins, me, filter }: { pins: Pin[]; me: [number, number] | null; filter: string }) {
  const map = useMap()
  useEffect(() => {
    const pts: [number, number][] = pins.map((p) => [p.lat, p.lng])
    if (!pts.length) return
    if (pts.length === 1) map.setView(pts[0], 15)
    else map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, pins.length])
  useEffect(() => {
    if (me) map.setView(me, Math.max(map.getZoom(), 15))
  }, [me, map])
  return null
}

