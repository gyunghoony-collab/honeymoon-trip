// 자동 백업: 매일 새벽 4시(서버 시간대 TZ, Railway에서는 Europe/Rome) 이후 첫 확인 때 DB 전체를 파일로 복사해 7일치 보관합니다.
// 되돌리기는 백업 속 일정·예약·사진을 "새 변경"으로 다시 넣는 방식이라, 두 휴대폰에도 자동으로 반영됩니다.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readdirSync, rmSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { db, applyChanges, type Change } from './db.ts'

const DIR = join(process.env.DATA_DIR || join(process.cwd(), 'data'), 'backups')
mkdirSync(DIR, { recursive: true })
const KEEP = 7
const NAME = /^(daily|before-restore)-[0-9T:-]+\.sqlite$/

function localDate(d = new Date()) {
  // 서버 TZ 기준 YYYY-MM-DD
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function makeBackup(prefix: 'daily' | 'before-restore' = 'daily') {
  const stamp = prefix === 'daily' ? localDate() : new Date().toISOString().slice(0, 19).replace(/:/g, '-')
  const file = join(DIR, `${prefix}-${stamp}.sqlite`)
  if (existsSync(file)) rmSync(file)
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`)
  prune()
  return file
}

function prune() {
  for (const prefix of ['daily', 'before-restore']) {
    const files = readdirSync(DIR).filter((f) => f.startsWith(prefix + '-')).sort().reverse()
    for (const f of files.slice(prefix === 'daily' ? KEEP : 3)) rmSync(join(DIR, f))
  }
}

function counts(file: string) {
  const b = new DatabaseSync(file, { readOnly: true })
  try {
    const rows = b.prepare("SELECT kind, COUNT(*) AS n FROM items WHERE deleted = 0 GROUP BY kind").all() as Array<{ kind: string; n: number }>
    const files = (b.prepare('SELECT COUNT(*) AS n FROM files').get() as { n: number }).n
    return { ...Object.fromEntries(rows.map((r) => [r.kind, r.n])), photo: files } as Record<string, number>
  } finally {
    b.close()
  }
}

export function listBackups() {
  return readdirSync(DIR)
    .filter((f) => NAME.test(f))
    .map((f) => {
      const st = statSync(join(DIR, f))
      return { name: f, kind: f.startsWith('daily') ? 'daily' : 'before-restore', at: st.mtimeMs, size: st.size, counts: counts(join(DIR, f)) }
    })
    .sort((a, b) => b.at - a.at)
}

export function restoreBackup(name: string, member: string) {
  if (!NAME.test(name) || !existsSync(join(DIR, name))) throw new Error('백업을 찾을 수 없어요.')
  makeBackup('before-restore') // 되돌리기 전 지금 상태도 남겨 둠 (되돌리기를 되돌릴 수 있게)
  const b = new DatabaseSync(join(DIR, name), { readOnly: true })
  try {
    const old = b.prepare('SELECT id, trip_id, kind, data, deleted FROM items').all() as Array<{ id: string; trip_id: string; kind: string; data: string; deleted: number }>
    const cur = db.prepare('SELECT id, trip_id, kind, data, deleted FROM items').all() as typeof old
    const curMap = new Map(cur.map((r) => [r.id, r]))
    const oldIds = new Set(old.map((r) => r.id))
    const changes: Change[] = []
    for (const o of old) {
      const c = curMap.get(o.id)
      if (c && c.data === o.data && c.deleted === o.deleted) continue
      changes.push({ id: o.id, tripId: o.trip_id, kind: o.kind, data: JSON.parse(o.data), deleted: o.deleted === 1, restore: o.deleted === 0 })
    }
    for (const c of cur) {
      if (!oldIds.has(c.id) && c.deleted === 0) changes.push({ id: c.id, tripId: c.trip_id, kind: c.kind, data: JSON.parse(c.data), deleted: true })
    }
    // 사진: 백업에만 있는 사진을 되살림 (지금 있는 사진은 그대로 둠)
    const insertFile = db.prepare('INSERT OR IGNORE INTO files(id, mime, size, created_at, data) VALUES(?, ?, ?, ?, ?)')
    const files = b.prepare('SELECT id, mime, size, created_at, data FROM files').all() as Array<{ id: string; mime: string; size: number; created_at: number; data: Uint8Array }>
    let photos = 0
    for (const f of files) photos += Number(insertFile.run(f.id, f.mime, f.size, f.created_at, f.data).changes)
    if (changes.length) applyChanges(changes, member)
    return { changed: changes.length, photos }
  } finally {
    b.close()
  }
}

/** 10분마다 확인해서, 오늘 새벽 4시가 지났는데 오늘 백업이 없으면 만듭니다. */
export function startBackupSchedule() {
  const tick = () => {
    try {
      const now = new Date()
      if (now.getHours() < 4) return
      if (existsSync(join(DIR, `daily-${localDate(now)}.sqlite`))) return
      const has = (db.prepare('SELECT COUNT(*) AS n FROM items').get() as { n: number }).n
      if (!has) return
      makeBackup('daily')
      console.log('자동 백업 완료', localDate(now))
    } catch (e) {
      console.error('자동 백업 실패', e)
    }
  }
  setTimeout(tick, 30_000)
  setInterval(tick, 10 * 60_000)
}
