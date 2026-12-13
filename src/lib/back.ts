// 안드로이드 뒤로가기 처리.
// 화면을 옮기거나 시트·하위 화면을 열 때마다(=손가락으로 누른 순간) 브라우저 기록에 한 칸을 쌓고,
// 뒤로가기를 누르면 그 칸을 빼면서 "바로 직전 화면"으로 돌아갑니다. 쌓인 칸이 없을 때만 앱을 나갑니다.
// (예전 방식은 뒤로가기 뒤에 손가락 터치 없이 칸을 다시 쌓았는데, 크롬은 그런 칸을 건너뛰어서 두 번째 뒤로가기에 앱이 꺼졌음)
import { useEffect, useRef } from 'react'

type Entry = { fn: () => void }
const stack: Entry[] = []
let ignore = 0 // 코드로 닫느라 우리가 직접 history.back() 한 횟수

window.addEventListener('popstate', () => {
  if (ignore > 0) {
    ignore--
    return
  }
  const top = stack.pop()
  top?.fn()
})

/** 뒤로가기 한 칸을 쌓습니다. 돌려받은 함수를 부르면(코드로 닫을 때) 그 칸을 기록에서도 지웁니다. */
export function pushBack(fn: () => void): () => void {
  const entry: Entry = { fn }
  stack.push(entry)
  history.pushState({ hm: stack.length }, '')
  return () => {
    const i = stack.indexOf(entry)
    if (i < 0) return // 이미 뒤로가기로 빠진 칸
    stack.splice(i, 1)
    ignore++
    history.back()
  }
}

/** active인 동안 뒤로가기를 누르면 fn을 실행합니다 (나중에 열린 것이 먼저). */
export function useBackHandler(active: boolean, fn: () => void) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    if (!active) return
    return pushBack(() => ref.current())
  }, [active])
}

/** 화면 안에서 고른 것(예: 일정의 날짜)을 뒤로가기로 하나씩 되돌리기. 화면을 떠나면 쌓았던 칸을 정리합니다. */
export function useBackSteps() {
  const cancels = useRef<Array<() => void>>([])
  useEffect(() => () => {
    cancels.current.forEach((c) => c())
    cancels.current = []
  }, [])
  return (undo: () => void) => {
    let cancel = () => {}
    cancel = pushBack(() => {
      cancels.current = cancels.current.filter((c) => c !== cancel)
      undo()
    })
    cancels.current.push(cancel)
  }
}
