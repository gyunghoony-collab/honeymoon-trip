// 여행 설정: 이름·날짜·도시 순서·통화. 새 여행 만들기도 여기서
import { useState } from 'react'
import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { toast } from 'sonner'
import { saveItem, setMeta } from '../lib/db'
import { diffDays } from '../lib/dates'
import { CURRENCIES } from '../lib/labels'
import type { Item, Trip } from '../lib/types'
import { Btn, Field, FormActions, Sheet, useLast } from '../components/ui'

const blankTrip = (): Trip => ({ name: '', start: '', end: '', cities: [], dayCities: {}, currency: 'EUR', homeCurrency: 'KRW', memo: '' })

/** trip이 있으면 고치기, 없으면 새로 만들기 */
export function TripSheet({ open, onClose, trip }: { open: boolean; onClose: () => void; trip?: Item<'trip'> }) {
  const shown = useLast(open ? (trip ?? null) : null)
  return (
    <Sheet open={open} onClose={onClose} title={trip ? '여행 설정' : '새 여행 만들기'} full>
      {open && <TripForm key={shown?.id ?? 'new'} trip={trip} onClose={onClose} />}
    </Sheet>
  )
}

function TripForm({ trip, onClose }: { trip?: Item<'trip'>; onClose: () => void }) {
  const [f, setF] = useState<Trip>(trip?.data ?? blankTrip())
  const [city, setCity] = useState('')
  const set = (p: Partial<Trip>) => setF((x) => ({ ...x, ...p }))
  const valid = f.name.trim() && f.start && f.end && f.end >= f.start && diffDays(f.start, f.end) <= 60

  const addCity = () => {
    const c = city.trim()
    if (c && !f.cities.includes(c)) set({ cities: [...f.cities, c] })
    setCity('')
  }
  const move = (i: number, d: -1 | 1) => {
    const arr = [...f.cities]
    ;[arr[i], arr[i + d]] = [arr[i + d], arr[i]]
    set({ cities: arr })
  }
  const remove = (c: string) => {
    const dayCities = Object.fromEntries(Object.entries(f.dayCities).filter(([, v]) => v !== c))
    set({ cities: f.cities.filter((x) => x !== c), dayCities })
  }

  const save = async () => {
    if (!valid) return toast.error('이름과 날짜를 확인해 주세요 (최대 60일).')
    const data = { ...f, name: f.name.trim() }
    if (trip) {
      await saveItem('trip', trip.id, data, trip.id)
    } else {
      // 여행은 자기 자신의 id를 tripId로 씁니다
      const id = 't' + crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      await saveItem('trip', id, data, id)
      await setMeta('activeTripId', id)
    }
    onClose()
  }

  return (
    <div className="flex flex-1 flex-col">
      <Field label="여행 이름">
        <input className="field" value={f.name} placeholder="예: 유럽 신혼여행, 제주 여름휴가" onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="출발하는 날">
          <input type="date" className="field" value={f.start} onChange={(e) => set({ start: e.target.value, end: f.end && f.end < e.target.value ? e.target.value : f.end })} />
        </Field>
        <Field label="돌아오는 날">
          <input type="date" className="field" value={f.end} min={f.start || undefined} onChange={(e) => set({ end: e.target.value })} />
        </Field>
      </div>
      <Field label="가는 도시 (순서대로)" hint="일정 화면에서 날짜별로 머무는 도시를 정할 수 있어요.">
        <ul className="mb-2 space-y-1.5">
          {f.cities.map((c, i) => (
            <li key={c} className="flex items-center gap-1 rounded-2xl bg-card2 py-1 pr-1 pl-4 ring-1 ring-line">
              <span className="flex-1 font-semibold">
                {i + 1}. {c}
              </span>
              <button type="button" aria-label="위로" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-9 place-items-center text-faint disabled:opacity-30">
                <ArrowUp className="size-4" />
              </button>
              <button type="button" aria-label="아래로" disabled={i === f.cities.length - 1} onClick={() => move(i, 1)} className="grid size-9 place-items-center text-faint disabled:opacity-30">
                <ArrowDown className="size-4" />
              </button>
              <button type="button" aria-label="빼기" onClick={() => remove(c)} className="grid size-9 place-items-center text-faint">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input className="field" placeholder="도시 이름 (예: 밀라노, 제주)" value={city} onChange={(e) => setCity(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCity())} />
          <Btn type="button" variant="soft" className="shrink-0 whitespace-nowrap" onClick={addCity} disabled={!city.trim()}>
            추가
          </Btn>
        </div>
      </Field>
      <Field label="현지 통화" hint="국내여행은 '원'을 고르면 환율 표시 없이 원화로만 적어요.">
        <select className="field" value={f.currency} onChange={(e) => set({ currency: e.target.value })}>
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c === 'KRW' ? '원 (국내여행)' : c}
            </option>
          ))}
        </select>
      </Field>
      <Field label="여행 메모">
        <textarea className="field" value={f.memo ?? ''} onChange={(e) => set({ memo: e.target.value })} />
      </Field>
      <FormActions>
        <Btn block disabled={!valid} onClick={save}>
          {trip ? '저장' : '만들기'}
        </Btn>
      </FormActions>
    </div>
  )
}
