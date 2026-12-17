// 컴퓨터 화면의 일정 옆에 붙는 하루 지도: 그날 장소를 순서 번호로 보여 주고, 누르면 그 일정을 엽니다.
import { useEffect, useMemo } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, ZoomControl, useMap } from 'react-leaflet'
import { MapPinOff } from 'lucide-react'
import type { Item } from '../lib/types'
import { useTiles } from '../lib/tiles'
import { pinIcon, type Pin } from '../screens/MapView'

export function DayMap({ list, color, hoverId, onPick, label }: { list: Item<'plan'>[]; color: string; hoverId?: string | null; onPick: (p: Item<'plan'>) => void; label: string }) {
  const tiles = useTiles()
  const pins = useMemo(() => {
    const out: Pin[] = []
    let n = 0
    for (const p of list) {
      const pl = p.data.place
      if (pl?.lat == null || pl?.lng == null) continue
      n++
      out.push({ item: p, n, color, lat: pl.lat, lng: pl.lng })
    }
    return out
  }, [list, color])
  const noPlace = list.length - pins.length

  return (
    <div className="relative isolate h-full overflow-hidden rounded-[24px] bg-card2 shadow-card ring-1 ring-line">
      <MapContainer center={[45.46, 9.19]} zoom={5} zoomControl={false} className="h-full w-full" attributionControl>
        <TileLayer key={tiles.url} url={tiles.url} subdomains={tiles.subdomains} crossOrigin="anonymous" maxZoom={tiles.maxZoom} attribution={tiles.attribution} />
        {pins.length > 1 && <Polyline positions={pins.map((p) => [p.lat, p.lng] as [number, number])} pathOptions={{ color, weight: 3, opacity: 0.7, dashArray: '6 6' }} />}
        {pins.map((p) => (
          <Marker key={p.item.id} position={[p.lat, p.lng]} icon={pinIcon(p, hoverId === p.item.id)} zIndexOffset={hoverId === p.item.id ? 1000 : 0} eventHandlers={{ click: () => onPick(p.item) }}>
            <Tooltip direction="top" offset={[0, -14]}>
              {p.n}. {p.item.data.title}
            </Tooltip>
          </Marker>
        ))}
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
