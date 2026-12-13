// 지금 보고 있는 여행 정보(날짜·도시·사람)를 모든 화면에서 쉽게 꺼내 쓰기 위한 곳
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { diffDays, todayStr, tripDates } from './dates'
import type { Item, Member, MemberId } from './types'

export type TripCtx = {
  trip: Item<'trip'>
  tripId: string
  days: string[]
  today: string
  /** 여행 전(-), 여행 중(0), 여행 후(+) */
  phase: 'before' | 'during' | 'after'
  members: Member[]
  me?: Member
  dayNo: (date: string) => number
  cityOf: (date: string) => string
  nameOf: (id: MemberId | 'both' | 'together') => string
}

const Ctx = createContext<TripCtx | null>(null)

export function TripProvider({ trip, members, me, children }: { trip: Item<'trip'>; members: Member[]; me?: Member; children: ReactNode }) {
  const value = useMemo<TripCtx>(() => {
    const t = trip.data
    const days = tripDates(t.start, t.end)
    const today = todayStr()
    const phase = !t.start || today < t.start ? 'before' : today > t.end ? 'after' : 'during'
    const cityOf = (date: string) => {
      if (!date) return ''
      if (t.dayCities?.[date]) return t.dayCities[date]
      // 정해 두지 않은 날은 그 전에 머문 도시를 이어서 씁니다
      let last = ''
      for (const d of days) {
        if (d > date) break
        if (t.dayCities?.[d]) last = t.dayCities[d]
      }
      return last
    }
    return {
      trip,
      tripId: trip.id,
      days,
      today,
      phase,
      members,
      me,
      dayNo: (date) => (date && t.start ? diffDays(t.start, date) + 1 : 0),
      cityOf,
      nameOf: (id) => (id === 'both' || id === 'together' ? '같이' : (members.find((m) => m.id === id)?.name ?? id)),
    }
  }, [trip, members, me])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useTrip() {
  const v = useContext(Ctx)
  if (!v) throw new Error('TripProvider 없음')
  return v
}
