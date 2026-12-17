import {
  Armchair, BedDouble, Bus, Car, CarTaxiFront, Coffee, Ellipsis, Footprints, Landmark, Plane, Shield, ShoppingBag,
  Ticket, TrainFront, Utensils, Sparkles, type LucideIcon,
} from 'lucide-react'
import type { BookingType, Expense, PlanCategory } from './types'

type Meta = { label: string; icon: LucideIcon; color: string }

export const PLAN_CATS: Record<PlanCategory, Meta> = {
  sight: { label: '관광', icon: Landmark, color: '#2f5d8a' },
  food: { label: '식사', icon: Utensils, color: '#b4513a' },
  cafe: { label: '카페', icon: Coffee, color: '#8a5a3b' },
  shop: { label: '쇼핑', icon: ShoppingBag, color: '#a63d6b' },
  stay: { label: '숙소', icon: BedDouble, color: '#5b4fa3' },
  flight: { label: '비행기', icon: Plane, color: '#1f7f86' },
  train: { label: '기차', icon: TrainFront, color: '#1f7f86' },
  bus: { label: '버스', icon: Bus, color: '#1f7f86' },
  taxi: { label: '택시', icon: CarTaxiFront, color: '#1f7f86' },
  walk: { label: '산책', icon: Footprints, color: '#3b7a57' },
  rest: { label: '휴식', icon: Armchair, color: '#7a6d5e' },
  etc: { label: '기타', icon: Sparkles, color: '#7a6d5e' },
}
export const MOVE_CATS: PlanCategory[] = ['flight', 'train', 'bus', 'taxi']

export const BOOKING_TYPES: Record<BookingType, Meta> = {
  hotel: { label: '숙소', icon: BedDouble, color: '#5b4fa3' },
  flight: { label: '항공', icon: Plane, color: '#1f7f86' },
  train: { label: '기차', icon: TrainFront, color: '#1f7f86' },
  bus: { label: '버스', icon: Bus, color: '#1f7f86' },
  car: { label: '렌터카', icon: Car, color: '#1f7f86' },
  tour: { label: '투어', icon: Landmark, color: '#2f5d8a' },
  ticket: { label: '입장권', icon: Ticket, color: '#2f5d8a' },
  restaurant: { label: '식당', icon: Utensils, color: '#b4513a' },
  insurance: { label: '보험', icon: Shield, color: '#3b7a57' },
  etc: { label: '기타', icon: Ellipsis, color: '#7a6d5e' },
}

export const EXPENSE_CATS: Record<Expense['category'], { label: string; emoji: string }> = {
  food: { label: '식사', emoji: '🍝' },
  cafe: { label: '카페·간식', emoji: '☕' },
  shop: { label: '쇼핑', emoji: '🛍️' },
  move: { label: '교통', emoji: '🚆' },
  stay: { label: '숙소', emoji: '🏨' },
  ticket: { label: '입장·투어', emoji: '🎟️' },
  etc: { label: '기타', emoji: '✨' },
}

/** 일차별 지도 색 */
export const DAY_COLORS = ['#b4513a', '#2f5d8a', '#3b7a57', '#8a4fa3', '#c48a1a', '#1f7f86', '#a63d6b', '#5a6b2f', '#d0602b', '#4a5bb0', '#7a4a2f', '#2f7a6d']

export const CURRENCIES = ['EUR', 'KRW', 'USD', 'GBP', 'CHF', 'JPY']
export const CURRENCY_SIGN: Record<string, string> = { EUR: '€', KRW: '원', USD: '$', GBP: '£', CHF: 'CHF ', JPY: '¥' }

export function money(amount: number, currency: string) {
  if (currency === 'KRW') return `${Math.round(amount).toLocaleString('ko-KR')}원`
  const sign = CURRENCY_SIGN[currency] ?? currency + ' '
  return `${sign}${amount.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}`
}

export function directionsUrl(p: { name: string; lat?: number; lng?: number; address?: string }) {
  const dest = p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : [p.name, p.address].filter(Boolean).join(' ')
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`
}
export function mapsUrl(p: { name: string; lat?: number; lng?: number; address?: string; url?: string }) {
  if (p.url) return p.url
  const q = p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : [p.name, p.address].filter(Boolean).join(' ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
}

/** 도시별 색: 오늘 탭 맨 위 카드에 씁니다. 처음 보는 도시(제주·부산 등)는 이름으로 아래 색 중 하나를 늘 같게 골라 줍니다. */
const CITY_COLORS: Array<[RegExp, string]> = [
  [/밀라노|milan/i, '#2f5d8a'],
  [/피렌체|firenze|florence/i, '#B4513A'],
  [/베니스|베네치아|venezia|venice/i, '#1f7a7a'],
  [/파리|paris/i, '#5a4b8a'],
  [/로마|roma|rome/i, '#9a5b2e'],
]
const SPARE_COLORS = ['#2f5d8a', '#B4513A', '#1f7a7a', '#5a4b8a', '#9a5b2e', '#3b7a57', '#a63d6b']
export function cityColor(city: string | undefined) {
  if (!city) return undefined
  const known = CITY_COLORS.find(([re]) => re.test(city))?.[1]
  if (known) return known
  let h = 0
  for (const ch of city.trim()) h = (h * 31 + ch.codePointAt(0)!) >>> 0
  return SPARE_COLORS[h % SPARE_COLORS.length]
}
