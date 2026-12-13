// 커플 OOTD: 날짜별로 둘의 옷차림을 맞춰 보기
import { useState } from 'react'
import { toast } from 'sonner'
import { Plus, Trash2 } from 'lucide-react'
import { removeItem, restoreItem, saveItem, useItems } from '../lib/db'
import { shortDate } from '../lib/dates'
import { useTrip } from '../lib/trip'
import type { Look, Outfit } from '../lib/types'
import { PhotoEditor, Thumb } from '../components/Photos'
import { Btn, Card, Field, Sheet, FormActions, SubPage, useLast } from '../components/ui'

type Edit = { id?: string; data: Outfit }
const PARTS: Array<[keyof Look, string]> = [
  ['top', '상의·외투'],
  ['bottom', '하의'],
  ['shoes', '신발'],
  ['acc', '소품'],
]

export function OutfitsPage({ onClose }: { onClose: () => void }) {
  const { tripId, days, dayNo, cityOf, members, today } = useTrip()
  const outfits = useItems('outfit', tripId)
  const [edit, setEdit] = useState<Edit | null>(null)
  const empty = (date: string): Outfit => ({ date, title: '', a: {}, b: {}, memo: '', photos: [] })

  return (
    <SubPage title="커플 OOTD" onClose={onClose}>
      <p className="mb-4 px-1 text-[14px] text-sub">날마다 둘이 뭘 입을지 정해 두면 아침이 편해요. 사진을 붙여도 좋아요.</p>
      <div className="space-y-2.5">
        {days.map((d) => {
          const o = outfits?.find((x) => x.data.date === d)
          return (
            <Card key={d} onClick={() => setEdit(o ? { id: o.id, data: o.data } : { data: empty(d) })} className={d === today ? 'ring-2 ring-accent' : ''}>
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-semibold text-sub">
                  {dayNo(d)}일차 · {shortDate(d)} {cityOf(d) && `· ${cityOf(d)}`}
                </p>
                {!o && <Plus className="size-5 text-faint" />}
              </div>
              {o ? (
                <div className="mt-1.5 flex gap-3">
                  <div className="min-w-0 flex-1">
                    {o.data.title && <p className="mb-1 font-bold">{o.data.title}</p>}
                    {members.map((m) => {
                      const l = o.data[m.id] ?? {}
                      const txt = PARTS.map(([k]) => l[k]).filter(Boolean).join(' · ')
                      return (
                        <p key={m.id} className="truncate text-[14px] text-sub">
                          <b className="text-ink">{m.name}</b> {txt || '—'}
                        </p>
                      )
                    })}
                  </div>
                  {!!o.data.photos?.length && <Thumb id={o.data.photos[0]} size={60} />}
                </div>
              ) : (
                <p className="mt-1 text-[14px] text-faint">아직 안 정했어요</p>
              )}
            </Card>
          )
        })}
      </div>
      <OutfitSheet edit={edit} onClose={() => setEdit(null)} />
    </SubPage>
  )
}

function OutfitSheet({ edit, onClose }: { edit: Edit | null; onClose: () => void }) {
  const shown = useLast(edit)
  const { dayNo } = useTrip()
  return (
    <Sheet open={!!edit} onClose={onClose} title={shown ? `${dayNo(shown.data.date)}일차 커플룩` : ''} full>
      {shown && <OutfitForm key={shown.id ?? shown.data.date} edit={shown} onClose={onClose} />}
    </Sheet>
  )
}

function OutfitForm({ edit, onClose }: { edit: Edit; onClose: () => void }) {
  const { tripId, members } = useTrip()
  const [f, setF] = useState<Outfit>(edit.data)
  const setLook = (id: 'a' | 'b', k: keyof Look, v: string) => setF((x) => ({ ...x, [id]: { ...x[id], [k]: v } }))
  const save = async () => {
    await saveItem('outfit', tripId, f, edit.id)
    onClose()
  }
  const del = async () => {
    if (!edit.id) return
    const item = { id: edit.id, tripId, kind: 'outfit' as const, data: edit.data }
    await removeItem(item)
    onClose()
    toast('지웠어요', { action: { label: '되돌리기', onClick: () => void restoreItem(item) } })
  }
  return (
    <div className="flex flex-1 flex-col">
      <Field label="테마 (선택)">
        <input className="field" value={f.title ?? ''} placeholder="예: 베이지 & 네이비" onChange={(e) => setF({ ...f, title: e.target.value })} />
      </Field>
      {members.map((m) => (
        <div key={m.id} className="mb-4 rounded-[20px] bg-card2 p-4 ring-1 ring-line">
          <p className="mb-3 font-bold">{m.name}</p>
          {PARTS.map(([k, label]) => (
            <div key={k} className="mb-2 flex items-center gap-3 last:mb-0">
              <span className="w-16 shrink-0 text-[14px] text-sub">{label}</span>
              <input className="field !min-h-[42px] !bg-card" value={f[m.id]?.[k] ?? ''} onChange={(e) => setLook(m.id, k, e.target.value)} />
            </div>
          ))}
        </div>
      ))}
      <PhotoEditor label="사진" value={f.photos ?? []} onChange={(photos) => setF({ ...f, photos })} />
      <Field label="메모">
        <textarea className="field" value={f.memo ?? ''} onChange={(e) => setF({ ...f, memo: e.target.value })} />
      </Field>
      <FormActions>
        {edit.id && <Btn variant="danger" icon={Trash2} onClick={del} aria-label="삭제" />}
        <Btn block onClick={save}>
          저장
        </Btn>
      </FormActions>
    </div>
  )
}
