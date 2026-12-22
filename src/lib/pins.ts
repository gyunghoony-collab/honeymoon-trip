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

const HUB_WORDS = /공항|airport|터미널|terminal|역|station|항공|비행기|탑승|체크인|수속|기차|버스|환승/i
/** 공항·역·터미널처럼 "이동 거점"에 있는 일정인지 (종류가 비행기·기차·버스·택시이거나 이름에 그런 말이 있을 때) */
export function isHub(p: Pin): boolean {
  const d = p.item.data
  return ['flight', 'train', 'bus', 'taxi'].includes(d.category) || HUB_WORDS.test(`${d.title} ${d.place?.name ?? ''}`)
}

/**
 * 가까운 핀을 한 묶음으로. 기본은 20m 안, 공항·역 같은 이동 거점끼리는 hubRadius(600m) 안이면 한 묶음
 * (예: 공항 도착 → 출국 수속 → 비행기 탑승이 터미널 안팎으로 조금씩 떨어져 있어도 지도에선 하나로).
 * 묶음의 기준 위치는 맨 처음 핀, 순서는 들어온 순서 유지
 */
export function groupPins(pins: Pin[], radius = 20, hubRadius = 600): PinGroup[] {
  const groups: PinGroup[] = []
  for (const p of pins) {
    const g = groups.find((x) => {
      const d = meters(x.lat, x.lng, p.lat, p.lng)
      return d <= radius || (d <= hubRadius && isHub(p) && x.pins.every(isHub))
    })
    if (g) g.pins.push(p)
    else groups.push({ id: '', pins: [p], lat: p.lat, lng: p.lng })
  }
  for (const g of groups) g.id = g.pins.map((p) => p.item.id).join('+')
  return groups
}

/** 이동 순서 선: 묶음 위치를 순서대로 잇되, 같은 묶음 안의 이동은 선을 그리지 않음 */
export function routePoints(groups: PinGroup[], pins: Pin[]): [number, number][] {
  const at = new Map<string, PinGroup>()
  for (const g of groups) for (const p of g.pins) at.set(p.item.id, g)
  const out: [number, number][] = []
  let last: PinGroup | undefined
  for (const p of pins) {
    const g = at.get(p.item.id)
    if (!g || g === last) continue
    out.push([g.lat, g.lng])
    last = g
  }
  return out
}

/** 핀 위에 쓸 글자: 하나면 "3", 겹치면 "1·2", 5개를 넘으면 "1·2·3·4 +2" */
export function groupLabel(g: PinGroup): string {
  const labels = g.pins.map((p) => (p.item.data.date ? String(p.n) : '♥'))
  if (labels.length <= 5) return labels.join('·')
  return `${labels.slice(0, 4).join('·')} +${labels.length - 4}`
}
