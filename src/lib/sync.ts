// 서버와 주고받기. 인터넷이 될 때 자동으로: ① 내 변경 보내기 ② 상대 변경 받기 ③ 사진 내려받기(오프라인용)
import { useSyncExternalStore } from 'react'
import { api, ApiError } from './api'
import { db, getMeta, setMeta, setLocalChangeHandler } from './db'
import type { Item } from './types'

type State = { online: boolean; syncing: boolean; pending: number; lastSync?: number; error?: string; needLogin: boolean }
let state: State = { online: navigator.onLine, syncing: false, pending: 0, needLogin: false }
const subs = new Set<() => void>()
function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  subs.forEach((f) => f())
}
export function useSyncState() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  )
}

async function countPending() {
  const [o, b] = await Promise.all([db.outbox.count(), db.blobs.where('uploaded').equals(0).count()])
  set({ pending: o + b })
}

let running = false
let again = false
let timer: ReturnType<typeof setTimeout> | undefined

export function requestSync(delay = 400) {
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), delay)
}

export async function syncNow() {
  if (!navigator.onLine) {
    set({ online: false })
    return countPending()
  }
  if (running) {
    again = true
    return
  }
  running = true
  set({ syncing: true, online: true })
  try {
    await uploadBlobs()
    await push()
    await pull()
    set({ lastSync: Date.now(), error: undefined, needLogin: false })
    void downloadBlobs()
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) set({ needLogin: true })
    else set({ error: e instanceof Error ? e.message : '동기화 실패' })
  } finally {
    running = false
    set({ syncing: false })
    await countPending()
    if (again) {
      again = false
      requestSync(50)
    }
  }
}

async function uploadBlobs() {
  const rows = await db.blobs.where('uploaded').equals(0).toArray()
  for (const r of rows) {
    await api(`/api/files/${r.id}`, { method: 'PUT', raw: r.blob })
    await db.blobs.update(r.id, { uploaded: 1 })
  }
}

async function push() {
  const entries = await db.outbox.toArray()
  if (!entries.length) return
  const items = await db.items.bulkGet(entries.map((e) => e.id))
  const changes = entries.flatMap((e, i) => {
    const it = items[i]
    if (!it) return []
    return [
      {
        id: it.id,
        tripId: it.tripId,
        kind: it.kind,
        data: it.data as Record<string, unknown>,
        deleted: Boolean(e.deleted || it.deleted),
        restore: e.restore || undefined,
        fields: e.fields === 'all' ? undefined : e.fields,
      },
    ]
  })
  for (let i = 0; i < changes.length; i += 200) {
    await api('/api/push', { body: { changes: changes.slice(i, i + 200) } })
  }
  // 보내는 사이 또 고친 항목은 남겨 두고, 보낸 것만 지움
  await db.transaction('rw', db.outbox, async () => {
    for (const e of entries) {
      const cur = await db.outbox.get(e.id)
      if (cur && cur.ts === e.ts) await db.outbox.delete(e.id)
    }
  })
}

async function pull() {
  let since = (await getMeta<number>('lastRev')) ?? 0
  for (let guard = 0; guard < 50; guard++) {
    const res = await api<{ items: Item[]; rev: number; more: boolean }>(`/api/sync?since=${since}`)
    if (res.items.length) {
      await db.transaction('rw', db.items, db.outbox, async () => {
        const pendingIds = new Set((await db.outbox.toArray()).map((o) => o.id))
        await db.items.bulkPut(res.items.filter((i) => !pendingIds.has(i.id)))
      })
    }
    since = res.rev
    await setMeta('lastRev', since)
    if (!res.more) break
  }
}

let downloading = false
async function downloadBlobs() {
  if (downloading) return
  downloading = true
  try {
    const items = await db.items.where('kind').anyOf('booking', 'outfit').toArray()
    const ids = new Set<string>()
    for (const it of items) {
      if (it.deleted) continue
      const d = it.data as { files?: string[]; photos?: string[] }
      for (const f of [...(d.files ?? []), ...(d.photos ?? [])]) ids.add(f)
    }
    const have = new Set(await db.blobs.toCollection().primaryKeys())
    const missing = [...ids].filter((id) => !have.has(id))
    for (const id of missing) {
      if (!navigator.onLine) break
      const res = await fetch(`/api/files/${id}`, { credentials: 'same-origin' })
      if (!res.ok) continue
      const blob = await res.blob()
      await db.blobs.put({ id, blob, mime: blob.type, uploaded: 1 })
    }
  } catch {
    /* 다음 기회에 */
  } finally {
    downloading = false
  }
}

let es: EventSource | undefined
export function startSync() {
  setLocalChangeHandler(() => {
    void countPending()
    requestSync()
  })
  window.addEventListener('online', () => {
    set({ online: true })
    requestSync(100)
    connectEvents()
  })
  window.addEventListener('offline', () => set({ online: false }))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      requestSync(100)
      connectEvents()
    }
  })
  setInterval(() => requestSync(0), 60_000)
  connectEvents()
  void syncNow()
  // 휴대폰 저장 공간이 자동 정리되지 않도록 요청 (예약 사진 보호)
  void navigator.storage?.persist?.()
}

function connectEvents() {
  if (!navigator.onLine) return
  if (es && es.readyState !== EventSource.CLOSED) return
  es = new EventSource('/api/events')
  es.addEventListener('rev', () => requestSync(100))
  es.addEventListener('members', () => void refreshMe())
  es.onerror = () => {
    if (es?.readyState === EventSource.CLOSED) es = undefined
  }
}

export async function refreshMe() {
  const me = await api('/api/me')
  await setMeta('me', me)
  return me
}

export async function resetLocal() {
  await db.delete()
  location.replace('/')
}
