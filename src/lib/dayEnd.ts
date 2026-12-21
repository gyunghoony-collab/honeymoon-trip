// "하루가 숙소(또는 공항·집)로 끝나는가": 동선이 숙소로 끝나야 하루가 닫힌다고 봅니다.
import { meters } from './pins.ts'
import type { Plan } from './types.ts'

/** 이름에 이런 말이 들어 있으면 숙소·공항·집으로 가는 일정으로 봄 */
const HOME_WORDS = /집 가기|집으로|\(집\)|귀가|귀국|숙소|호텔|hotel|체크인|공항|airport|돌아오기|복귀|휴식/i

/** 그날 마지막 일정이 하루를 닫는지. lodgings: 숙소 위치(예약·숙소 일정의 좌표) */
export function closesDay(p: Plan, lodgings: Array<{ lat: number; lng: number }>): boolean {
  if (p.category === 'stay' || p.category === 'rest' || p.category === 'flight') return true
  if (HOME_WORDS.test(`${p.title} ${p.place?.name ?? ''}`)) return true
  const pl = p.place
  if (pl?.lat != null && pl?.lng != null) return lodgings.some((l) => meters(l.lat, l.lng, pl.lat!, pl.lng!) <= 150)
  return false
}
