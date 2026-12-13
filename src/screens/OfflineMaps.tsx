// 도시별 지도 미리 받기: Wi-Fi에서 도시 시내 지도 조각을 미리 받아 두면 인터넷 없이도 지도가 보입니다.
// 받은 조각은 앱의 오프라인 보관함(서비스 워커의 map-tiles)에 저장됩니다.
import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Download, LoaderCircle } from 'lucide-react'
import { api } from '../lib/api'
import { useTrip } from '../lib/trip'
import { useTiles, type Tiles } from '../lib/tiles'
import type { Place } from '../lib/types'
import { Card, Progress, SubPage, cx } from '../components/ui'

const KEY = 'hm-offline-maps-v2' // 키 없이 받았던 예전 기록(워터마크 그림)은 버림
type Saved = Record<string, { at: number; tiles: number }>
const load = (): Saved => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

const retina = typeof devicePixelRatio !== 'undefined' && devicePixelRatio > 1
const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z)
const lat2y = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)
}

/** 도시 중심에서 반경 km 안의 조각 목록 (확대 12~16단계, 중심 1.2km는 17단계까지) */
function tilesFor(lat: number, lng: number, km: number, tileUrl: Tiles['tileUrl']) {
  const urls: string[] = []
  const dLat = km / 111
  const dLng = km / (111 * Math.cos((lat * Math.PI) / 180))
  for (let z = 12; z <= 17; z++) {
    const k = z === 17 ? 1.2 / km : 1
    const x0 = lon2x(lng - dLng * k, z), x1 = lon2x(lng + dLng * k, z)
    const y0 = lat2y(lat + dLat * k, z), y1 = lat2y(lat - dLat * k, z)
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) urls.push(tileUrl(z, x, y, retina))
  }
  return urls
}
const radiusOf = (city: string) => (/파리|paris/i.test(city) ? 4.5 : /베니스|베네치아|venezia|venice/i.test(city) ? 2.2 : 3)

export function OfflineMapsPage({ onClose }: { onClose: () => void }) {
  const { trip } = useTrip()
  const tiles = useTiles()
  const cities = trip.data.cities ?? []
  const [saved, setSaved] = useState<Saved>(load)
  const [busy, setBusy] = useState<{ city: string; done: number; total: number } | null>(null)

  const download = async (city: string) => {
    if (busy) return
    if (!navigator.onLine) return toast.error('인터넷이 연결된 곳(Wi-Fi)에서 받아 주세요')
    try {
      const r = await api<{ places: Place[] }>(`/api/places?q=${encodeURIComponent(city)}`)
      const c = r.places.find((p) => p.lat != null)
      if (!c) throw new Error(`${city} 위치를 찾지 못했어요`)
      const urls = tilesFor(c.lat!, c.lng!, radiusOf(city), tiles.tileUrl)
      setBusy({ city, done: 0, total: urls.length })
      let ok = 0
      let i = 0
      const worker = async () => {
        while (i < urls.length) {
          const u = urls[i++]
          try {
            const res = await fetch(u, { mode: 'cors' }) // 서비스 워커가 받아서 오프라인 보관함에 넣어 둠
            if (res.ok) ok++
          } catch {}
          setBusy({ city, done: i, total: urls.length })
        }
      }
      await Promise.all(Array.from({ length: 6 }, worker))
      if (ok < urls.length * 0.8) throw new Error('일부만 받았어요. Wi-Fi에서 다시 시도해 주세요')
      const next = { ...load(), [city]: { at: Date.now(), tiles: ok } }
      localStorage.setItem(KEY, JSON.stringify(next))
      setSaved(next)
      toast.success(`${city} 지도를 받았어요`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '받지 못했어요')
    } finally {
      setBusy(null)
    }
  }

  return (
    <SubPage title="도시별 지도 미리 받기" onClose={onClose}>
      <p className="mb-4 text-[14px] leading-snug text-sub">
        <b className="text-ink">Wi-Fi에서</b> 받아 두면 인터넷이 없어도 시내 지도가 보여요. 도시당 약 10~25MB, 1~2분 걸려요. 출발 전에 호텔이나 집 Wi-Fi에서 받아 두세요.
      </p>
      {!tiles.canPrefetch && (
        <div className="mb-4 rounded-[20px] bg-warn-soft p-4 text-[14px] leading-snug text-warn">
          <b className="block text-[15px]">지금은 미리 받기를 쓸 수 없어요</b>
          지도 회사(CARTO) 규칙이 바뀌어 지도 키가 필요해졌어요. 키를 넣기 전까지는 OpenStreetMap 지도를 쓰고, <b>한 번 본 지역만</b> 자동으로 보관돼요. 출발 전에 Wi-Fi에서 가는 곳 지도를 한 번씩 확대해 둘러보면 그 부분은 인터넷 없이도 보여요.
        </div>
      )}
      {!cities.length && <p className="text-sub">여행 설정에서 가는 도시를 먼저 넣어 주세요.</p>}
      <div className="space-y-2">
        {cities.map((city) => {
          const s = saved[city]
          const now = busy?.city === city
          return (
            <Card key={city}>
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <b className="block text-[16px]">{city}</b>
                  <span className="text-[13px] text-sub">
                    {now
                      ? `받는 중 ${Math.round((busy!.done / busy!.total) * 100)}%`
                      : s
                        ? `받음 · ${new Date(s.at).toLocaleDateString('ko-KR')} · 조각 ${s.tiles}개`
                        : `시내 반경 약 ${radiusOf(city)}km`}
                  </span>
                </div>
                <button
                  disabled={!!busy || !tiles.canPrefetch}
                  onClick={() => download(city)}
                  className={cx(
                    'press flex h-10 items-center gap-1.5 rounded-2xl px-4 text-[14px] font-semibold disabled:opacity-50',
                    s ? 'bg-ok-soft text-ok' : 'bg-accent text-accent-ink',
                  )}
                >
                  {now ? <LoaderCircle className="size-4 animate-spin" /> : s ? <Check className="size-4" /> : <Download className="size-4" />}
                  {now ? '받는 중' : s ? '다시 받기' : '받기'}
                </button>
              </div>
              {now && <Progress value={busy!.done / busy!.total} className="mt-3" />}
            </Card>
          )
        })}
      </div>
      <p className="mt-5 text-[12px] leading-snug text-faint">지도 그림: © OpenStreetMap 기여자{tiles.canPrefetch ? ' · © CARTO' : ''}. 한 번 본 지역도 자동으로 보관돼요.</p>
    </SubPage>
  )
}
