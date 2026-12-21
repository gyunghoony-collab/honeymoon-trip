// 위치 한 번에 채우기: 장소 이름은 있는데 위치(좌표)가 없는 일정을 자동으로 찾아 보여 주고, 맞는 것만 체크해서 저장합니다.
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Check, ChevronDown, LoaderCircle, Search } from 'lucide-react'
import { api } from '../lib/api'
import { saveItem } from '../lib/db'
import { useTrip } from '../lib/trip'
import type { Item, Place } from '../lib/types'
import { Btn, Progress, Sheet, cx } from './ui'
import { PlacePicker } from './PlacePicker'
import { kmLabel, queriesFor, rankCandidates, type Cand } from '../lib/placeRank'

/** cands: 찾은 후보(최대 3개, undefined면 찾는 중) · idx: 고른 후보 · ok: 저장할 때 체크됨 · open: 후보 목록 펼침 */
type Found = { key: string; name: string; city: string; plans: Item<'plan'>[]; cands?: Cand[]; idx: number; ok: boolean; open?: boolean }

/** 위치를 찾아야 하는 일정을 장소 이름별로 묶습니다 (도시 이름만 적힌 건 제외) */
export function usePlacesToFind(plans: Item<'plan'>[] | undefined) {
  const { trip, cityOf } = useTrip()
  return useMemo(() => {
    const cities = new Set([...(trip.data.cities ?? []), ...Object.values(trip.data.dayCities ?? {})].map((c) => c.trim()))
    const map = new Map<string, Found>()
    for (const p of plans ?? []) {
      const pl = p.data.place
      const name = pl?.name?.trim()
      if (!name || pl?.lat != null || cities.has(name)) continue
      const city = cityOf(p.data.date)
      const key = `${name}|${city}`
      const f = map.get(key) ?? { key, name, city, plans: [], idx: 0, ok: false }
      f.plans.push(p)
      map.set(key, f)
    }
    return [...map.values()]
  }, [plans, trip, cityOf])
}

export function AutoPlacesSheet({ open, onClose, targets }: { open: boolean; onClose: () => void; targets: Found[] }) {
  const { tripId } = useTrip()
  const [rows, setRows] = useState<Found[]>([])
  const [done, setDone] = useState(0)
  const [running, setRunning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [pick, setPick] = useState<Found | null>(null)
  const started = useRef(false)
  const patch = (key: string, p: Partial<Found>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)))

  useEffect(() => {
    if (!open) {
      started.current = false
      return
    }
    if (started.current) return
    started.current = true
    const list: Found[] = targets.map((t) => ({ ...t, cands: undefined, idx: 0, ok: false, open: false }))
    setRows(list)
    setDone(0)
    setRunning(true)
    ;(async () => {
      const cityPos = new Map<string, { lat: number; lng: number } | null>()
      const posOf = async (city: string) => {
        if (!city) return null
        if (!cityPos.has(city)) {
          const r = await api<{ places: Place[] }>(`/api/places?q=${encodeURIComponent(city)}`).catch(() => ({ places: [] as Place[] }))
          const p = r.places.find((x) => x.lat != null)
          cityPos.set(city, p ? { lat: p.lat!, lng: p.lng! } : null)
        }
        return cityPos.get(city) ?? null
      }
      for (let i = 0; i < list.length; i++) {
        const f = list[i]
        const near = await posOf(f.city)
        const b = near ? `&lat=${near.lat}&lon=${near.lng}` : ''
        // 괄호 설명을 뺀 이름 → 이름+도시 → 원래 이름 순으로 찾고, 도시에서 가까운 후보가 3개 모이면 멈춤
        const results: Place[][] = []
        for (const q of queriesFor(f.name, f.city)) {
          const r = await api<{ places: Place[] }>(`/api/places?q=${encodeURIComponent(q)}${b}`).catch(() => ({ places: [] as Place[] }))
          results.push(r.places)
          if (rankCandidates(results, near).filter((c) => !c.far).length >= 3) break
        }
        // 도시에서 60km 넘게 떨어진 후보는 엉뚱한 곳일 수 있어 기본으로 체크를 꺼 둡니다
        const cands = rankCandidates(results, near)
        list[i] = { ...f, cands, idx: 0, ok: Boolean(cands[0]) && !cands[0].far }
        setRows([...list])
        setDone(i + 1)
      }
      setRunning(false)
    })()
  }, [open, targets])

  const chosen = (f: Found) => f.cands?.[f.idx]
  const checked = rows.filter((r) => r.ok && chosen(r))
  const save = async () => {
    setSaving(true)
    try {
      let n = 0
      for (const f of checked) {
        const c = chosen(f)!
        for (const p of f.plans) {
          const place: Place = { ...p.data.place, name: f.name, address: c.address, lat: c.lat, lng: c.lng }
          if (!place.url && c.url) place.url = c.url
          await saveItem('plan', tripId, { ...p.data, place }, p.id)
          n++
        }
      }
      toast.success(`${checked.length}곳 위치를 넣었어요 (일정 ${n}개)`)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="위치 한 번에 찾기"
      full
      footer={
        <Btn block loading={saving} disabled={running || !checked.length} onClick={save} className="mb-3">
          {running ? `찾는 중… ${done}/${rows.length}` : `체크한 ${checked.length}곳 저장`}
        </Btn>
      }
    >
      <p className="mb-3 text-[14px] leading-snug text-sub">
        장소 이름으로 위치를 찾았어요. <b className="text-ink">맞는 것만 체크</b>해서 저장하세요. 후보가 틀리면 줄을 눌러 <b className="text-ink">다른 후보(최대 3개)</b>를 고를 수 있어요. 도시에서 너무 먼 후보는 체크가 꺼져 있어요. 도시 이름만 적힌 일정(예: "피렌체")은 건너뛰어요.
      </p>
      {running && <Progress value={rows.length ? done / rows.length : 0} className="mb-3" />}
      <ul className="overflow-hidden rounded-2xl bg-card2 ring-1 ring-line">
        {rows.map((f) => {
          const c = chosen(f)
          return (
            <li key={f.key} className="border-b border-line last:border-0">
              <div className="flex items-center gap-3 px-3 py-3">
                <button
                  aria-label="맞아요"
                  disabled={!c}
                  onClick={() => patch(f.key, { ok: !f.ok })}
                  className={cx('press grid size-7 shrink-0 place-items-center rounded-lg border-2 disabled:opacity-30', f.ok ? 'border-ok bg-ok text-white' : 'border-line bg-card')}
                >
                  {f.ok && <Check className="size-4" strokeWidth={3} />}
                </button>
                <button className="min-w-0 flex-1 text-left" onClick={() => (f.cands ? patch(f.key, { open: !f.open }) : undefined)}>
                  <b className="block truncate text-[15px]">{f.name}</b>
                  <span className="block truncate text-[12.5px] text-sub">
                    {f.cands === undefined ? (
                      <span className="inline-flex items-center gap-1">
                        <LoaderCircle className="size-3 animate-spin" /> 찾는 중
                      </span>
                    ) : c ? (
                      `${c.name}${c.address ? ' · ' + c.address : ''}`
                    ) : (
                      '못 찾았어요 · 눌러서 직접 찾기'
                    )}
                  </span>
                  <span className={cx('text-[11.5px]', c?.far ? 'font-semibold text-warn' : 'text-faint')}>
                    {f.city && `${f.city} · `}일정 {f.plans.length}개
                    {c ? ` · ${kmLabel(c.km) || ''}` : ''}
                    {c?.far ? ' · 확인 필요' : ''}
                    {f.cands && f.cands.length > 1 ? ` · 후보 ${f.cands.length}개` : ''}
                  </span>
                </button>
                <button aria-label="후보 보기" className="grid size-8 shrink-0 place-items-center text-faint" onClick={() => (f.cands ? patch(f.key, { open: !f.open }) : undefined)}>
                  <ChevronDown className={cx('size-5 transition-transform', f.open && 'rotate-180')} />
                </button>
              </div>
              {f.open && f.cands && (
                <div className="border-t border-line bg-card px-3 pt-1 pb-3">
                  {f.cands.map((x, ci) => (
                    <button
                      key={ci}
                      onClick={() => patch(f.key, { idx: ci, ok: true })}
                      className="press flex w-full items-start gap-2.5 py-2 text-left"
                    >
                      <span className={cx('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2', f.idx === ci ? 'border-accent' : 'border-line')}>
                        {f.idx === ci && <span className="size-2.5 rounded-full bg-accent" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14.5px] font-semibold">
                          {ci + 1}. {x.name}
                        </span>
                        {x.address && <span className="block truncate text-[12.5px] text-sub">{x.address}</span>}
                        <span className={cx('text-[11.5px]', x.far ? 'font-semibold text-warn' : 'text-faint')}>{kmLabel(x.km)}{x.far ? ' · 일정 도시와 달라 보여요' : ''}</span>
                      </span>
                    </button>
                  ))}
                  <button onClick={() => setPick(f)} className="press mt-1 flex items-center gap-2 py-2 text-[14px] font-semibold text-accent">
                    <Search className="size-4" /> 이름을 바꿔서 직접 찾기
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <PlacePicker
        open={!!pick}
        initial={pick?.name}
        onClose={() => setPick(null)}
        onPick={(p) => {
          if (!pick) return
          const c: Cand = { ...p, far: false }
          setRows((rs) => rs.map((r) => (r.key === pick.key ? { ...r, cands: [c, ...(r.cands ?? [])].slice(0, 3), idx: 0, ok: p.lat != null, open: false } : r)))
          setPick(null)
        }}
      />
    </Sheet>
  )
}
