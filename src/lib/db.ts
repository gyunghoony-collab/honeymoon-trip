// 휴대폰 안의 저장소(IndexedDB). 인터넷이 없어도 모든 내용을 보고 고칠 수 있게 여기 먼저 저장하고,
// 인터넷이 되면 sync.ts가 서버와 주고받습니다.
import Dexie, { type EntityTable } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import type { Item, Kind, KindMap, Member } from './types'

type Outbox = { id: string; fields: string[] | 'all'; deleted?: boolean; restore?: boolean; ts: number }
// uploaded: 0 아직 안 올림, 1 올림, 2 서버가 받지 않는 파일(이 휴대폰에만 있음)
type BlobRow = { id: string; blob: Blob; mime: string; uploaded: 0 | 1 | 2 }
type MetaRow = { key: string; value: unknown }

export const db = new Dexie('honeymoon') as Dexie & {
  items: EntityTable<Item, 'id'>
  outbox: EntityTable<Outbox, 'id'>
  blobs: EntityTable<BlobRow, 'id'>
  meta: EntityTable<MetaRow, 'key'>
}
db.version(1).stores({
  items: 'id, tripId, kind, [tripId+kind]',
  outbox: 'id',
  blobs: 'id, uploaded',
  meta: 'key',
})

let onLocalChange: () => void = () => {}
export function setLocalChangeHandler(fn: () => void) {
  onLocalChange = fn
}

export function newId(prefix = '') {
  const a = crypto.getRandomValues(new Uint8Array(10))
  return prefix + Array.from(a, (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('')
}

function sameValue(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** 저장(새로 만들기·수정). 바뀐 칸만 기록해 두었다가 서버로 보냅니다. */
export async function saveItem<K extends Kind>(kind: K, tripId: string, data: KindMap[K], id?: string): Promise<string> {
  const itemId = id ?? newId(kind[0])
  await db.transaction('rw', db.items, db.outbox, async () => {
    const prev = await db.items.get(itemId)
    const out = await db.outbox.get(itemId)
    let fields: string[] | 'all' = 'all'
    if (prev && !prev.deleted) {
      const before = prev.data as Record<string, unknown>
      const after = data as Record<string, unknown>
      const keys = new Set([...Object.keys(before), ...Object.keys(after)])
      const changed = [...keys].filter((k) => !sameValue(before[k], after[k]))
      if (!changed.length && !out) return
      fields = out?.fields === 'all' ? 'all' : [...new Set([...(out?.fields ?? []), ...changed])]
    }
    await db.items.put({ ...(prev ?? {}), id: itemId, tripId, kind, data, deleted: false, updatedAt: Date.now() } as Item)
    await db.outbox.put({ id: itemId, fields, ts: Date.now(), restore: prev?.deleted ? true : undefined })
  })
  onLocalChange()
  return itemId
}

/** 일부 칸만 바꾸기 (예: 체크 표시) */
export async function patchItem<K extends Kind>(item: Item<K>, patch: Partial<KindMap[K]>) {
  return saveItem(item.kind, item.tripId, { ...item.data, ...patch } as KindMap[K], item.id)
}

export async function removeItem(item: Item) {
  await db.transaction('rw', db.items, db.outbox, async () => {
    await db.items.update(item.id, { deleted: true, updatedAt: Date.now() })
    await db.outbox.put({ id: item.id, fields: 'all', deleted: true, ts: Date.now() })
  })
  onLocalChange()
}

export async function restoreItem(item: Item) {
  await db.transaction('rw', db.items, db.outbox, async () => {
    await db.items.update(item.id, { deleted: false, updatedAt: Date.now() })
    await db.outbox.put({ id: item.id, fields: 'all', restore: true, ts: Date.now() })
  })
  onLocalChange()
}

export async function putBlob(blob: Blob): Promise<string> {
  const id = newId('f')
  await db.blobs.put({ id, blob, mime: blob.type, uploaded: 0 })
  onLocalChange()
  return id
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined
}
export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value })
}

// ── 화면에서 쓰는 훅 ──────────────────────────────────────

export function useMeta<T>(key: string): T | undefined {
  return useLiveQuery(() => db.meta.get(key).then((r) => r?.value as T | undefined), [key])
}

export function useMembers(): Member[] {
  const me = useMeta<{ members: Member[] }>('me')
  return me?.members ?? [
    { id: 'a', name: '나' },
    { id: 'b', name: '짝꿍' },
  ]
}

export function useMe(): Member | undefined {
  return useMeta<{ me: Member }>('me')?.me
}

export function useTrips() {
  return useLiveQuery(
    () =>
      db.items
        .where('kind')
        .equals('trip')
        .filter((i) => !i.deleted)
        .toArray()
        .then((list) => (list as Item<'trip'>[]).sort((a, b) => a.data.start.localeCompare(b.data.start))),
    [],
  )
}

export function useActiveTrip(): { trip?: Item<'trip'>; loading: boolean } {
  const trips = useTrips()
  const activeId = useMeta<string>('activeTripId')
  return useMemo(() => {
    if (!trips) return { loading: true }
    const trip = trips.find((t) => t.id === activeId) ?? trips[trips.length - 1]
    return { trip, loading: false }
  }, [trips, activeId])
}

export function useItems<K extends Kind>(kind: K, tripId?: string): Item<K>[] | undefined {
  return useLiveQuery(
    () =>
      tripId
        ? (db.items
            .where('[tripId+kind]')
            .equals([tripId, kind])
            .filter((i) => !i.deleted)
            .toArray() as unknown as Promise<Item<K>[]>)
        : Promise.resolve([] as Item<K>[]),
    [kind, tripId],
  )
}

/** 사진 보여주기: 휴대폰에 저장된 사진을 먼저 쓰고, 없으면 서버 주소 */
export function useBlobUrl(id?: string) {
  const row = useLiveQuery(() => (id ? db.blobs.get(id) : undefined), [id])
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!id) return setUrl(undefined)
    if (row?.blob) {
      const u = URL.createObjectURL(row.blob)
      setUrl(u)
      return () => URL.revokeObjectURL(u)
    }
    setUrl(navigator.onLine ? `/api/files/${id}` : undefined)
  }, [id, row])
  return { url, mime: row?.mime, local: Boolean(row?.blob) }
}
