// 서버 저장소: Node 내장 SQLite 파일 하나에 모든 데이터(항목·사진·로그인)를 보관합니다.
// Railway에서는 DATA_DIR(볼륨)에 저장되어 재배포해도 유지됩니다.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.env.DATA_DIR || join(process.cwd(), 'data')
mkdirSync(dir, { recursive: true })

export const db = new DatabaseSync(join(dir, 'honeymoon.sqlite'))
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    data TEXT NOT NULL,
    rev INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by TEXT NOT NULL DEFAULT '',
    deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS items_rev ON items(rev);
  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    data BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    hash TEXT PRIMARY KEY,
    member TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_seen INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`)

export function getMeta<T>(key: string): T | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined
  return row ? (JSON.parse(row.value) as T) : null
}
export function setMeta(key: string, value: unknown) {
  db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    JSON.stringify(value),
  )
}

export function currentRev(): number {
  const row = db.prepare('SELECT MAX(rev) AS r FROM items').get() as { r: number | null }
  return row.r ?? 0
}

export type Change = {
  id: string
  tripId: string
  kind: string
  data: Record<string, unknown>
  deleted?: boolean
  /** 이번에 바뀐 필드 목록. 둘이 같은 항목을 동시에 고쳐도 서로 다른 칸이면 둘 다 살아남게 합니다. */
  fields?: string[]
  /** 삭제 취소(되돌리기)일 때만 true */
  restore?: boolean
}

export function applyChanges(changes: Change[], member: string): number {
  const select = db.prepare('SELECT data, deleted FROM items WHERE id = ?')
  const upsert = db.prepare(`
    INSERT INTO items(id, trip_id, kind, data, rev, updated_at, updated_by, deleted)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET trip_id = excluded.trip_id, kind = excluded.kind, data = excluded.data,
      rev = excluded.rev, updated_at = excluded.updated_at, updated_by = excluded.updated_by, deleted = excluded.deleted
  `)
  let rev = currentRev()
  db.exec('BEGIN')
  try {
    for (const ch of changes) {
      const existing = select.get(ch.id) as { data: string; deleted: number } | undefined
      let data = ch.data
      if (existing && !ch.deleted && ch.fields && ch.fields.length) {
        // 필드 단위 병합: 내가 바꾼 칸만 덮어쓰고 나머지는 서버(상대방) 값을 유지
        const base = JSON.parse(existing.data) as Record<string, unknown>
        data = { ...base }
        for (const f of ch.fields) {
          if (f in ch.data) data[f] = ch.data[f]
          else delete data[f]
        }
      }
      // 이미 삭제된 항목을 상대가 수정하면 삭제를 유지 (되돌리기 요청일 때만 되살림)
      const deleted = ch.deleted || (existing?.deleted === 1 && !ch.restore) ? 1 : 0
      rev += 1
      upsert.run(ch.id, ch.tripId, ch.kind, JSON.stringify(data), rev, Date.now(), member, deleted)
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return rev
}

export function itemsSince(since: number) {
  const rows = db
    .prepare('SELECT id, trip_id, kind, data, rev, updated_at, updated_by, deleted FROM items WHERE rev > ? ORDER BY rev LIMIT 2000')
    .all(since) as Array<{
    id: string
    trip_id: string
    kind: string
    data: string
    rev: number
    updated_at: number
    updated_by: string
    deleted: number
  }>
  return rows.map((r) => ({
    id: r.id,
    tripId: r.trip_id,
    kind: r.kind,
    data: JSON.parse(r.data),
    rev: r.rev,
    updatedAt: r.updated_at,
    updatedBy: r.updated_by,
    deleted: r.deleted === 1,
  }))
}
