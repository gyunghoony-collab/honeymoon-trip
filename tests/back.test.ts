// 뒤로가기 칸: history.back()/go() 가 늦게 실행되는 진짜 브라우저처럼 흉내 내어 확인
import { test } from 'node:test'
import assert from 'node:assert/strict'

const entries: unknown[] = ['앱 밖', null]
let at = 1
let onPop = (_: { state: unknown }) => {}
const go = (n: number) =>
  void setTimeout(() => {
    at = Math.max(0, at + n)
    onPop({ state: entries[at] })
  }, 10)
Object.assign(globalThis, {
  window: { addEventListener: (_: string, f: typeof onPop) => (onPop = f) },
  history: { pushState: (s: unknown) => (entries.splice(++at), entries.push(s)), go, back: () => go(-1) },
})
const { pushBack } = await import('../src/lib/back.ts')
const wait = (ms = 40) => new Promise((r) => setTimeout(r, ms))
const depth = () => at - 1 // 앱 안에서 쌓인 칸

test('창을 닫으면서 다른 창을 열어도 새 창의 칸이 지워지지 않는다', async () => {
  const log: string[] = []
  const closeA = pushBack(() => log.push('A'))
  closeA()
  const closeB = pushBack(() => log.push('B')) // 같은 순간
  await wait()
  assert.equal(depth(), 1)
  go(-1) // 휴대폰 뒤로가기
  await wait()
  assert.deepEqual(log, ['B'])
  assert.equal(depth(), 0)
  closeB() // 이미 빠진 칸
  await wait()
  assert.equal(depth(), 0)
})

test('뒤로 가는 도중에 창을 열어도 칸 수가 맞는다', async () => {
  const log: string[] = []
  const closeA = pushBack(() => log.push('A'))
  closeA()
  await wait(4) // history.go 는 불렀지만 아직 도착 전
  const closeB = pushBack(() => log.push('B'))
  await wait()
  assert.equal(depth(), 1)
  assert.deepEqual(log, [])
  closeB()
  await wait()
  assert.equal(depth(), 0)
})

test('여러 창을 한꺼번에 닫아도 앱 밖으로 나가지 않는다', async () => {
  const closers = [1, 2, 3].map(() => pushBack(() => {}))
  assert.equal(depth(), 3)
  closers.forEach((c) => c())
  await wait()
  assert.equal(depth(), 0)
})

test('PC의 앞으로 가기로 빈 칸에 가면 제자리로 돌아온다', async () => {
  pushBack(() => {})
  go(-1)
  await wait()
  go(1)
  await wait()
  assert.equal(depth(), 0)
})
