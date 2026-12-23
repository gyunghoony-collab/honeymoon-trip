// 안드로이드 뒤로가기 처리.
// 화면을 옮기거나 시트·하위 화면을 열 때마다(=손가락으로 누른 순간) 브라우저 기록에 한 칸을 쌓고,
// 뒤로가기를 누르면 그 칸을 빼면서 "바로 직전 화면"으로 돌아갑니다. 쌓인 칸이 없을 때만 앱을 나갑니다.
// (예전 방식은 뒤로가기 뒤에 손가락 터치 없이 칸을 다시 쌓았는데, 크롬은 그런 칸을 건너뛰어서 두 번째 뒤로가기에 앱이 꺼졌음)
//
// 창 하나를 닫으면서 다른 창을 여는 경우(예약 상세 → 바우처): history.back() 은 조금 뒤에야 실행되므로
// 바로 부르면 새로 연 창의 칸까지 지워져 앱 밖으로 나갈 수 있어요. 그래서
//  ① 닫을 때는 잠깐 미뤘다가, 그 사이 새 창이 열리면 남은 칸을 그대로 물려 쓰고
//  ② 뒤로 가는 중에 열린 창은 도착한 다음에 칸을 쌓습니다.
// 칸마다 번호를 적어 두어, 지금 브라우저가 몇 번째 칸에 있는지 늘 맞춰 봅니다.
import { useEffect, useRef } from 'react'

type Entry = { fn: () => void }
const stack: Entry[] = [] // 지금 열려 있는 것들
const run = Math.random().toString(36).slice(2) // 새로고침하기 전에 쌓인 칸과 구별
let pos = 0 // 브라우저가 서 있는 칸 번호
let moving = false // 우리가 부른 history.go 가 아직 도착하지 않음
let timer: ReturnType<typeof setTimeout> | undefined

/** 브라우저 기록의 칸 수를 열려 있는 개수에 맞춤 */
function settle() {
  if (moving) return
  while (pos < stack.length) history.pushState({ hm: ++pos, run }, '')
  if (pos > stack.length) {
    moving = true
    history.go(stack.length - pos)
  }
}
function settleSoon() {
  clearTimeout(timer)
  timer = setTimeout(settle, 0)
}

window.addEventListener('popstate', (e) => {
  const st = e.state as { hm?: number; run?: string } | null
  pos = st?.run === run ? (st.hm ?? 0) : 0
  if (moving) moving = false
  else while (stack.length > pos) stack.pop()!.fn() // 사람이 누른 뒤로가기
  settleSoon()
})

/** 뒤로가기 한 칸을 쌓습니다. 돌려받은 함수를 부르면(코드로 닫을 때) 그 칸을 기록에서도 지웁니다. */
export function pushBack(fn: () => void): () => void {
  const entry: Entry = { fn }
  stack.push(entry)
  if (pos < stack.length) settle() // 손가락으로 누른 순간에 바로 쌓아야 크롬이 건너뛰지 않음
  return () => {
    const i = stack.indexOf(entry)
    if (i < 0) return // 이미 뒤로가기로 빠진 칸
    stack.splice(i, 1)
    settleSoon()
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
