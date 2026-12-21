export type MemberId = 'a' | 'b'
export type Member = { id: MemberId; name: string }

export type Place = { name: string; address?: string; lat?: number; lng?: number; url?: string }

export type Trip = {
  name: string
  start: string // YYYY-MM-DD
  end: string
  cities: string[]
  /** 날짜별 머무는 도시 { '2027-01-25': '밀라노' } */
  dayCities: Record<string, string>
  currency: string // 현지 통화 (EUR)
  homeCurrency: string // KRW
  memo?: string
}

export type PlanCategory =
  | 'sight' | 'food' | 'cafe' | 'shop' | 'stay' | 'flight' | 'train' | 'bus' | 'taxi' | 'walk' | 'rest' | 'etc'
export type Slot = '' | 'am' | 'pm' | 'eve'

export type Plan = {
  date: string // '' = 아직 날짜 안 정한 "가고 싶은 곳"
  time: string // HH:mm, '' = 시간 미정
  endTime?: string
  slot?: Slot // 시간 대신 오전/오후/저녁으로만 정할 때
  title: string
  category: PlanCategory
  place?: Place | null
  memo?: string
  order?: number
  done?: boolean
  bookingId?: string
  /** 이 일정에 챙길 것 (안 챙긴 게 있으면 알림으로 알려 줌) */
  prep?: Prep[]
  /** 가족 화면의 연락 표시: 'busy' 전화 어려움 · 'ok' 전화 OK · 없으면 자동 */
  contact?: 'busy' | 'ok'
  /** 현장 사정으로 못 간 일정 (사유는 가족 화면에도 보여요) */
  skip?: { reason: SkipReason; note?: string; at: number }
}
export type SkipReason = 'sick' | 'traffic' | 'closed' | 'time' | 'weather' | 'other'
export type Prep = { id: string; text: string; done?: boolean }

export type BookingType = 'flight' | 'train' | 'hotel' | 'tour' | 'ticket' | 'restaurant' | 'bus' | 'car' | 'insurance' | 'etc'
export type Booking = {
  type: BookingType
  title: string
  date: string
  endDate?: string
  time?: string
  endTime?: string
  code?: string // 예약번호
  place?: Place | null
  memo?: string
  files?: string[]
  price?: number
  currency?: string
  payAtPlace?: string // 현장 결제 메모 (예: 도시세 20유로)
  /** 첨부 파일 이름 (PDF 등) { 파일id: '항공권.pdf' } */
  fileNames?: Record<string, string>
}

export type Pack = {
  name: string
  category: string
  owner: MemberId | 'both'
  done: boolean
  toBuy?: boolean
  bag?: string
  /** ★ 꼭 챙길 것 (출발 전 알림에서 다시 물어봄) */
  must?: boolean
}

export type Look = { top?: string; bottom?: string; shoes?: string; acc?: string }
export type Outfit = { date: string; title?: string; a: Look; b: Look; memo?: string; photos?: string[] }

export type Expense = {
  date: string
  title: string
  amount: number
  currency: string
  category: 'food' | 'cafe' | 'shop' | 'move' | 'stay' | 'ticket' | 'etc'
  paidBy: MemberId | 'together'
  method: 'card' | 'cash'
  /** 입력 시점 환율로 계산한 원화 */
  krw?: number
}

export type Note = { title: string; body: string; pinned?: boolean; kind?: 'note' | 'contact' }

/** 하루 한 줄 + 사진 (사람마다 하루 하나, id = d-여행-날짜-사람) */
export type Diary = { date: string; member: MemberId; text: string; photos?: string[] }

export type KindMap = {
  trip: Trip
  plan: Plan
  booking: Booking
  pack: Pack
  outfit: Outfit
  expense: Expense
  note: Note
  diary: Diary
}
export type Kind = keyof KindMap

export type Item<K extends Kind = Kind> = {
  id: string
  tripId: string
  kind: K
  data: KindMap[K]
  rev?: number
  updatedAt?: number
  updatedBy?: string
  deleted?: boolean
}
