// 현장에서 낼 돈: 예약의 "현장 결제" 칸이나 메모에서 "도시세 20유로 현장 결제" 같은 문장을 찾아 금액을 정리합니다.
import type { Booking, Item } from './types'

export type OnsitePay = { item: Item<'booking'>; label: string; amount: number; currency: string; date: string }

const CUR: Record<string, string> = { 유로: 'EUR', '€': 'EUR', eur: 'EUR', 달러: 'USD', $: 'USD', usd: 'USD', 파운드: 'GBP', '£': 'GBP', 프랑: 'CHF', chf: 'CHF', 원: 'KRW' }
// "도시세 20유로", "도시세 €20", "city tax 20 EUR"
const RE = /([가-힣A-Za-z ]{0,12}?)\s*(?:(€|\$|£)\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(유로|€|eur|달러|usd|파운드|프랑|chf|원))/gi

function parseText(text: string): Array<{ label: string; amount: number; currency: string }> {
  const out: Array<{ label: string; amount: number; currency: string }> = []
  for (const m of text.matchAll(RE)) {
    const sym = (m[2] || m[5] || '').toLowerCase()
    const amount = Number((m[3] || m[4] || '').replace(',', '.'))
    if (!amount) continue
    const label = (m[1] || '').trim().replace(/^[·,]+/, '').trim() || '현장 결제'
    out.push({ label, amount, currency: CUR[sym] ?? 'EUR' })
  }
  return out
}

/** 예약 하나에서 현장에서 낼 돈 찾기. 현장 결제 칸이 있으면 그것을, 없으면 메모 중 "현장" 이 들어간 부분을 봅니다. */
export function onsiteOf(item: Item<'booking'>): OnsitePay[] {
  const b: Booking = item.data
  let parts: string[] = []
  if (b.payAtPlace?.trim()) parts = [b.payAtPlace]
  else if (b.memo) parts = b.memo.split(/[·\n,/]+/).filter((s) => /현장|도착\s*시|체크인\s*시|on ?site|at (the )?(hotel|property)/i.test(s))
  return parts.flatMap(parseText).map((p) => ({ ...p, item, date: b.date }))
}

export function onsiteAll(bookings: Item<'booking'>[] | undefined) {
  return (bookings ?? []).flatMap(onsiteOf).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'))
}
