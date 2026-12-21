// 지도 핀 계산(화면과 상관없는 부분): 번호 매기기, 같은 장소 핀 묶기
import type { Item } from './types'

export type Pin = { item: Item<'plan'>; n: number; color: string; lat: number; lng: number }
/** 같은 장소(약 20m 안)에 있는 핀들. 일정 순서대로 들어 있음 */
export type PinGroup = { id: string; pins: Pin[]; lat: number; lng: number }

/** 지도 핀 번호: 그날 일정 중 위치(좌표)가 있는 것만 순서대로 1, 2, 3… 일정 카드에도 같은 번호를 보여 줍니다 */
export function numberPins(list: Item<'plan'>[]): Map<string, number> {
  const m = new Map<string, number>()
  let n = 0
  for (const p of list) {
    const pl = p.data.place
    if (pl?.lat == null || pl?.lng == null) continue
    m.set(p.id, ++n)
  }
  return m
}

/** 두 지점 사이 거리(미터), 가까운 거리용 근사 */
export function meters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = (bLat - aLat) * 111_320
  const dLng = (bLng - aLng) * 111_320 * Math.cos(((aLat + bLat) / 2) * (Math.PI / 180))
  return Math.hypot(dLat, dLng)
}

/** 가까운(기본 20m) 핀을 한 묶음으로. 묶음의 기준 위치는 맨 처음 핀, 순서는 들어온 순서 유지 */
export function groupPins(pins: Pin[], radius = 20): PinGroup[] {
  const groups: PinGroup[] = []
  for (const p of pins) {
    const g = groups.find((x) => meters(x.lat, x.lng, p.lat, p.lng) <= radius)
    if (g) g.pins.push(p)
    else groups.push({ id: '', pins: [p], lat: p.lat, lng: p.lng })
  }
  for (const g of groups) g.id = g.pins.map((p) => p.item.id).join('+')
  return groups
}

/** 핀 위에 쓸 글자: 하나면 "3", 겹치면 "1·2", 5개를 넘으면 "1·2·3·4 +2" */
export function groupLabel(g: PinGroup): string {
  const labels = g.pins.map((p) => (p.item.data.date ? String(p.n) : '♥'))
  if (labels.length <= 5) return labels.join('·')
  return `${labels.slice(0, 4).join('·')} +${labels.length - 4}`
}
