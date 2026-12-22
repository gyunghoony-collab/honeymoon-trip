// Two Tickets 앱 서버 (Railway에서 실행). 화면 파일 제공 + 동기화 API + 사진 보관.
import { Hono, type Context } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { getConnInfo } from '@hono/node-server/conninfo'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { streamSSE } from 'hono/streaming'
import { secureHeaders } from 'hono/secure-headers'
import { compress } from 'hono/compress'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { db, applyChanges, currentRev, itemsSince, getMeta } from './db.ts'
import {
  SESSION_COOKIE, SESSION_DAYS, allowAttempt, authMeta, changePassword, checkPassword, createSession,
  deleteSession, members, sessionMember, setupAuth, updateNames, type Member,
  createRecoveryCode, recoveryInfo, checkRecoveryCode,
} from './auth.ts'
import { listBackups, makeBackup, restoreBackup, startBackupSchedule } from './backup.ts'
import { importLegacy } from './legacy.ts'
import { apkFile, latestRelease, readApk } from './appRelease.ts'
import { getSub, loadBundles, publicKey, removeSub, saveSub, sendTest, startNotifySchedule } from './notify.ts'
import { createWidgetToken, widgetData, widgetMember } from './widget.ts'
import { cityPoint, familyHtml, familyOk, familySettings, fetchWeather, updateFamily } from './family.ts'
import { pickTrip, zonedEpoch } from './widget.ts'
import { whereAt } from './where.ts'
import { localNow } from './reminders.ts'
import { parseGoogleUrl } from './mapsUrl.ts'

const PROD = process.env.NODE_ENV === 'production'
const DIST = join(process.cwd(), 'dist')
const app = new Hono<{ Variables: { member: Member } }>()

app.use('*', secureHeaders({ crossOriginEmbedderPolicy: false, crossOriginResourcePolicy: false, contentSecurityPolicy: undefined }))
app.use('/api/*', compress())

// 다른 사이트에서 몰래 요청을 보내는 공격(CSRF) 방지: 쓰기 요청엔 우리 앱만 붙이는 머리표가 있어야 함
app.use('/api/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && c.req.header('x-hm') !== '1') return c.json({ error: 'bad request' }, 400)
  await next()
})

const ip = (c: Context) => c.req.header('x-forwarded-for')?.split(',')[0].trim() || getConnInfo(c).remote.address || '?'
const cookieOpts = { httpOnly: true, secure: PROD, sameSite: 'Lax' as const, path: '/', maxAge: SESSION_DAYS * 86400 }

// ── 로그인 ────────────────────────────────────────────────
app.get('/api/status', (c) => c.json({ setup: Boolean(authMeta()), members: members(), needsCode: Boolean(process.env.SETUP_CODE) }))

app.post('/api/setup', async (c) => {
  if (authMeta()) return c.json({ error: '이미 설정되어 있습니다.' }, 409)
  if (!allowAttempt(ip(c))) return c.json({ error: '잠시 후 다시 시도해 주세요.' }, 429)
  const body = z
    .object({ names: z.tuple([z.string().trim().min(1).max(20), z.string().trim().min(1).max(20)]), password: z.string().min(4).max(100), me: z.enum(['a', 'b']), code: z.string().optional() })
    .safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: '입력값을 확인해 주세요.' }, 400)
  if (process.env.SETUP_CODE && body.data.code?.trim() !== process.env.SETUP_CODE) return c.json({ error: '시작 코드가 맞지 않습니다.' }, 403)
  setupAuth(body.data.names, body.data.password)
  setCookie(c, SESSION_COOKIE, createSession(body.data.me), cookieOpts)
  return c.json({ ok: true })
})

app.post('/api/login', async (c) => {
  if (!allowAttempt(ip(c))) return c.json({ error: '시도가 너무 많아요. 15분 뒤에 다시 해 주세요.' }, 429)
  const body = z.object({ member: z.enum(['a', 'b']), password: z.string() }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: '입력값을 확인해 주세요.' }, 400)
  if (!checkPassword(body.data.password)) return c.json({ error: '비밀번호가 맞지 않습니다.' }, 401)
  setCookie(c, SESSION_COOKIE, createSession(body.data.member), cookieOpts)
  return c.json({ ok: true })
})

// 비밀번호를 잊었을 때: 복구 코드 + 새 비밀번호
app.post('/api/recover', async (c) => {
  if (!allowAttempt(ip(c))) return c.json({ error: '시도가 너무 많아요. 15분 뒤에 다시 해 주세요.' }, 429)
  const body = z.object({ member: z.enum(['a', 'b']), code: z.string().min(4).max(40), password: z.string().min(4).max(100) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: '새 비밀번호는 4자 이상으로 해 주세요.' }, 400)
  if (!checkRecoveryCode(body.data.code)) return c.json({ error: '복구 코드가 맞지 않습니다.' }, 401)
  changePassword(body.data.password)
  setCookie(c, SESSION_COOKIE, createSession(body.data.member), cookieOpts)
  return c.json({ ok: true })
})

// 여기부터는 로그인한 사람만
app.use('/api/*', async (c, next) => {
  const open = ['/api/status', '/api/setup', '/api/login', '/api/health', '/api/recover', '/api/app/latest', '/api/widget']
  if (open.includes(c.req.path)) return next()
  const m = sessionMember(getCookie(c, SESSION_COOKIE))
  if (!m) return c.json({ error: 'login required' }, 401)
  c.set('member', m)
  await next()
})

app.get('/api/health', (c) => c.json({ ok: true }))
app.get('/api/me', (c) => c.json({ me: c.get('member'), members: members(), legacyImported: Boolean(getMeta('legacyImported')), recovery: recoveryInfo() }))

app.post('/api/recovery-code', (c) => c.json({ code: createRecoveryCode() }))

app.post('/api/logout', (c) => {
  deleteSession(getCookie(c, SESSION_COOKIE))
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
  return c.json({ ok: true })
})

app.post('/api/password', async (c) => {
  // 이미 로그인된 휴대폰이라면 지금 비밀번호를 몰라도 새로 정할 수 있습니다 (짝꿍이 잊었을 때 대신 정하기)
  const body = z.object({ next: z.string().min(4).max(100) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: '새 비밀번호는 4자 이상으로 해 주세요.' }, 400)
  changePassword(body.data.next)
  setCookie(c, SESSION_COOKIE, createSession(c.get('member').id), cookieOpts)
  return c.json({ ok: true })
})

app.post('/api/names', async (c) => {
  const body = z.object({ names: z.tuple([z.string().trim().min(1).max(20), z.string().trim().min(1).max(20)]) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: '이름을 확인해 주세요.' }, 400)
  updateNames(body.data.names)
  broadcast('members')
  return c.json({ ok: true, members: members() })
})

// ── 동기화 ────────────────────────────────────────────────
const listeners = new Set<(event: string, data: string) => void>()
function broadcast(event: string, data = '') {
  for (const fn of listeners) fn(event, data)
}

app.get('/api/sync', (c) => {
  const since = Number(c.req.query('since') || 0)
  const items = itemsSince(Number.isFinite(since) ? since : 0)
  const rev = items.length ? items[items.length - 1].rev : currentRev()
  return c.json({ items, rev, more: items.length === 2000 })
})

const changeSchema = z.object({
  id: z.string().min(1).max(80),
  tripId: z.string().min(1).max(80),
  kind: z.string().min(1).max(20),
  data: z.record(z.string(), z.unknown()),
  deleted: z.boolean().optional(),
  restore: z.boolean().optional(),
  fields: z.array(z.string()).optional(),
})
app.post('/api/push', async (c) => {
  const body = z.object({ changes: z.array(changeSchema).max(500) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid' }, 400)
  const rev = applyChanges(body.data.changes, c.get('member').id)
  broadcast('rev', String(rev))
  return c.json({ rev })
})

app.get('/api/events', (c) =>
  streamSSE(c, async (stream) => {
    let alive = true
    const fn = (event: string, data: string) => void stream.writeSSE({ event, data }).catch(() => {})
    listeners.add(fn)
    stream.onAbort(() => {
      alive = false
      listeners.delete(fn)
    })
    await stream.writeSSE({ event: 'hello', data: String(currentRev()) })
    while (alive) {
      await stream.sleep(25_000)
      if (alive) await stream.writeSSE({ event: 'ping', data: '' }).catch(() => (alive = false))
    }
    listeners.delete(fn)
  }),
)

// ── 사진·파일 ─────────────────────────────────────────────
const MAX_FILE = 12 * 1024 * 1024
app.put('/api/files/:id', async (c) => {
  const id = c.req.param('id')
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return c.json({ error: 'bad id' }, 400)
  const mime = (c.req.header('content-type') || 'application/octet-stream').split(';')[0]
  if (!/^(image\/(jpeg|png|webp|gif)|application\/pdf)$/.test(mime)) return c.json({ error: '사진 또는 PDF만 올릴 수 있어요.' }, 415)
  const buf = Buffer.from(await c.req.arrayBuffer())
  if (!buf.length || buf.length > MAX_FILE) return c.json({ error: '파일이 너무 큽니다 (최대 12MB).' }, 413)
  db.prepare('INSERT INTO files(id, mime, size, created_at, data) VALUES(?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING').run(id, mime, buf.length, Date.now(), buf)
  return c.json({ ok: true })
})
app.get('/api/files/:id', (c) => {
  const row = db.prepare('SELECT mime, data FROM files WHERE id = ?').get(c.req.param('id')) as { mime: string; data: Uint8Array } | undefined
  if (!row) return c.json({ error: 'not found' }, 404)
  const headers: Record<string, string> = { 'content-type': row.mime, 'cache-control': 'private, max-age=31536000, immutable' }
  // ?name=항공권.pdf → 그 이름으로 내려받기 (한글 이름도 그대로)
  const name = c.req.query('name')?.replace(/[\\/:*?"<>|\r\n]/g, '_').slice(0, 120)
  if (name) headers['content-disposition'] = `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`
  return c.body(Buffer.from(row.data), 200, headers)
})

// ── 장소 찾기 (구글맵 공유 링크 해석 + 이름 검색) ─────────────
type Place = { name: string; address?: string; lat?: number; lng?: number; url?: string }
const UA = { 'user-agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36', 'accept-language': 'ko,en;q=0.8' }

async function photon(q: string, limit = 8, near?: { lat: number; lon: number }): Promise<Place[]> {
  const bias = near ? `&lat=${near.lat}&lon=${near.lon}` : ''
  const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=${limit}${bias}`, { headers: { 'user-agent': 'honeymoon-trip-app' } })
  if (!r.ok) return []
  const j = (await r.json()) as { features: Array<{ geometry: { coordinates: [number, number] }; properties: Record<string, string> }> }
  return j.features.map((f) => {
    const p = f.properties
    const street = [p.street, p.housenumber].filter(Boolean).join(' ')
    return {
      name: p.name || street || p.city || q,
      address: [street, p.city || p.town || p.village, p.country].filter(Boolean).filter((x) => x !== p.name).join(', '),
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0],
    }
  })
}

app.post('/api/resolve', async (c) => {
  const body = z.object({ text: z.string().max(2000) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid' }, 400)
  const text = body.data.text.trim()
  const link = /https?:\/\/\S+/.exec(text)?.[0]
  // 구글맵 "공유" 텍스트는 보통 "장소 이름\n주소\n링크" 형태
  const lines = text.replace(link ?? '', '').split('\n').map((s) => s.trim()).filter(Boolean)
  let place: Partial<Place> = {}
  if (link) {
    // 이미 이름과 좌표가 다 들어 있는 긴 주소는 인터넷으로 다시 열지 않고 바로 읽음 (빠름). 짧은 주소(maps.app.goo.gl)만 열어서 풀어 봄
    const pre = parseGoogleUrl(link)
    place = pre
    if (!(pre.name && pre.lat != null)) try {
      const r = await fetch(link, { redirect: 'follow', headers: UA, signal: AbortSignal.timeout(8000) })
      place = { ...pre, ...parseGoogleUrl(r.url) }
      if (place.lat == null) {
        // 링크가 짧은 주소로만 끝났다면 본문 안의 좌표를 찾아봄
        const html = await r.text()
        const m = /\[null,null,(-?\d+\.\d+),(-?\d+\.\d+)\]/.exec(html) || /center=(-?\d+\.\d+)%2C(-?\d+\.\d+)/.exec(html)
        if (m) {
          place.lat = Number(m[1])
          place.lng = Number(m[2])
        }
      }
    } catch {}
    place.url = link
  }
  if (lines[0] && !place.name) place.name = lines[0]
  if (lines[1] && !place.address) place.address = lines[1]
  if (place.name && place.lat == null) {
    const q = [place.name, place.address].filter(Boolean).join(' ')
    const hit = (HANGUL.test(q) ? await nominatim(place.name, 1).catch(() => []) : await photon(q, 1).catch(() => []))[0]
    if (hit) {
      place.lat = hit.lat
      place.lng = hit.lng
      place.address ||= hit.address
    }
  }
  if (!place.name && !link) return c.json({ error: '장소를 찾지 못했어요.' }, 404)
  return c.json({ place: { name: place.name || '공유한 장소', ...place } })
})

// 한국어 이름(예: 우피치 미술관)은 Photon이 못 찾아서 Nominatim(OSM, 한국어 이름 포함)으로 한 번 더 찾습니다.
async function nominatim(q: string, limit = 8): Promise<Place[]> {
  const r = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=${limit}&accept-language=ko,en`,
    { headers: { 'user-agent': 'honeymoon-trip-app' }, signal: AbortSignal.timeout(8000) },
  )
  if (!r.ok) return []
  const j = (await r.json()) as Array<{ lat: string; lon: string; name?: string; display_name: string }>
  return j.map((x) => {
    const parts = x.display_name.split(', ')
    const name = x.name || parts[0]
    return { name, address: parts.filter((p) => p !== name).slice(0, 4).join(', '), lat: Number(x.lat), lng: Number(x.lon) }
  })
}
const HANGUL = /[\uac00-\ud7a3]/

app.get('/api/places', async (c) => {
  const q = (c.req.query('q') || '').trim()
  if (q.length < 2) return c.json({ places: [] })
  const lat = Number(c.req.query('lat')), lon = Number(c.req.query('lon'))
  const near = Number.isFinite(lat) && Number.isFinite(lon) && c.req.query('lat') ? { lat, lon } : undefined
  let places = HANGUL.test(q) ? [] : await photon(q, 8, near).catch(() => [])
  if (!places.length) places = await nominatim(q).catch(() => [])
  if (!places.length && HANGUL.test(q)) places = await photon(q, 8, near).catch(() => [])
  return c.json({ places })
})

// 한국어로 적힌 장소의 "현지 말" 이름·주소 (보여 주기 카드용). 위치(좌표)만 보내고, 결과는 서버에 기억해 둡니다.
const localCache = new Map<string, { name: string; address: string }>()
app.get('/api/localname', async (c) => {
  const lat = Number(c.req.query('lat')), lon = Number(c.req.query('lon'))
  const lang = (c.req.query('lang') || '').slice(0, 5)
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !/^[a-z]{2}$/.test(lang)) return c.json({ error: 'bad request' }, 400)
  const key = `${lat.toFixed(5)},${lon.toFixed(5)},${lang}`
  const hit = localCache.get(key)
  if (hit) return c.json(hit)
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=jsonv2&zoom=18&accept-language=${lang}`, {
      headers: { 'user-agent': 'honeymoon-trip-app' },
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) return c.json({ name: '', address: '' })
    const j = (await r.json()) as { name?: string; display_name?: string; address?: Record<string, string> }
    const a = j.address ?? {}
    const road = [a.road || a.pedestrian || a.square, a.house_number].filter(Boolean).join(' ')
    const out = {
      name: j.name || '',
      address: [road, [a.postcode, a.city || a.town || a.village].filter(Boolean).join(' '), a.country].filter(Boolean).join(', ') || j.display_name || '',
    }
    localCache.set(key, out)
    return c.json(out)
  } catch {
    return c.json({ name: '', address: '' })
  }
})

// ── 환율 (6시간마다 갱신) ─────────────────────────────────
const fxCache = new Map<string, { at: number; rates: Record<string, number> }>()
// 지도 키 (Railway 변수 CARTO_KEY). 지도 그림 주소에 붙어 폰에서 보이는 공개용 값이라 로그인한 사람에게 알려 줌
app.get('/api/config', (c) => c.json({ cartoKey: process.env.CARTO_KEY || null }))

app.get('/api/fx', async (c) => {
  const base = (c.req.query('base') || 'EUR').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3)
  const hit = fxCache.get(base)
  if (hit && Date.now() - hit.at < 6 * 3600_000) return c.json({ base, ...hit })
  try {
    const r = await fetch(`https://open.er-api.com/v6/latest/${base}`, { signal: AbortSignal.timeout(8000) })
    const j = (await r.json()) as { rates?: Record<string, number> }
    if (!j.rates) throw new Error('no rates')
    const entry = { at: Date.now(), rates: j.rates }
    fxCache.set(base, entry)
    return c.json({ base, ...entry })
  } catch {
    if (hit) return c.json({ base, ...hit })
    return c.json({ error: '환율을 불러오지 못했어요.' }, 502)
  }
})

// ── 백업·가져오기 ─────────────────────────────────────────
app.get('/api/export', (c) => {
  const items = db.prepare('SELECT id, trip_id AS tripId, kind, data, deleted FROM items WHERE deleted = 0').all() as any[]
  const files = db.prepare('SELECT id, mime, data FROM files').all() as Array<{ id: string; mime: string; data: Uint8Array }>
  const payload = {
    app: 'honeymoon-trip',
    exportedAt: new Date().toISOString(),
    items: items.map((i) => ({ ...i, data: JSON.parse(i.data) })),
    files: files.map((f) => ({ id: f.id, mime: f.mime, base64: Buffer.from(f.data).toString('base64') })),
  }
  const date = new Date().toISOString().slice(0, 10)
  return c.body(JSON.stringify(payload), 200, {
    'content-type': 'application/json',
    'content-disposition': `attachment; filename="honeymoon-backup-${date}.json"`,
  })
})

app.post('/api/import-legacy', async (c) => {
  try {
    const result = await importLegacy(c.get('member').id)
    if (result.ok) broadcast('rev', String(currentRev()))
    return c.json(result, result.ok ? 200 : 409)
  } catch (e) {
    console.error(e)
    return c.json({ ok: false, message: '가져오는 중 문제가 생겼습니다.' }, 500)
  }
})

// ── 자동 백업·되돌리기 ─────────────────────────────────────
app.get('/api/backups', (c) => c.json({ backups: listBackups() }))
app.post('/api/backups/now', (c) => {
  makeBackup('daily')
  return c.json({ ok: true, backups: listBackups() })
})
app.post('/api/backups/restore', async (c) => {
  const body = z.object({ name: z.string().max(100) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'bad request' }, 400)
  try {
    const r = restoreBackup(body.data.name, c.get('member').id)
    broadcast('rev', String(currentRev()))
    return c.json({ ok: true, ...r })
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : '되돌리지 못했어요.' }, 400)
  }
})

// 안드로이드 앱의 최신 버전 정보 (GitHub Release 에서 읽음, server/appRelease.ts)
// 앱 안의 업데이트 창이 로그인 없이 읽어요. 버전·달라진 점·파일 크기·지문만 있고 개인 정보는 없습니다.
app.get('/api/app/latest', async (c) => {
  c.header('cache-control', 'no-cache')
  try {
    const r = await latestRelease()
    if (!r.sha256) await apkFile().catch(() => {}) // 지문이 없으면 파일을 받아 계산
    const { assetUrl: _skip, ...info } = r
    return c.json(info)
  } catch (e) {
    console.error('최신 버전 확인 실패', e)
    return c.json({ error: '최신 버전 정보를 가져오지 못했어요.' }, 503)
  }
})

// ── 알림 (웹 푸시) ─────────────────────────────────────────
const subSchema = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) })
const settingsSchema = z
  .object({
    dday: z.array(z.number().int()).max(10),
    ddayHour: z.number().int(),
    depart: z.union([z.literal(0), z.literal(15), z.literal(30)]),
    plan: z.union([z.literal(0), z.literal(15), z.literal(30)]),
    prep: z.enum(['off', '1h', '2h', 'eve']),
    booking: z.union([z.literal(0), z.literal(60), z.literal(120)]),
    checkout: z.boolean(),
  })
  .partial()
app.get('/api/notify/key', (c) => c.json({ key: publicKey() }))
// 알림 켜기 · 설정 바꾸기 · 앱 열 때 시간대 알리기 (모두 같은 요청)
app.post('/api/notify/subscribe', async (c) => {
  const body = z.object({ sub: subSchema, tz: z.string().max(60), settings: settingsSchema.optional() }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: '알림 정보를 확인해 주세요.' }, 400)
  const settings = saveSub(c.get('member').id, body.data.sub, body.data.tz, body.data.settings)
  return c.json({ ok: true, settings })
})
app.post('/api/notify/status', async (c) => {
  const body = z.object({ endpoint: z.string().max(1000) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'bad request' }, 400)
  return c.json({ sub: getSub(body.data.endpoint) })
})
app.post('/api/notify/unsubscribe', async (c) => {
  const body = z.object({ endpoint: z.string().max(1000) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'bad request' }, 400)
  removeSub(body.data.endpoint)
  return c.json({ ok: true })
})
app.post('/api/notify/test', async (c) => {
  const body = z.object({ endpoint: z.string().max(1000) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'bad request' }, 400)
  const ok = await sendTest(body.data.endpoint, c.get('member').name)
  return ok ? c.json({ ok: true }) : c.json({ error: '알림을 보내지 못했어요. 알림을 껐다 다시 켜 주세요.' }, 502)
})

// ── 홈 화면 위젯 (안드로이드 앱) ───────────────────────────
// 앱에서 "위젯 연결"을 누르면 위젯 전용 열쇠를 줌 → 위젯은 그 열쇠로 요약만 읽어 감
app.post('/api/widget/token', (c) => c.json({ token: createWidgetToken(c.get('member').id) }))
app.get('/api/widget', (c) => {
  c.header('cache-control', 'no-store')
  const member = widgetMember(c.req.header('x-widget-token') || c.req.query('t'))
  if (!member) return c.json({ ok: false, error: 'link' }, 401)
  const tz = (c.req.query('tz') || 'Asia/Seoul').slice(0, 60)
  return c.json(widgetData(loadBundles(), member, tz))
})

// ── 가족용 보기 전용 링크 ───────────────────────────────────
app.get('/api/family', (c) => c.json(familySettings()))
app.post('/api/family', async (c) => {
  const hour = z.number().int().min(0).max(23)
  const body = z
    .object({
      enabled: z.boolean(), showHotel: z.boolean(), showWx: z.boolean(), showStatus: z.boolean(), autoBusy: z.boolean(), urgentOk: z.boolean(), renew: z.boolean(),
      sleepFrom: hour, sleepTo: hour, textAfter: hour, note: z.string().max(200),
    })
    .partial()
    .safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'bad request' }, 400)
  return c.json(updateFamily(body.data))
})

app.all('/api/*', (c) => c.json({ error: 'not found' }, 404))

// 가족이 보는 화면 (로그인 없음, 열쇠가 맞고 켜져 있을 때만)
app.get('/family/:token', async (c) => {
  c.header('cache-control', 'no-store')
  c.header('x-robots-tag', 'noindex')
  if (!familyOk(c.req.param('token'))) return c.html('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font-family:sans-serif;padding:40px;text-align:center;color:#6c6359">이 링크는 지금 볼 수 없어요.</p>', 404)
  const set = familySettings()
  const bundles = loadBundles()
  // 현지 날씨: 지금 있는 도시의 좌표로 (못 가져오면 그 줄만 숨김)
  let wx = null
  if (set.showWx) {
    const pk = pickTrip(bundles, localNow('Asia/Seoul').date)
    const w = pk ? whereAt(pk.b, new Date(), pk.b.trip.currency === 'KRW') : null
    const city = w && w.phase === 'there' ? w.city : ''
    const pt = pk && city ? cityPoint(pk.b, city) : null
    if (pt) wx = await fetchWeather(pt.lat, pt.lng)
  }
  // 미리 보기: 링크 뒤에 ?at=2027-01-26T14:00 (한국 시각)을 붙이면 그 시각인 것처럼 보여 줘요 (여행 전에 확인용)
  const sim = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(c.req.query('at') ?? '')
  const at = sim ? new Date(zonedEpoch(sim[1], Number(sim[2]) * 60 + Number(sim[3]), 'Asia/Seoul')) : undefined
  const html = familyHtml(bundles, members().map((m) => m.name), set, wx, at)
  return c.html(sim ? html.replace('<body>', `<body><p style="margin:0 0 14px;padding:8px 12px;border-radius:12px;background:#fff8e8;border:1px dashed #e1c37a;font-size:12.5px;color:#7a5210">미리 보기 · 한국 시각 ${sim[1]} ${sim[2]}:${sim[3]} 기준</p>`) : html)
})

// ── 안드로이드 앱(TWA) ─────────────────────────────────────
// "이 웹앱과 안드로이드 앱(app.honeymoon.trip)은 같은 주인" 확인 파일 → 앱에서 주소창이 숨겨집니다.
// 지문은 서명 키의 공개 지문(비밀 아님). 서명 키를 바꾸면 여기도 바꿔야 합니다.
const ANDROID_PACKAGE = 'app.honeymoon.trip'
const ANDROID_CERT_SHA256 = '87:63:23:A2:43:00:9B:D0:CD:A7:C4:41:46:39:18:59:63:0B:DE:58:C4:35:32:00:A3:3A:36:10:07:D2:1E:1D'
app.get('/.well-known/assetlinks.json', (c) => {
  c.header('cache-control', 'public, max-age=3600')
  return c.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: [ANDROID_CERT_SHA256] },
    },
  ])
})

// 설치 파일 내려받기: 최신 Release 의 APK (서버 볼륨에 받아 둔 것). 다른 주소로 넘기지 않고 직접 줍니다.
app.get('/honeymoon-trip.apk', async (c) => {
  try {
    const file = await apkFile()
    return c.body(readApk(file), 200, {
      'content-type': 'application/vnd.android.package-archive',
      'content-disposition': 'attachment; filename="honeymoon-trip.apk"',
      'cache-control': 'no-cache',
    })
  } catch (e) {
    console.error('APK 준비 실패', e)
    return c.text('설치 파일을 준비하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 503)
  }
})

// ── 화면 파일 ─────────────────────────────────────────────
app.use('/assets/*', async (c, next) => {
  await next()
  c.header('cache-control', 'public, max-age=31536000, immutable')
})
app.use('*', async (c, next) => {
  await next()
  if (/\/(sw\.js|workbox-[^/]+\.js|manifest\.webmanifest|index\.html)$/.test(c.req.path) || c.req.path === '/')
    c.header('cache-control', 'no-cache')
})
app.use('*', serveStatic({ root: './dist' }))
const indexHtml = () => (existsSync(join(DIST, 'index.html')) ? readFileSync(join(DIST, 'index.html'), 'utf8') : 'build first')
app.get('*', (c) => {
  c.header('cache-control', 'no-cache')
  return c.html(indexHtml())
})

startBackupSchedule()
startNotifySchedule()
const port = Number(process.env.PORT || 8787)
serve({ fetch: app.fetch, port }, (info) => console.log(`honeymoon-trip server on :${info.port}`))
