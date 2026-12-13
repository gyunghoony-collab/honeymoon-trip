// 자동 백업 목록과 되돌리기. 서버가 매일 새벽 4시(이탈리아 시간)에 7일치를 보관합니다.
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { RotateCcw, ShieldCheck, Smartphone } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { api } from '../lib/api'
import { db } from '../lib/db'
import { syncNow } from '../lib/sync'
import { Btn, Card, SectionTitle, SubPage } from '../components/ui'

type Backup = { name: string; kind: 'daily' | 'before-restore'; at: number; size: number; counts: Record<string, number> }

const when = (t: number) =>
  new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' })
const summary = (c: Record<string, number>) => `일정 ${c.plan ?? 0} · 예약 ${c.booking ?? 0} · 사진 ${c.photo ?? 0}`

export function useBackups() {
  const [list, setList] = useState<Backup[] | null>(null)
  const [error, setError] = useState('')
  const load = () =>
    api<{ backups: Backup[] }>('/api/backups')
      .then((r) => setList(r.backups))
      .catch(() => setError('인터넷이 연결되면 볼 수 있어요'))
  useEffect(() => {
    load()
  }, [])
  return { list, error, reload: load, setList }
}

export function BackupsPage({ onClose }: { onClose: () => void }) {
  const { list, error, setList } = useBackups()
  const [busy, setBusy] = useState('')
  const local = useLiveQuery(async () => {
    const items = await db.items.filter((i) => !i.deleted).toArray()
    const photos = await db.blobs.count()
    return { plan: items.filter((i) => i.kind === 'plan').length, booking: items.filter((i) => i.kind === 'booking').length, photo: photos }
  }, [])

  const backupNow = async () => {
    setBusy('now')
    try {
      const r = await api<{ backups: Backup[] }>('/api/backups/now', { body: {} })
      setList(r.backups)
      toast.success('지금 상태를 백업했어요')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '백업하지 못했어요')
    } finally {
      setBusy('')
    }
  }
  const restore = async (b: Backup) => {
    if (!confirm(`${when(b.at)} 상태로 되돌릴까요?\n\n그 뒤에 추가·수정한 내용은 그때 상태로 돌아가요. 되돌리기 직전 상태도 따로 백업해 두니, 마음이 바뀌면 다시 되돌릴 수 있어요.`)) return
    setBusy(b.name)
    try {
      const r = await api<{ changed: number }>('/api/backups/restore', { body: { name: b.name } })
      await syncNow()
      const again = await api<{ backups: Backup[] }>('/api/backups')
      setList(again.backups)
      toast.success(r.changed ? `되돌렸어요 (${r.changed}개 바뀜). 짝꿍 폰에도 곧 반영돼요.` : '이미 그 상태와 같아요')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '되돌리지 못했어요')
    } finally {
      setBusy('')
    }
  }

  return (
    <SubPage title="자동 백업" onClose={onClose}>
      <Card className="mb-3 flex gap-3">
        <ShieldCheck className="mt-0.5 size-6 shrink-0 text-ok" />
        <div className="text-[14px] leading-snug">
          <b className="block text-[16px]">자동 백업 켜짐</b>
          서버가 <b>매일 새벽 4시</b>(이탈리아 시간)에 일정·예약·사진 전체를 백업해서 <b>7일치</b>를 보관해요. 서버 저장 공간 자체도 Railway에서 따로 백업해요.
        </div>
      </Card>
      <Card className="mb-3 flex gap-3">
        <Smartphone className="mt-0.5 size-6 shrink-0 text-sky" />
        <div className="text-[14px] leading-snug">
          <b className="block text-[16px]">이 폰에도 전체 사본</b>
          {local ? summary(local) : '…'} — 인터넷이 없어도 이 사본으로 모두 보여요. 짝꿍 폰에도 같은 사본이 있어요.
        </div>
      </Card>
      <Btn block variant="soft" loading={busy === 'now'} onClick={backupNow}>
        지금 한 번 더 백업
      </Btn>

      <SectionTitle>날짜 골라 되돌리기</SectionTitle>
      {error && <p className="text-[14px] text-sub">{error}</p>}
      {list && !list.length && <p className="text-[14px] text-sub">아직 백업이 없어요. 오늘 새벽 4시 이후에 첫 백업이 생겨요.</p>}
      <div className="space-y-2">
        {list?.map((b, i) => (
          <Card key={b.name} className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <b className="block text-[15px]">
                {when(b.at)} {i === 0 && <span className="ml-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] text-accent">최신</span>}
              </b>
              <span className="text-[13px] text-sub">
                {b.kind === 'before-restore' ? '되돌리기 직전 상태 · ' : ''}
                {summary(b.counts)}
              </span>
            </div>
            <Btn small variant="line" icon={RotateCcw} loading={busy === b.name} onClick={() => restore(b)}>
              되돌리기
            </Btn>
          </Card>
        ))}
      </div>
    </SubPage>
  )
}
