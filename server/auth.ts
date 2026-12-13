// 로그인: 우리 둘만 아는 "여행 비밀번호" + 누구인지 선택. 한 번 로그인하면 휴대폰에서 1년 유지됩니다.
import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { db, getMeta, setMeta } from './db.ts'

export type Member = { id: 'a' | 'b'; name: string }
type AuthMeta = { members: Member[]; salt: string; hash: string }

export const SESSION_COOKIE = 'hm_s'
export const SESSION_DAYS = 400

function hashPassword(password: string, salt: string) {
  return scryptSync(password.normalize('NFKC'), salt, 64).toString('base64')
}

export function authMeta() {
  return getMeta<AuthMeta>('auth')
}

export function members(): Member[] {
  return authMeta()?.members ?? []
}

export function setupAuth(names: [string, string], password: string) {
  const salt = randomBytes(16).toString('base64')
  setMeta('auth', {
    members: [
      { id: 'a', name: names[0] },
      { id: 'b', name: names[1] },
    ],
    salt,
    hash: hashPassword(password, salt),
  } satisfies AuthMeta)
}

export function updateNames(names: [string, string]) {
  const meta = authMeta()
  if (!meta) return
  meta.members = [
    { id: 'a', name: names[0] },
    { id: 'b', name: names[1] },
  ]
  setMeta('auth', meta)
}

export function checkPassword(password: string) {
  const meta = authMeta()
  if (!meta) return false
  const a = Buffer.from(hashPassword(password, meta.salt))
  const b = Buffer.from(meta.hash)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function changePassword(next: string) {
  const meta = authMeta()
  if (!meta) return
  meta.salt = randomBytes(16).toString('base64')
  meta.hash = hashPassword(next, meta.salt)
  setMeta('auth', meta)
  // 비밀번호를 바꾸면 다른 기기 로그인은 모두 풀립니다.
  db.prepare('DELETE FROM sessions').run()
}

const sha = (t: string) => createHash('sha256').update(t).digest('base64')

export function createSession(member: string) {
  const token = randomBytes(32).toString('base64url')
  const now = Date.now()
  db.prepare('INSERT INTO sessions(hash, member, created_at, last_seen) VALUES(?, ?, ?, ?)').run(sha(token), member, now, now)
  return token
}

export function sessionMember(token: string | undefined): Member | null {
  if (!token) return null
  const row = db.prepare('SELECT member, last_seen FROM sessions WHERE hash = ?').get(sha(token)) as
    | { member: string; last_seen: number }
    | undefined
  if (!row) return null
  const now = Date.now()
  if (now - row.last_seen > SESSION_DAYS * 86400_000) return null
  if (now - row.last_seen > 3600_000) db.prepare('UPDATE sessions SET last_seen = ? WHERE hash = ?').run(now, sha(token))
  return members().find((m) => m.id === row.member) ?? null
}

export function deleteSession(token: string | undefined) {
  if (token) db.prepare('DELETE FROM sessions WHERE hash = ?').run(sha(token))
}

// 비밀번호 무차별 대입 방지: IP당 15분에 10번까지
const attempts = new Map<string, { count: number; since: number }>()
export function allowAttempt(ip: string) {
  const now = Date.now()
  const a = attempts.get(ip)
  if (!a || now - a.since > 15 * 60_000) {
    attempts.set(ip, { count: 1, since: now })
    return true
  }
  a.count += 1
  return a.count <= 10
}

// 복구 코드: 비밀번호를 잊었을 때 쓰는 12자리 코드. 처음 한 번만 화면에 보여 주고, 서버에는 해시만 저장합니다.
type RecoveryMeta = { salt: string; hash: string; createdAt: number }
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // 헷갈리는 0/O, 1/I 제외
const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '')

export function createRecoveryCode() {
  const bytes = randomBytes(12)
  const raw = Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('')
  const salt = randomBytes(16).toString('base64')
  setMeta('recovery', { salt, hash: hashPassword(raw, salt), createdAt: Date.now() } satisfies RecoveryMeta)
  return raw.match(/.{4}/g)!.join('-')
}

export function recoveryInfo() {
  const r = getMeta<RecoveryMeta>('recovery')
  return r ? { createdAt: r.createdAt } : null
}

export function checkRecoveryCode(code: string) {
  const r = getMeta<RecoveryMeta>('recovery')
  if (!r) return false
  const a = Buffer.from(hashPassword(normCode(code), r.salt))
  const b = Buffer.from(r.hash)
  return a.length === b.length && timingSafeEqual(a, b)
}
