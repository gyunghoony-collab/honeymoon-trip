import { Wallet } from 'lucide-react'
import { onsiteAll, type OnsitePay } from '../lib/onsite'
import { useFx, toKrw } from '../lib/live'
import { money } from '../lib/labels'
import { shortDate } from '../lib/dates'
import type { Item } from '../lib/types'

function totals(list: OnsitePay[]) {
  const by: Record<string, number> = {}
  for (const p of list) by[p.currency] = (by[p.currency] ?? 0) + p.amount
  return by
}

/** 예약 화면 맨 위: 여행 중 현장에서 내야 할 돈을 한눈에 */
export function OnsiteCard({ bookings, today, only, className = 'mb-3' }: { bookings: Item<'booking'>[] | undefined; today: string; only?: 'today'; className?: string }) {
  const fx = useFx('EUR')
  let list = onsiteAll(bookings)
  if (only === 'today') list = list.filter((p) => p.date === today)
  if (list.length === 0) return null
  const sum = totals(list)
  const krw = Object.entries(sum).reduce<number | undefined>((acc, [c, a]) => {
    const k = toKrw(a, c, fx)
    return acc === undefined || k === undefined ? undefined : acc + k
  }, 0)
  const left = only ? list : list.filter((p) => !p.date || p.date >= today)
  return (
    <div className={`${className} rounded-[20px] bg-accent-soft p-4`}>
      <div className="flex items-center gap-2 text-[15px] font-bold text-accent">
        <Wallet className="size-5" />
        {only === 'today' ? '오늘 현장에서 낼 돈' : '현장에서 낼 돈'}
        <span className="ml-auto text-[17px]">{Object.entries(sum).map(([c, a]) => money(a, c)).join(' + ')}</span>
      </div>
      {krw !== undefined && krw > 0 && <div className="mt-0.5 text-right text-[13px] text-sub">약 {(Math.round(krw / 1000) * 1000).toLocaleString('ko-KR')}원</div>}
      <ul className="mt-2 space-y-1 text-[14px]">
        {list.map((p, i) => (
          <li key={i} className={`flex gap-2 ${left.includes(p) ? '' : 'text-sub line-through'}`}>
            <span className="w-[66px] shrink-0 whitespace-nowrap text-sub">{p.date ? shortDate(p.date) : '-'}</span>
            <span className="min-w-0 flex-1 truncate">{p.item.data.title} · {p.label}</span>
            <b className="shrink-0">{money(p.amount, p.currency)}</b>
          </li>
        ))}
      </ul>
      {!only && <p className="mt-2 text-[12px] text-sub">예약 메모의 "도시세 20유로 현장 결제" 같은 문장에서 자동으로 모았어요. 대부분 체크인 때 카드·현금으로 내요.</p>}
    </div>
  )
}
