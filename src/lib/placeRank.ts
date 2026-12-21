// 장소 후보 고르기: 이름으로 찾은 결과를 모아서, 일정이 속한 도시에서 가까운 순으로 최대 3개만 추려요.
import { meters } from './pins.ts'
import type { Place } from './types'

export type Cand = Place & { km?: number; far: boolean }

/** 검색어에서 괄호 설명을 뺍니다. "일산동구 경의로 29 (집)" → "일산동구 경의로 29" */
export function cleanQuery(name: string): string {
  const c = name.replace(/\s*[(（][^)）]*[)）]\s*/g, ' ').replace(/\s+/g, ' ').trim()
  return c.length >= 2 ? c : name.trim()
}

/** 검색어 목록(순서대로 시도): 깨끗한 이름 → 이름+도시 → 원래 이름 */
export function queriesFor(name: string, city: string): string[] {
  const clean = cleanQuery(name)
  const out = [clean]
  if (city && !clean.includes(city)) out.push(`${clean} ${city}`)
  if (clean !== name.trim()) out.push(name.trim())
  return [...new Set(out)]
}

/**
 * 여러 검색 결과를 합쳐 후보 만들기
 * - 위치(좌표)가 있는 것만, 거의 같은 곳(50m 안)은 하나로
 * - 도시 중심에서 maxKm 넘게 멀면 far (기본 체크 해제 대상). 가까운 것이 먼저, 먼 것은 뒤로
 */
export function rankCandidates(results: Place[][], near: { lat: number; lng: number } | null, maxKm = 60, limit = 3): Cand[] {
  const all: Cand[] = []
  for (const list of results) {
    for (const p of list) {
      if (p.lat == null || p.lng == null) continue
      if (all.some((x) => meters(x.lat!, x.lng!, p.lat!, p.lng!) < 50)) continue
      const km = near ? meters(near.lat, near.lng, p.lat, p.lng) / 1000 : undefined
      all.push({ ...p, km, far: km != null && km > maxKm })
    }
  }
  return [...all.filter((c) => !c.far), ...all.filter((c) => c.far)].slice(0, limit)
}

export const kmLabel = (km?: number) => (km == null ? '' : km < 1 ? '도시 중심에서 1km 안' : km < 100 ? `도시 중심에서 ${Math.round(km)}km` : `도시에서 ${Math.round(km / 10) * 10}km 이상 멀어요`)
