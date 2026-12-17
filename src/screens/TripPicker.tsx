// 여행 고르기: 신혼여행·국내여행 등 여러 여행 중 지금 볼 여행을 고르거나 새로 만들기
import { useState } from 'react'
import { Plane, Plus } from 'lucide-react'
import { setMeta, useTrips } from '../lib/db'
import { diffDays, shortDate, todayStr } from '../lib/dates'
import { Btn, Sheet, cx } from '../components/ui'
import { TripSheet } from './TripSettings'

function stateOf(start: string, end: string) {
  const today = todayStr()
  if (!start) return ''
  if (today < start) return `D-${diffDays(today, start)}`
  if (today > end) return '다녀옴'
  return '여행 중'
}

export function TripPicker({ open, onClose, currentId }: { open: boolean; onClose: () => void; currentId: string }) {
  const trips = useTrips()
  const [creating, setCreating] = useState(false)
  // 다가오는 여행이 위, 다녀온 여행은 아래로
  const today = todayStr()
  const sorted = [...(trips ?? [])].sort((a, b) => {
    const pa = a.data.end < today ? 1 : 0
    const pb = b.data.end < today ? 1 : 0
    return pa - pb || (pa ? b.data.start.localeCompare(a.data.start) : a.data.start.localeCompare(b.data.start))
  })

  return (
    <>
      <Sheet open={open} onClose={onClose} title="여행 고르기">
        <div className="space-y-2">
          {sorted.map((t) => {
            const st = stateOf(t.data.start, t.data.end)
            return (
              <button
                key={t.id}
                onClick={async () => {
                  await setMeta('activeTripId', t.id)
                  onClose()
                }}
                className={cx('press flex w-full items-center gap-3 rounded-2xl border p-4 text-left', t.id === currentId ? 'border-accent bg-accent-soft' : 'border-line bg-card')}
              >
                <Plane className="size-5 shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{t.data.name}</b>
                  <span className="text-[13px] text-sub">
                    {shortDate(t.data.start)} ~ {shortDate(t.data.end)}
                    {t.data.cities.length > 0 && ` · ${t.data.cities.join(', ')}`}
                  </span>
                </span>
                {st && <span className={cx('shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold', st === '다녀옴' ? 'bg-card2 text-faint' : 'bg-accent text-accent-ink')}>{st}</span>}
              </button>
            )
          })}
          <Btn block variant="line" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> 새 여행 만들기
          </Btn>
          <p className="px-1 pt-1 text-center text-[13px] text-faint">국내여행·다른 해외여행도 따로 만들어 둘 수 있어요. 여행마다 일정·예약·경비가 따로 저장돼요.</p>
        </div>
      </Sheet>
      <TripSheet
        open={creating}
        onClose={() => {
          setCreating(false)
          onClose()
        }}
      />
    </>
  )
}
