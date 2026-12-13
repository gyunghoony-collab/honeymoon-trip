// 여행이 하나도 없을 때: 예전 앱에서 가져오기 또는 새로 만들기
import { useState } from 'react'
import { Download, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '../lib/api'
import { setMeta } from '../lib/db'
import { refreshMe, syncNow } from '../lib/sync'
import type { MeInfo } from '../App'
import { Btn } from '../components/ui'
import { TripSheet } from './TripSettings'

export function Welcome({ info }: { info: MeInfo }) {
  const [busy, setBusy] = useState(false)
  const [creating, setCreating] = useState(false)
  const importLegacy = async () => {
    setBusy(true)
    try {
      const r = await api<{ ok: boolean; message?: string; count?: Record<string, number>; activeTripId?: string }>('/api/import-legacy', { body: {} })
      if (r.activeTripId) await setMeta('activeTripId', r.activeTripId)
      await syncNow()
      await refreshMe()
      if (r.count) toast.success(`가져왔어요: 일정 ${r.count.plan}개, 예약 ${r.count.booking}개, 준비물 ${r.count.pack}개`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '가져오지 못했어요.')
      await syncNow()
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="pt-safe pb-safe flex min-h-dvh flex-col bg-bg">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6">
        <img src="/icon.svg" alt="" className="mx-auto mb-5 size-20 rounded-[22px] shadow-card" />
        <h1 className="mb-2 text-center text-[24px] font-extrabold">{info.me.name}님, 반가워요</h1>
        <p className="mb-8 text-center text-sub">여행을 하나 만들거나, 예전에 쓰던 앱에서 그대로 가져올 수 있어요.</p>
        {!info.legacyImported && (
          <Btn block icon={Download} loading={busy} onClick={importLegacy} className="mb-3">
            예전 앱에서 가져오기
          </Btn>
        )}
        <Btn block variant={info.legacyImported ? 'primary' : 'line'} icon={Plus} onClick={() => setCreating(true)}>
          새 여행 만들기
        </Btn>
        <p className="mt-6 text-center text-[13px] text-faint">예전 앱의 데이터는 읽기만 하고 절대 바꾸지 않아요.</p>
      </div>
      <TripSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}
