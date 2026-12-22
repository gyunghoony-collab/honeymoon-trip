// 더보기 안의 하위 화면(준비물·경비 등) 중 무엇이 열려 있는지. 컴퓨터 화면의 왼쪽 메뉴에서도 같은 화면을 엽니다.
import { useSyncExternalStore } from 'react'

export type MorePage = 'pack' | 'expense' | 'outfit' | 'note' | 'backup' | 'maps' | 'offline' | 'notify' | 'emergency' | 'family' | 'album' | 'patch' | null
let current: MorePage = null
const listeners = new Set<() => void>()

export function setMorePage(p: MorePage) {
  current = p
  listeners.forEach((l) => l())
}
export function useMorePage() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}
