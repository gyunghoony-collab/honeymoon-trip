// 안드로이드 뒤로가기 처리.
// 열린 시트·하위 화면이 있으면 그것부터 닫고, 닫을 게 없으면 앱을 나갑니다.
// 브라우저 기록에 "보호용 칸" 하나만 유지하는 방식이라, 화면을 코드로 닫아도 기록이 꼬이지 않습니다.
import { useEffect, useRef } from 'react'

const handlers: Array<{ fn: () => void }> = []
let armed = false
let leaving = false

function arm() {
  if (armed || leaving) return
  history.pushState({ hmGuard: 1 }, '')
  armed = true
}

window.addEventListener('popstate', () => {
  if (leaving) return
  armed = false
  const top = handlers[handlers.length - 1]
  if (top) {
    top.fn()
    arm()
  } else {
    leaving = true
    history.back()
  }
})

/** active인 동안 뒤로가기를 누르면 fn을 실행합니다 (나중에 열린 것이 먼저). */
export function useBackHandler(active: boolean, fn: () => void) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    if (!active) return
    const entry = { fn: () => ref.current() }
    handlers.push(entry)
    arm()
    return () => {
      const i = handlers.indexOf(entry)
      if (i >= 0) handlers.splice(i, 1)
    }
  }, [active])
}
