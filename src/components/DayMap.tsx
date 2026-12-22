// 컴퓨터 화면의 일정 옆에 붙는 하루 지도: 그날 장소를 순서 번호로 보여 주고, 누르면 그 일정을 엽니다.
import { useEffect, useMemo } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, ZoomControl, useMap } from 'react-leaflet'
import { MapPinOff } from 'lucide-react'
import type { Item } from '../lib/types'
import { useTiles } from '../lib/tiles'
import { groupIcon, pinMeta, PinLines, useClusters, ClusterMarker, type Pin } from '../screens/MapView'
import { groupPins, numberPins, routePoints, type PinGroup } from '../lib/pins'

export function DayMap({ list, color, hoverId, onPick, onHover, label }: { list: Item<'plan'>[]; color: string; hoverId?: string | null; onPick: (p: Item<'plan'>) => void; onHover?: (id: string | null) => void; label: string }) {
  const tiles = useTiles()
  const pins = useMemo(() => {
    const no = numberPins(list)
    const out: Pin[] = []
    for (const p of list) {
      const pl = p.data.place
      if (pl?.lat == null || pl?.lng == null) continue
      out.push({ item: p, n: no.get(p.id)!, color, lat: pl.lat, lng: pl.lng })
    }
    return out
  }, [list, color])
  const groups = useMemo(() => groupPins(pins), [pins])
  const noPlace = list.length - pins.length
  const route = useMemo(() => routePoints(groups, pins), [groups, pins])

  return (
    <div className="relative isolate h-full overflow-hidden rounded-[24px] bg-card2 shadow-card ring-1 ring-line">
      <MapContainer center={[45.46, 9.19]} zoom={5} zoomControl={false} className="h-full w-full" attributionControl>
        <TileLayer key={tiles.url} url={tiles.url} subdomains={tiles.subdomains} crossOrigin="anonymous" maxZoom={tiles.maxZoom} attribution={tiles.attribution} />
        {route.length > 1 && <Polyline positions={route} pathOptions={{ color, weight: 3, opacity: 0.7, dashArray: '6 6' }} />}
        <DayPins groups={groups} hoverId={hoverId} onPick={onPick} onHover={onHover} />
        <ZoomControl position="bottomright" />
        <Fit pins={pins} />
      </MapContainer>
      <div className="pointer-events-none absolute top-3 left-3 z-[500] rounded-xl bg-card/95 px-3 py-1.5 text-[13px] font-bold shadow-card">
        {label} · 장소 {pins.length}곳
      </div>
      {pins.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-[500] grid place-items-center">
          <p className="flex items-center gap-1.5 rounded-full bg-card px-4 py-2 text-[14px] font-semibold text-sub shadow-card">
            <MapPinOff className="size-4" /> 지도에 표시할 장소가 없어요
          </p>
        </div>
      )}
      {pins.length > 0 && noPlace > 0 && (
        <p className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-xl bg-card/95 px-3 py-1.5 text-[12px] text-sub shadow-card">위치 없는 일정 {noPlace}개는 지도에 안 보여요</p>
      )}
    </div>
  )
}

function Fit({ pins }: { pins: Pin[] }) {
  const map = useMap()
  const key = pins.map((p) => p.item.id).join(',')
  useEffect(() => {
    map.invalidateSize()
    if (!pins.length) return
    if (pins.length === 1) map.setView([pins[0].lat, pins[0].lng], 15)
    else map.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), { padding: [48, 48], maxZoom: 16 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return null
}

function DayPins({ groups, hoverId, onPick, onHover }: { groups: PinGroup[]; hoverId?: string | null; onPick: (p: Item<'plan'>) => void; onHover?: (id: string | null) => void }) {
  const noCity = () => '' // 하루 지도에서는 날짜 도시가 같아 도시 이름은 생략 (한국·이탈리아가 한 날에 섞여도 틀리지 않게)
  const items = useClusters(groups)
  return (
    <>
      {items.map((c) => {
        if (c.groups.length > 1) return <ClusterMarker key={'c' + c.id} c={c} cityOf={noCity} />
        const g = c.groups[0]
          const on = g.pins.some((p) => p.item.id === hoverId)
          const multi = g.pins.length > 1
          return (
            <Marker
              key={g.id}
              position={[g.lat, g.lng]}
              icon={groupIcon(g, on)}
              zIndexOffset={on ? 1000 : 0}
              eventHandlers={multi ? {} : { click: () => onPick(g.pins[0].item), mouseover: () => onHover?.(g.pins[0].item.id), mouseout: () => onHover?.(null) }}
            >
              {multi ? (
                <>
                  <Tooltip direction="top" offset={[0, -16]}>
                    <PinLines group={g} />
                  </Tooltip>
                  <Popup closeButton={false} offset={[0, -10]}>
                    <div className="min-w-[200px]">
                      <p className="mb-1 text-[12px] font-semibold text-sub">같은 장소 일정 {g.pins.length}개</p>
                      {g.pins.map((p) => (
                        <button
                          key={p.item.id}
                          onClick={() => onPick(p.item)}
                          onMouseEnter={() => onHover?.(p.item.id)}
                          onMouseLeave={() => onHover?.(null)}
                          className="flex w-full items-center gap-2 rounded-lg px-1 py-1.5 text-left hover:bg-black/5"
                        >
                          <span className="num-pin shrink-0" style={{ background: p.color, width: 24, height: 24, fontSize: 12 }}>
                            {p.n}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[14px] font-semibold">{p.item.data.title || p.item.data.place?.name}</span>
                            <span className="block text-[12px] text-sub">{p.n}번 · {pinMeta(p, false)}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </Popup>
                </>
              ) : (
                <Tooltip direction="top" offset={[0, -14]}>
                  {g.pins[0].n}번 · {g.pins[0].item.data.title}
                </Tooltip>
              )}
            </Marker>
          )
      })}
    </>
  )
}
