// 메모·비상연락처: 전화번호는 눌러서 바로 걸 수 있어요
import { Fragment, useState } from 'react'
import { toast } from 'sonner'
import { Phone, Pin, Plus, StickyNote, Trash2 } from 'lucide-react'
import { removeItem, restoreItem, saveItem, useItems } from '../lib/db'
import { useTrip } from '../lib/trip'
import type { Note } from '../lib/types'
import { Btn, Card, Empty, Fab, Field, Segmented, Sheet, SubPage, useLast } from '../components/ui'

type Edit = { id?: string; data: Note }

const PHONE = /(\+?\d[\d\s-]{6,}\d|\b1[0-9]{2}\b)/g

/** 글 속 전화번호를 눌러서 걸 수 있게 */
function Linkify({ text }: { text: string }) {
  const parts = text.split(PHONE)
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={`tel:${p.replace(/[\s-]/g, '')}`} className="font-semibold text-sky underline underline-offset-2">
            {p}
          </a>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  )
}

export function NotesPage({ onClose }: { onClose: () => void }) {
  const { tripId } = useTrip()
  const notes = useItems('note', tripId)
  const [edit, setEdit] = useState<Edit | null>(null)
  const sorted = [...(notes ?? [])].sort((a, b) => Number(!!b.data.pinned) - Number(!!a.data.pinned) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
  const contacts = sorted.filter((n) => n.data.kind === 'contact')
  const memos = sorted.filter((n) => n.data.kind !== 'contact')

  const addDefaults = async () => {
    await saveItem('note', tripId, { kind: 'contact', title: '유럽 긴급전화 (경찰·구급·소방)', body: '112', pinned: true })
    await saveItem('note', tripId, { kind: 'contact', title: '영사콜센터 (24시간, 한국어)', body: '+82 2 3210 0404\n여권 분실·사고 등 도움이 필요할 때', pinned: true })
    toast.success('기본 비상연락처를 넣었어요. 머무는 나라의 대사관 번호도 추가해 두세요.')
  }

  return (
    <SubPage title="메모·연락처" onClose={onClose}>
      {notes && notes.length === 0 && (
        <Empty icon={StickyNote} title="메모가 없어요" desc="숙소 와이파이, 비상연락처, 꼭 기억할 것을 적어 두세요." action={<Btn variant="soft" icon={Phone} onClick={addDefaults}>기본 비상연락처 넣기</Btn>} />
      )}
      {contacts.length > 0 && (
        <>
          <p className="mb-1.5 px-1 text-[14px] font-bold text-sub">연락처</p>
          <div className="mb-5 space-y-2">
            {contacts.map((n) => (
              <Card key={n.id} onClick={() => setEdit({ id: n.id, data: n.data })} className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ok-soft text-ok">
                  <Phone className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{n.data.title}</p>
                  <p className="text-[14px] whitespace-pre-line text-sub" onClick={(e) => (e.target as HTMLElement).tagName === 'A' && e.stopPropagation()}>
                    <Linkify text={n.data.body} />
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
      {memos.length > 0 && (
        <>
          <p className="mb-1.5 px-1 text-[14px] font-bold text-sub">메모</p>
          <div className="space-y-2">
            {memos.map((n) => (
              <Card key={n.id} onClick={() => setEdit({ id: n.id, data: n.data })}>
                <p className="flex items-center gap-1.5 font-semibold">
                  {n.data.pinned && <Pin className="size-4 text-accent" />}
                  {n.data.title || '제목 없음'}
                </p>
                {n.data.body && (
                  <p className="mt-1 line-clamp-4 text-[14px] leading-relaxed whitespace-pre-line text-sub" onClick={(e) => (e.target as HTMLElement).tagName === 'A' && e.stopPropagation()}>
                    <Linkify text={n.data.body} />
                  </p>
                )}
              </Card>
            ))}
          </div>
        </>
      )}
      {notes && notes.length > 0 && contacts.length === 0 && (
        <Btn variant="ghost" small icon={Phone} onClick={addDefaults} className="mt-4">
          기본 비상연락처 넣기
        </Btn>
      )}
      <Fab icon={Plus} label="메모 추가" onClick={() => setEdit({ data: { kind: 'note', title: '', body: '' } })} />
      <NoteSheet edit={edit} onClose={() => setEdit(null)} />
    </SubPage>
  )
}

function NoteSheet({ edit, onClose }: { edit: Edit | null; onClose: () => void }) {
  const shown = useLast(edit)
  return (
    <Sheet open={!!edit} onClose={onClose} title={shown?.id ? '메모 고치기' : '메모 추가'}>
      {shown && <NoteForm key={shown.id ?? 'new'} edit={shown} onClose={onClose} />}
    </Sheet>
  )
}

function NoteForm({ edit, onClose }: { edit: Edit; onClose: () => void }) {
  const { tripId } = useTrip()
  const [f, setF] = useState<Note>(edit.data)
  const save = async () => {
    if (!f.title.trim() && !f.body.trim()) return onClose()
    await saveItem('note', tripId, f, edit.id)
    onClose()
  }
  const del = async () => {
    if (!edit.id) return
    const item = { id: edit.id, tripId, kind: 'note' as const, data: edit.data }
    await removeItem(item)
    onClose()
    toast('지웠어요', { action: { label: '되돌리기', onClick: () => void restoreItem(item) } })
  }
  return (
    <>
      <Field>
        <Segmented value={f.kind ?? 'note'} onChange={(kind) => setF({ ...f, kind })} options={[{ value: 'note', label: '메모' }, { value: 'contact', label: '연락처' }]} />
      </Field>
      <Field label="제목">
        <input className="field" value={f.title} placeholder={f.kind === 'contact' ? '예: 피렌체 숙소' : '예: 숙소 와이파이'} onChange={(e) => setF({ ...f, title: e.target.value })} />
      </Field>
      <Field label={f.kind === 'contact' ? '전화번호·내용' : '내용'}>
        <textarea className="field !min-h-[140px]" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
      </Field>
      <label className="mb-5 flex items-center gap-3 px-1">
        <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={!!f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} />
        <span>맨 위에 고정</span>
      </label>
      <div className="flex gap-2">
        {edit.id && <Btn variant="danger" icon={Trash2} onClick={del} aria-label="삭제" />}
        <Btn block onClick={save}>
          저장
        </Btn>
      </div>
    </>
  )
}
