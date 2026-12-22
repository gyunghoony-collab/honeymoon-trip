// 지도 오프라인 저장: 여행 도시의 시내 지도 조각을 받아 둡니다. 지도 키(CARTO)가 있을 때만 됩니다.
// 받은 조각은 서비스 워커의 보관함(map-tiles)에 들어갑니다.
import { useEffect, useSyncExternalStore } from 'react'
import { api } from './api'
import { useItems } from './db'
import { cityCenter } from './live'
import { useTiles, type Tiles } from './tiles'
import { useTrip } from './trip'
import type { Place } from './types'

const KEY = 'hm-offline-maps-v3'
const STALE = 90 * 86400_000 // 보관함은 120일 뒤 지워지므로 그 전에 다시 받음
type Saved = Record<string, { at: number; sample: string }>
export type MapState = { saved: Saved; busy?: { city: string; value: number }; failed: boolean }

const load = (): Saved => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}
let state: MapState = { saved: load(), failed: false }
const subs = new Set<() => void>()
function set(patch: Partial<MapState>) {
  state = { ...state, ...patch }
  subs.forEach((f) => f())
}
export const useMapState = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  )

const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z)
const lat2y = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)
}

/** 도시 중심에서 반경 km 안의 조각 목록 (확대 12~16단계, 중심 1.2km는 17단계까지) */
function tilesFor(lat: number, lng: number, km: number, tileUrl: Tiles['tileUrl']) {
  const retina = devicePixelRatio > 1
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

export type City = { name: string; point?: { lat: number; lng: number } }

let running = false
/** 아직 없거나 오래된 도시만 차례로 받음 */
export async function saveMaps(cities: City[], tiles: Tiles) {
  // 서비스 워커가 화면을 맡기 전에 받으면 보관이 안 되므로 기다렸다가 다음에
  if (running || !tiles.canPrefetch || !navigator.onLine || !navigator.serviceWorker?.controller) return
  running = true
  set({ failed: false })
  try {
    for (const { name, point } of cities) {
      const old = state.saved[name]
      if (old && Date.now() - old.at < STALE && (await caches.match(old.sample))) continue
      set({ busy: { city: name, value: 0 } })
      const c = point ?? (await api<{ places: Place[] }>(`/api/places?q=${encodeURIComponent(name)}`)).places.find((p) => p.lat != null)
      if (!c) {
        set({ failed: true })
        continue
      }
      const urls = tilesFor(c.lat!, c.lng!, radiusOf(name), tiles.tileUrl)
      let ok = 0
      let i = 0
      let sample = ''
      const worker = async () => {
        while (i < urls.length && navigator.onLine) {
          const u = urls[i++]
          try {
            const res = await fetch(u, { mode: 'cors', signal: AbortSignal.timeout(20_000) })
            if (res.ok) {
              ok++
              sample = u
            }
          } catch {}
          set({ busy: { city: name, value: i / urls.length } })
        }
      }
      await Promise.all(Array.from({ length: 6 }, worker))
      if (ok < urls.length * 0.8) {
        set({ failed: true })
        break
      }
      const saved = { ...state.saved, [name]: { at: Date.now(), sample } }
      localStorage.setItem(KEY, JSON.stringify(saved))
      set({ saved })
    }
  } catch {
    set({ failed: true })
  } finally {
    running = false
    set({ busy: undefined })
  }
}

/** 이 여행에서 지도를 받아 둘 도시들. 중심은 그 도시 일정 위치를 먼저 쓰고, 없으면 도시 이름으로 찾음 */
export function useTripCities(): City[] {
  const { trip, tripId, days, cityOf } = useTrip()
  const plans = useItems('plan', tripId)
  if (!plans) return []
  return (trip.data.cities ?? []).map((name) => ({ name, point: cityCenter(plans, days.filter((d) => cityOf(d) === name)) }))
}

/** 휴대폰이 Wi-Fi에 있을 때 알아서 받음 (로밍 데이터는 쓰지 않음) */
export function AutoOfflineMaps() {
  const tiles = useTiles()
  const cities = useTripCities()
  const { trip, today } = useTrip()
  const key = cities.map((c) => c.name).join('|')
  useEffect(() => {
    if (!tiles.canPrefetch || !key || trip.data.end < today) return
    const conn = (navigator as { connection?: EventTarget & { type?: string; saveData?: boolean } }).connection
    const run = () => {
      if (conn && !conn.saveData && (conn.type === 'wifi' || conn.type === 'ethernet')) void saveMaps(cities, tiles)
    }
    // 앱을 연 직후의 다른 일들이 끝난 뒤에 시작
    const t = setTimeout(run, 5000)
    conn?.addEventListener('change', run)
    document.addEventListener('visibilitychange', run)
    return () => {
      clearTimeout(t)
      conn?.removeEventListener('change', run)
      document.removeEventListener('visibilitychange', run)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiles.canPrefetch, key, trip.id])
  return null
}
