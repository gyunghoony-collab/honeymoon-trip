// 우리 여행 앨범: 날마다 사진 몇 장 + 둘이 각자 한 줄. 여행 중·후에 쓰고, 날짜별로 모아 봐요.
import { useMemo, useState } from 'react'
import { BookHeart, Pencil } from 'lucide-react'
import { saveItem, useItems } from '../lib/db'
import { longDate, shortDate } from '../lib/dates'
import { useTrip } from '../lib/trip'
import type { Diary, Item, MemberId } from '../lib/types'
import { PhotoEditor, PhotoViewer, Thumb } from '../components/Photos'
import { Btn, Card, Empty, Field, Sheet, SubPage, useLast } from '../components/ui'

export const diaryId = (tripId: string, date: string, member: MemberId) => `d-${tripId}-${date}-${member}`

export function AlbumPage({ onClose }: { onClose: () => void }) {
  const { tripId, days, today, phase, cityOf, dayNo, members, me } = useTrip()
  const diaries = useItems('diary', tripId)
  const [edit, setEdit] = useState<string | null>(null) // 날짜
  const [view, setView] = useState<{ ids: string[]; i: number } | null>(null)
  // 여행 중이면 오늘까지, 끝났으면 모든 날 (최근 날짜가 위)
  const shownDays = useMemo(() => {
    const upto = phase === 'during' ? days.filter((d) => d <= today) : phase === 'after' ? days : []
    return [...upto].reverse()
  }, [days, today, phase])
  const byDate = useMemo(() => {
    const m = new Map<string, Item<'diary'>[]>()
    for (const d of diaries ?? []) {
      if (!m.has(d.data.date)) m.set(d.data.date, [])
      m.get(d.data.date)!.push(d)
    }
    return m
  }, [diaries])

  return (
    <SubPage title="우리 여행 앨범" onClose={onClose}>
      {!shownDays.length && <Empty icon={BookHeart} title="여행이 시작되면 열려요" desc="날마다 사진 몇 장과 한 줄을 남기면 날짜별 앨범이 돼요. 둘이 각자 한 줄씩." />}
      {shownDays.map((d) => {
        const list = (byDate.get(d) ?? []).sort((a, b) => a.data.member.localeCompare(b.data.member))
        const photos = list.flatMap((x) => x.data.photos ?? [])
        const mine = list.find((x) => x.data.member === me?.id)
        return (
          <Card key={d} className="mb-3">
            <div className="flex items-center gap-2">
              <b className="text-[15px]">
                {dayNo(d)}일차 · {shortDate(d)}
                {cityOf(d) && ` · ${cityOf(d)}`}
              </b>
              <button onClick={() => setEdit(d)} className="press ml-auto flex h-8 items-center gap-1 rounded-full bg-accent-soft px-3 text-[13px] font-semibold text-accent">
                <Pencil className="size-3.5" /> {mine ? '고치기' : d === today ? '오늘 한 줄' : '한 줄 쓰기'}
              </button>
            </div>
            {photos.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-1.5">
                {photos.slice(0, 9).map((id, i) => (
                  <Thumb key={id} id={id} size={96} className="!h-auto !w-full aspect-square !rounded-xl" onClick={() => setView({ ids: photos, i })} />
                ))}
              </div>
            )}
            {list.some((x) => x.data.text.trim()) ? (
              <div className="mt-3 space-y-1 text-[15px] leading-relaxed">
                {list
                  .filter((x) => x.data.text.trim())
                  .map((x) => (
                    <p key={x.id}>
                      <b className="mr-1.5">{members.find((m) => m.id === x.data.member)?.name}</b>
                      {x.data.text}
                    </p>
                  ))}
              </div>
            ) : (
              !photos.length && <p className="mt-2 text-[14px] text-faint">아직 남긴 게 없어요</p>
            )}
          </Card>
        )
      })}
      <DiarySheet date={edit} onClose={() => setEdit(null)} />
      <PhotoViewer ids={view?.ids ?? []} index={view?.i ?? null} onClose={() => setView(null)} />
    </SubPage>
  )
}

export function DiarySheet({ date, onClose }: { date: string | null; onClose: () => void }) {
  const shown = useLast(date)
  return (
    <Sheet open={!!date} onClose={onClose} title={shown ? `${longDate(shown)} 한 줄` : ''}>
      {shown && <DiaryForm key={shown} date={shown} onClose={onClose} />}
    </Sheet>
  )
}

function DiaryForm({ date, onClose }: { date: string; onClose: () => void }) {
  const { tripId, me } = useTrip()
  const diaries = useItems('diary', tripId)
  const id = me ? diaryId(tripId, date, me.id) : ''
  const cur = diaries?.find((x) => x.id === id)
  const [f, setF] = useState<Diary | null>(null)
  const data: Diary = f ?? cur?.data ?? { date, member: me?.id ?? 'a', text: '', photos: [] }
  const set = (p: Partial<Diary>) => setF({ ...data, ...p })
  if (!me || !diaries) return null
  const save = async () => {
    await saveItem('diary', tripId, { ...data, text: data.text.trim() }, id)
    onClose()
  }
  return (
    <>
      <Field label={`${me.name}의 한 줄`}>
        <textarea className="field" rows={2} maxLength={200} value={data.text} placeholder="예: 두오모 계단 463개… 그래도 노을은 최고였다" onChange={(e) => set({ text: e.target.value })} />
      </Field>
      <PhotoEditor label="오늘의 사진" value={data.photos ?? []} onChange={(photos) => set({ photos })} />
      <Btn block onClick={save}>
        저장
      </Btn>
    </>
  )
}
