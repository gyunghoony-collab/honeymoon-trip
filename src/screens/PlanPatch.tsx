// 일정 한 번에 바꾸기: 대화로 받은 "수정안" 글을 붙여 넣고 → 바뀌는 곳을 먼저 확인하고 → 자동 백업 후 적용합니다.
// 마음이 바뀌면 적용 직전 백업으로 한 번에 되돌릴 수 있어요.
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, ClipboardPaste, RotateCcw, ShieldCheck } from 'lucide-react'
import { api } from '../lib/api'
import { db, patchItem, removeItem, saveItem, useItems, useMeta } from '../lib/db'
import { shortDate } from '../lib/dates'
import { parsePatch, planPatch, type Change, type Patch } from '../lib/planPatch'
import { syncNow } from '../lib/sync'
import { useTrip } from '../lib/trip'
import { Btn, Card, SectionTitle, SubPage, cx } from '../components/ui'

type Done = { at: number; count: number; backup: string; backupAt: number }
type Backup = { name: string; at: number }

const when = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const TAG = {
  add: { label: '새로', cls: 'bg-ok-soft text-ok' },
  update: { label: '바꿈', cls: 'bg-sky-soft text-sky' },
  delete: { label: '지움', cls: 'bg-accent-soft text-accent' },
} as const
const AREA: Record<Change['area'], string> = { city: '머무는 도시 ', plan: '', booking: '예약 ' }

export function PlanPatchPage({ onClose }: { onClose: () => void }) {
  const { trip, tripId } = useTrip()
  const plans = useItems('plan', tripId)
  const bookings = useItems('booking', tripId)
  const done = useMeta<Done>('planPatchDone')
  const [text, setText] = useState('')
  const [patch, setPatch] = useState<Patch | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'' | 'apply' | 'undo'>('')

  // 붙여 넣은 글을 지금 앱 데이터와 비교한 결과 (데이터가 바뀌면 자동으로 다시 계산)
  const result = useMemo(
    () => (patch && plans && bookings ? planPatch(patch, { trip: trip.data, plans: plans.map((p) => ({ id: p.id, data: p.data })), bookings: bookings.map((b) => ({ id: b.id, data: b.data })) }) : null),
    [patch, plans, bookings, trip.data],
  )

  const preview = () => {
    try {
      setPatch(parsePatch(text))
      setError('')
    } catch (e) {
      setPatch(null)
      setError(e instanceof Error ? e.message : '글을 읽지 못했어요')
    }
  }

  const apply = async () => {
    if (!result || !result.writes.length) return
    setBusy('apply')
    try {
      // 인터넷이 되어야 백업을 만들 수 있어요. 백업이 안 되면 아무것도 바꾸지 않습니다.
      await syncNow()
      const r = await api<{ backups: Backup[] }>('/api/backups/now', { body: {} })
      const backup = r.backups[0]
      if (!backup) throw new Error('백업을 만들지 못해서 바꾸지 않았어요')
      for (const w of result.writes) {
        if (w.type === 'trip') await patchItem(trip, { dayCities: w.data.dayCities, cities: w.data.cities })
        else if (w.type === 'plan') await saveItem('plan', tripId, w.data, w.id)
        else if (w.type === 'plan-delete') await removeItem({ id: w.id, tripId, kind: 'plan', data: w.data })
        else await saveItem('booking', tripId, w.data, w.id)
      }
      await db.meta.put({ key: 'planPatchDone', value: { at: Date.now(), count: result.changes.length, backup: backup.name, backupAt: backup.at } satisfies Done })
      setPatch(null)
      setText('')
      await syncNow()
      toast.success(`${result.changes.length}곳을 바꿨어요`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '바꾸지 못했어요. 인터넷을 확인해 주세요')
    } finally {
      setBusy('')
    }
  }

  const undo = async () => {
    if (!done) return
    if (!confirm(`${when(done.backupAt)} 백업 상태로 되돌릴까요?\n\n그 뒤에 바꾼 내용(이번 수정 포함)이 모두 그때 상태로 돌아가요. 되돌리기 직전 상태도 따로 백업해 두니 다시 되돌릴 수 있어요.`)) return
    setBusy('undo')
    try {
      await api('/api/backups/restore', { body: { name: done.backup } })
      await db.meta.delete('planPatchDone')
      await syncNow()
      toast.success('되돌렸어요. 짝꿍 폰에도 곧 반영돼요.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '되돌리지 못했어요')
    } finally {
      setBusy('')
    }
  }

  // 날짜별로 묶기
  const groups = useMemo(() => {
    const m = new Map<string, Change[]>()
    for (const c of result?.changes ?? []) m.set(c.date, [...(m.get(c.date) ?? []), c])
    return [...m.entries()]
  }, [result])

  return (
    <SubPage title="일정 한 번에 바꾸기" onClose={onClose}>
      {done && !patch && (
        <Card className="mb-3">
          <div className="flex gap-3">
            <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-ok" />
            <div className="text-[14px] leading-snug">
              <b className="block text-[16px]">{done.count}곳을 바꿨어요</b>
              {when(done.at)} · 짝꿍 폰에도 곧 반영돼요. 적용 전 상태는 백업({when(done.backupAt)})에 보관했어요.
            </div>
          </div>
          <Btn block variant="line" icon={RotateCcw} loading={busy === 'undo'} onClick={undo} className="mt-3">
            적용 전 상태로 되돌리기
          </Btn>
        </Card>
      )}

      {!patch && (
        <>
          <Card className="mb-3 flex gap-3 bg-sky-soft">
            <ClipboardPaste className="mt-0.5 size-6 shrink-0 text-sky" />
            <p className="text-[14px] leading-snug">
              대화로 받은 <b>수정안</b> 글을 아래에 붙여 넣고 [바뀌는 것 보기]를 눌러 주세요. 눌러도 <b>아직 저장되지 않아요.</b>
            </p>
          </Card>
          <textarea
            className="field min-h-[260px] w-full font-mono text-[12px] leading-snug"
            value={text}
            placeholder={'{ "version": 1, ... }'}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
          />
          {error && <p className="mt-2 rounded-xl bg-accent-soft p-3 text-[14px] text-accent">{error}</p>}
          <Btn block className="mt-3" disabled={!text.trim()} onClick={preview}>
            바뀌는 것 보기
          </Btn>
        </>
      )}

      {patch && result && (
        <>
          <Card className={cx('mb-3 text-[14px]', result.missing.length ? 'bg-warn-soft' : 'bg-card')}>
            {result.changes.length ? (
              <>
                총 <b>{result.changes.length}곳</b>이 바뀌어요
              </>
            ) : (
              <b>바뀔 곳이 없어요</b>
            )}
            {result.already.length > 0 && <span className="text-sub"> · 이미 반영됨 {result.already.length}개</span>}
            {result.missing.length > 0 && <span className="text-warn"> · 못 찾은 항목 {result.missing.length}개 (건드리지 않아요)</span>}
          </Card>

          {groups.map(([date, list]) => (
            <div key={date}>
              <SectionTitle>{shortDate(date)}</SectionTitle>
              <Card className="px-3.5 py-1">
                {list.map((c, i) => (
                  <div key={i} className="flex items-start gap-2 border-t border-line py-2.5 text-[14px] leading-snug first:border-0">
                    <span className={cx('mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold', TAG[c.action].cls)}>{TAG[c.action].label}</span>
                    <div className="min-w-0">
                      {c.before && <span className={c.after ? 'text-faint' : 'text-faint line-through'}>{AREA[c.area]}{c.before}</span>}
                      {c.before && c.after && <span className="mx-1 text-faint">→</span>}
                      {c.after && <b>{!c.before && AREA[c.area]}{c.after}</b>}
                    </div>
                  </div>
                ))}
              </Card>
            </div>
          ))}

          {result.missing.length > 0 && (
            <>
              <SectionTitle>앱에서 못 찾은 항목</SectionTitle>
              <Card className="space-y-1 bg-warn-soft text-[13px] leading-snug">
                {result.missing.map((m) => (
                  <p key={m}>{m}</p>
                ))}
              </Card>
            </>
          )}

          <div className="mt-4 flex items-center gap-2 text-[13px] text-sub">
            <ShieldCheck className="size-5 shrink-0 text-ok" />
            적용 직전에 지금 상태를 자동으로 백업해요. 인터넷이 안 되면 아무것도 바꾸지 않아요.
          </div>
          <div className="mt-3 flex gap-2">
            <Btn variant="line" onClick={() => setPatch(null)}>
              다시 붙여 넣기
            </Btn>
            <Btn block disabled={!result.writes.length} loading={busy === 'apply'} onClick={apply}>
              이대로 적용하기
            </Btn>
          </div>
        </>
      )}
    </SubPage>
  )
}
