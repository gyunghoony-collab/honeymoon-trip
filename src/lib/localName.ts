// 현지 말 이름을 휴대폰에 저장해 두기: 인터넷이 될 때 일정·예약 장소를 미리 받아, 오프라인에서도 "보여 주기"에 나오게 합니다.
import { useEffect, useSyncExternalStore } from 'react'
import { api } from './api'
import { useItems } from './db'
import { cityDate, isSaved, wantedLocalNames, type SavedName, type Wanted } from './placeLang'
import { useTrip } from './trip'

const KEY = 'hm-local-names-v1'
const load = (): Record<string, SavedName> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}
let saved = load()
const subs = new Set<() => void>()
function put(key: string, v: { name: string; address: string }) {
  saved = { ...saved, [key]: { name: v.name, address: v.address, at: Date.now() } }
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
  } catch {}
  subs.forEach((f) => f())
}
export const useSavedNames = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => saved,
  )

/** 한 곳 받아서 저장. 실패하면 저장하지 않고 false */
export async function fetchLocalName({ key, lat, lng, lang }: Wanted) {
  try {
    put(key, await api<{ name: string; address: string }>(`/api/localname?lat=${lat}&lon=${lng}&lang=${lang}`))
    return true
  } catch {
    return false
  }
}

let running: Promise<void> | undefined
/** 아직 없는 곳만 차례로 받음. 지도 서비스(Nominatim) 규칙에 맞춰 1초 넘게 쉬어 가며 */
export function saveLocalNames(list: Wanted[]): Promise<void> {
  running ??= (async () => {
    let fails = 0
    for (const w of list) {
      if (isSaved(saved[w.key], Date.now())) continue
      if (!navigator.onLine || fails >= 3) break
      fails = (await fetchLocalName(w)) ? 0 : fails + 1
      await new Promise((r) => setTimeout(r, 1200))
    }
  })().finally(() => (running = undefined))
  return running
}

/** 이 여행에서 현지 말 이름이 필요한 장소들 */
export function useWantedNames(): Wanted[] {
  const { tripId, cityOf } = useTrip()
  const plans = useItems('plan', tripId)
  const bookings = useItems('booking', tripId)
  return wantedLocalNames([
    ...(bookings ?? []).map((b) => ({ place: b.data.place, city: cityOf(cityDate(b.data)) })),
    ...(plans ?? []).map((p) => ({ place: p.data.place, city: cityOf(p.data.date) })),
  ])
}

/** 앱을 열었을 때·다시 연결됐을 때 알아서 받음 */
export function AutoLocalNames() {
  const list = useWantedNames()
  const { trip, today } = useTrip()
  const keys = list.map((w) => w.key).join('|')
  useEffect(() => {
    if (!keys || trip.data.end < today) return
    const run = () => void saveLocalNames(list)
    const t = setTimeout(run, 3000)
    window.addEventListener('online', run)
    document.addEventListener('visibilitychange', run)
    return () => {
      clearTimeout(t)
      window.removeEventListener('online', run)
      document.removeEventListener('visibilitychange', run)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys])
  return null
}
