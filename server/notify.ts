// 알림 보내기 (웹 푸시): 앱이 꺼져 있어도 서버가 정해진 시각에 휴대폰으로 알림을 보냅니다.
// - 알림용 열쇠(VAPID)는 서버가 처음 켜질 때 만들어 데이터 파일(볼륨)에 보관합니다. 저장소·채팅에 둘 필요 없음.
// - 1분마다 휴대폰(구독)별로 "지금 보낼 알림"을 계산하고(reminders.ts), 보낸 건 기록해 두 번 보내지 않습니다.
// - 기존 데이터(items 표)는 읽기만 합니다. 새 표 두 개(push_subs, push_sent)만 추가합니다.
import webpush from 'web-push'
import { createHash } from 'node:crypto'
import { db, getMeta, setMeta } from './db.ts'
import { DDAY_CHOICES, DEFAULT_SETTINGS, dueReminders, localNow, type MemberId, type NotifySettings, type Reminder, type TripBundle } from './reminders.ts'

db.exec(`
  CREATE TABLE IF NOT EXISTS push_subs (
    endpoint TEXT PRIMARY KEY,
    member TEXT NOT NULL,
    sub TEXT NOT NULL,
    tz TEXT NOT NULL,
    settings TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS push_sent (
    key TEXT PRIMARY KEY,
    at INTEGER NOT NULL
  );
`)

type Vapid = { publicKey: string; privateKey: string }
function vapid(): Vapid {
  let v = getMeta<Vapid>('vapid')
  if (!v) {
    v = webpush.generateVAPIDKeys()
    setMeta('vapid', v)
  }
  return v
}
const keys = vapid()
// 알림 서버가 "누가 보냈는지" 밝히는 주소 (공개 주소라 비밀 아님)
const domain = process.env.RAILWAY_PUBLIC_DOMAIN || 'app-production-2c2c40e2.up.railway.app'
webpush.setVapidDetails(`https://${domain}`, keys.publicKey, keys.privateKey)

export const publicKey = () => keys.publicKey

export function cleanSettings(input: Partial<NotifySettings> | undefined): NotifySettings {
  const s = { ...DEFAULT_SETTINGS, ...(input ?? {}) }
  return {
    dday: [...new Set((Array.isArray(s.dday) ? s.dday : []).filter((n) => DDAY_CHOICES.includes(n)))].sort((a, b) => b - a),
    ddayHour: Number.isInteger(s.ddayHour) && s.ddayHour >= 6 && s.ddayHour <= 22 ? s.ddayHour : 9,
    depart: ([0, 15, 30] as const).includes(s.depart) ? s.depart : 30,
    plan: ([0, 15, 30] as const).includes(s.plan) ? s.plan : 15,
    prep: (['off', '1h', '2h', 'eve'] as const).includes(s.prep) ? s.prep : 'eve',
    booking: ([0, 60, 120] as const).includes(s.booking) ? s.booking : 120,
    checkout: typeof s.checkout === 'boolean' ? s.checkout : true,
  }
}
const okTz = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return tz
  } catch {
    return 'Asia/Seoul'
  }
}

type SubRow = { endpoint: string; member: string; sub: string; tz: string; settings: string }
export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string } }

export function saveSub(member: MemberId, sub: PushSub, tz: string, settings?: Partial<NotifySettings>) {
  const old = db.prepare('SELECT settings FROM push_subs WHERE endpoint = ?').get(sub.endpoint) as { settings: string } | undefined
  const s = cleanSettings(settings ?? (old ? JSON.parse(old.settings) : undefined))
  db.prepare(
    `INSERT INTO push_subs(endpoint, member, sub, tz, settings, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET member = excluded.member, sub = excluded.sub, tz = excluded.tz, settings = excluded.settings, updated_at = excluded.updated_at`,
  ).run(sub.endpoint, member, JSON.stringify(sub), okTz(tz), JSON.stringify(s), Date.now(), Date.now())
  return s
}

export function getSub(endpoint: string) {
  const r = db.prepare('SELECT endpoint, member, sub, tz, settings FROM push_subs WHERE endpoint = ?').get(endpoint) as SubRow | undefined
  return r ? { member: r.member, tz: r.tz, settings: cleanSettings(JSON.parse(r.settings)) } : null
}

export function removeSub(endpoint: string) {
  db.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(endpoint)
}

async function send(row: SubRow, r: Pick<Reminder, 'title' | 'body' | 'url' | 'tag'>) {
  try {
    await webpush.sendNotification(JSON.parse(row.sub), JSON.stringify(r), { TTL: 3600, urgency: 'high' })
    return true
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode
    // 앱을 지웠거나 알림을 끈 휴대폰: 구독 정리
    if (code === 404 || code === 410) removeSub(row.endpoint)
    else console.error('알림 보내기 실패', code, (e as Error).message)
    return false
  }
}

export async function sendTest(endpoint: string, name: string) {
  const row = db.prepare('SELECT endpoint, member, sub, tz, settings FROM push_subs WHERE endpoint = ?').get(endpoint) as SubRow | undefined
  if (!row) return false
  return send(row, { title: '🔔 알림이 잘 와요!', body: `${name}님 휴대폰으로 시험 알림을 보냈어요.`, url: '/?tab=more&page=notify', tag: 'test' })
}

export function loadBundles(): TripBundle[] {
  const rows = db.prepare("SELECT id, trip_id, kind, data FROM items WHERE deleted = 0 AND kind IN ('trip','plan','booking','pack')").all() as Array<{ id: string; trip_id: string; kind: string; data: string }>
  const map = new Map<string, TripBundle>()
  const get = (id: string) => {
    let b = map.get(id)
    if (!b) map.set(id, (b = { id, trip: { name: '', start: '', end: '' }, plans: [], bookings: [], packs: [] }))
    return b
  }
  for (const r of rows) {
    const data = JSON.parse(r.data)
    if (r.kind === 'trip') get(r.id).trip = data
    else if (r.kind === 'plan') get(r.trip_id).plans.push(data)
    else if (r.kind === 'booking') get(r.trip_id).bookings.push({ ...data, id: r.id })
    else if (r.kind === 'pack') get(r.trip_id).packs.push(data)
  }
  return [...map.values()].filter((b) => b.trip.start)
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16)

let running = false
export async function tick(at = new Date()) {
  if (running) return
  running = true
  try {
    const subs = db.prepare('SELECT endpoint, member, sub, tz, settings FROM push_subs').all() as SubRow[]
    if (!subs.length) return
    const bundles = loadBundles()
    const seen = db.prepare('SELECT 1 FROM push_sent WHERE key = ?')
    const mark = db.prepare('INSERT OR IGNORE INTO push_sent(key, at) VALUES(?, ?)')
    for (const row of subs) {
      const list = dueReminders(bundles, row.member as MemberId, cleanSettings(JSON.parse(row.settings)), localNow(row.tz, at))
      for (const r of list) {
        const key = hash(row.endpoint) + '|' + r.key
        if (seen.get(key)) continue
        mark.run(key, Date.now()) // 먼저 표시: 실패해도 같은 알림을 1분마다 다시 보내지 않게
        await send(row, r)
      }
    }
    // 40일 지난 기록 정리
    db.prepare('DELETE FROM push_sent WHERE at < ?').run(Date.now() - 40 * 86400_000)
  } catch (e) {
    console.error('알림 확인 중 문제', e)
  } finally {
    running = false
  }
}

export function startNotifySchedule() {
  // 매 분 0초 조금 지나서 확인
  const loop = () => {
    void tick()
    setTimeout(loop, 60_000 - (Date.now() % 60_000) + 2_000)
  }
  setTimeout(loop, 5_000)
}
