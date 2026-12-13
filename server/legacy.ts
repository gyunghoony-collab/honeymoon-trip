// 예전 앱(Firebase)의 데이터를 "읽어서 복사"만 합니다. 예전 데이터는 절대 고치거나 지우지 않습니다.
import { randomBytes } from 'node:crypto'
import { db, applyChanges, getMeta, setMeta, type Change } from './db.ts'
import { members } from './auth.ts'

const SOURCE =
  'https://firestore.googleapis.com/v1/projects/trip-planner-9fdb9/databases/(default)/documents/workspaces/main'

type FsValue = Record<string, any>
function conv(v: FsValue): any {
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, conv(x as FsValue)]))
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(conv)
  if ('integerValue' in v) return Number(v.integerValue)
  if ('doubleValue' in v) return v.doubleValue
  for (const k of ['stringValue', 'booleanValue', 'timestampValue']) if (k in v) return v[k]
  return null
}

const str = (v: unknown) => (v == null ? '' : String(v).trim())
const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) && v !== '' && v != null ? n : undefined
}
function addDays(date: string, n: number) {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const planCategory: Record<string, string> = {
  식당: 'food', 카페: 'cafe', 관광지: 'sight', 호텔: 'stay', 비행기: 'flight', 기차: 'train', 버스: 'bus',
  택시: 'taxi', 도보: 'walk', 쇼핑: 'shop', 교통: 'train',
}
const bookingType: Record<string, string> = {
  호텔: 'hotel', 항공권: 'flight', 기차: 'train', 버스: 'bus', 렌터카: 'car', 입장권: 'ticket', 식당: 'restaurant',
}
const slotOf: Record<string, string> = { 오전: 'am', 아침: 'am', 점심: 'pm', 오후: 'pm', 저녁: 'eve', 밤: 'eve' }

function saveDataUrl(dataUrl: string): string | null {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl)
  if (!m) return null
  const buf = Buffer.from(m[2], 'base64')
  const id = 'f' + randomBytes(9).toString('base64url')
  db.prepare('INSERT INTO files(id, mime, size, created_at, data) VALUES(?, ?, ?, ?, ?)').run(id, m[1], buf.length, Date.now(), buf)
  return id
}

export async function importLegacy(member: string) {
  if (getMeta('legacyImported')) return { ok: false, message: '이미 가져왔습니다.' }
  const res = await fetch(SOURCE)
  if (!res.ok) return { ok: false, message: `예전 앱 데이터를 읽지 못했습니다 (${res.status}).` }
  const doc = (await res.json()) as { fields?: Record<string, FsValue> }
  const data = doc.fields?.data ? conv(doc.fields.data) : null
  const trips: any[] = data?.trips ?? []
  if (!trips.length) return { ok: false, message: '가져올 여행이 없습니다.' }

  const [a, b] = members()
  const ownerId = (name: string) => (name && name === a?.name ? 'a' : name && name === b?.name ? 'b' : name ? 'a' : 'both')
  const changes: Change[] = []
  let count = { plan: 0, booking: 0, pack: 0, outfit: 0, photo: 0 }

  for (const t of trips) {
    const tripId = 'lg-' + str(t.id)
    const start = str(t.start)
    const cities: string[] = (t.cities ?? []).map(str).filter(Boolean)
    const dayCities: Record<string, string> = {}
    const schedules: Record<string, any[]> = t.schedules ?? {}

    for (const [dayKey, list] of Object.entries(schedules)) {
      const date = addDays(start, Number(dayKey) - 1)
      ;(list ?? []).forEach((s: any, i: number) => {
        const place = str(s.place)
        if (!dayCities[date]) {
          const hit = cities.find((c) => place === c || str(s.name).startsWith(c))
          if (hit) dayCities[date] = hit
        }
        const lat = num(s.lat), lng = num(s.lng)
        const title = str(s.name) || place || str(s.type) || '일정'
        changes.push({
          id: `lg-plan-${dayKey}-${i}-${str(s.id)}`,
          tripId,
          kind: 'plan',
          data: {
            date,
            time: str(s.time),
            endTime: str(s.endTime),
            slot: s.time ? '' : (slotOf[str(s.timeLabel)] ?? ''),
            title,
            category: planCategory[str(s.type)] ?? 'etc',
            place: place
              ? { name: place, address: str(s.address), lat, lng, url: str(s.googleUrl) || undefined }
              : null,
            memo: [str(s.note), str(s.transport)].filter(Boolean).join('\n'),
            order: num(s.sheetOrder) ?? i,
          },
        })
        count.plan++
      })
    }

    for (const r of t.reservations ?? []) {
      const images: string[] = Array.isArray(r.images) && r.images.length ? r.images : r.imageData ? [r.imageData] : []
      const files = images.map((u) => saveDataUrl(str(u))).filter(Boolean) as string[]
      count.photo += files.length
      changes.push({
        id: `lg-booking-${str(r.id)}`,
        tripId,
        kind: 'booking',
        data: {
          type: bookingType[str(r.type)] ?? 'etc',
          title: str(r.name) || str(r.place) || '예약',
          date: str(r.useDate) || str(r.date),
          endDate: str(r.endDate),
          time: str(r.time),
          code: str(r.reservationNumber),
          place: str(r.place) ? { name: str(r.place) } : null,
          memo: str(r.note),
          files,
        },
      })
      count.booking++
    }

    for (const p of t.packing ?? []) {
      changes.push({
        id: `lg-pack-${str(p.id)}`,
        tripId,
        kind: 'pack',
        data: {
          name: str(p.name),
          category: str(p.category) || '기타',
          owner: ownerId(str(p.owner)),
          bag: str(p.bag),
          done: Boolean(p.done),
          toBuy: Boolean(p.buy),
        },
      })
      count.pack++
    }

    for (const o of t.ootd ?? []) {
      const look = (x: any) => ({ top: str(x?.top), bottom: str(x?.bottom), shoes: str(x?.shoes), acc: str(x?.accessories) })
      changes.push({
        id: `lg-outfit-${str(o.id)}`,
        tripId,
        kind: 'outfit',
        data: { date: addDays(start, Number(o.day || 1) - 1), title: str(o.title), a: look(o.me), b: look(o.partner), memo: str(o.memo) },
      })
      count.outfit++
    }

    changes.push({
      id: tripId,
      tripId,
      kind: 'trip',
      data: {
        name: str(t.name) || '여행',
        start,
        end: str(t.end),
        cities,
        dayCities,
        currency: 'EUR',
        homeCurrency: 'KRW',
        memo: str(t.memo),
      },
    })
  }

  applyChanges(changes, member)
  setMeta('legacyImported', { at: Date.now(), count })
  return { ok: true, count, activeTripId: 'lg-' + str(trips[0].id) }
}
