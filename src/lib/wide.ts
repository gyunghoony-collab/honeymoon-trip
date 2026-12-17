// 컴퓨터처럼 넓은 화면인지 (1024px 이상). 휴대폰·앱 화면에서는 늘 false라 지금 모습 그대로입니다.
import { useSyncExternalStore } from 'react'

const QUERY = '(min-width: 1024px)'
const mq = typeof window !== 'undefined' ? window.matchMedia(QUERY) : null

export function useWide() {
  return useSyncExternalStore(
    (cb) => {
      mq?.addEventListener('change', cb)
      return () => mq?.removeEventListener('change', cb)
    },
    () => mq?.matches ?? false,
  )
}
