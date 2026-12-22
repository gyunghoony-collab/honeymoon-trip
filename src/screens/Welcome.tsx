// 여행이 하나도 없을 때: 새 여행 만들기
import { useState } from 'react'
import { Plus } from 'lucide-react'
import type { MeInfo } from '../App'
import { Btn } from '../components/ui'
import { TripSheet } from './TripSettings'

export function Welcome({ info }: { info: MeInfo }) {
  const [creating, setCreating] = useState(false)
  return (
    <div className="pt-safe pb-safe flex min-h-dvh flex-col bg-bg">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6">
        <img src="/icon.svg" alt="" className="mx-auto mb-5 size-20 rounded-[22px] shadow-card" />
        <h1 className="mb-2 text-center text-[24px] font-extrabold">{info.me.name}님, 반가워요</h1>
        <p className="mb-8 text-center text-sub">여행을 하나 만들어 주세요.</p>
        <Btn block icon={Plus} onClick={() => setCreating(true)}>
          새 여행 만들기
        </Btn>
      </div>
      <TripSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}
